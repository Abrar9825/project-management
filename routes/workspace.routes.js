const express = require('express');
const Project = require('../models/Project.model');
const Task = require('../models/Task.model');
const TimeLog = require('../models/TimeLog.model');
const { Activity } = require('../models/Activity.model');
const { protect, adminOnly } = require('../middleware/auth.middleware');
const { internalOnly } = require('../middleware/projectAccess.middleware');
const { projectScope, activityScope, validateId, canManageProject } = require('../services/accessPolicy');

const router = express.Router();
router.use(protect, internalOnly);
router.get('/legacy-archive', adminOnly, async (req, res, next) => {
    try {
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const collection = require('mongoose').connection.db.collection('legacyarchives');
        const [data, total] = await Promise.all([collection.find({}).sort({ archivedAt: -1, _id: -1 }).skip((page - 1) * 50).limit(50).toArray(), collection.countDocuments({})]);
        res.json({ success: true, data, total, page, pages: Math.ceil(total / 50) });
    } catch (error) { next(error); }
});

const handle = action => async (req, res, next) => {
    try { await action(req, res); } catch (error) { next(error); }
};

const scopeFor = async (user, includeArchived = false) => {
    const records = await Project.find({ $and: [projectScope(user), ...(includeArchived ? [] : [{ isActive: { $ne: false } }])] })
        .select('name client mode progress currentStage dueDate isActive createdBy team.user team.role').sort({ updatedAt: -1 }).lean();
    const projects = records.map(({ team, createdBy, ...summary }) => summary);
    const scope = { project: { $in: projects.map(project => project._id) } };
    const tasks = { ...scope, isActive: { $ne: false }, ...(user.role === 'developer' ? { assignee: user._id } : {}) };
    if (user.role === 'subadmin') {
        const managedIds = records.filter(project => canManageProject(user, project)).map(project => project._id);
        const developerIds = records.filter(project => !canManageProject(user, project)).map(project => project._id);
        tasks.$or = [{ project: { $in: managedIds } }, { project: { $in: developerIds }, assignee: user._id || user.id }];
    }
    return { projects, scope, tasks };
};

router.get('/dashboard', handle(async (req, res) => {
    const { projects, scope, tasks } = await scopeFor(req.user);
    const activityQuery = { ...scope, ...(req.user.role === 'developer' ? { user: req.user._id } : {}), ...activityScope(req.user) };
    const [statusCounts, latestTasks, activities, logged] = await Promise.all([
        Task.aggregate([{ $match: tasks }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
        Task.find(tasks).populate('createdBy', 'name').populate('project', 'name').sort({ createdAt: -1, _id: -1 }).limit(10),
        Activity.find(activityQuery).populate('project', 'name').sort({ createdAt: -1, _id: -1 }).limit(10),
        TimeLog.aggregate([{ $match: { ...scope, ...(req.user.role === 'developer' ? { user: req.user._id } : {}) } }, { $group: { _id: null, seconds: { $sum: '$duration' } } }])
    ]);
    const statuses = Object.fromEntries(statusCounts.map(entry => [entry._id, entry.count]));
    res.json({ success: true, data: { projects, statuses, latestTasks, activities, loggedSeconds: logged[0]?.seconds || 0 } });
}));

router.get('/history', handle(async (req, res) => {
    const { scope } = await scopeFor(req.user, true);
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const query = { ...scope, ...(req.user.role === 'developer' ? { user: req.user._id } : {}), ...activityScope(req.user) };
    if (req.query.project) query.project = { $in: scope.project.$in.filter(project => String(project) === validateId(req.query.project)) };
    if (req.query.user) {
        const userId = validateId(req.query.user);
        if (req.user.role === 'developer' && userId !== String(req.user._id)) return res.status(403).json({ success: false, error: 'You can only view your own history' });
        query.user = userId;
        query.$nor = [{ action: /\[AUTO SCHEDULER\]/ }];
    }
    if (req.query.search) query.$and = [{ action: { $regex: String(req.query.search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }];
    const [data, total] = await Promise.all([
        Activity.find(query).populate('project', 'name').sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 50).limit(50),
        Activity.countDocuments(query)
    ]);
    res.json({ success: true, data, total, page, pages: Math.ceil(total / 50) });
}));

module.exports = router;
