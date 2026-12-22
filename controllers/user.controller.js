const User = require('../models/User.model');
const Project = require('../models/Project.model');
const { DeveloperPayment } = require('../models/Payment.model');
const Task = require('../models/Task.model');
const TimeLog = require('../models/TimeLog.model');
const { projectScope, activityScope, validateId, fail } = require('../services/accessPolicy');

const isAdminUser = (user) => user && user.role === 'admin';

const getCreatorId = (userDoc) => {
    if (!userDoc || !userDoc.createdBy) {
        return null;
    }

    return userDoc.createdBy._id || userDoc.createdBy;
};

const canSubadminAccessUser = (viewer, targetUser) => {
    if (isAdminUser(viewer)) {
        return true;
    }

    if (!viewer || viewer.role !== 'subadmin') {
        return false;
    }

    const creatorId = getCreatorId(targetUser);
    return creatorId && String(creatorId) === String(viewer.id);
};

// @desc    Get all users
// @route   GET /api/users
// @access  Private/Admin/SubAdmin
exports.getUsers = async (req, res) => {
    try {
        const query = req.user.role === 'subadmin' ? { createdBy: req.user.id } : {};
        if (req.query.role && ['admin', 'subadmin', 'developer', 'client'].includes(req.query.role)) {
            query.role = req.query.role;
        }
        if (req.query.search) {
            const safeSearch = String(req.query.search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.$or = [
                { name: { $regex: safeSearch, $options: 'i' } },
                { email: { $regex: safeSearch, $options: 'i' } },
                { designation: { $regex: safeSearch, $options: 'i' } }
            ];
        }

        const paginate = req.query.page !== undefined || req.query.limit !== undefined;
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(200, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));

        const userQuery = User.find(query).sort({ createdAt: -1 });
        if (paginate) userQuery.skip((page - 1) * limit).limit(limit);

        const [users, total, projects] = await Promise.all([
            userQuery,
            User.countDocuments(query),
            Project.find(projectScope(req.user), 'team').lean()
        ]);

        // Get project counts for each user
        const projectCountMap = {};
        projects.forEach(project => {
            if (project.team && project.team.length > 0) {
                project.team.forEach(member => {
                    const userId = member.user ? member.user.toString() : null;
                    if (userId) {
                        projectCountMap[userId] = (projectCountMap[userId] || 0) + 1;
                    }
                });
            }
        });

        // Attach project counts to user data
        const usersWithCounts = users.map(user => {
            const userObj = user.toObject();
            userObj.projectCount = projectCountMap[user._id.toString()] || 0;
            return userObj;
        });

        res.status(200).json({
            success: true,
            count: usersWithCounts.length,
            total,
            page: paginate ? page : 1,
            pages: paginate ? Math.max(1, Math.ceil(total / limit)) : 1,
            limit: paginate ? limit : total,
            data: usersWithCounts
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Get single user
// @route   GET /api/users/:id
// @access  Private/Admin
exports.getUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                error: 'User not found'
            });
        }

        res.status(200).json({
            success: true,
            data: user
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Create user
// @route   POST /api/users
// @access  Private/Admin/SubAdmin
exports.createUser = async (req, res, next) => {
    const session = await require('mongoose').startSession();
    try {
        const { name, role, phone, designation, skills, hourlyRate } = req.body;
        const email = String(req.body.email || '').trim().toLowerCase();
        const safeRole = role || 'developer';
        if (req.user.role !== 'admin' && (req.body.hourlyRate !== undefined || req.body.hourRate !== undefined)) {
            return res.status(403).json({ success: false, error: 'Only an admin can manage rates' });
        }
        if (req.user.role === 'subadmin' && safeRole !== 'developer') {
            return res.status(403).json({ success: false, error: 'Sub-admin can only create developer users' });
        }
        const temporaryPassword = require('crypto').randomBytes(18).toString('base64url');
        const invitationToken = require('crypto').randomBytes(32).toString('hex');
        const expires = new Date(Date.now() + 48 * 3600000);
        const setupUrl = new URL('/reset-password', require('../config/publicUrl').publicOrigin());
        setupUrl.searchParams.set('token', invitationToken);
        if (safeRole === 'client') setupUrl.searchParams.set('next', '/client-portal');
        let user;
        await session.withTransaction(async () => {
            [user] = await User.create([{
                name, email, password: temporaryPassword, role: safeRole, phone, designation, skills,
                hourRate: hourlyRate, createdBy: req.user.id, mustChangePassword: true,
                temporaryPasswordExpires: expires,
                passwordResetToken: require('crypto').createHash('sha256').update(invitationToken).digest('hex'),
                passwordResetExpires: expires
            }], { session });
            await require('../services/emailService').sendNotificationEmail(email, name, {
                title: safeRole === 'client' ? 'Your Kinnovance client portal is ready' : 'Welcome to Kinnovance',
                message: safeRole === 'client'
                    ? 'Set your password using this private, single-use link within 48 hours. Then sign in to follow project progress and connect with the team.'
                    : 'Your workspace account is ready. Set your own password using this private, single-use link within 48 hours. You must replace your temporary password before accessing any workspace data.',
                link: setupUrl.href, linkText: safeRole === 'client' ? 'Set password and open portal' : 'Set your password',
                expiresAt: expires, session
            });
        });
        res.status(201).json({ success: true, data: user, onboarding: {
            temporaryPassword, expiresAt: expires, notification: 'queued', mustChangePassword: true
        } });
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
};

// @desc    Update user
// @route   PUT /api/users/:id
// @access  Private/Admin/SubAdmin (ownership-guarded for subadmin)
exports.updateUser = async (req, res) => {
    try {
        const { name, email, role, phone, designation, skills, isActive, hourlyRate } = req.body;
        if (req.user.role !== 'admin' && (req.body.hourlyRate !== undefined || req.body.hourRate !== undefined)) {
            return res.status(403).json({ success: false, error: 'Only an admin can manage rates' });
        }

        let user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                error: 'User not found'
            });
        }

        if (!canSubadminAccessUser(req.user, user)) {
            return res.status(403).json({
                success: false,
                error: 'Not authorized to update this user'
            });
        }

        if (req.user.role === 'subadmin' && role && role !== 'developer') {
            return res.status(403).json({
                success: false,
                error: 'Sub-admin can only keep role as developer'
            });
        }

        // Prevent updating the default admin
        if (user.email === 'admin@company.com' && req.user.id !== user.id) {
            return res.status(403).json({
                success: false,
                error: 'Cannot modify the default admin account'
            });
        }

        const updateData = {};
        if (String(user._id) === String(req.user.id) && (isActive === false || (role && role !== user.role))) {
            return res.status(403).json({ success: false, error: 'You cannot deactivate or change your own workspace role here' });
        }
        if (user.role === 'admin' && (isActive === false || (role && role !== 'admin')) &&
            await User.countDocuments({ role: 'admin', isActive: true }) <= 1) {
            return res.status(409).json({ success: false, error: 'The workspace must retain an active admin' });
        }

        if (typeof name !== 'undefined') updateData.name = name;
        if (typeof email !== 'undefined') updateData.email = email;
        if (typeof phone !== 'undefined') updateData.phone = phone;
        if (typeof designation !== 'undefined') updateData.designation = designation;
        if (typeof skills !== 'undefined') updateData.skills = skills;
        if (typeof hourlyRate !== 'undefined') updateData.hourRate = hourlyRate;

        if (req.user.role === 'admin') {
            if (typeof role !== 'undefined') updateData.role = role;
            if (typeof isActive !== 'undefined') updateData.isActive = isActive;
        } else {
            updateData.role = 'developer';
        }

        user = await User.findByIdAndUpdate(req.params.id, { $set: updateData, $inc: { tokenVersion: 1 } }, {
            returnDocument: 'after',
            runValidators: true
        });

        res.status(200).json({
            success: true,
            data: user
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Delete user
// @route   DELETE /api/users/:id
// @access  Private/Admin/SubAdmin (ownership-guarded for subadmin)
exports.deleteUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                error: 'User not found'
            });
        }

        if (!canSubadminAccessUser(req.user, user)) {
            return res.status(403).json({
                success: false,
                error: 'Not authorized to delete this user'
            });
        }

        if (String(user._id) === String(req.user.id)) {
            return res.status(403).json({
                success: false,
                error: 'You cannot delete your own account'
            });
        }

        // Prevent deleting protected users
        if (!user.canDelete) {
            return res.status(403).json({
                success: false,
                error: 'This user account cannot be deleted. Contact system administrator.'
            });
        }

        if (user.role === 'admin' && await User.countDocuments({ role: 'admin', isActive: true }) <= 1) {
            return res.status(409).json({ success: false, error: 'The workspace must retain an active admin' });
        }
        await User.updateOne({ _id: user._id }, { $set: { isActive: false }, $inc: { tokenVersion: 1 } });

        res.status(200).json({
            success: true,
            data: {}
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Get users by role
// @route   GET /api/users/role/:role
// @access  Private/Admin
exports.getUsersByRole = async (req, res) => {
    try {
        const users = await User.find({ role: req.params.role, isActive: true });

        res.status(200).json({
            success: true,
            count: users.length,
            data: users
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Get user stats
// @route   GET /api/users/stats
// @access  Private/Admin
exports.getUserStats = async (req, res) => {
    try {
        const stats = await User.aggregate([
            {
                $group: {
                    _id: '$role',
                    count: { $sum: 1 }
                }
            }
        ]);

        const formattedStats = {
            admin: 0,
            subadmin: 0,
            developer: 0,
            total: 0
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

// @desc    Get detailed user profile
// @route   GET /api/users/:id/detail
// @access  Private/Admin/SubAdmin
exports.getUserDetail = async (req, res, next) => {
    try {
        const user = await User.findById(req.params.id).populate('createdBy', 'name');
        if (!user) return res.status(404).json({ success: false, error: 'User not found' });
        const self = String(req.user._id) === String(user._id);
        if (!self && !canSubadminAccessUser(req.user, user)) {
            return res.status(403).json({ success: false, error: 'Not authorized to access this user detail' });
        }
        const admin = isAdminUser(req.user);
        const projects = await Project.find({ $and: [
            projectScope(req.user),
            { $or: [{ 'team.user': user._id }, { createdBy: user._id }, { 'clientAccess.users': user._id }] }
        ] }).select('name client type mode progress currentStage dueDate team createdAt isActive').sort({ createdAt: -1 }).lean();
        const projectFilter = req.query.project ? validateId(req.query.project) : null;
        const visibleProjects = projectFilter ? projects.filter(project => String(project._id) === projectFilter) : projects;
        if (projectFilter && !visibleProjects.length) fail(403, 'This person has no visible connection to that project');
        const projectIds = visibleProjects.map(project => project._id);
        const scope = { project: { $in: projectIds } };
        const taskScope = { ...scope, assignee: user._id, isActive: { $ne: false } };
        const timelinePage = Math.max(1, Number.parseInt(req.query.timelinePage, 10) || 1);
        const timelineQuery = { ...scope, user: user._id, ...activityScope(req.user), $nor: [{ action: /\[AUTO SCHEDULER\]/ }] };
        const { Activity } = require('../models/Activity.model');
        const workPage = Math.max(1, Number.parseInt(req.query.workPage, 10) || 1);
        const createdPage = Math.max(1, Number.parseInt(req.query.createdPage, 10) || 1);
        const workScope = { ...scope, $or: [{ assignee: user._id }, { createdBy: user._id }] };
        const [tasksCompleted, tasksAssigned, timeStats, payments, timeline, timelineTotal, createdTasks, workTasks, workTotal, workLogs, createdTotal] = await Promise.all([
            Task.countDocuments({ ...taskScope, status: 'completed' }),
            Task.countDocuments(taskScope),
            TimeLog.aggregate([{ $match: { ...scope, user: user._id } }, { $group: { _id: null, duration: { $sum: '$duration' } } }]),
            admin ? DeveloperPayment.find({ ...scope, developer: user._id }).sort({ date: -1, _id: -1 }).lean() : [],
            Activity.find(timelineQuery).populate('project', 'name').sort({ createdAt: -1, _id: -1 }).skip((timelinePage - 1) * 50).limit(50).lean(),
            Activity.countDocuments(timelineQuery),
            Task.find({ ...scope, createdBy: user._id }).populate('project', 'name').select('title project projectName status assigneeName createdAt isActive').sort({ createdAt: -1, _id: -1 }).skip((createdPage - 1) * 25).limit(25).lean(),
            projectFilter ? Task.find(workScope).select('title status stageName assigneeName createdAt completedAt timeSpent isActive createdBy assignee').sort({ updatedAt: -1, _id: -1 }).skip((workPage - 1) * 25).limit(25).lean() : [],
            projectFilter ? Task.countDocuments(workScope) : 0,
            projectFilter ? TimeLog.find({ ...scope, user: user._id }).select('description duration date taskName').sort({ date: -1 }).limit(25).lean() : [],
            Task.countDocuments({ ...scope, createdBy: user._id })
        ]);
        const payloadUser = {
            _id: user._id, name: user.name, email: user.email, role: user.role,
            phone: user.phone, designation: user.designation, skills: user.skills,
            isActive: user.isActive, createdAt: user.createdAt, createdBy: user.createdBy,
            ...(admin ? { hourlyRate: user.hourRate } : {})
        };
        const paymentBreakdown = [];
        for (const payment of payments.filter(payment => payment.status === 'paid')) {
            let entry = paymentBreakdown.find(entry => entry.projectName === payment.projectName);
            if (!entry) { entry = { projectName: payment.projectName, totalAmount: 0, count: 0 }; paymentBreakdown.push(entry); }
            entry.totalAmount += Number(payment.amount) || 0;
            entry.count += 1;
        }
        res.json({ success: true, data: {
            visibility: admin ? 'full' : 'operational',
            user: payloadUser,
            permissions: { canEdit: !self && (admin || String(user.createdBy?._id || '') === String(req.user._id)), self },
            stats: {
                projectCount: visibleProjects.length, tasksCompleted, tasksAssigned,
                totalHoursSeconds: timeStats[0]?.duration || 0,
                ...(admin ? { totalPaid: payments.filter(payment => payment.status === 'paid').reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0), paymentsCount: payments.length } : {})
            },
            projects: visibleProjects.map(project => ({ ...project, team: undefined, joinedRole: (project.team || []).filter(member => String(member.user) === String(user._id)).map(member => member.role).join(', ') })),
            payments, paymentBreakdown, timeline, createdTasks, workTasks, workLogs,
            workPagination: { page: workPage, total: workTotal, pages: Math.ceil(workTotal / 25) },
            createdPagination: { page: createdPage, total: createdTotal, pages: Math.ceil(createdTotal / 25) },
            timelinePagination: { page: timelinePage, total: timelineTotal, pages: Math.ceil(timelineTotal / 50) }
        } });
    } catch (error) {
        next(error);
    }
};

// @desc    Get developers (for task assignment)
// @route   GET /api/users/developers
// @access  Private/Admin/SubAdmin
exports.getDevelopers = async (req, res) => {
    try {
        const developers = await User.find({ 
            role: 'developer', 
            isActive: true,
            ...(req.user.role === 'subadmin' ? { createdBy: req.user._id } : {})
        }).select('name email designation skills');

        res.status(200).json({
            success: true,
            count: developers.length,
            data: developers
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};
