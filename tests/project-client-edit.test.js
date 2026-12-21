const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Project = require('../models/Project.model');
const User = require('../models/User.model');
const MailJob = require('../models/MailJob.model');
const { Activity } = require('../models/Activity.model');
const { updateProject } = require('../controllers/project.controller');

test('editing a project can bind an existing client and queue portal access', async () => {
    const original = {
        session: mongoose.startSession, projectFind: Project.findById,
        userFind: User.findOne, activityCreate: Activity.create, mailUpsert: MailJob.findOneAndUpdate
    };
    const adminId = new mongoose.Types.ObjectId();
    const clientId = new mongoose.Types.ObjectId();
    const project = new Project({ name: 'Website', client: 'Example Ltd', type: 'web', priority: 'medium',
        createdBy: adminId, clientAccess: { enabled: false, users: [] } });
    project.save = async () => project;
    let mail;
    try {
        mongoose.startSession = async () => ({ withTransaction: action => action(), endSession: async () => {} });
        Project.findById = () => ({ session: async () => project, then: resolve => resolve(project) });
        User.findOne = () => ({ session: async () => ({ _id: clientId, name: 'Client', email: 'client@example.com', phone: '9876543210', role: 'client', isActive: true }) });
        Activity.create = async () => [];
        MailJob.findOneAndUpdate = async (filter, update) => {
            mail = update.$setOnInsert;
            return { _id: new mongoose.Types.ObjectId(), status: 'pending' };
        };
        let body;
        let error;
        await updateProject({ params: { id: String(project._id) }, user: { _id: adminId, id: String(adminId), name: 'Admin', role: 'admin' },
            body: { clientId: String(clientId), clientName: 'Client', clientEmail: 'client@example.com', clientPhone: '9876543210' } },
        { status() { return this; }, json(value) { body = value; } }, failure => { error = failure; });
        if (error) throw error;
        assert.equal(body.success, true);
        assert.equal(project.clientAccess.enabled, true);
        assert.equal(String(project.clientAccess.users[0]), String(clientId));
        assert.equal(project.clientAccess.clientPhone, '9876543210');
        assert.match(mail.text, /client-portal\?id=/);
    } finally {
        mongoose.startSession = original.session;
        Project.findById = original.projectFind;
        User.findOne = original.userFind;
        Activity.create = original.activityCreate;
        MailJob.findOneAndUpdate = original.mailUpsert;
    }
});
