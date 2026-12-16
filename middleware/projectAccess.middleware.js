const Project = require('../models/Project.model');
const { getId, fail, validateId, canReadProject, canManageProject, redactFinance } = require('../services/accessPolicy');

const loadProject = async (req, projectId) => {
    const id = validateId(getId(projectId));
    const project = req.project && getId(req.project) === id ? req.project : await Project.findById(id);
    if (!project) fail(404, 'Project not found');
    if (!canReadProject(req.user, project)) fail(403, 'You do not have access to this project');
    req.project = project;
    return project;
};

const projectParam = async (req, res, next, projectId) => {
    try {
        await loadProject(req, projectId);
        next();
    } catch (error) {
        next(error);
    }
};

const projectBody = async (req, res, next) => {
    try {
        await loadProject(req, req.body.project);
        next();
    } catch (error) {
        next(error);
    }
};

const manageProject = (req, res, next) => {
    try {
        if (!canManageProject(req.user, req.project)) fail(403, 'Only the project owner, assigned project manager or an admin can make this change');
        if (req.project.isActive === false) fail(409, 'Restore this archived project before making changes');
        next();
    } catch (error) {
        next(error);
    }
};

const internalOnly = (req, res, next) => {
    if (!['admin', 'subadmin', 'developer'].includes(req.user.role)) {
        return res.status(403).json({ success: false, error: 'This resource is available to the project team only' });
    }
    next();
};

const resourceParam = (Model, options = {}) => async (req, res, next, resourceId) => {
    try {
        const record = await Model.findById(validateId(resourceId));
        if (!record) fail(404, 'Record not found');
        await loadProject(req, record.project);
        if (req.user.role === 'client' && !options.clientAllowed) fail(403, 'This resource is internal');
        const ownsRecord = options.ownerField && getId(record[options.ownerField]) === getId(req.user);
        const managesProject = canManageProject(req.user, req.project);
        if (req.user.role === 'developer' && options.ownerField && !ownsRecord) fail(403, 'You do not have access to this record');
        if (!['GET', 'HEAD'].includes(req.method)) {
            if (req.project.isActive === false) fail(409, 'This project is archived');
            const clientWrite = options.allowClientWrites && req.user.role === 'client';
            if (!managesProject && !(options.allowOwnerWrites && ownsRecord) && !clientWrite) fail(403, 'You cannot change this record');
        }
        if (options.check) options.check(req, record);
        req.resource = record;
        next();
    } catch (error) {
        next(error);
    }
};

const projectResponse = (req, res, next) => {
    const sendJson = res.json.bind(res);
    res.json = payload => sendJson(req.user.role === 'admin'
        ? payload
        : redactFinance(JSON.parse(JSON.stringify(payload)), req.user));
    next();
};

module.exports = { loadProject, projectParam, projectBody, manageProject, internalOnly, resourceParam, projectResponse };
