const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const {
    getDocuments,
    getDocument,
    createDocument,
    updateDocument,
    approveDocument,
    deleteDocument,
    generateQuotation,
    generateHandover,
    generateDocumentWithAI,
    shareDocument,
    sendEmailNotification
} = require('../controllers/document.controller');

const { protect, adminOnly, adminSubadminOnly } = require('../middleware/auth.middleware');
const { handleValidation } = require('../middleware/validation.middleware');
const Document = require('../models/Document.model');
const { projectParam, projectBody, manageProject, resourceParam } = require('../middleware/projectAccess.middleware');
const { checkDocument, checkDocumentType } = require('../services/documentPolicy');

const createDocValidation = [
    body('project').notEmpty().withMessage('Project is required'),
    body('type').isIn(['requirement', 'quotation', 'agreement', 'design-brief', 'handover']).withMessage('Invalid document type'),
    body('title').trim().notEmpty().withMessage('Document title is required')
];

router.use(protect);
router.param('projectId', projectParam);
router.param('id', resourceParam(Document, { clientAllowed: true, check: checkDocument }));

router.get('/project/:projectId', getDocuments);
router.post('/generate-ai', adminSubadminOnly, projectBody, manageProject, checkDocumentType, generateDocumentWithAI);
router.post('/generate-quotation/:projectId', adminOnly, generateQuotation);
router.post('/generate-handover/:projectId', adminOnly, generateHandover);
router.post('/send-notification', adminOnly, sendEmailNotification);
router.post('/:id/share', adminSubadminOnly, shareDocument);

router.route('/')
    .post(adminSubadminOnly, createDocValidation, handleValidation, projectBody, manageProject, checkDocumentType, createDocument);

router.route('/:id')
    .get(getDocument)
    .put(adminSubadminOnly, updateDocument)
    .delete(adminOnly, deleteDocument);

router.put('/:id/approve', adminOnly, approveDocument);

module.exports = router;
