const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { projectParam, resourceParam } = require('../middleware/projectAccess.middleware');
const { canManageProject, fail } = require('../services/accessPolicy');
const ClientTask = require('../models/ClientTask.model');
const {
    getClientTasks,
    createClientTask,
    startClientTask,
    completeClientTask,
    deleteClientTask
} = require('../controllers/clientTask.controller');

router.use(protect);
router.param('projectId', projectParam);
router.param('id', resourceParam(ClientTask, {
    clientAllowed: true,
    allowClientWrites: true,
    check: (req, task) => {
        if (req.user.role === 'client' && (req.method === 'DELETE' || task.assignedBy !== 'admin')) {
            fail(403, 'Only the project team can change this request');
        }
    }
}));

router.get('/:projectId', getClientTasks);
router.post('/:projectId', (req, res, next) => {
    if (req.project.isActive === false) return res.status(409).json({ success: false, error: 'This project is archived' });
    if (req.user.role !== 'client' && !canManageProject(req.user, req.project)) {
        return res.status(403).json({ success: false, error: 'Only the client or project manager can create a request' });
    }
    next();
});
router.post('/:projectId', createClientTask);
router.put('/:id/start', startClientTask);
router.put('/:id/complete', completeClientTask);
router.delete('/:id', deleteClientTask);

module.exports = router;
