const Task = require('../models/Task.model');
const Project = require('../models/Project.model');
const User = require('../models/User.model');
const mongoose = require('mongoose');
const { Activity } = require('../models/Activity.model');
const { sendTaskAssignedEmail } = require('../services/emailService');
const { getId, fail, validateId, projectScope, canReadProject, canManageProject, pick } = require('../services/accessPolicy');

const statuses = ['pending', 'in-progress', 'review', 'completed'];
const completedWindowMs = 24 * 60 * 60 * 1000;
const editableFields = ['title', 'description', 'role', 'assignee', 'deadline', 'priority', 'stageName', 'status', 'type'];

const handle = action => async (req, res, next) => {
    try {
        await action(req, res);
    } catch (error) {
        next(error);
    }
};

const scopedQuery = async (req, mine = false) => {
    let projectIds;
    let developerProjectIds = [];
    if (req.user.role === 'subadmin') {
        const filter = { ...projectScope(req.user), ...(req.query.project ? { _id: validateId(req.query.project) } : { isActive: { $ne: false } }) };
        const projects = await Project.find(filter).select('createdBy team.user team.role').lean();
        projectIds = projects.map(project => project._id);
        developerProjectIds = projects.filter(project => !canManageProject(req.user, project)).map(project => project._id);
    } else if (req.query.project) {
        const projectId = validateId(req.query.project);
        const allowed = await Project.exists({ _id: projectId, ...projectScope(req.user) });
        projectIds = allowed ? [new mongoose.Types.ObjectId(projectId)] : [];
    } else {
        projectIds = await Project.distinct('_id', { $and: [projectScope(req.user), { isActive: { $ne: false } }] });
    }
    const query = { project: { $in: projectIds }, isActive: { $ne: false } };
    if (req.user.role === 'subadmin' && developerProjectIds.length) {
        const managerProjectIds = projectIds.filter(id => !developerProjectIds.some(developerId => getId(developerId) === getId(id)));
        query.$or = [{ project: { $in: managerProjectIds } },
            { project: { $in: developerProjectIds }, assignee: req.user._id || req.user.id }];
    }
    if (mine || req.user.role === 'developer') {
        query.assignee = req.user._id || req.user.id;
        if (req.query.assignee && getId(req.query.assignee) !== getId(req.user)) fail(403, 'You can only view your own tasks');
    } else if (req.query.assignee) {
        query.assignee = validateId(req.query.assignee);
    }
    if (req.query.creator) query.createdBy = validateId(req.query.creator);
    if (req.query.status) {
        if (!statuses.includes(req.query.status)) fail(400, 'Select a valid task status');
        query.status = req.query.status;
    }
    const view = req.query.view || (req.query.excludeCompleted === 'true' ? 'active' : 'all');
    const cutoff = new Date(Date.now() - completedWindowMs);
    if (view === 'active') query.$and = [{ $or: [{ status: { $ne: 'completed' } },
        { status: 'completed', completedAt: { $gte: cutoff } }] }];
    else if (view === 'history') query.$and = [{ status: 'completed' }, { $or: [
        { completedAt: { $lt: cutoff } }, { completedAt: null }] }];
    else if (view !== 'all') fail(400, 'Select a valid task view');
    if (req.query.priority) {
        if (!['low', 'medium', 'high', 'critical'].includes(req.query.priority)) fail(400, 'Select a valid priority');
        query.priority = req.query.priority;
    }
    if (req.query.search) {
        const search = String(req.query.search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        query.title = { $regex: search, $options: 'i' };
    }
    if (req.query.from || req.query.to) {
        const from = new Date(req.query.from);
        const to = new Date(req.query.to);
        if (!req.query.from || !req.query.to || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from || to - from > 35 * 86400000) {
            fail(400, 'Select a valid calendar month');
        }
        query.deadline = { $gte: from, $lt: to };
    }
    return query;
};

const taskProject = async (req, task, session) => {
    const project = session ? await Project.findById(task.project).session(session) : req.project || await Project.findById(task.project);
    if (!project) fail(404, 'Project not found');
    if (!canReadProject(req.user, project)) fail(403, 'You do not have access to this project');
    if (project.isActive === false) fail(409, 'This project is archived');
    return project;
};

const resolveAssignee = async (project, assignee, role, session) => {
    if (!assignee) return { assignee: null, assigneeName: '' };
    const assigneeId = validateId(getId(assignee));
    const membership = (project.team || []).find(member => getId(member.user) === assigneeId && (member.role === role || member.role === 'QA Engineer' && role === 'QA'));
    if (!membership) fail(400, 'Assign this task to a project member with the selected role');
    const user = await User.findById(assigneeId).session(session || null);
    if (!user || !user.isActive) fail(400, 'The selected team member is not active');
    return { assignee: user._id, assigneeName: user.name };
};

const logTask = (req, task, action, session) => Activity.create([{
    project: task.project,
    user: req.user.id,
    userName: req.user.name,
    action: action + ' "' + task.title + '"',
    type: 'task'
}], session ? { session } : {});

const notifyAssignment = async (task, session) => {
    if (!task.assignee) return;
    const user = await User.findById(task.assignee).session(session || null);
    if (!user?.isActive) return;
    await sendTaskAssignedEmail(user.email, user.name, {
        ...task.toObject(),
        projectId: getId(task.project),
        taskId: getId(task)
    }, { session, eventKey: 'task-assignment:' + task._id + ':' + new Date(task.updatedAt).toISOString() + ':' + getId(task.assignee) });
};

const setStatus = (task, status, user, project) => {
    const transitions = {
        pending: ['in-progress'],
        'in-progress': ['pending', 'review', 'completed'],
        review: ['in-progress', 'completed'],
        completed: ['in-progress']
    };
    if (status === task.status) return;
    if (task.status === 'completed' && !canManageProject(user, project)) fail(403, 'Only the project manager can reopen completed tasks');
    if (!transitions[task.status]?.includes(status)) fail(409, 'This task cannot move from ' + task.status + ' to ' + status);
    if (status === 'completed' && !canManageProject(user, project)) fail(403, 'Submit this task for project-manager review');
    if (status === 'in-progress' && (!task.startedAt || task.status === 'completed')) task.startedAt = new Date();
    if (status === 'pending') task.startedAt = null;
    task.completedAt = status === 'completed' ? new Date() : null;
    task.status = status;
};

const list = async (req, res, mine, completed) => {
    const query = await scopedQuery({ ...req, query: { ...req.query,
        ...(completed === true ? { view: 'history' } : completed === false ? { view: 'active' } : {}) } }, mine);
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(req.query.calendar === 'true' ? 1000 : 100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const [tasks, total] = await Promise.all([
        Task.find(query).populate('project', 'name client').populate('assignee', 'name email phone').populate('createdBy', 'name')
            .sort(completed === true || req.query.view === 'history' ? { completedAt: -1, _id: -1 } : { deadline: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
        Task.countDocuments(query)
    ]);
    res.json({ success: true, count: tasks.length, total, page, pages: Math.ceil(total / limit), data: tasks });
};

exports.getTasks = handle((req, res) => list(req, res, false));
exports.getTaskPeople = handle(async (req, res) => {
    const query = await scopedQuery({ ...req, query: { ...(req.query.project ? { project: req.query.project } : {}) } });
    const [assignees, creators] = await Promise.all([Task.distinct('assignee', query), Task.distinct('createdBy', query)]);
    const people = await User.find({ _id: { $in: [...assignees, ...creators] } }).select('name').sort({ name: 1 }).lean();
    res.json({ success: true, data: people });
});
exports.getMyTasks = handle((req, res) => list(req, res, true, false));
exports.getMyCompletedTasks = handle((req, res) => list(req, res, true, true));

exports.getTask = handle(async (req, res) => {
    const task = await Task.findById(req.params.id).populate('project', 'name client').populate('assignee', 'name email').populate('createdBy', 'name');
    if (!task) fail(404, 'Task not found');
    const project = await taskProject(req, task);
    if (!canManageProject(req.user, project) && getId(task.assignee) !== getId(req.user)) fail(403, 'You can only view your own tasks in this project');
    res.json({ success: true, data: task });
});

exports.createTask = handle(async (req, res) => {
    const session = await mongoose.startSession();
    let task;
    try {
        await session.withTransaction(async () => {
            const project = await Project.findById(validateId(req.body.project)).session(session);
            if (!project) fail(404, 'Project not found');
            const selfAssigned = !canManageProject(req.user, project) && ['developer', 'subadmin'].includes(req.user.role) && canReadProject(req.user, project);
            if (!canManageProject(req.user, project) && !selfAssigned) fail(403, 'Only the project manager or a project developer can create tasks');
            if (project.isActive === false) fail(409, 'This project is archived');
            const changes = pick(req.body, editableFields.filter(field => field !== 'status'));
            changes.role = changes.role === 'QA' ? 'QA Engineer' : changes.role;
            if (selfAssigned) {
                if (changes.assignee && getId(changes.assignee) !== getId(req.user)) fail(403, 'Developers can only assign new tasks to themselves');
                changes.assignee = req.user._id;
            }
            const stage = project.stages.find(stage => stage.name === (changes.stageName || project.currentStage));
            if (!stage) fail(400, 'Select a stage from this project');
            const assignment = await resolveAssignee(project, changes.assignee, changes.role, session);
            await Project.updateOne({ _id: project._id }, { $inc: { __v: 1 } }, { session });
            [task] = await Task.create([{ ...changes, ...assignment, project: project._id, projectName: project.name,
                stageName: stage.name, createdBy: req.user._id }], { session });
            await logTask(req, task, 'created task', session);
            await notifyAssignment(task, session);
        });
    } finally {
        await session.endSession();
    }
    res.status(201).json({ success: true, data: task });
});

const mutateTask = async (req, action) => {
    const session = await mongoose.startSession();
    try {
        return await session.withTransaction(async () => {
            const task = await Task.findById(req.params.id).session(session);
            if (!task) fail(404, 'Task not found');
            const project = await taskProject(req, task, session);
            if (task.isActive === false) fail(409, 'This task is archived');
            if (!canManageProject(req.user, project) && getId(task.assignee) !== getId(req.user)) fail(403, 'You cannot change this task');
            await Project.updateOne({ _id: project._id }, { $inc: { __v: 1 } }, { session });
            await action(task, project, session);
            return task;
        });
    } finally {
        await session.endSession();
    }
};

exports.updateTask = handle(async (req, res) => {
    const task = await mutateTask(req, async (task, project, session) => {
        if (!canManageProject(req.user, project)) fail(403, 'Only the project manager or an admin can edit this task');
        if (Object.keys(req.body).some(field => !editableFields.includes(field))) fail(400, 'This task update contains unsupported fields');
        const changes = pick(req.body, editableFields);
        const oldAssignee = getId(task.assignee);
        const nextRole = changes.role === 'QA' ? 'QA Engineer' : changes.role || task.role;
        if (Object.prototype.hasOwnProperty.call(changes, 'assignee') || changes.role) {
            Object.assign(changes, await resolveAssignee(project, Object.prototype.hasOwnProperty.call(changes, 'assignee') ? changes.assignee : task.assignee, nextRole, session));
        }
        if (changes.stageName) {
            const stage = project.stages.find(stage => stage.name === changes.stageName);
            if (!stage) fail(400, 'Select a stage from this project');
        }
        if (changes.status) setStatus(task, changes.status, req.user, project);
        delete changes.status;
        Object.assign(task, changes, { role: nextRole });
        await task.save({ session });
        await logTask(req, task, 'updated task', session);
        if (getId(task.assignee) !== oldAssignee) await notifyAssignment(task, session);
    });
    res.json({ success: true, data: task });
});

exports.deleteTask = handle(async (req, res) => {
    await mutateTask(req, async (task, project, session) => {
        if (!canManageProject(req.user, project)) fail(403, 'Only the project manager or an admin can archive tasks');
        task.isActive = false;
        await task.save({ session });
        await logTask(req, task, 'archived task', session);
    });
    res.json({ success: true, data: {} });
});

const transition = action => handle(async (req, res) => {
    const task = await mutateTask(req, async (task, project, session) => {
        if (action === 'reopen' && !canManageProject(req.user, project)) fail(403, 'Only the project manager or an admin can reopen tasks');
        const status = action === 'start' ? 'in-progress' : action === 'reopen' ? 'in-progress' : canManageProject(req.user, project) ? 'completed' : 'review';
        setStatus(task, status, req.user, project);
        await task.save({ session });
        await logTask(req, task, 'moved task to ' + status, session);
    });
    res.json({ success: true, data: task });
});

exports.startTask = transition('start');
exports.completeTask = transition('complete');
exports.reopenTask = transition('reopen');

exports.updateTaskStatus = handle(async (req, res) => {
    if (Object.keys(req.body).some(field => field !== 'status')) fail(400, 'Only the task status can be changed here');
    if (!statuses.includes(req.body.status)) fail(400, 'Select a valid task status');
    const task = await mutateTask(req, async (task, project, session) => {
        setStatus(task, req.body.status, req.user, project);
        await task.save({ session });
        await logTask(req, task, 'moved task to ' + task.status, session);
    });
    res.json({ success: true, data: task });
});

exports.getTaskStats = handle(async (req, res) => {
    const query = await scopedQuery(req);
    const cutoff = new Date(Date.now() - completedWindowMs);
    const stats = await Task.aggregate([{ $match: query }, { $group: { _id: '$status', count: { $sum: 1 },
        recent: { $sum: { $cond: [{ $gte: ['$completedAt', cutoff] }, 1, 0] } } } }]);
    const totals = { pending: 0, 'in-progress': 0, review: 0, completed: 0, completedRecent: 0, completedHistory: 0, total: 0 };
    for (const entry of stats) {
        totals[entry._id] = entry.count;
        if (entry._id === 'completed') {
            totals.completedRecent = entry.recent;
            totals.completedHistory = entry.count - entry.recent;
        }
        totals.total += entry.count;
    }
    res.json({ success: true, data: totals });
});
