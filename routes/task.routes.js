const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const {
    getTasks,
    getTask,
    createTask,
    updateTask,
    deleteTask,
    getMyTasks,
    getMyCompletedTasks,
    startTask,
    completeTask,
    reopenTask,
    getTaskStats,
    updateTaskStatus
} = require('../controllers/task.controller');

const { protect, adminOnly, adminSubadminOnly } = require('../middleware/auth.middleware');
const { handleValidation } = require('../middleware/validation.middleware');
const Task = require('../models/Task.model');
const { internalOnly, resourceParam, projectBody, manageProject } = require('../middleware/projectAccess.middleware');

// Validation rules
const createTaskValidation = [
    body('project').notEmpty().withMessage('Project is required'),
    body('title').trim().notEmpty().withMessage('Task title is required'),
    body('role').isIn(['Frontend Dev', 'Backend Dev', 'Designer', 'QA Engineer', 'QA', 'DevOps', 'Project Manager']).withMessage('Invalid role'),
    body('deadline').optional({ values: 'falsy' }).isISO8601().withMessage('Select a valid deadline')
];

// Apply protect middleware to all routes
router.use(protect, internalOnly);
router.param('id', resourceParam(Task, { ownerField: 'assignee', allowOwnerWrites: true }));

// My tasks routes (for all users)
router.get('/my', getMyTasks);
router.get('/my/completed', getMyCompletedTasks);

// Stats route
router.get('/stats', getTaskStats);
router.get('/people', require('../controllers/task.controller').getTaskPeople);

// Task CRUD routes
router.route('/')
    .get(getTasks)
    .post(createTaskValidation, handleValidation, projectBody, createTask);

router.route('/:id')
    .get(getTask)
    .put(adminSubadminOnly, updateTask)
    .delete(adminSubadminOnly, deleteTask);

// Start / Complete task
router.put('/:id/start', startTask);
router.put('/:id/complete', completeTask);
router.put('/:id/reopen', reopenTask);
router.put('/:id/status', updateTaskStatus);

module.exports = router;
