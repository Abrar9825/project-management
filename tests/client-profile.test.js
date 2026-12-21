const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../models/User.model');
const Project = require('../models/Project.model');
const Meeting = require('../models/Meeting.model');
const { updateDetails } = require('../controllers/auth.controller');

test('client profile email and name changes update bound project contact and meeting invitations', async () => {
    const original = {
        session: mongoose.startSession, userFind: User.findById,
        projectDistinct: Project.distinct, projectUpdate: Project.updateMany,
        meetingUpdate: Meeting.updateMany
    };
    const projectId = new mongoose.Types.ObjectId();
    let saves = 0;
    const user = {
        _id: new mongoose.Types.ObjectId(), role: 'client', name: 'Old Name', email: 'old@example.com', phone: '123',
        matchPassword: async password => password === 'correct-password',
        save: async () => { saves += 1; },
        toJSON() { return { id: String(this._id), name: this.name, email: this.email, phone: this.phone }; }
    };
    const projectUpdates = [];
    let meetingUpdate;
    try {
        mongoose.startSession = async () => ({ withTransaction: action => action(), endSession: async () => {} });
        User.findById = () => ({ select: () => ({ session: async () => user }) });
        Project.distinct = () => ({ session: async () => [projectId] });
        Project.updateMany = async (filter, update) => { projectUpdates.push({ filter, update }); };
        Meeting.updateMany = async (filter, update, options) => { meetingUpdate = { filter, update, options }; };
        let rejected;
        await updateDetails({ user: { id: String(user._id) }, body: { email: 'new@example.com', currentPassword: 'wrong-password' } },
            { status() { return this; }, json() { return this; } }, failure => { rejected = failure; });
        assert.equal(rejected.statusCode, 400);
        assert.equal(user.email, 'old@example.com');
        assert.equal(saves, 0);
        let result;
        let error;
        const req = { user: { id: String(user._id) }, body: { name: 'New Name', email: 'new@example.com', phone: '456', currentPassword: 'correct-password' } };
        const res = { status(code) { this.statusCode = code; return this; }, json(value) { result = value; return this; } };
        await updateDetails(req, res, failure => { error = failure; });
        if (error) throw error;
        assert.equal(res.statusCode, 200);
        assert.equal(result.data.email, 'new@example.com');
        assert.equal(projectUpdates.length, 3);
        assert.ok(projectUpdates.some(change => change.update.$set['clientAccess.clientEmail'] === 'new@example.com'));
        assert.ok(projectUpdates.some(change => change.update.$set['clientAccess.clientName'] === 'New Name'));
        assert.ok(projectUpdates.some(change => change.update.$set['clientAccess.clientPhone'] === '456'));
        assert.equal(meetingUpdate.update.$set['attendees.$[person].email'], 'new@example.com');
        assert.equal(meetingUpdate.update.$set['attendees.$[person].name'], 'New Name');
    } finally {
        mongoose.startSession = original.session;
        User.findById = original.userFind;
        Project.distinct = original.projectDistinct;
        Project.updateMany = original.projectUpdate;
        Meeting.updateMany = original.meetingUpdate;
    }
});
