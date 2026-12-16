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
            $set: { password }, $unset: { passwordResetToken: 1, passwordResetExpires: 1 }, $inc: { tokenVersion: 1 }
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
exports.register = async (req, res) => {
    try {
        const { name, email, password, role } = req.body;

        // Check if user already exists
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({
                success: false,
                error: 'User with this email already exists'
            });
        }

        // Create user
        const user = await User.create({
            name,
            email,
            password,
            role: role || 'developer',
            createdBy: req.user.id
        });

        res.status(201).json({ success: true, data: user });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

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
        const user = await User.findOne({ email: String(email).trim().toLowerCase() }).select('+password +tokenVersion');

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
        const user = await User.findById(req.user.id);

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

// @desc    Update user details
// @route   PUT /api/auth/updatedetails
// @access  Private
exports.updateDetails = async (req, res) => {
    try {
        const fieldsToUpdate = {
            name: req.body.name,
            email: req.body.email,
            phone: req.body.phone,
            designation: req.body.designation,
            skills: req.body.skills
        };

        // Remove undefined fields
        Object.keys(fieldsToUpdate).forEach(key => 
            fieldsToUpdate[key] === undefined && delete fieldsToUpdate[key]
        );

        const user = await User.findByIdAndUpdate(req.user.id, fieldsToUpdate, {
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

// @desc    Update password
// @route   PUT /api/auth/updatepassword
// @access  Private
exports.updatePassword = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('+password +tokenVersion');

        // Check current password
        if (!(await user.matchPassword(req.body.currentPassword))) {
            return res.status(401).json({
                success: false,
                error: 'Current password is incorrect'
            });
        }

        user.password = req.body.newPassword;
        user.tokenVersion = Number(user.tokenVersion || 0) + 1;
        await user.save();

        sendTokenResponse(user, 200, res);
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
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
                initials: user.initials
            }
        });
};
