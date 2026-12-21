const User = require('../models/User.model');
const { randomBytes, createHash } = require('crypto');
const bcrypt = require('bcryptjs');
const { sendNotificationEmail } = require('../services/emailService');
const { publicOrigin } = require('../config/publicUrl');

exports.forgotPassword = async (req, res, next) => {
    const startedAt = Date.now();
    try {
        const user = await User.findOne({ email: String(req.body.email).trim().toLowerCase(), isActive: true });
        if (user) {
            const token = randomBytes(32).toString('hex');
            user.passwordResetToken = createHash('sha256').update(token).digest('hex');
            user.passwordResetExpires = new Date(Date.now() + 15 * 60000);
            await user.save({ validateBeforeSave: false });
            await sendNotificationEmail(user.email, user.name, {
                title: 'Reset your Kinnovance password',
                message: 'A password reset was requested for your account. This link expires in 15 minutes and can only be used once. If you did not request this, ignore this email.',
                link: publicOrigin() + '/reset-password?token=' + token,
                expiresAt: user.passwordResetExpires,
                linkText: 'Reset password'
            });
        }
        await new Promise(resolve => setTimeout(resolve, Math.max(0, 500 - (Date.now() - startedAt))));
        res.status(202).json({ success: true, message: 'Reset request received. If the address belongs to an active account, check your email or contact your administrator.' });
    } catch (error) {
        console.error('Password reset request could not be queued');
        await new Promise(resolve => setTimeout(resolve, Math.max(0, 500 - (Date.now() - startedAt))));
        res.status(202).json({ success: true, message: 'Reset request received. If the address belongs to an active account, check your email or contact your administrator.' });
    }
};

exports.resetPassword = async (req, res, next) => {
    try {
        const hash = createHash('sha256').update(req.body.token).digest('hex');
        const password = await bcrypt.hash(req.body.newPassword, 10);
        const user = await User.findOneAndUpdate({ passwordResetToken: hash, passwordResetExpires: { $gt: new Date() }, isActive: true }, {
            $set: { password, mustChangePassword: false }, $unset: { passwordResetToken: 1, passwordResetExpires: 1, temporaryPasswordExpires: 1 }, $inc: { tokenVersion: 1 }
        }, { returnDocument: 'after', runValidators: true });
        if (!user) return res.status(400).json({ success: false, error: 'This reset link is invalid or has expired. Request a new one.' });
        res.clearCookie('token', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
        sendNotificationEmail(user.email, user.name, {
            title: 'Your password was changed', message: 'Your Kinnovance password was reset and previous sessions were signed out. If you did not make this change, contact your workspace administrator immediately.',
            link: publicOrigin() + '/login', linkText: 'Sign in'
        }).catch(() => console.error('Password-change notification could not be queued'));
        res.json({ success: true, message: 'Password reset complete. Sign in with your new password.' });
    } catch (error) {
        next(error);
    }
};

// @desc    Register user
// @route   POST /api/auth/register
// @access  Public
exports.register = require('./user.controller').createUser;

// @desc    Login user
// @route   POST /api/auth/login
// @access  Public
exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;

        // Validate email & password
        if (!email || !password) {
            return res.status(400).json({
                success: false,
                error: 'Please provide email and password'
            });
        }

        // Check for user
        const user = await User.findOne({ email: String(email).trim().toLowerCase() }).select('+password +tokenVersion +temporaryPasswordExpires');

        if (!user) {
            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }

        // Check if password matches
        const isMatch = await user.matchPassword(password);

        if (!isMatch) {
            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }

        // Check if user is active
        if (!user.isActive) {
            return res.status(401).json({
                success: false,
                error: 'Your account has been deactivated'
            });
        }

        if (user.mustChangePassword && user.temporaryPasswordExpires && user.temporaryPasswordExpires <= new Date()) {
            return res.status(401).json({ success: false, error: 'Your temporary password has expired. Request a password reset to continue.' });
        }

        // Update last login
        user.lastLogin = new Date();
        await user.save({ validateBeforeSave: false });

        sendTokenResponse(user, 200, res);
    } catch (err) {
        console.error('[AUTH CONTROLLER] Login error:', err.message);
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Logout user / clear cookie
// @route   POST /api/auth/logout
// @access  Private
exports.logout = async (req, res) => {
    try {
        await User.updateOne({ _id: req.user.id }, { $inc: { tokenVersion: 1 } });
        res.clearCookie('token', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/'
        });
        res.status(200).json({ success: true, data: {} });
    } catch (error) {
        res.status(503).json({ success: false, error: 'Could not end your session. Please try again' });
    }
};

// @desc    Get current logged in user
// @route   GET /api/auth/me
// @access  Private
exports.getMe = async (req, res) => {
    try {
        res.status(200).json({
            success: true,
            data: req.user
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Update user details
// @route   PUT /api/auth/updatedetails
// @access  Private
exports.updateDetails = async (req, res, next) => {
    let session;
    try {
        const allowed = ['name', 'email', 'phone', 'designation', 'skills'];
        if (Object.keys(req.body).some(key => ![...allowed, 'currentPassword'].includes(key))) {
            return res.status(400).json({ success: false, error: 'Unsupported profile field' });
        }
        let user;
        session = await require('mongoose').startSession();
        await session.withTransaction(async () => {
            user = await User.findById(req.user.id).select('+password').session(session);
            if (!user) throw Object.assign(new Error('Account not found'), { statusCode: 404 });
            const oldName = user.name;
            const oldEmail = user.email;
            const oldPhone = user.phone;
            const newEmail = req.body.email === undefined ? oldEmail : String(req.body.email).trim().toLowerCase();
            if (user.role === 'client' && newEmail !== oldEmail &&
                (!req.body.currentPassword || !(await user.matchPassword(req.body.currentPassword)))) {
                throw Object.assign(new Error('Enter your current password to change your email'), { statusCode: 400 });
            }
            for (const key of allowed) if (req.body[key] !== undefined) {
                user[key] = key === 'email' ? String(req.body[key]).trim().toLowerCase() : req.body[key];
            }
            await user.save({ session });
            if (user.role === 'client' && (user.email !== oldEmail || user.name !== oldName || user.phone !== oldPhone)) {
                const Project = require('../models/Project.model');
                const Meeting = require('../models/Meeting.model');
                const projectIds = await Project.distinct('_id', { 'clientAccess.users': user._id }).session(session);
                if (user.email !== oldEmail) {
                    await Project.updateMany({ _id: { $in: projectIds }, 'clientAccess.clientEmail': oldEmail },
                        { $set: { 'clientAccess.clientEmail': user.email } }, { session });
                }
                if (user.name !== oldName) {
                    await Project.updateMany({ _id: { $in: projectIds }, 'clientAccess.clientName': oldName },
                        { $set: { 'clientAccess.clientName': user.name } }, { session });
                }
                if (user.phone !== oldPhone) {
                    await Project.updateMany({ _id: { $in: projectIds }, 'clientAccess.clientPhone': oldPhone },
                        { $set: { 'clientAccess.clientPhone': user.phone } }, { session });
                }
                const previousEmail = new RegExp('^' + oldEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
                const attendeeChanges = {};
                if (user.email !== oldEmail) attendeeChanges['attendees.$[person].email'] = user.email;
                if (user.name !== oldName) attendeeChanges['attendees.$[person].name'] = user.name;
                if (Object.keys(attendeeChanges).length && projectIds.length) {
                    await Meeting.updateMany({ project: { $in: projectIds }, 'attendees.email': previousEmail },
                        { $set: attendeeChanges }, { session, arrayFilters: [{ 'person.email': previousEmail }] });
                }
            }
        });
        res.status(200).json({
            success: true,
            data: user.toJSON()
        });
    } catch (error) {
        next(error);
    } finally {
        if (session) await session.endSession();
    }
};

// @desc    Update password
// @route   PUT /api/auth/updatepassword
// @access  Private
exports.updatePassword = async (req, res, next) => {
    try {
        const user = await User.findById(req.user.id).select('+password +tokenVersion');

        // Check current password
        if (!(await user.matchPassword(req.body.currentPassword))) {
            return res.status(400).json({
                success: false,
                error: 'Current password is incorrect'
            });
        }

        if (await user.matchPassword(req.body.newPassword)) {
            return res.status(400).json({ success: false, error: 'Choose a password different from your current password' });
        }
        user.password = req.body.newPassword;
        user.mustChangePassword = false;
        user.temporaryPasswordExpires = undefined;
        user.passwordResetToken = undefined;
        user.passwordResetExpires = undefined;
        user.tokenVersion = Number(user.tokenVersion || 0) + 1;
        await user.save();

        sendTokenResponse(user, 200, res);
    } catch (err) {
        next(err);
    }
};

// Helper function to get token from model, create cookie and send response
const sendTokenResponse = (user, statusCode, res) => {
    // Create token
    const token = user.getSignedJwtToken();

    const options = {
        expires: new Date(
            Date.now() + (Number(process.env.COOKIE_EXPIRE) || 7) * 24 * 60 * 60 * 1000
        ),
        httpOnly: true,
        sameSite: 'lax',
        path: '/'
    };

    if (process.env.NODE_ENV === 'production') {
        options.secure = true;
    }

    // Remove password from output
    user.password = undefined;

    res
        .status(statusCode)
        .cookie('token', token, options)
        .json({
            success: true,
            token,
            data: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                mustChangePassword: user.mustChangePassword,
                initials: user.initials
            }
        });
};
