const express = require('express');
const { body } = require('express-validator');
const path = require('path');
const multer = require('multer');
const { randomUUID } = require('crypto');
const router = express.Router();

// Multer setup for asset uploads
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, path.join(__dirname, '..', 'public', 'uploads'));
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = randomUUID();
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, 'asset-' + uniqueSuffix + ext);
    }
});
const assetFileFilter = (req, file, done) => {
        const mimeByExtension = {
            '.pdf': ['application/pdf'], '.png': ['image/png'], '.jpg': ['image/jpeg'], '.jpeg': ['image/jpeg'],
            '.webp': ['image/webp'], '.txt': ['text/plain'], '.doc': ['application/msword'],
            '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document']
        };
        if (mimeByExtension[path.extname(file.originalname).toLowerCase()]?.includes(file.mimetype)) return done(null, true);
        const error = new Error('Upload a PDF, image, text or Word document');
        error.statusCode = 400;
        done(error);
};
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 10 }, fileFilter: assetFileFilter });
const teamStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, '..', 'public', 'uploads')),
    filename: (req, file, cb) => cb(null, 'team-' + randomUUID() + path.extname(file.originalname).toLowerCase())
});

const {
    getProjects,
    getProject,
    createProject,
    updateProject,
    deleteProject,
    updateStage,
    updateStageItem,
    addActivity,
    getActivities,
    addRemark,
    getRemarks,
    getProjectStats,
    // New features
    computeBlockers,
    submitStageForApproval,
    subadminReviewStage,
    adminApproveStage,
    enterMaintenanceMode,
    getProjectHealth,
    addAssetRequest,
    updateAssetRequest,
    deleteAssetRequest,
    getStagePdfData,
    getClientView,
    toggleStageVisibility,
    linkPaymentToStage,
    saveDescriptionSummary,
    // Client Overview & Holder
    getClientOverview,
    updateStageHolder
} = require('../controllers/project.controller');

const { protect, adminOnly, adminSubadminOnly } = require('../middleware/auth.middleware');
const { handleValidation } = require('../middleware/validation.middleware');
const { projectParam, manageProject, internalOnly } = require('../middleware/projectAccess.middleware');
const { canManageProject } = require('../services/accessPolicy');
const { listProjectAssets, uploadProjectAsset, deleteProjectAsset, listClientUpdates, publishClientUpdate } = require('../controllers/projectAsset.controller');
const teamUpload = multer({ storage: teamStorage, limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 8 }, fileFilter: assetFileFilter });

// Validation rules
const createProjectValidation = [
    body('name').trim().notEmpty().withMessage('Project name is required'),
    body('client').trim().notEmpty().withMessage('Client name is required'),
    body('clientName').if(body('clientId').not().exists({ values: 'falsy' })).trim().notEmpty().withMessage('Client contact name is required').isLength({ max: 50 }).withMessage('Client contact name must be 50 characters or fewer'),
    body('clientEmail').if(body('clientId').not().exists({ values: 'falsy' })).isEmail().withMessage('Enter a valid client email'),
    body('type').isIn(['web', 'mobile', 'desktop', 'ecommerce', 'crm', 'api', 'other']).withMessage('Invalid project type'),
    body('priority').isIn(['low', 'medium', 'high', 'critical']).withMessage('Invalid priority')
];

router.use(protect);
router.param('id', projectParam);

// Project routes
router.route('/')
    .get(getProjects)
    .post(adminSubadminOnly, createProjectValidation, handleValidation, createProject);

router.get('/clients', adminSubadminOnly, require('../controllers/project.controller').getClientOptions);
router.get('/stats', adminOnly, getProjectStats);
router.get('/:id/team-assets', listProjectAssets);
router.post('/:id/team-assets', internalOnly, (req, res, next) => req.project.isActive === false
    ? res.status(409).json({ success: false, error: 'This project is archived' }) : next(), teamUpload.single('file'), uploadProjectAsset);
router.delete('/:id/team-assets/:assetId', internalOnly, deleteProjectAsset);
router.get('/:id/client-updates', listClientUpdates);
router.post('/:id/client-updates', adminSubadminOnly, manageProject, publishClientUpdate);
router.put('/:id/restore', adminOnly, require('../controllers/project.controller').restoreProject);

router.route('/:id')
    .get(getProject)
    .put(adminSubadminOnly, manageProject, updateProject)
    .delete(adminOnly, deleteProject);

// Stage routes
router.put('/:id/stages/:stageId', adminSubadminOnly, manageProject, updateStage);
router.put('/:id/stages/:stageId/items/:itemId', adminSubadminOnly, manageProject, updateStageItem);

// Activity routes
router.route('/:id/activities')
    .get(internalOnly, getActivities)
    .post(internalOnly, addActivity);

// Remark routes
router.route('/:id/remarks')
    .get(internalOnly, getRemarks)
    .post(internalOnly, body('text').trim().notEmpty().withMessage('Remark text is required'), handleValidation, addRemark);

// ===== NEW: Blocker Engine =====
router.get('/:id/blockers', internalOnly, computeBlockers);

// ===== NEW: Project Health =====
router.get('/:id/health', internalOnly, getProjectHealth);

// ===== NEW: Client View =====
router.get('/:id/client-view', getClientView);

// ===== NEW: Client Overview (Work Tracker) =====
router.get('/:id/client-overview', getClientOverview);

// ===== NEW: Save Description Summary =====
router.put('/:id/save-summary', adminSubadminOnly, manageProject, saveDescriptionSummary);

// ===== NEW: Approval Workflow =====
router.put('/:id/stages/:stageId/submit-approval', adminSubadminOnly, manageProject, submitStageForApproval);
router.put('/:id/stages/:stageId/subadmin-review', adminSubadminOnly, manageProject, subadminReviewStage);
router.put('/:id/stages/:stageId/admin-approve', adminOnly, adminApproveStage);

// ===== NEW: Stage Visibility & Payment Linking =====
router.put('/:id/stages/:stageId/visibility', adminOnly, manageProject, toggleStageVisibility);
router.put('/:id/stages/:stageId/link-payment', adminOnly, manageProject, linkPaymentToStage);
router.put('/:id/stages/:stageId/holder', adminSubadminOnly, manageProject, updateStageHolder);

// ===== NEW: Asset Requests =====
router.post('/:id/stages/:stageId/asset-requests', adminSubadminOnly, manageProject, addAssetRequest);
router.put('/:id/stages/:stageId/asset-requests/:assetId', (req, res, next) => {
    const stage = req.project.stages.id(req.params.stageId);
    const asset = stage?.assetRequests.id(req.params.assetId);
    if (!asset) return res.status(404).json({ success: false, error: 'Asset request not found' });
    if (stage.approved) return res.status(409).json({ success: false, error: 'Approved stage assets cannot be changed' });
    if (req.project.isActive === false) return res.status(409).json({ success: false, error: 'This project is archived' });
    if (!canManageProject(req.user, req.project) && req.user.role !== 'client') {
        return res.status(403).json({ success: false, error: 'Only the project manager or client can submit this asset' });
    }
    next();
}, upload.single('file'), updateAssetRequest);
router.delete('/:id/stages/:stageId/asset-requests/:assetId', adminSubadminOnly, manageProject, deleteAssetRequest);

// ===== NEW: Stage PDF Data =====
router.get('/:id/stages/:stageId/pdf-data', internalOnly, getStagePdfData);

// ===== NEW: Maintenance Mode =====
router.put('/:id/maintenance', adminOnly, enterMaintenanceMode);

module.exports = router;
