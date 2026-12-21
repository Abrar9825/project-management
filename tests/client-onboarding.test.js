const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../models/User.model');
const Project = require('../models/Project.model');
const MailJob = require('../models/MailJob.model');
const { Activity } = require('../models/Activity.model');
const { createProject } = require('../controllers/project.controller');

const projectId = new mongoose.Types.ObjectId();
const clientId = new mongoose.Types.ObjectId();
const adminId = new mongoose.Types.ObjectId();

const exerciseCreate = async (existingClient, selectClient = false) => {
    const originals = {
        startSession: mongoose.startSession, findOne: User.findOne, find: User.find,
        userCreate: User.create, projectCreate: Project.create, activityCreate: Activity.create,
        mailUpsert: MailJob.findOneAndUpdate
    };
    let createdClient;
    let createdProject;
    let queuedMail;
    try {
        mongoose.startSession = async () => ({ withTransaction: action => action(), endSession: async () => {} });
        User.findOne = () => ({ session: async () => existingClient ? {
            _id: clientId, name: 'Existing Client', email: 'client@example.com', role: 'client', isActive: true
        } : null });
        User.find = async () => [];
        User.create = async docs => { createdClient = docs[0]; return [{ ...docs[0], _id: clientId, isActive: true }]; };
        Project.create = async docs => { createdProject = docs[0]; return [{ ...docs[0], _id: projectId }]; };
        Activity.create = async () => [];
        MailJob.findOneAndUpdate = async (query, update) => {
            queuedMail = update.$setOnInsert;
            return { _id: new mongoose.Types.ObjectId(), status: 'pending' };
        };
        const req = { user: { _id: adminId, id: String(adminId), role: 'admin', name: 'Admin' }, body: {
            name: 'Client Website', client: 'Example Ltd', type: 'web', priority: 'medium', totalAmount: 0,
            clientName: 'Client Person', clientEmail: 'client@example.com'
        } };
        if (selectClient) {
            req.body.clientId = String(clientId);
            delete req.body.clientName;
            delete req.body.clientEmail;
        }
        let result;
        let error;
        const res = { status(code) { this.statusCode = code; return this; }, json(value) { result = value; return this; } };
        await createProject(req, res, failure => { error = failure; });
        if (error) throw error;
        return { result, status: res.statusCode, createdClient, createdProject, queuedMail };
    } finally {
        mongoose.startSession = originals.startSession;
        User.findOne = originals.findOne;
        User.find = originals.find;
        User.create = originals.userCreate;
        Project.create = originals.projectCreate;
        Activity.create = originals.activityCreate;
        MailJob.findOneAndUpdate = originals.mailUpsert;
    }
};

test('new project creates and binds a client, queuing a one-time setup link without emailing the temporary password', async () => {
    const output = await exerciseCreate(false);
    assert.equal(output.status, 201);
    assert.equal(output.createdClient.role, 'client');
    assert.equal(output.createdProject.clientAccess.enabled, true);
    assert.deepEqual(output.createdProject.clientAccess.users, [clientId]);
    assert.match(output.queuedMail.text, /reset-password\?token=/);
    assert.match(output.queuedMail.text, /client-portal/);
    assert.equal(output.queuedMail.text.includes(output.createdClient.password), false);
    assert.equal(output.result.notification.queued, true);
});

test('existing client account is linked without creating another account', async () => {
    const output = await exerciseCreate(true);
    assert.equal(output.createdClient, undefined);
    assert.deepEqual(output.createdProject.clientAccess.users, [clientId]);
    assert.match(output.queuedMail.text, /client-portal\?id=/);
    assert.doesNotMatch(output.queuedMail.text, /reset-password\?token=/);
});

test('project creation accepts an existing client selection without retyping contact details', async () => {
    const output = await exerciseCreate(true, true);
    assert.equal(output.status, 201);
    assert.equal(output.createdProject.clientAccess.clientName, 'Existing Client');
    assert.equal(output.createdProject.clientAccess.clientEmail, 'client@example.com');
    assert.deepEqual(output.createdProject.clientAccess.users, [clientId]);
});
