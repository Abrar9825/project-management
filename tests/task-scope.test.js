const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Project = require('../models/Project.model');
const Task = require('../models/Task.model');
const { getTasks } = require('../controllers/task.controller');

test('SubAdmin sees team tasks as manager and only own tasks as project developer', async () => {
    const original = { findProject: Project.find, findTask: Task.find, count: Task.countDocuments };
    const userId = new mongoose.Types.ObjectId();
    const managerId = new mongoose.Types.ObjectId();
    const developerId = new mongoose.Types.ObjectId();
    const otherId = new mongoose.Types.ObjectId();
    const projects = [
        { _id: managerId, createdBy: userId, team: [] },
        { _id: developerId, createdBy: otherId, team: [{ user: userId, role: 'Frontend Dev' }] }
    ];
    let filter;
    try {
        Project.find = () => ({ select() { return this; }, lean: async () => projects });
        Task.find = query => { filter = query; return {
            populate() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; },
            lean: async () => []
        }; };
        Task.countDocuments = async () => 0;
        const req = { user: { _id: userId, role: 'subadmin' }, query: { view: 'active' } };
        let error;
        await getTasks(req, { json() {} }, failure => { error = failure; });
        if (error) throw error;
        assert.equal(String(filter.$or[0].project.$in[0]), String(managerId));
        assert.equal(String(filter.$or[1].project.$in[0]), String(developerId));
        assert.equal(String(filter.$or[1].assignee), String(userId));
        assert.equal(filter.$and[0].$or[1].status, 'completed');
        const cutoff = filter.$and[0].$or[1].completedAt.$gte;
        assert.ok(Math.abs(Date.now() - cutoff.getTime() - 86400000) < 2000);
        req.query = { view: 'history' };
        await getTasks(req, { json() {} }, failure => { error = failure; });
        if (error) throw error;
        assert.equal(filter.$and[0].status, 'completed');
        assert.ok(Math.abs(Date.now() - filter.$and[1].$or[0].completedAt.$lt.getTime() - 86400000) < 2000);
        assert.ok(filter.$and[1].$or.some(clause => clause.completedAt === null));
    } finally {
        Project.find = original.findProject;
        Task.find = original.findTask;
        Task.countDocuments = original.count;
    }
});
