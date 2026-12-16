const User = require('../models/User.model');
const Project = require('../models/Project.model');
const { DeveloperPayment } = require('../models/Payment.model');
const Task = require('../models/Task.model');
const TimeLog = require('../models/TimeLog.model');
const { projectScope } = require('../services/accessPolicy');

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
        const users = await User.find(query).sort({ createdAt: -1 });

        // Get project counts for each user
        const projects = await Project.find(projectScope(req.user), 'team');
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
exports.createUser = async (req, res) => {
    try {
        const { name, email, password, role, phone, designation, skills, hourlyRate } = req.body;
        const safeRole = role || 'developer';
        if (req.user.role !== 'admin' && (req.body.hourlyRate !== undefined || req.body.hourRate !== undefined)) {
            return res.status(403).json({ success: false, error: 'Only an admin can manage rates' });
        }

        if (req.user.role === 'subadmin' && safeRole !== 'developer') {
            return res.status(403).json({
                success: false,
                error: 'Sub-admin can only create developer users'
            });
        }

        // Check if user already exists
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({
                success: false,
                error: 'User with this email already exists'
            });
        }

        const user = await User.create({
            name,
            email,
            password,
            role: safeRole,
            phone,
            designation,
            skills,
            hourRate: hourlyRate,
            createdBy: req.user.id
        });

        res.status(201).json({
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
exports.getUserDetail = async (req, res) => {
    try {
        const user = await User.findById(req.params.id)
            .populate('createdBy', 'name email role');

        if (!user) {
            return res.status(404).json({
                success: false,
                error: 'User not found'
            });
        }

        if (!canSubadminAccessUser(req.user, user)) {
            return res.status(403).json({
                success: false,
                error: 'Not authorized to access this user detail'
            });
        }

        const userId = user._id;
        const userIdStr = String(userId);

        const projectDocs = await Project.find({ $and: [{ 'team.user': userId }, projectScope(req.user)] })
            .select('name client type status progress currentStage dueDate team createdAt')
            .sort({ createdAt: -1 })
            .lean();

        const projectCount = projectDocs.length;

        const payloadUser = {
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            phone: user.phone,
            designation: user.designation,
            skills: user.skills,
            isActive: user.isActive,
            hourlyRate: user.hourlyRate || 0,
            createdAt: user.createdAt,
            projectCount,
            createdBy: user.createdBy ? {
                _id: user.createdBy._id,
                name: user.createdBy.name,
                email: user.createdBy.email,
                role: user.createdBy.role
            } : null
        };

        const viewerUserId = String(req.user.id);
        const targetCreatorId = payloadUser.createdBy ? String(payloadUser.createdBy._id) : '';
        const canManageTarget = isAdminUser(req.user) || (req.user.role === 'subadmin' && targetCreatorId && targetCreatorId === viewerUserId);

        const permissions = {
            canCreate: ['admin', 'subadmin'].includes(req.user.role),
            canEdit: canManageTarget,
            canDelete: canManageTarget && String(user._id) !== viewerUserId
        };

        // Subadmin gets only normal/basic info for users they created.
        if (!isAdminUser(req.user)) {
            const visibleProjectIds = projectDocs.map(project => project._id);
            const [tasksCompleted, timeStats] = await Promise.all([
                Task.countDocuments({ project: { $in: visibleProjectIds }, assignee: userId, status: 'completed' }),
                TimeLog.aggregate([{ $match: { project: { $in: visibleProjectIds }, user: userId } },
                    { $group: { _id: null, duration: { $sum: '$duration' } } }])
            ]);
            return res.status(200).json({
                success: true,
                data: {
                    visibility: 'limited',
                    user: payloadUser,
                    permissions,
                    stats: {
                        projectCount,
                        paymentsCount: 0,
                        totalPaid: 0,
                        tasksCompleted,
                        totalHoursSeconds: timeStats[0]?.duration || 0
                    },
                    projects: projectDocs,
                    payments: [],
                    paymentBreakdown: [],
                    timeline: []
                }
            });
        }

        const [payments, tasks, timeLogs] = await Promise.all([
            DeveloperPayment.find({ developer: userId })
                .sort({ date: -1, createdAt: -1 })
                .lean(),
            Task.find({ assignee: userId })
                .select('title status projectName priority startedAt completedAt createdAt updatedAt')
                .sort({ updatedAt: -1 })
                .lean(),
            TimeLog.find({ user: userId })
                .select('duration date projectName taskName createdAt')
                .sort({ date: -1, createdAt: -1 })
                .lean()
        ]);

        const totalHoursSeconds = timeLogs.reduce((sum, log) => sum + (Number(log.duration) || 0), 0);

        const totalPaid = payments.filter(payment => payment.status === 'paid').reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
        const tasksCompleted = tasks.filter(task => task.status === 'completed').length;

        const paymentBreakdownMap = {};
        payments.forEach(payment => {
            if (payment.status !== 'paid') return;
            const projectName = payment.projectName || 'Unknown Project';
            if (!paymentBreakdownMap[projectName]) {
                paymentBreakdownMap[projectName] = {
                    projectName,
                    totalAmount: 0,
                    count: 0,
                    lastPaidAt: null
                };
            }

            paymentBreakdownMap[projectName].totalAmount += (Number(payment.amount) || 0);
            paymentBreakdownMap[projectName].count += 1;

            const paidAt = payment.date || payment.createdAt;
            if (!paymentBreakdownMap[projectName].lastPaidAt || new Date(paidAt) > new Date(paymentBreakdownMap[projectName].lastPaidAt)) {
                paymentBreakdownMap[projectName].lastPaidAt = paidAt;
            }
        });

        const paymentBreakdown = Object.values(paymentBreakdownMap)
            .sort((a, b) => b.totalAmount - a.totalAmount);

        const projects = projectDocs.map(project => {
            const member = (project.team || []).find(entry => {
                const memberUserId = entry && entry.user && entry.user._id ? entry.user._id : entry.user;
                return memberUserId && String(memberUserId) === userIdStr;
            });

            return {
                _id: project._id,
                name: project.name,
                client: project.client,
                type: project.type,
                status: project.status,
                progress: project.progress || 0,
                currentStage: project.currentStage || '',
                dueDate: project.dueDate || null,
                joinedRole: member ? (member.role || member.name || '') : ''
            };
        });

        const normalizedPayments = payments.map(payment => ({
            _id: payment._id,
            projectName: payment.projectName,
            amount: Number(payment.amount) || 0,
            date: payment.date || payment.createdAt,
            note: payment.note || '',
            role: payment.role || '',
            status: payment.status || 'paid'
        }));

        // Timeline intentionally keeps payment-only events for clear payout history.
        const timeline = normalizedPayments
            .map(payment => ({
                type: 'payment',
                date: payment.date,
                projectName: payment.projectName || 'Unknown Project',
                amount: Number(payment.amount) || 0,
                note: payment.note || ''
            }))
            .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

        res.status(200).json({
            success: true,
            data: {
                visibility: 'full',
                user: payloadUser,
                permissions,
                stats: {
                    projectCount,
                    paymentsCount: normalizedPayments.length,
                    totalPaid,
                    tasksCompleted,
                    totalHoursSeconds
                },
                projects,
                payments: normalizedPayments,
                paymentBreakdown,
                timeline: timeline.slice(0, 200)
            }
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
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
