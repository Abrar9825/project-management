const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Project = require('../models/Project.model');
const Task = require('../models/Task.model');
const { getTasks } = require('../controllers/task.controller');

test('calendar task query scopes project, assignee, and month in the database', async () => {
    const original = { exists: Project.exists, find: Task.find, count: Task.countDocuments };
    const projectId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    let projectFilter;
    let taskFilter;
    let requestedLimit;
    try {
        Project.exists = async filter => { projectFilter = filter; return { _id: projectId }; };
        Task.find = filter => {
            taskFilter = filter;
            const chain = {
                populate() { return this; }, sort() { return this; }, skip() { return this; },
                limit(value) { requestedLimit = value; return this; }, lean() { return Promise.resolve([]); }
            };
            return chain;
        };
        Task.countDocuments = async () => 0;
        const req = { user: { _id: userId, role: 'admin' }, query: {
            project: String(projectId), assignee: String(userId), creator: String(userId), calendar: 'true', limit: '1000',
            from: '2026-12-01T00:00:00.000Z', to: '2027-01-01T00:00:00.000Z'
        } };
        let response;
        let error;
        await getTasks(req, { json(value) { response = value; } }, failure => { error = failure; });
        if (error) throw error;
        assert.equal(String(projectFilter._id), String(projectId));
        assert.equal(String(taskFilter.project.$in[0]), String(projectId));
        assert.equal(String(taskFilter.assignee), String(userId));
        assert.equal(String(taskFilter.createdBy), String(userId));
        assert.equal(taskFilter.deadline.$gte.toISOString(), req.query.from);
        assert.equal(taskFilter.deadline.$lt.toISOString(), req.query.to);
        assert.equal(requestedLimit, 1000);
        assert.equal(response.success, true);
    } finally {
        Project.exists = original.exists;
        Task.find = original.find;
        Task.countDocuments = original.count;
    }
});
