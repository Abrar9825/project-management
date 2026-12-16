const mongoose = require('mongoose');
const TimeLog = require('../models/TimeLog.model');
const Task = require('../models/Task.model');
const Project = require('../models/Project.model');
const { loadProject } = require('../middleware/projectAccess.middleware');
const { projectScope, getId, validateId, fail } = require('../services/accessPolicy');

const handle = action => async (req, res, next) => {
    try { await action(req, res); } catch (error) { next(error); }
};

const scopedQuery = async (req, mine = false) => {
    const projects = await Project.distinct('_id', projectScope(req.user));
    const query = { project: { $in: projects } };
    if (req.query.project) query.project.$in = projects.filter(project => getId(project) === validateId(req.query.project));
    if (mine || req.user.role === 'developer') {
        query.user = req.user._id;
        if (req.query.user && req.query.user !== getId(req.user)) fail(403, 'You can only view your own time logs');
    } else if (req.query.user) query.user = validateId(req.query.user);
    if (req.query.startDate || req.query.endDate) {
        query.date = {};
        for (const [input, operator] of [['startDate', '$gte'], ['endDate', '$lte']]) {
            if (req.query[input]) {
                const date = new Date(req.query[input]);
                if (Number.isNaN(date.getTime())) fail(400, 'A valid date range is required');
                query.date[operator] = date;
            }
        }
    }
    return query;
};

const list = mine => handle(async (req, res) => {
    const query = await scopedQuery(req, mine);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const page = Math.max(1, Number(req.query.page) || 1);
    const [logs, total] = await Promise.all([
        TimeLog.find(query).populate('user', 'name').populate('task', 'title').populate('project', 'name')
            .sort({ date: -1 }).skip((page - 1) * limit).limit(limit),
        TimeLog.countDocuments(query)
    ]);
    res.json({ success: true, count: logs.length, total, page, pages: Math.ceil(total / limit), data: logs });
});

exports.getTimeLogs = list(false);
exports.getMyTimeLogs = list(true);

exports.createTimeLog = handle(async (req, res) => {
    const task = await Task.findById(validateId(req.body.task));
    if (!task || task.isActive === false) fail(404, 'Task not found');
    const project = await loadProject(req, task.project);
    if (project.isActive === false) fail(409, 'This project is archived');
    if (getId(task.assignee) !== getId(req.user)) fail(403, 'You can only log time against your assigned tasks');
    const duration = Number(req.body.duration);
    if (!Number.isInteger(duration) || duration < 1 || duration > 86400) fail(400, 'Duration must be 1–86400 seconds');
    const date = new Date(req.body.date || Date.now());
    if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 300000) fail(400, 'A valid work date is required');
    let startTime;
    let endTime;
    if (req.body.startTime || req.body.endTime) {
        startTime = new Date(req.body.startTime);
        endTime = new Date(req.body.endTime);
        if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime()) ||
            endTime <= startTime || endTime.getTime() > Date.now() + 300000 ||
            Math.abs((endTime - startTime) / 1000 - duration) > 1) fail(400, 'Time range must match the logged duration');
    }
    const session = await mongoose.startSession();
    let log;
    try {
        await session.withTransaction(async () => {
            if (startTime && await TimeLog.exists({ user: req.user._id, startTime: { $lt: endTime }, endTime: { $gt: startTime } }).session(session)) {
                fail(409, 'This time range overlaps an existing time log');
            }
            [log] = await TimeLog.create([{
                user: req.user._id, userName: req.user.name, task: task._id, taskName: task.title,
                project: project._id, projectName: project.name, duration, date, startTime, endTime, description: req.body.description
            }], { session });
            await Task.updateOne({ _id: task._id }, { $inc: { timeSpent: duration } }, { session });
        });
    } finally {
        await session.endSession();
    }
    res.status(201).json({ success: true, data: log });
});

exports.getMyTimeStats = handle(async (req, res) => {
    const query = await scopedQuery(req, true);
    const timezone = process.env.APP_TIMEZONE || 'Asia/Kolkata';
    const [stats] = await TimeLog.aggregate([
        { $match: query },
        { $facet: {
            today: [
                { $match: { $expr: { $gte: ['$date', { $dateTrunc: { date: '$$NOW', unit: 'day', timezone } }] } } },
                { $group: { _id: null, duration: { $sum: '$duration' } } }
            ],
            week: [
                { $match: { $expr: { $gte: ['$date', { $dateTrunc: { date: '$$NOW', unit: 'week', startOfWeek: 'monday', timezone } }] } } },
                { $group: { _id: null, duration: { $sum: '$duration' } } }
            ],
            projectStats: [{ $group: { _id: '$projectName', totalTime: { $sum: '$duration' } } }, { $sort: { totalTime: -1 } }],
            dailyStats: [
                { $match: { $expr: { $gte: ['$date', { $dateTrunc: { date: '$$NOW', unit: 'week', startOfWeek: 'monday', timezone } }] } } },
                { $group: { _id: { $dayOfWeek: { date: '$date', timezone } }, totalTime: { $sum: '$duration' } } }, { $sort: { _id: 1 } }
            ]
        } }
    ]);
    res.json({ success: true, data: { todayTime: stats?.today[0]?.duration || 0, weekTime: stats?.week[0]?.duration || 0,
        projectStats: stats?.projectStats || [], dailyStats: stats?.dailyStats || [] } });
});

exports.deleteTimeLog = handle(async (req, res) => {
    const log = req.resource;
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            const deleted = await TimeLog.findOneAndDelete({ _id: log._id }, { session });
            if (!deleted) fail(409, 'This time log has already been removed');
            await Task.updateOne({ _id: log.task }, [{ $set: { timeSpent: { $max: [0, { $subtract: [{ $ifNull: ['$timeSpent', 0] }, log.duration] }] } } }], { session, updatePipeline: true });
        });
    } finally {
        await session.endSession();
    }
    res.json({ success: true, data: {} });
});

exports.getProjectTimeStats = handle(async (req, res) => {
    const stats = await TimeLog.aggregate([
        { $match: { project: req.project._id } },
        { $facet: {
            total: [{ $group: { _id: null, totalTime: { $sum: '$duration' } } }],
            userStats: [{ $group: { _id: '$userName', totalTime: { $sum: '$duration' } } }, { $sort: { totalTime: -1 } }]
        } }
    ]);
    res.json({ success: true, data: { totalTime: stats[0]?.total[0]?.totalTime || 0, userStats: stats[0]?.userStats || [] } });
});
