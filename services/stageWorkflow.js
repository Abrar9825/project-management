const mongoose = require('mongoose');
const Project = require('../models/Project.model');
const Task = require('../models/Task.model');
const { Activity } = require('../models/Activity.model');
const { fail, canManageProject, serializeProject } = require('./accessPolicy');
const { sendStageCompletionEmail } = require('./emailService');
const AutomationEngine = require('./automationEngine');

const ensureReady = async (project, stage, session) => {
    if ((stage.items || []).some(item => !item.done)) fail(409, 'Complete the stage checklist before requesting approval');
    if ((stage.assetRequests || []).some(asset => !['received', 'approved'].includes(asset.status))) fail(409, 'Receive the requested assets before requesting approval');
    if (await Task.exists({ project: project._id, stageName: stage.name, isActive: { $ne: false }, status: { $ne: 'completed' } }).session(session)) {
        fail(409, 'Complete and review the tasks in this stage first');
    }
};

const handler = step => async (req, res, next) => {
    let session;
    let project;
    let stage;
    let changed = false;
    try {
        session = await mongoose.startSession();
        await session.withTransaction(async () => {
            changed = false;
            project = await Project.findById(req.params.id).session(session);
            if (!project || !canManageProject(req.user, project)) fail(403, 'Only the project manager or an admin can review this stage');
            if (project.isActive === false) fail(409, 'This project is archived');
            stage = project.stages.id(req.params.stageId);
            if (!stage) fail(404, 'Stage not found');
            if (stage.approved) {
                if (step === 'approve') return;
                fail(409, 'This stage is already approved');
            }
            const decision = req.body.status;
            const comment = String(req.body.comment || '').trim();
            if (step !== 'submit' && !['approved', 'rejected'].includes(decision)) fail(400, 'Choose an approval decision');
            if (decision === 'rejected' && !comment) fail(400, 'Explain what needs to change before rejecting the stage');
            if (comment.length > 2000) fail(400, 'Review comments cannot exceed 2000 characters');
            if (step === 'submit') {
                await ensureReady(project, stage, session);
                stage.approvalWorkflow = { submittedBy: req.user._id, submittedByName: req.user.name, submittedAt: new Date(),
                    subadminReview: { status: 'pending' }, adminApproval: { status: 'pending' } };
                stage.status = 'in-progress';
                stage.currentHolder = 'review';
            } else {
                if (!stage.approvalWorkflow?.submittedAt) fail(409, 'Submit this stage for review first');
                if (decision === 'approved') await ensureReady(project, stage, session);
                if (step === 'review') {
                    stage.approvalWorkflow.subadminReview = { status: decision, reviewedBy: req.user._id,
                        reviewedByName: req.user.name, reviewedAt: new Date(), comment };
                    stage.approvalWorkflow.adminApproval = { status: 'pending' };
                    stage.currentHolder = decision === 'approved' ? 'review' : 'agency';
                } else {
                    if (req.user.role !== 'admin') fail(403, 'Only an admin can give final approval');
                    if (stage.approvalWorkflow.subadminReview?.status !== 'approved') fail(409, 'Project-manager review must be approved first');
                    stage.approvalWorkflow.adminApproval = { status: decision, approvedBy: req.user._id,
                        approvedByName: req.user.name, approvedAt: new Date(), comment };
                    if (decision === 'approved') {
                        stage.approved = true;
                        stage.status = 'completed';
                        stage.currentHolder = 'completed';
                        const nextStage = project.stages.find(candidate => candidate.order === stage.order + 1);
                        if (nextStage && nextStage.status === 'pending') nextStage.status = 'in-progress';
                        project.currentStage = nextStage?.name || stage.name;
                        if (stage.clientVisible && project.clientAccess?.enabled && project.clientAccess.clientEmail) {
                            await sendStageCompletionEmail(project.clientAccess.clientEmail, project.clientAccess.clientName || project.client,
                                { name: stage.name, summary: stage.summary }, { id: project._id, name: project.name },
                                { session, eventKey: 'stage-approved:' + project._id + ':' + stage._id });
                        }
                    } else {
                        stage.currentHolder = 'agency';
                    }
                }
            }
            stage.holderSince = new Date();
            await project.save({ session });
            await Activity.create([{ project: project._id, user: req.user._id, userName: req.user.name,
                action: step === 'submit' ? 'submitted ' + stage.name + ' for approval' :
                    (step === 'approve' ? 'final ' : '') + decision + ' ' + stage.name + (comment ? ': ' + comment : ''), type: 'stage' }], { session });
            changed = true;
        });
        if (changed && step === 'approve' && stage.approved) await AutomationEngine.onStageApproved(project, stage, req.user);
        res.json({ success: true, data: serializeProject(project, req.user) });
    } catch (error) {
        next(error);
    } finally {
        if (session) await session.endSession();
    }
};

module.exports = { submit: handler('submit'), review: handler('review'), approve: handler('approve') };
