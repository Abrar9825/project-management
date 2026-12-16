const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const { rateLimit } = require('express-rate-limit');

const {
    register,
    login,
    logout,
    getMe,
    updateDetails,
    updatePassword,
    forgotPassword,
    resetPassword
} = require('../controllers/auth.controller');

const { protect, adminOnly } = require('../middleware/auth.middleware');
const { handleValidation } = require('../middleware/validation.middleware');

// Validation rules
const registerValidation = [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('email').isEmail().withMessage('Please add a valid email'),
    body('password').isLength({ min: 8, max: 128 }).withMessage('Password must be 8–128 characters')
];

const loginValidation = [
    body('email').isEmail().withMessage('Please add a valid email'),
    body('password').notEmpty().withMessage('Password is required')
];

const updatePasswordValidation = [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword').isLength({ min: 8, max: 128 }).withMessage('New password must be 8–128 characters')
];

// Routes
router.post('/register', protect, adminOnly, registerValidation, handleValidation, register);
router.post('/login', loginValidation, handleValidation, login);
router.post('/forgot-password', rateLimit({ windowMs: 3600000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { success: false, error: 'Too many reset requests. Please try again later.' } }),
    body('email').isEmail().withMessage('Enter a valid email address'), handleValidation, forgotPassword);
router.post('/reset-password', rateLimit({ windowMs: 15 * 60000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { success: false, error: 'Too many reset attempts. Please try again later.' } }),
    body('token').isHexadecimal().isLength({ min: 64, max: 64 }).withMessage('This reset link is invalid'),
    body('newPassword').isLength({ min: 8 }).isByteLength({ max: 72 }).withMessage('Use at least 8 characters and at most 72 UTF-8 bytes'), handleValidation, resetPassword);
router.post('/logout', protect, logout);
router.get('/me', protect, getMe);
router.put('/updatedetails', protect, updateDetails);
router.put('/updatepassword', protect, updatePasswordValidation, handleValidation, updatePassword);

module.exports = router;
