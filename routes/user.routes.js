const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const {
    getUsers,
    getUser,
    getUserDetail,
    createUser,
    updateUser,
    deleteUser,
    getUsersByRole,
    getUserStats,
    getDevelopers
} = require('../controllers/user.controller');

const { protect, adminOnly, adminSubadminOnly } = require('../middleware/auth.middleware');
const { handleValidation } = require('../middleware/validation.middleware');

// Validation rules
const createUserValidation = [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('email').isEmail().withMessage('Please add a valid email'),
    body('password').isLength({ min: 8, max: 128 }).withMessage('Password must be 8–128 characters'),
    body('role').isIn(['admin', 'subadmin', 'developer', 'client']).withMessage('Invalid role')
];

// Apply protect middleware to all routes
router.use(protect);

// Admin/Subadmin routes
router.route('/')
    .get(adminSubadminOnly, getUsers)
    .post(adminSubadminOnly, createUserValidation, handleValidation, createUser);

router.get('/stats', adminOnly, getUserStats);
router.get('/developers', adminSubadminOnly, getDevelopers);
router.get('/role/:role', adminOnly, getUsersByRole);
router.get('/:id/detail', adminSubadminOnly, getUserDetail);

router.route('/:id')
    .get(adminOnly, getUser)
    .put(adminSubadminOnly, updateUser)
    .delete(adminSubadminOnly, deleteUser);

module.exports = router;
