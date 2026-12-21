const path = require('path');
const Project = require('../models/Project.model');
const Lead = require('../models/Lead.model');
const ProjectAsset = require('../models/ProjectAsset.model');
const { canReadProject, getId, fail } = require('../services/accessPolicy');
const { canViewAsset } = require('../services/projectAssetPolicy');

module.exports = async (req, res, next) => {
    try {
        const relativePath = decodeURIComponent(req.path);
        const uploadRoot = path.resolve(__dirname, '../public/uploads');
        const absolutePath = path.resolve(uploadRoot, '.' + relativePath);
        if (!absolutePath.startsWith(uploadRoot + path.sep)) fail(404, 'File not found');
        const fileUrl = '/uploads' + relativePath.replace(/\\/g, '/');
        const project = await Project.findOne({ 'stages.assetRequests.fileUrl': fileUrl });
        if (project) {
            if (!canReadProject(req.user, project)) fail(403, 'You do not have access to this file');
            if (req.user.role === 'client' && !project.stages.some(stage =>
                (stage.assetRequests || []).some(asset => asset.fileUrl === fileUrl))) fail(403, 'This file is internal');
        } else if (path.basename(fileUrl).startsWith('asset-')) {
            fail(404, 'File not found');
        } else if (path.basename(fileUrl).startsWith('team-')) {
            const asset = await ProjectAsset.findOne({ fileUrl });
            if (!asset) fail(404, 'File not found');
            const owningProject = await Project.findById(asset.project);
            if (!owningProject || !canViewAsset(asset, req.user, owningProject)) fail(403, 'You do not have access to this file');
        } else {
            const lead = await Lead.findOne({ 'attachments.filePath': fileUrl });
            if (!lead) fail(404, 'File not found');
            if (req.user.role !== 'admin' && !(req.user.role === 'subadmin' && getId(lead.createdBy) === getId(req.user))) {
                fail(403, 'You do not have access to this file');
            }
        }
        res.set('Cache-Control', 'private, no-store');
        res.set('X-Content-Type-Options', 'nosniff');
        res.download(absolutePath, path.basename(absolutePath), error => {
            if (error && !res.headersSent) next(error);
        });
    } catch (error) {
        next(error);
    }
};
