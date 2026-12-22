const Project = require('../models/Project.model');
const { Activity, Remark } = require('../models/Activity.model');
const { ClientPayment } = require('../models/Payment.model');
const AutomationEngine = require('../services/automationEngine');
const { sendNotificationEmail, sendStageCompletionEmail, sendAssetRequestEmail } = require('../services/emailService');
const { projectScope, activityScope, serializeProject, pick, fail, getId, canManageProject, canViewQuote } = require('../services/accessPolicy');
const { normalizeTeam } = require('../services/teamService');
const Task = require('../models/Task.model');
const User = require('../models/User.model');
const { isOverdue } = require('../services/businessDate');

// Default stages template
const defaultStages = require('../services/projectDefaults');

// @desc    Get all projects
// @route   GET /api/projects
// @access  Private/Admin/SubAdmin
exports.getProjects = async (req, res) => {
    try {
        let query = { $and: [projectScope(req.user), req.query.archived === 'true' ? { isActive: false } : { isActive: { $ne: false } }] };

        // Filter by status
        if (req.query.status) {
            query.status = req.query.status;
        }

        // Filter by priority
        if (req.query.priority) {
            query.priority = req.query.priority;
        }

        // Search by name or client
        if (req.query.search) {
            query.$text = { $search: req.query.search };
        }

        const paginate = req.query.page !== undefined || req.query.limit !== undefined;
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(200, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));

        const baseQuery = Project.find(query)
            .select('name client type priority startDate dueDate mode status progress currentStage isActive createdBy team clientAccess totalAmount')
            .populate('createdBy', 'name')
            .sort({ createdAt: -1 });
        if (paginate) baseQuery.skip((page - 1) * limit).limit(limit);

        const [projects, total] = await Promise.all([
            baseQuery.lean(),
            Project.countDocuments(query)
        ]);

        res.status(200).json({
            success: true,
            count: projects.length,
            total,
            page: paginate ? page : 1,
            pages: paginate ? Math.max(1, Math.ceil(total / limit)) : 1,
            limit: paginate ? limit : total,
            data: projects.map(project => serializeProject(project, req.user))
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Get single project
// @route   GET /api/projects/:id
// @access  Private
exports.getProject = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id)
            .populate('team.user', 'name email')
            .populate('stages.assigned', 'name email')
            .populate('createdBy', 'name');

        if (!project) {
            return res.status(404).json({
                success: false,
                error: 'Project not found'
            });
        }

        res.status(200).json({
            success: true,
            data: serializeProject(project, req.user)
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Create project
exports.getClientOptions = async (req, res, next) => {
    try {
        const clients = await User.find({ role: 'client', isActive: true }).select('name email phone').sort({ name: 1 }).lean();
        res.json({ success: true, data: clients });
    } catch (error) { next(error); }
};

// @desc    Create project
// @route   POST /api/projects
// @access  Private/Admin
exports.createProject = async (req, res, next) => {
    let session;
    try {
        let clientName = String(req.body.clientName || '').trim();
        let email = String(req.body.clientEmail || '').trim().toLowerCase();
        let clientPhone = String(req.body.clientPhone || '').trim();
        const selectedClientId = req.body.clientId ? require('../services/accessPolicy').validateId(req.body.clientId) : null;
        if (!selectedClientId && (!clientName || clientName.length > 50)) fail(400, 'Enter the client contact name (up to 50 characters)');
        if (!selectedClientId && !/^[^\s@<>\r\n,;]+@[^\s@<>\r\n,;]+\.[^\s@<>\r\n,;]+$/.test(email)) fail(400, 'Enter a valid client email');
        if (clientPhone.length > 50) fail(400, 'Client phone must be 50 characters or fewer');
        const financialKeys = ['advancePercent', 'milestones', 'advanceDueDate', 'milestoneDueDate', 'paymentTerms', 'paymentMedium', 'milestonesData'];
        if (req.user.role !== 'admin' && financialKeys.some(key => Object.prototype.hasOwnProperty.call(req.body, key))) {
            fail(403, 'Only an admin can manage payment schedules');
        }
        const data = pick(req.body, ['name', 'client', 'type', 'priority', 'startDate', 'dueDate', 'description', 'scopeOfWork',
            'deliverables', 'totalAmount', ...(req.user.role === 'admin' ? financialKeys : [])]);
        require('../services/paymentSchedule').minorUnits(data.totalAmount || 0);
        data.startDate ||= new Date();
        if (data.dueDate && new Date(data.dueDate) < new Date(data.startDate)) fail(400, 'The due date must be on or after the start date');
        const requestedTeam = Array.isArray(req.body.team) ? [...req.body.team] : [];
        if (req.user.role === 'subadmin' && !requestedTeam.some(member => member.role === 'Project Manager' && getId(member.user) === getId(req.user))) {
            requestedTeam.push({ user: req.user._id, role: 'Project Manager' });
        }
        const safeTeam = await normalizeTeam(requestedTeam, req.user);
        session = await require('mongoose').startSession();
        let project;
        let notification;
        await session.withTransaction(async () => {
            let clientUser = selectedClientId
                ? await User.findOne({ _id: selectedClientId, role: 'client', isActive: true }).session(session)
                : await User.findOne({ email }).session(session);
            if (selectedClientId && !clientUser) fail(400, 'Select an active client account');
            if (selectedClientId) { clientName = clientUser.name; email = clientUser.email; clientPhone = clientUser.phone || ''; }
            let invitationToken;
            let invitationExpires;
            if (clientUser && (clientUser.role !== 'client' || !clientUser.isActive)) {
                fail(409, 'This email belongs to another or inactive account. Ask an admin to resolve it first.');
            }
            if (!clientUser) {
                const { randomBytes, createHash } = require('crypto');
                invitationToken = randomBytes(32).toString('hex');
                invitationExpires = new Date(Date.now() + 48 * 3600000);
                [clientUser] = await User.create([{
                    name: clientName, email, phone: clientPhone, role: 'client',
                    password: randomBytes(18).toString('base64url'), createdBy: req.user._id,
                    mustChangePassword: true, temporaryPasswordExpires: invitationExpires,
                    passwordResetToken: createHash('sha256').update(invitationToken).digest('hex'),
                    passwordResetExpires: invitationExpires
                }], { session });
            }
            [project] = await Project.create([{ ...data, team: safeTeam, stages: defaultStages, createdBy: req.user._id,
                clientAccess: { enabled: true, users: [clientUser._id], clientName, clientEmail: email, clientPhone }
            }], { session });
            if (req.user.role === 'admin' && Number(project.totalAmount) > 0) {
                const rows = require('../services/paymentSchedule').buildSchedule(project, req.user._id);
                await ClientPayment.create(rows, { session, ordered: true });
                await require('../models/FinancialEvent.model').create([{ project: project._id, actor: req.user._id,
                    kind: 'schedule-created', after: rows, reason: 'Initial project payment schedule' }], { session });
            }
            await Activity.create([{ project: project._id, user: req.user._id, userName: req.user.name,
                action: 'created the project', type: 'general' }], { session });
            const portalUrl = require('../config/publicUrl').projectUrl(project._id, true);
            if (invitationToken) {
                const setupUrl = new URL('/reset-password', require('../config/publicUrl').publicOrigin());
                setupUrl.searchParams.set('token', invitationToken);
                setupUrl.searchParams.set('next', '/client-portal?id=' + project._id);
                notification = await sendNotificationEmail(email, clientName, {
                    title: 'Your Kinnovance client portal is ready',
                    message: 'Your client account has been created. Set your own password with this private, single-use link within 48 hours. Then sign in to follow project progress, send requests and view updates.',
                    details: { Project: project.name, 'Client portal': portalUrl },
                    link: setupUrl.href, linkText: 'Set password and open portal',
                    expiresAt: invitationExpires, session,
                    eventKey: 'client-invite:' + clientUser._id + ':' + project._id
                });
            } else {
                notification = await sendNotificationEmail(email, clientUser.name, {
                    title: 'A project is ready in your client portal',
                    message: 'Your existing client account now has access to this project. Sign in to follow progress and connect with the team.',
                    details: { Project: project.name }, link: portalUrl, linkText: 'Open client portal',
                    session, eventKey: 'client-project:' + clientUser._id + ':' + project._id
                });
            }
        });
        res.status(201).json({ success: true, data: serializeProject(project, req.user), notification });
    } catch (error) {
        next(error);
    } finally {
        if (session) await session.endSession();
    }
};

// @desc    Update project
// @route   PUT /api/projects/:id
// @access  Private/Admin
exports.updateProject = async (req, res, next) => {
    let session;
    try {
        let project = await Project.findById(req.params.id);

        if (!project) {
            return res.status(404).json({
                success: false,
                error: 'Project not found'
            });
        }

        const operationalFields = ['name', 'client', 'type', 'priority', 'dueDate', 'startDate', 'description', 'scopeOfWork', 'deliverables', 'communicationChannels', 'team', 'clientId', 'clientName', 'clientEmail', 'clientPhone'];
        const adminFields = [...operationalFields, 'mode', 'isActive', 'clientAccess', 'totalAmount', 'advancePercent', 'milestones', 'advanceDueDate', 'milestoneDueDate', 'paymentTerms', 'paymentMedium', 'latePaymentPolicy', 'milestonesData'];
        const allowedFields = req.user.role === 'admin' ? adminFields : [...operationalFields, ...(canViewQuote(req.user, project) ? ['totalAmount'] : [])];
        const unsupported = Object.keys(req.body).filter(key => !allowedFields.includes(key));
        if (unsupported.length) return res.status(403).json({ success: false, error: 'You cannot update these project fields: ' + unsupported.join(', ') });
        const changes = pick(req.body, allowedFields);
        const clientId = changes.clientId ? require('../services/accessPolicy').validateId(changes.clientId) : null;
        const editClient = ['clientId', 'clientName', 'clientEmail', 'clientPhone'].some(field => changes[field] !== undefined);
        const contactName = String(changes.clientName || '').trim();
        const contactEmail = String(changes.clientEmail || '').trim().toLowerCase();
        const contactPhone = String(changes.clientPhone || '').trim();
        for (const field of ['clientId', 'clientName', 'clientEmail', 'clientPhone']) delete changes[field];
        if (editClient && !clientId && (!contactName || contactName.length > 50 || !/^[^\s@<>\r\n,;]+@[^\s@<>\r\n,;]+\.[^\s@<>\r\n,;]+$/.test(contactEmail))) {
            return res.status(400).json({ success: false, error: 'Enter a valid client name and email' });
        }
        if (contactPhone.length > 50) return res.status(400).json({ success: false, error: 'Client phone must be 50 characters or fewer' });
        if (changes.team) {
            changes.team = await normalizeTeam(changes.team, req.user, project);
            const removed = project.team.filter(member => !changes.team.some(nextMember =>
                getId(nextMember.user) === getId(member.user) && nextMember.role === member.role));
            if (removed.length && await Task.exists({ project: project._id, isActive: { $ne: false }, status: { $ne: 'completed' },
                $or: removed.map(member => ({ assignee: member.user, role: member.role === 'QA Engineer' ? { $in: ['QA', 'QA Engineer'] } : member.role })) })) {
                return res.status(409).json({ success: false, error: 'Reassign open tasks before removing these project memberships' });
            }
            if (req.user.role !== 'admin' && getId(project.createdBy) !== getId(req.user) &&
                !changes.team.some(member => getId(member.user) === getId(req.user) && member.role === 'Project Manager')) {
                return res.status(403).json({ success: false, error: 'Only an admin can remove your project manager assignment' });
            }
        }
        if (changes.clientAccess) {
            const access = pick(changes.clientAccess, ['enabled', 'users', 'clientName', 'clientEmail', 'allowedStages']);
            const clients = await User.find({ _id: { $in: access.users || [] }, role: 'client', isActive: true }).select('_id email');
            if (clients.length !== new Set((access.users || []).map(getId)).size || (access.enabled && !clients.length)) {
                return res.status(400).json({ success: false, error: 'Bind at least one active client account before enabling client access' });
            }
            if (access.clientEmail && !clients.some(client => client.email.toLowerCase() === access.clientEmail.toLowerCase())) {
                return res.status(400).json({ success: false, error: 'Client email must match a bound client account' });
            }
            changes.clientAccess = access;
        }
        if (changes.dueDate && new Date(changes.dueDate) < new Date(changes.startDate || project.startDate)) {
            return res.status(400).json({ success: false, error: 'The due date must be on or after the start date' });
        }
        const { minorUnits, buildSchedule } = require('../services/paymentSchedule');
        if (changes.totalAmount !== undefined) minorUnits(changes.totalAmount);
        session = await require('mongoose').startSession();
        await session.withTransaction(async () => {
            const current = await Project.findById(req.params.id).session(session);
            const before = current.toObject();
            if (changes.team) {
                const removed = current.team.filter(member => !changes.team.some(nextMember =>
                    getId(nextMember.user) === getId(member.user) && nextMember.role === member.role));
                if (removed.length && await Task.exists({ project: current._id, isActive: { $ne: false }, status: { $ne: 'completed' },
                    $or: removed.map(member => ({ assignee: member.user, role: member.role === 'QA Engineer' ? { $in: ['QA', 'QA Engineer'] } : member.role })) }).session(session)) {
                    fail(409, 'Reassign open tasks before removing these project memberships');
                }
            }
            const quoteChanged = changes.totalAmount !== undefined && minorUnits(changes.totalAmount) !== minorUnits(current.totalAmount || 0);
            const scheduleFields = ['advancePercent', 'milestones', 'advanceDueDate', 'milestoneDueDate', 'milestonesData'];
            const scheduleChanged = scheduleFields.some(field => changes[field] !== undefined &&
                JSON.stringify(changes[field]) !== JSON.stringify(current[field]));
            if ((quoteChanged || scheduleChanged) &&
                await ClientPayment.exists({ project: current._id }).session(session)) {
                fail(409, 'The agreed financial schedule is locked once a ledger exists. Preserve existing financial history.');
            }
            if (editClient) {
                let contact = clientId
                    ? await User.findOne({ _id: clientId, role: 'client', isActive: true }).session(session)
                    : await User.findOne({ email: contactEmail }).session(session);
                if (clientId && !contact) fail(400, 'Select an active client account');
                if (contact && (contact.role !== 'client' || !contact.isActive)) fail(409, 'This email belongs to another or inactive account');
                let invitationToken;
                let invitationExpires;
                if (!contact) {
                    const { randomBytes, createHash } = require('crypto');
                    invitationToken = randomBytes(32).toString('hex');
                    invitationExpires = new Date(Date.now() + 48 * 3600000);
                    [contact] = await User.create([{ name: contactName, email: contactEmail, phone: contactPhone,
                        role: 'client', password: randomBytes(18).toString('base64url'), createdBy: req.user._id,
                        mustChangePassword: true, temporaryPasswordExpires: invitationExpires,
                        passwordResetToken: createHash('sha256').update(invitationToken).digest('hex'),
                        passwordResetExpires: invitationExpires }], { session });
                }
                const nextEmail = contact.email;
                const nextName = clientId ? contact.name : contactName;
                const nextPhone = clientId ? contact.phone || '' : contactPhone;
                const wasBound = (current.clientAccess?.users || []).some(user => getId(user) === getId(contact));
                changes.clientAccess = { ...(current.clientAccess?.toObject?.() || {}), enabled: true, users: [contact._id],
                    clientName: nextName, clientEmail: nextEmail, clientPhone: nextPhone };
                if (!wasBound || invitationToken) {
                    const portalUrl = require('../config/publicUrl').projectUrl(current._id, true);
                    const setupUrl = new URL('/reset-password', require('../config/publicUrl').publicOrigin());
                    if (invitationToken) {
                        setupUrl.searchParams.set('token', invitationToken);
                        setupUrl.searchParams.set('next', '/client-portal?id=' + current._id);
                    }
                    await sendNotificationEmail(nextEmail, nextName, {
                        title: invitationToken ? 'Your Kinnovance client portal is ready' : 'A project is ready in your client portal',
                        message: invitationToken ? 'Set your password with this private, single-use link within 48 hours.' : 'Sign in to follow project progress and connect with the team.',
                        details: { Project: changes.name || current.name, 'Client portal': portalUrl },
                        link: invitationToken ? setupUrl.href : portalUrl,
                        linkText: invitationToken ? 'Set password and open portal' : 'Open client portal',
                        expiresAt: invitationExpires, session,
                        eventKey: 'client-project:' + contact._id + ':' + current._id
                    });
                }
            }
            Object.assign(current, changes);
            if (Number(current.totalAmount) > 0 && (quoteChanged || scheduleChanged)) {
                buildSchedule(current, req.user._id);
            }
            await current.save({ session });
            if (quoteChanged) await require('../models/FinancialEvent.model').create([{
                project: current._id, actor: req.user._id, kind: 'quote-changed',
                before: { totalAmount: before.totalAmount }, after: { totalAmount: current.totalAmount }, reason: 'Project quote updated'
            }], { session });
            await Activity.create([{ project: current._id, user: req.user._id, userName: req.user.name,
                action: 'updated project details', type: 'general' }], { session });
            project = current;
        });

        res.status(200).json({
            success: true,
            data: project
        });
    } catch (err) {
        next(err);
    } finally {
        if (session) await session.endSession();
    }
};

// @desc    Delete project
// @route   DELETE /api/projects/:id
// @access  Private/Admin
const setProjectArchived = archived => async (req, res, next) => {
    const session = await require('mongoose').startSession();
    try {
        await session.withTransaction(async () => {
            const project = await Project.findById(req.params.id).session(session);
            if (!project) fail(404, 'Project not found');
            if (project.isActive === !archived) return;
            project.isActive = !archived;
            await project.save({ session });
            await Activity.create([{ project: project._id, user: req.user.id, userName: req.user.name,
                action: archived ? 'archived the project; records and financial history are preserved' : 'restored the project', type: 'general' }], { session });
        });
        res.json({ success: true, data: { archived } });
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
};

exports.deleteProject = setProjectArchived(true);
exports.restoreProject = setProjectArchived(false);
// @desc    Update project stage
// @route   PUT /api/projects/:id/stages/:stageId
// @access  Private/Admin/SubAdmin
exports.updateStage = async (req, res, next) => {
    try {
        const project = req.project;
        const stage = project.stages.id(req.params.stageId);
        if (!stage) fail(404, 'Stage not found');
        if (stage.approved) fail(409, 'Approved stages cannot be edited');
        const allowedFields = ['status', 'health', 'repoUrl', 'liveUrl', 'linkedBackend', 'hostingProvider', 'domainUrl', 'sslStatus',
            'summary', 'assigned', 'assignedMembers', 'deadline', 'figmaUrl', 'requirementDocUrl', 'clientLiveUrl'];
        if (Object.keys(req.body).some(field => !allowedFields.includes(field))) fail(400, 'Unsupported stage fields');
        const changes = pick(req.body, allowedFields);
        if (changes.status && !['pending', 'in-progress', 'blocked', 'waiting-client'].includes(changes.status)) {
            fail(400, 'Complete this stage through the review and approval workflow');
        }
        const { safeUrl } = require('../config/publicUrl');
        for (const field of ['repoUrl', 'liveUrl', 'domainUrl', 'figmaUrl', 'requirementDocUrl', 'clientLiveUrl']) {
            if (changes[field] && !safeUrl(changes[field])) fail(400, 'Stage links must use HTTP or HTTPS');
        }
        if (changes.assigned) {
            const member = project.team.find(member => getId(member.user) === getId(changes.assigned));
            if (!member) fail(400, 'Assign this stage to a project member');
            changes.assignedName = member.name;
        }
        if (changes.assignedMembers) {
            if (!Array.isArray(changes.assignedMembers)) fail(400, 'Select project team members');
            changes.assignedMembers = changes.assignedMembers.map(assignment => {
                const member = project.team.find(member => getId(member.user) === getId(assignment.user) && member.role === assignment.role);
                if (!member) fail(400, 'Stage assignees must belong to this project and discipline');
                return { user: member.user, name: member.name, role: member.role };
            });
        }
        Object.assign(stage, changes);
        if (changes.status === 'in-progress') project.currentStage = stage.name;
        if (stage.approvalWorkflow?.submittedAt) stage.approvalWorkflow = {};
        await project.save();
        await Activity.create({ project: project._id, user: req.user.id, userName: req.user.name,
            action: 'updated ' + stage.name + ' stage', type: 'stage' });
        res.json({ success: true, data: serializeProject(project, req.user) });
    } catch (error) {
        next(error);
    }
};

// @desc    Update stage checklist item
// @route   PUT /api/projects/:id/stages/:stageId/items/:itemId
// @access  Private/Admin/SubAdmin
exports.updateStageItem = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);

        if (!project) {
            return res.status(404).json({
                success: false,
                error: 'Project not found'
            });
        }

        // Find stage by ID (handle both string and ObjectId formats)
        const stage = project.stages.find(s => s._id.toString() === req.params.stageId || s.id === req.params.stageId);

        if (!stage || !stage.items) {
            return res.status(404).json({
                success: false,
                error: 'Stage or items not found'
            });
        }

        const item = stage.items.id(req.params.itemId);

        if (!item) {
            return res.status(404).json({
                success: false,
                error: 'Item not found'
            });
        }

        if (stage.approved) return res.status(409).json({ success: false, error: 'Approved stages cannot be edited' });
        if (typeof req.body.done !== 'boolean') return res.status(400).json({ success: false, error: 'Checklist state must be true or false' });
        item.done = req.body.done;
        if (stage.approvalWorkflow?.submittedAt) stage.approvalWorkflow = {};
        await project.save();

        res.status(200).json({
            success: true,
            data: project
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Add project activity
// @route   POST /api/projects/:id/activities
// @access  Private
exports.addActivity = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);

        if (!project) {
            return res.status(404).json({
                success: false,
                error: 'Project not found'
            });
        }

        const activity = await Activity.create({
            project: project._id,
            user: req.user.id,
            userName: req.user.name,
            action: req.body.action,
            icon: req.body.icon || '📌',
            type: req.body.type || 'general'
        });

        res.status(201).json({
            success: true,
            data: activity
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Get project activities
// @route   GET /api/projects/:id/activities
// @access  Private
exports.getActivities = async (req, res) => {
    try {
        const activities = await Activity.find({ project: req.params.id, ...activityScope(req.user) })
            .populate('user', 'name')
            .sort({ createdAt: -1 })
            .limit(50);

        res.status(200).json({
            success: true,
            count: activities.length,
            data: activities
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Add project remark
// @route   POST /api/projects/:id/remarks
// @access  Private
exports.addRemark = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);

        if (!project) {
            return res.status(404).json({
                success: false,
                error: 'Project not found'
            });
        }

        const remark = await Remark.create({
            project: project._id,
            user: req.user.id,
            userName: req.user.name,
            text: req.body.text
        });

        res.status(201).json({
            success: true,
            data: remark
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Get project remarks
// @route   GET /api/projects/:id/remarks
// @access  Private
exports.getRemarks = async (req, res) => {
    try {
        const remarks = await Remark.find({ project: req.params.id })
            .populate('user', 'name')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: remarks.length,
            data: remarks
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Get project stats
// @route   GET /api/projects/stats
// @access  Private/Admin
exports.getProjectStats = async (req, res) => {
    try {
        const stats = await Project.aggregate([
            {
                $group: {
                    _id: '$status',
                    count: { $sum: 1 }
                }
            }
        ]);

        const formattedStats = {
            total: 0,
            success: 0,  // On Track
            warning: 0,  // At Risk
            danger: 0,   // Blocked
            info: 0      // In Progress
        };

        stats.forEach(stat => {
            formattedStats[stat._id] = stat.count;
            formattedStats.total += stat.count;
        });

        res.status(200).json({
            success: true,
            data: formattedStats
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// ==================== BLOCKER ENGINE ====================
// @desc    Compute blockers for all stages of a project
// @route   GET /api/projects/:id/blockers
// @access  Private
exports.computeBlockers = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        const payments = await ClientPayment.find({ project: project._id });
        const pendingPayments = payments.filter(p => p.status === 'pending');

        const stageBlockers = [];

        for (const stage of project.stages) {
            const blockers = [];

            // Check payment pending
            if (stage.linkedPaymentMilestone) {
                const linkedPayment = payments.find(p => p.label === stage.linkedPaymentMilestone);
                if (linkedPayment && linkedPayment.status === 'pending') {
                    blockers.push({ type: 'payment-pending', label: `Payment "${stage.linkedPaymentMilestone}" is pending`, severity: 'blocked' });
                }
            }

            // Check client approval
            if (stage.type === 'checklist' && !stage.approved && stage.status !== 'pending') {
                const approvalItem = (stage.items || []).find(i => i.text && i.text.toLowerCase().includes('approval') && !i.done);
                if (approvalItem) {
                    blockers.push({ type: 'client-approval', label: 'Client approval is missing', severity: 'waiting' });
                }
            }

            // Check asset requests
            if (stage.assetRequests && stage.assetRequests.length > 0) {
                const pendingAssets = stage.assetRequests.filter(a => a.status === 'pending');
                if (pendingAssets.length > 0) {
                    blockers.push({ type: 'assets-missing', label: `${pendingAssets.length} requested asset(s) not received`, severity: 'waiting' });
                }
            }

            // Check repo URL for dev stages
            if (stage.type === 'development' && stage.status === 'in-progress' && !stage.repoUrl) {
                blockers.push({ type: 'repo-empty', label: 'Repository URL is empty', severity: 'info' });
            }

            // Update stage blockerReasons
            stage.blockerReasons = blockers;

            // Auto-update status based on blockers
            if (blockers.some(b => b.severity === 'blocked') && stage.status !== 'completed') {
                stage.status = 'blocked';
            } else if (blockers.some(b => b.severity === 'waiting') && stage.status !== 'completed') {
                stage.status = 'waiting-client';
            }

            stageBlockers.push({
                stageId: stage._id,
                stageName: stage.name,
                status: stage.status,
                blockers
            });
        }


        res.status(200).json({ success: true, data: stageBlockers });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// ==================== APPROVAL WORKFLOW ====================
// @desc    Submit stage for approval
// @route   PUT /api/projects/:id/stages/:stageId/submit-approval
// @access  Private/SubAdmin+
exports.submitStageForApproval = require('../services/stageWorkflow').submit;

// @desc    SubAdmin review stage
// @route   PUT /api/projects/:id/stages/:stageId/subadmin-review
// @access  Private/SubAdmin+
exports.subadminReviewStage = require('../services/stageWorkflow').review;

// @desc    Admin final approval
// @route   PUT /api/projects/:id/stages/:stageId/admin-approve
// @access  Private/Admin
exports.adminApproveStage = require('../services/stageWorkflow').approve;

// ==================== MAINTENANCE MODE ====================
// @desc    Enter maintenance mode
// @route   PUT /api/projects/:id/maintenance
// @access  Private/Admin
exports.enterMaintenanceMode = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        // Check if Delivery stage is approved
        const deliveryStage = project.stages.find(s => s.name === 'Delivery');
        if (!deliveryStage || !deliveryStage.approved) {
            return res.status(400).json({ success: false, error: 'Delivery stage must be approved before entering maintenance mode' });
        }

        project.mode = 'maintenance';
        project.maintenanceStartedAt = new Date();
        project.maintenanceNotes = req.body.notes || '';
        project.currentStage = 'Maintenance';

        // Add maintenance stage if not exists
        const hasMaintenanceStage = project.stages.find(s => s.name === 'Maintenance');
        if (!hasMaintenanceStage) {
            project.stages.push({
                name: 'Maintenance',
                status: 'in-progress',
                type: 'maintenance',
                icon: '🔧',
                order: 8,
                gradient: 'stage-gradient-8'
            });
        }

        await project.save();

        await Activity.create({
            project: project._id,
            user: req.user.id,
            userName: req.user.name,
            action: 'Project entered Maintenance Mode',
            icon: '🔧',
            type: 'stage'
        });

        res.status(200).json({ success: true, data: project });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// ==================== PROJECT HEALTH ====================
// @desc    Calculate project health
// @route   GET /api/projects/:id/health
// @access  Private
exports.getProjectHealth = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        const payments = await ClientPayment.find({ project: project._id });
        const totalPayments = payments.filter(payment => payment.status !== 'cancelled').reduce((sum, payment) => sum + payment.amount, 0);
        const receivedPayments = payments.filter(p => p.status === 'received').reduce((sum, p) => sum + p.amount, 0);
        const pendingPayments = payments.filter(p => p.status === 'pending');

        // Check for overdue payments
        const overduePayments = pendingPayments.filter(payment => isOverdue(payment.dueDate));

        // Payment health
        let paymentHealth = 'healthy';
        if (overduePayments.length > 0) paymentHealth = 'danger';
        else if (receivedPayments < totalPayments * 0.5) paymentHealth = 'warning';

        // Client pending items
        let clientPending = 0;
        project.stages.forEach(stage => {
            if (stage.assetRequests) {
                clientPending += stage.assetRequests.filter(a => a.status === 'pending').length;
            }
            if (stage.type === 'checklist' && stage.items) {
                clientPending += stage.items.filter(i => !i.done && i.text && i.text.toLowerCase().includes('client')).length;
            }
        });

        // Developer assignment
        const assignedCount = project.team ? project.team.length : 0;
        let developerAssignment = 'none';
        if (assignedCount >= 3) developerAssignment = 'full';
        else if (assignedCount >= 1) developerAssignment = 'partial';

        // QA Status
        const qaStage = project.stages.find(s => s.name === 'QA Testing');
        let qaStatus = 'not-started';
        if (qaStage) {
            if (qaStage.status === 'completed') qaStatus = 'passed';
            else if (qaStage.status === 'in-progress') qaStatus = 'in-progress';
            else if (qaStage.health === 'danger') qaStatus = 'failed';
        }

        // Deadline risk
        let deadlineRisk = 'on-track';
        if (project.dueDate) {
            const daysLeft = Math.ceil((new Date(project.dueDate) - new Date()) / (1000 * 60 * 60 * 24));
            if (daysLeft < 0) deadlineRisk = 'overdue';
            else if (daysLeft < 14 && project.progress < 70) deadlineRisk = 'at-risk';
        }

        // Overall score
        let score = 50;
        if (paymentHealth === 'healthy') score += 15; else if (paymentHealth === 'danger') score -= 15;
        if (clientPending === 0) score += 10; else score -= clientPending * 3;
        if (developerAssignment === 'full') score += 10;
        if (qaStatus === 'passed') score += 10;
        if (deadlineRisk === 'on-track') score += 10; else if (deadlineRisk === 'overdue') score -= 20;
        score = Math.max(0, Math.min(100, score));

        const health = {
            payment: paymentHealth,
            clientPending,
            developerAssignment,
            qaStatus,
            deadlineRisk,
            overallScore: score,
            // Extra details for display
            paymentDetails: { total: totalPayments, received: receivedPayments, overdue: overduePayments.length },
            overduePaymentsExist: overduePayments.length > 0
        };

        res.status(200).json({ success: true, data: health });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// ==================== ASSET REQUESTS ====================
// @desc    Add asset request to a stage
// @route   POST /api/projects/:id/stages/:stageId/asset-requests
// @access  Private/Admin/SubAdmin
exports.addAssetRequest = async (req, res, next) => {
    let session;
    let project;
    try {
        if (!String(req.body.label || '').trim()) fail(400, 'An asset request needs a label');
        session = await require('mongoose').startSession();
        await session.withTransaction(async () => {
            project = await Project.findById(req.params.id).session(session);
            if (!project || !canManageProject(req.user, project)) fail(403, 'Only the project manager can request assets');
            if (project.isActive === false) fail(409, 'This project is archived');
            const stage = project.stages.id(req.params.stageId);
            if (!stage) fail(404, 'Stage not found');
            if (stage.approved) fail(409, 'Approved stage assets cannot be changed');
            stage.assetRequests.push({ label: String(req.body.label).trim(), type: req.body.type || 'other',
                status: 'pending', note: req.body.note || '', requestedAt: new Date() });
            const asset = stage.assetRequests[stage.assetRequests.length - 1];
            await project.save({ session });
            await Activity.create([{ project: project._id, user: req.user._id, userName: req.user.name,
                action: 'requested "' + asset.label + '" for ' + stage.name, type: 'stage' }], { session });
            if (project.clientAccess?.enabled && project.clientAccess.clientEmail) {
                await sendAssetRequestEmail(project.clientAccess.clientEmail, project.clientAccess.clientName || project.client,
                    { label: asset.label, type: asset.type, note: asset.note }, { name: stage.name }, { id: project._id, name: project.name },
                    { session, eventKey: 'asset-request:' + project._id + ':' + asset._id });
            }
        });
        res.status(201).json({ success: true, data: serializeProject(project, req.user) });
    } catch (error) {
        next(error);
    } finally {
        if (session) await session.endSession();
    }
};

// @desc    Update asset request status
// @route   PUT /api/projects/:id/stages/:stageId/asset-requests/:assetId
// @access  Private/Admin/SubAdmin
const assetProject = async (req, session) => {
    const project = await Project.findById(req.params.id).session(session);
    if (!project) fail(404, 'Project not found');
    if (!require('../services/accessPolicy').canReadProject(req.user, project)) fail(403, 'You do not have access to this project');
    if (project.isActive === false) fail(409, 'This project is archived');
    const stage = project.stages.id(req.params.stageId);
    if (!stage) fail(404, 'Stage not found');
    if (stage.approved) fail(409, 'Approved stage assets cannot be changed');
    const manager = canManageProject(req.user, project);
    if (!manager && req.user.role !== 'client') fail(403, 'Only the project manager or invited client can submit this asset');
    return { project, stage, manager };
};

const removeAssetFile = async filePath => {
    const path = require('path');
    const root = path.resolve(__dirname, '../public/uploads');
    const resolved = path.resolve(filePath);
    if (path.dirname(resolved) !== root || !/^asset-[a-f0-9-]+\.[a-z0-9]+$/i.test(path.basename(resolved))) return;
    try { await require('fs').promises.unlink(resolved); } catch (error) {
        if (error.code !== 'ENOENT') console.error('An unused asset file could not be removed');
    }
};

exports.updateAssetRequest = async (req, res, next) => {
    const session = await require('mongoose').startSession();
    let committed = false;
    let updated;
    try {
        await session.withTransaction(async () => {
            const { project, stage, manager } = await assetProject(req, session);
            const asset = stage.assetRequests.id(req.params.assetId);
            if (!asset) fail(404, 'Asset request not found');
            const allowedFields = manager ? ['label', 'type', 'note', 'status'] : ['note', 'status'];
            if (Object.keys(req.body).some(field => !allowedFields.includes(field))) fail(400, 'Unsupported asset fields');
            const previousStatus = asset.status;
            if (!manager && req.body.status && req.body.status !== 'received') fail(403, 'Only the project manager can review assets');
            if (req.body.status !== undefined && !['pending', 'received', 'approved', 'rejected'].includes(req.body.status)) fail(400, 'Select a valid asset status');
            if (req.body.label !== undefined && !String(req.body.label).trim()) fail(400, 'An asset request needs a label');
            Object.assign(asset, pick(req.body, allowedFields));
            if (req.file) {
                asset.fileName = req.file.originalname;
                asset.fileUrl = '/uploads/' + req.file.filename;
                asset.status = 'received';
            }
            asset.receivedAt = ['received', 'approved'].includes(asset.status) ? (asset.receivedAt || new Date()) : undefined;
            if (manager && ['received', 'approved'].includes(req.body.status)) {
                const matchingItem = asset.label && stage.items.find(item => item.text && item.text.toLowerCase().includes(asset.label.toLowerCase()));
                if (matchingItem) matchingItem.done = true;
            }
            if (stage.approvalWorkflow?.submittedAt) {
                stage.approvalWorkflow = {};
                stage.currentHolder = 'agency';
            }
            await project.save({ session });
            await Activity.create([{ project: project._id, user: req.user._id, userName: req.user.name,
                action: 'updated asset "' + asset.label + '" to ' + asset.status, type: 'stage' }], { session });

            // Email notifications for asset upload (to team) and review updates (to client)
            const { sendNotificationEmail } = require('../services/emailService');
            const { projectUrl } = require('../config/publicUrl');
            const stamp = new Date().toISOString();
            if (!manager && (req.file || asset.status === 'received')) {
                const recipientIds = [...new Set([
                    project.createdBy,
                    ...(project.team || []).filter(m => m.role === 'Project Manager').map(m => m.user)
                ].filter(Boolean).map(String))];
                const managers = await User.find({ _id: { $in: recipientIds }, isActive: true }).select('name email').session(session);
                for (const recipient of managers) {
                    if (!recipient.email) continue;
                    await sendNotificationEmail(recipient.email, recipient.name, {
                        title: `Client uploaded asset: ${asset.label}`,
                        message: `${req.user.name} uploaded a file for "${asset.label}" in ${stage.name}. It is now under review.`,
                        details: { Project: project.name, Stage: stage.name, Asset: asset.label, File: asset.fileName || 'Uploaded', Status: 'Under review' },
                        link: projectUrl(project._id, false) + '&tab=assets',
                        linkText: 'Review asset',
                        session,
                        eventKey: `asset-uploaded:${project._id}:${asset._id}:${recipient._id}:${stamp}`
                    });
                }
            } else if (manager && project.clientAccess?.enabled && project.clientAccess.clientEmail && (asset.status !== previousStatus || req.body.note)) {
                const statusCopy = {
                    received: { title: `Asset under review: ${asset.label}`, msg: 'We received your asset and our team is currently reviewing it.', label: 'Under review' },
                    approved: { title: `Asset approved (Done): ${asset.label}`, msg: 'Your submitted asset has been reviewed and approved. Thank you!', label: 'Done' },
                    rejected: { title: `Re-upload needed: ${asset.label}`, msg: 'Please review the note below and upload an updated version of this asset.', label: 'Re-upload needed' }
                }[asset.status];
                if (statusCopy) {
                    await sendNotificationEmail(project.clientAccess.clientEmail, project.clientAccess.clientName || project.client, {
                        title: statusCopy.title,
                        message: statusCopy.msg,
                        details: { Project: project.name, Stage: stage.name, Asset: asset.label, Status: statusCopy.label, Note: asset.note || undefined },
                        link: projectUrl(project._id, true) + '&tab=assets',
                        linkText: 'View assets',
                        session,
                        eventKey: `asset-status:${project._id}:${asset._id}:${asset.status}:${stamp}`
                    });
                }
            }
            updated = asset.toObject();
        });
        committed = true;
        res.json({ success: true, data: updated });
    } catch (error) {
        if (req.file && !committed) await removeAssetFile(req.file.path);
        next(error);
    } finally {
        await session.endSession();
    }
};

exports.deleteAssetRequest = async (req, res, next) => {
    const session = await require('mongoose').startSession();
    let removed;
    try {
        await session.withTransaction(async () => {
            const { project, stage, manager } = await assetProject(req, session);
            if (!manager) fail(403, 'Only the project manager can remove an asset request');
            const asset = stage.assetRequests.id(req.params.assetId);
            if (!asset) fail(404, 'Asset request not found');
            removed = asset.toObject();
            stage.assetRequests.pull(asset._id);
            if (stage.approvalWorkflow?.submittedAt) {
                stage.approvalWorkflow = {};
                stage.currentHolder = 'agency';
            }
            await project.save({ session });
            await Activity.create([{ project: project._id, user: req.user._id, userName: req.user.name,
                action: 'removed asset request "' + removed.label + '" from ' + stage.name, type: 'stage' }], { session });
        });
        if (removed.fileUrl?.startsWith('/uploads/')) {
            await removeAssetFile(require('path').join(__dirname, '../public/uploads', require('path').basename(removed.fileUrl)));
        }
        res.json({ success: true, data: {} });
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
};

// ==================== STAGE PDF DATA ====================
// @desc    Get stage data for PDF generation
// @route   GET /api/projects/:id/stages/:stageId/pdf-data
// @access  Private
exports.getStagePdfData = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id).populate('team.user', 'name email designation');
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        const stage = project.stages.find(s => s._id.toString() === req.params.stageId || s.id === req.params.stageId);
        if (!stage) return res.status(404).json({ success: false, error: 'Stage not found' });

        const pdfType = req.query.type || 'technical'; // technical, client, handover

        const stageTeam = project.team.filter(m => {
            if (stage.assignedMembers && stage.assignedMembers.length > 0) {
                return stage.assignedMembers.some(am => String(am.user) === String(m.user._id || m.user));
            }
            return true;
        });

        let pdfData = {
            projectName: project.name,
            clientName: project.client,
            stageName: stage.name,
            stageStatus: stage.status,
            stageIcon: stage.icon,
            generatedAt: new Date().toISOString(),
            type: pdfType
        };

        if (pdfType === 'technical') {
            pdfData = {
                ...pdfData,
                team: stageTeam.map(m => ({ name: m.name, role: m.role })),
                deadline: stage.deadline,
                repoUrl: stage.repoUrl || 'N/A',
                liveUrl: stage.liveUrl || 'N/A',
                health: stage.health || 'pending',
                checklist: (stage.items || []).map(i => ({ text: i.text, done: i.done })),
                completionRate: stage.items && stage.items.length > 0 
                    ? Math.round(stage.items.filter(i => i.done).length / stage.items.length * 100) 
                    : 0,
                blockers: stage.blockerReasons || [],
                remarks: stage.summary || 'No remarks'
            };
        } else if (pdfType === 'client') {
            pdfData = {
                ...pdfData,
                progress: project.progress,
                deliverables: (stage.items || []).map(i => i.text),
                completedItems: (stage.items || []).filter(i => i.done).map(i => i.text),
                pendingFromClient: (stage.assetRequests || []).filter(a => a.status === 'pending').map(a => a.label)
            };
        } else if (pdfType === 'handover') {
            const hostingStage = project.stages.find(s => s.name === 'Hosting & Deployment');
            pdfData = {
                ...pdfData,
                hostingProvider: hostingStage ? hostingStage.hostingProvider : 'N/A',
                domain: hostingStage ? hostingStage.domainUrl : 'N/A',
                sslStatus: hostingStage ? hostingStage.sslStatus : 'N/A',
                repoLinks: project.stages.filter(s => s.repoUrl).map(s => ({ stage: s.name, url: s.repoUrl })),
                deploymentNotes: stage.summary || ''
            };
        }

        res.status(200).json({ success: true, data: pdfData });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// ==================== SAVE DESCRIPTION SUMMARY ====================
// @desc    Save AI-generated description summary to project (one-time)
// @route   PUT /api/projects/:id/save-summary
// @access  Private
exports.saveDescriptionSummary = async (req, res) => {
    try {
        const { summary } = req.body;
        if (!summary) return res.status(400).json({ success: false, error: 'Summary is required' });

        const project = await Project.findByIdAndUpdate(
            req.params.id,
            { descriptionSummary: summary },
            { returnDocument: 'after' }
        );
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        res.status(200).json({ success: true, data: { descriptionSummary: project.descriptionSummary } });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// ==================== CLIENT SIDE VIEW ====================
// @desc    Get project data for client panel (limited)
// @route   GET /api/projects/:id/client-view
// @access  Private
exports.getClientView = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        const payments = await ClientPayment.find({ project: project._id });
        const totalPayments = payments.filter(payment => payment.status !== 'cancelled').reduce((sum, payment) => sum + payment.amount, 0);
        const receivedPayments = payments.filter(p => p.status === 'received').reduce((sum, p) => sum + p.amount, 0);

        // Filter stages to only client-visible ones (show all if none explicitly set)
        let filteredStages = project.stages.filter(s => s.clientVisible);
        const visibleStages = filteredStages
            .map(s => ({
                name: s.name,
                status: s.status,
                summary: s.summary || '',
                icon: s.icon,
                order: s.order,
                approved: s.approved,
                deadline: s.deadline,
                type: s.type || 'checklist',
                repoUrl: s.repoUrl || '',
                liveUrl: s.liveUrl || '',
                health: s.health || 'pending',
                hostingProvider: s.hostingProvider || '',
                domainUrl: s.domainUrl || '',
                sslStatus: s.sslStatus || 'pending',
                figmaUrl: s.figmaUrl || '',
                requirementDocUrl: s.requirementDocUrl || '',
                clientLiveUrl: s.clientLiveUrl || '',
                currentHolder: s.currentHolder || 'agency',
                waitingReason: s.waitingReason || '',
                waitingSince: s.waitingSince || null,
                completionRate: s.items && s.items.length > 0 
                    ? Math.round(s.items.filter(i => i.done).length / s.items.length * 100) 
                    : s.status === 'completed' ? 100 : 0,
                totalItems: s.items ? s.items.length : 0,
                doneItems: s.items ? s.items.filter(i => i.done).length : 0
            }));

        // Client deliverables tracker (always include requests addressed to the client across all stages/statuses)
        const pendingFromClient = [];
        const completedByClient = [];
        const assetRequests = [];
        project.stages.forEach(stage => {
            (stage.assetRequests || []).forEach(asset => {
                assetRequests.push({
                    stageName: stage.name,
                    stageId: stage._id,
                    assetId: asset._id,
                    label: asset.label,
                    type: asset.type,
                    status: asset.status,
                    note: asset.note || '',
                    fileName: asset.fileName || '',
                    fileUrl: asset.fileUrl || '',
                    requestedAt: asset.requestedAt,
                    receivedAt: asset.receivedAt
                });
                if (asset.status === 'pending' || asset.status === 'rejected') pendingFromClient.push({ stageName: stage.name, stageId: stage._id, assetId: asset._id, label: asset.label, type: asset.type, note: asset.note || '', status: asset.status });
                else if (['received', 'approved'].includes(asset.status)) completedByClient.push({ stageName: stage.name, label: asset.label, status: asset.status, receivedAt: asset.receivedAt, fileName: asset.fileName || '', fileUrl: asset.fileUrl || '' });
            });
        });

        // Work blocker reasons
        const blockerReasons = [];
        filteredStages.forEach(stage => {
            (stage.blockerReasons || []).forEach(b => {
                blockerReasons.push({ stageName: stage.name, ...b });
            });
        });

        // Overdue payment check
        const overduePayments = payments.filter(payment => payment.status === 'pending' && isOverdue(payment.dueDate));

        const clientView = {
            projectName: project.name,
            client: project.client,
            progress: project.progress,
            mode: project.mode,
            currentStage: project.currentStage,
            dueDate: project.dueDate,
            phases: visibleStages,
            payments: {
                total: totalPayments,
                received: receivedPayments,
                pending: totalPayments - receivedPayments,
                isOverdue: overduePayments.length > 0,
                overdueCount: overduePayments.length,
                details: payments.map(p => ({ label: p.label, amount: p.amount, status: p.status, date: p.date }))
            },
            assetRequests,
            pendingFromClient,
            completedByClient,
            blockerReasons,
            isPaused: project.mode === 'paused'
        };

        res.status(200).json({ success: true, data: clientView });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// ==================== STAGE VISIBILITY TOGGLE ====================
// @desc    Toggle stage client visibility
// @route   PUT /api/projects/:id/stages/:stageId/visibility
// @access  Private/Admin
exports.toggleStageVisibility = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });
        if (project.isActive === false) return res.status(409).json({ success: false, error: 'Restore this archived project before changing visibility' });
        if (req.body.clientVisible !== undefined && typeof req.body.clientVisible !== 'boolean') return res.status(400).json({ success: false, error: 'Client visibility must be true or false' });

        const stage = project.stages.find(s => s._id.toString() === req.params.stageId || s.id === req.params.stageId);
        if (!stage) return res.status(404).json({ success: false, error: 'Stage not found' });

        stage.clientVisible = req.body.clientVisible !== undefined ? req.body.clientVisible : !stage.clientVisible;
        await project.save();

        res.status(200).json({ success: true, data: project });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Link payment milestone to stage
// @route   PUT /api/projects/:id/stages/:stageId/link-payment
// @access  Private/Admin
exports.linkPaymentToStage = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });
        if (project.isActive === false) return res.status(409).json({ success: false, error: 'Restore this archived project before changing payment links' });

        const stage = project.stages.find(s => s._id.toString() === req.params.stageId || s.id === req.params.stageId);
        if (!stage) return res.status(404).json({ success: false, error: 'Stage not found' });

        stage.linkedPaymentMilestone = req.body.linkedPaymentMilestone || '';
        await project.save();

        await Activity.create({
            project: project._id,
            user: req.user.id,
            userName: req.user.name,
            action: `linked ${stage.name} stage to "${req.body.linkedPaymentMilestone}" payment`,
            icon: '🔗',
            type: 'stage'
        });

        res.status(200).json({ success: true, data: project });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// ==================== CLIENT OVERVIEW / WORK TRACKER ====================
// @desc    Get comprehensive client overview with work holder tracking
// @route   GET /api/projects/:id/client-overview
// @access  Private
exports.getClientOverview = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id)
            .populate('team.user', 'name email');
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        const visibleStages = req.user.role === 'client' ? project.stages.filter(stage => stage.clientVisible) : project.stages;
        const payments = await ClientPayment.find({ project: project._id });
        const totalPayments = payments.filter(payment => payment.status !== 'cancelled').reduce((sum, payment) => sum + payment.amount, 0);
        const receivedPayments = payments.filter(p => p.status === 'received').reduce((sum, p) => sum + p.amount, 0);
        const pendingPayments = payments.filter(p => p.status === 'pending');

        const now = new Date();

        // Build stage-by-stage overview with holder info
        const stageOverview = visibleStages.map(stage => {
            // Determine current holder based on stage state
            let holder = stage.currentHolder || 'agency';
            let holderReason = '';
            let holderSince = stage.holderSince || stage.updatedAt || project.createdAt;
            let waitingHours = Math.round((now - new Date(holderSince)) / (1000 * 60 * 60));
            let waitingDays = Math.round(waitingHours / 24);

            // Auto-detect holder from status and blockers
            if (stage.currentHolder === 'completed' || (stage.status === 'completed' && stage.currentHolder === 'completed')) {
                holder = 'completed';
                holderReason = 'Stage completed';
                waitingHours = 0;
                waitingDays = 0;
            } else if (stage.status === 'completed') {
                holder = 'completed';
                holderReason = 'Stage completed';
                waitingHours = 0;
                waitingDays = 0;
            } else if (stage.status === 'pending') {
                holder = 'agency';
                holderReason = 'Not started yet';
            } else if (stage.status === 'waiting-client') {
                holder = 'client';
                const pendingAssets = (stage.assetRequests || []).filter(a => a.status === 'pending');
                const needsApproval = stage.type === 'checklist' && !stage.approved &&
                    (stage.items || []).some(i => i.text && i.text.toLowerCase().includes('approval') && !i.done);
                const linkedPayment = stage.linkedPaymentMilestone ?
                    payments.find(p => p.label === stage.linkedPaymentMilestone && p.status === 'pending') : null;

                if (linkedPayment) holderReason = `Payment pending: ${stage.linkedPaymentMilestone}`;
                else if (pendingAssets.length > 0) holderReason = `${pendingAssets.length} asset(s) needed from client`;
                else if (needsApproval) holderReason = 'Waiting for client approval';
                else holderReason = 'Client action required';
            } else if (stage.status === 'blocked') {
                const linkedPayment = stage.linkedPaymentMilestone ?
                    payments.find(p => p.label === stage.linkedPaymentMilestone && p.status === 'pending') : null;
                if (linkedPayment) {
                    holder = 'client';
                    holderReason = `Blocked: Payment "${stage.linkedPaymentMilestone}" pending`;
                } else {
                    holder = 'agency';
                    holderReason = 'Blocked — internal issue';
                }
            } else if (stage.status === 'in-progress') {
                if (stage.approvalWorkflow && stage.approvalWorkflow.submittedAt) {
                    const subReview = stage.approvalWorkflow.subadminReview;
                    const adminReview = stage.approvalWorkflow.adminApproval;
                    if (subReview && subReview.status === 'approved' && (!adminReview || adminReview.status === 'pending')) {
                        holder = 'review';
                        holderReason = 'Awaiting admin final approval';
                    } else if (!subReview || subReview.status === 'pending') {
                        holder = 'review';
                        holderReason = 'Under sub-admin review';
                    } else {
                        holder = 'agency';
                        holderReason = 'Development in progress';
                    }
                } else {
                    holder = 'agency';
                    holderReason = 'Work in progress by team';
                }
            }

            if (stage.name === 'QA Testing' && stage.status === 'in-progress') {
                holder = 'testing';
                holderReason = 'QA testing in progress';
            }

            return {
                stageId: stage._id,
                name: stage.name,
                icon: stage.icon,
                order: stage.order,
                status: stage.status,
                type: stage.type,
                approved: stage.approved,
                currentHolder: holder,
                holderReason: holderReason,
                holderSince: holderSince,
                waitingHours: waitingHours,
                waitingDays: waitingDays,
                completedByDevAt: stage.completedByDevAt || null,
                sentForReviewAt: stage.sentForReviewAt || null,
                holderHistory: stage.holderHistory || [],
                completionRate: stage.items && stage.items.length > 0
                    ? Math.round(stage.items.filter(i => i.done).length / stage.items.length * 100)
                    : stage.status === 'completed' ? 100 : 0,
                deadline: stage.deadline
            };
        });

        // Aggregate time per holder
        const holderSummary = { agency: 0, client: 0, testing: 0, review: 0 };
        stageOverview.forEach(s => {
            if (s.status !== 'completed' && s.status !== 'pending' && s.currentHolder !== 'none') {
                holderSummary[s.currentHolder] = (holderSummary[s.currentHolder] || 0) + s.waitingDays;
            }
        });

        // Current bottleneck
        const activeStages = stageOverview.filter(s => s.status !== 'completed' && s.status !== 'pending');
        const bottleneck = activeStages.length > 0
            ? activeStages.sort((a, b) => b.waitingDays - a.waitingDays)[0]
            : null;

        // Client delay tracking
        const clientDelayStages = stageOverview.filter(s => s.currentHolder === 'client');
        const totalClientDelayDays = clientDelayStages.reduce((sum, s) => sum + s.waitingDays, 0);

        // Timeline
        let timeline = [];
        visibleStages.forEach(stage => {
            if (stage.holderHistory && stage.holderHistory.length > 0) {
                stage.holderHistory.forEach(h => {
                    timeline.push({
                        stageName: stage.name,
                        stageIcon: stage.icon,
                        holder: h.holder,
                        reason: h.reason,
                        startedAt: h.startedAt,
                        endedAt: h.endedAt,
                        durationHours: h.durationHours
                    });
                });
            }
        });
        timeline.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));

        const overview = {
            projectName: project.name,
            client: project.client,
            progress: project.progress,
            mode: project.mode,
            currentStage: project.currentStage,
            dueDate: project.dueDate,
            stageOverview,
            holderSummary,
            bottleneck: bottleneck ? {
                stageName: bottleneck.name,
                holder: bottleneck.currentHolder,
                reason: bottleneck.holderReason,
                waitingDays: bottleneck.waitingDays
            } : null,
            clientDelay: {
                stagesWaiting: clientDelayStages.length,
                totalDelayDays: totalClientDelayDays,
                stages: clientDelayStages.map(s => ({ name: s.name, reason: s.holderReason, waitingDays: s.waitingDays }))
            },
            payments: {
                total: totalPayments,
                received: receivedPayments,
                pending: totalPayments - receivedPayments,
                pendingCount: pendingPayments.length
            },
            timeline: timeline.slice(0, 20)
        };

        res.status(200).json({ success: true, data: overview });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Update stage workflow holder
// @route   PUT /api/projects/:id/stages/:stageId/holder
// @access  Private/Admin/SubAdmin
exports.updateStageHolder = async (req, res) => {
    try {
        const project = await Project.findById(req.params.id);
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        const stage = project.stages.find(s => s._id.toString() === req.params.stageId || s.id === req.params.stageId);
        if (!stage) return res.status(404).json({ success: false, error: 'Stage not found' });

        if (stage.approved) return res.status(409).json({ success: false, error: 'Approved stages cannot change work owner' });
        const { holder, reason } = req.body;
        const validHolders = ['agency', 'client', 'testing', 'review', 'none'];
        if (!validHolders.includes(holder)) {
            return res.status(400).json({ success: false, error: 'Choose a work owner. Completion requires the approval workflow.' });
        }

        const now = new Date();

        // Close previous holder period
        if (stage.currentHolder && stage.currentHolder !== holder && stage.holderSince) {
            if (!stage.holderHistory) stage.holderHistory = [];
            const prevDuration = Math.round((now - new Date(stage.holderSince)) / (1000 * 60 * 60));
            stage.holderHistory.push({
                holder: stage.currentHolder,
                reason: reason || '',
                startedAt: stage.holderSince,
                endedAt: now,
                durationHours: prevDuration
            });
        }

        stage.currentHolder = holder;
        stage.holderSince = now;

        if (holder === 'client') {
            stage.clientActionNeededSince = now;
            if (stage.status !== 'waiting-client' && stage.status !== 'completed') {
                stage.status = 'waiting-client';
            }
        }
        if (holder === 'testing') {
            stage.sentForReviewAt = now;
        }
        if (holder === 'completed') {
            stage.status = 'completed';
            stage.completedByDevAt = now;
        }
        if (holder === 'none' && stage.status !== 'completed') {
            stage.completedByDevAt = now;
        }

        project.markModified('stages');
        await project.save();

        await Activity.create({
            project: project._id,
            user: req.user.id,
            userName: req.user.name,
            action: `set ${stage.name} work holder to "${holder}"${reason ? ': ' + reason : ''}`,
            icon: holder === 'client' ? '👤' : holder === 'testing' ? '🔍' : holder === 'review' ? '📋' : holder === 'completed' ? '✅' : '🏢',
            type: 'stage'
        });

        res.status(200).json({ success: true, data: project });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};
