const fs = require('fs').promises;
const mongoose = require('mongoose');
const ProjectAsset = require('../models/ProjectAsset.model');
const { Activity } = require('../models/Activity.model');
const Project = require('../models/Project.model');
const { canManageProject, fail, getId, validateId } = require('../services/accessPolicy');
const { canViewAsset } = require('../services/projectAssetPolicy');

const handle = action => async (req, res, next) => {
    try { await action(req, res); } catch (error) { next(error); }
};

exports.listProjectAssets = handle(async (req, res) => {
    const visibility = req.user.role === 'client' ? ['client'] :
        canManageProject(req.user, req.project) ? ['managers', 'team', 'client'] : ['team', 'client'];
    const assets = await ProjectAsset.find({ project: req.project._id, visibility: { $in: visibility } })
        .sort({ createdAt: -1, _id: -1 }).limit(200).lean();
    res.json({ success: true, data: assets.filter(asset => canViewAsset(asset, req.user, req.project)) });
});

exports.uploadProjectAsset = async (req, res, next) => {
    let session;
    let committed = false;
    try {
        if (!req.file) fail(400, 'Select a file to upload');
        const title = String(req.body.title || req.file.originalname).trim();
        const note = String(req.body.note || '').trim();
        if (!title || title.length > 120 || note.length > 500) fail(400, 'Enter a title up to 120 characters and a note up to 500 characters');
        const manager = canManageProject(req.user, req.project);
        const visibility = manager ? String(req.body.visibility || 'team') : 'team';
        if (!['managers', 'team', 'client'].includes(visibility)) fail(400, 'Select who can see this file');
        if (visibility === 'client' && !req.project.clientAccess?.enabled) fail(409, 'Enable client access before sharing a file with the client');
        session = await mongoose.startSession();
        let asset;
        await session.withTransaction(async () => {
            [asset] = await ProjectAsset.create([{
                project: req.project._id, title, note, fileName: req.file.originalname,
                fileUrl: '/uploads/' + req.file.filename, mimeType: req.file.mimetype, size: req.file.size,
                visibility, uploadedBy: req.user._id, uploadedByName: req.user.name
            }], { session });
            await Activity.create([{ project: req.project._id, user: req.user._id, userName: req.user.name,
                action: 'uploaded project file "' + title + '"', type: 'stage' }], { session });
        });
        committed = true;
        res.status(201).json({ success: true, data: asset });
    } catch (error) {
        if (req.file && !committed) await fs.unlink(req.file.path).catch(() => {});
        next(error);
    } finally {
        if (session) await session.endSession();
    }
};

exports.deleteProjectAsset = handle(async (req, res) => {
    const id = validateId(req.params.assetId);
    const asset = await ProjectAsset.findOne({ _id: id, project: req.project._id });
    if (!asset) fail(404, 'File not found');
    if (!canManageProject(req.user, req.project) && getId(asset.uploadedBy) !== getId(req.user)) fail(403, 'You cannot remove this file');
    if (req.project.isActive === false) fail(409, 'This project is archived');
    await asset.deleteOne();
    await fs.unlink(require('path').join(__dirname, '../public/uploads', require('path').basename(asset.fileUrl))).catch(() => {});
    res.json({ success: true, data: {} });
});

exports.listClientUpdates = handle(async (req, res) => {
    const project = await Project.findById(req.project._id).select('clientUpdates').lean();
    res.json({ success: true, data: (project?.clientUpdates || []).slice(-30).reverse() });
});

exports.publishClientUpdate = handle(async (req, res) => {
    const message = String(req.body.message || '').trim();
    if (!message || message.length > 1000) fail(400, 'Write an update between 1 and 1000 characters');
    const session = await mongoose.startSession();
    let update;
    try {
        await session.withTransaction(async () => {
            const project = await Project.findById(req.project._id).session(session);
            if (!project || !canManageProject(req.user, project)) fail(403, 'Only a project manager can publish client updates');
            if (project.isActive === false) fail(409, 'This project is archived');
            project.clientUpdates.push({ message, author: req.user._id, authorName: req.user.name });
            if (project.clientUpdates.length > 100) project.clientUpdates.splice(0, project.clientUpdates.length - 100);
            update = project.clientUpdates[project.clientUpdates.length - 1];
            await project.save({ session });
            await Activity.create([{ project: project._id, user: req.user._id, userName: req.user.name,
                action: 'published a client update', type: 'general' }], { session });
        });
    } finally {
        await session.endSession();
    }
    res.status(201).json({ success: true, data: update });
});
