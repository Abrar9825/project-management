const express = require('express');
const Project = require('../models/Project.model');
const Task = require('../models/Task.model');
const TimeLog = require('../models/TimeLog.model');
const { Activity } = require('../models/Activity.model');
const { protect, adminOnly } = require('../middleware/auth.middleware');
const { internalOnly } = require('../middleware/projectAccess.middleware');
const { projectScope, activityScope, validateId } = require('../services/accessPolicy');
const reportPeriod = require('../services/reportPeriod');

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
    const projects = await Project.find({ $and: [projectScope(user), ...(includeArchived ? [] : [{ isActive: { $ne: false } }])] })
        .select('name client mode progress currentStage dueDate isActive').sort({ updatedAt: -1 }).lean();
    const scope = { project: { $in: projects.map(project => project._id) } };
    return { projects, scope, tasks: { ...scope, isActive: { $ne: false }, ...(user.role === 'developer' ? { assignee: user._id } : {}) } };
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

router.get('/reports', handle(async (req, res) => {
    const { projects, scope, tasks } = await scopeFor(req.user, true);
    const historicalTasks = { ...scope, ...(req.user.role === 'developer' ? { assignee: req.user._id } : {}) };
    const period = reportPeriod(req.query.month, req.query.year);
    const range = { $gte: period.startDate, $lt: period.endDate };
    const [statusCounts, completed, created, hours] = await Promise.all([
        Task.aggregate([{ $match: tasks }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
        Task.aggregate([{ $match: { ...historicalTasks, status: 'completed', completedAt: range } }, { $group: { _id: '$project', count: { $sum: 1 } } }]),
        Task.aggregate([{ $match: { ...historicalTasks, createdAt: range } }, { $group: { _id: '$project', count: { $sum: 1 } } }]),
        TimeLog.aggregate([{ $match: { ...scope, date: range, ...(req.user.role === 'developer' ? { user: req.user._id } : {}) } }, { $group: { _id: '$project', seconds: { $sum: '$duration' } } }])
    ]);
    const byProject = entries => new Map(entries.map(entry => [String(entry._id), entry]));
    const completedMap = byProject(completed), createdMap = byProject(created), hoursMap = byProject(hours);
    res.json({ success: true, data: {
        period, snapshotAt: new Date(), statusCounts,
        basis: 'Tasks created and currently completed tasks with completion dates in the selected month, including archived tasks and projects; logged time uses work date. Developer reports include their assigned tasks and own time. Project progress and status are current, not reconstructed month-end snapshots.',
        projects: projects.map(project => ({ ...project, completed: completedMap.get(String(project._id))?.count || 0,
            created: createdMap.get(String(project._id))?.count || 0, loggedSeconds: hoursMap.get(String(project._id))?.seconds || 0 }))
    } });
}));

module.exports = router;
