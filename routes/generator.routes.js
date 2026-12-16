const express = require('express');
const router = express.Router();

const {
    generateDocument,
    generateAll,
    regenerateDocument,
    getDocumentCenter,
    sendToClient,
    getClientDocuments,
    generateMonthlyReportRecord,
    getMonthlyReports,
    summarizeDescription
} = require('../controllers/generator.controller');

const { protect, adminOnly, adminSubadminOnly } = require('../middleware/auth.middleware');
const Document = require('../models/Document.model');
const { projectParam, manageProject, resourceParam } = require('../middleware/projectAccess.middleware');
const { checkDocument, checkDocumentType } = require('../services/documentPolicy');

router.use(protect);
router.param('projectId', projectParam);
router.param('docId', resourceParam(Document, { check: checkDocument }));

// Summarize description
router.post('/summarize', adminSubadminOnly, summarizeDescription);

// Document Center - All documents for a project
router.get('/:projectId/documents', getDocumentCenter);

// Client-visible documents
router.get('/:projectId/client-documents', getClientDocuments);

// Monthly reports
router.get('/:projectId/monthly-reports', adminOnly, getMonthlyReports);
router.post('/:projectId/monthly-report', adminOnly, manageProject, generateMonthlyReportRecord);

// Generate specific document type
router.post('/:projectId/generate/:docType', adminOnly, manageProject, generateDocument);

// Generate ALL documents
router.post('/:projectId/generate-all', adminOnly, manageProject, generateAll);

// Regenerate a document type
router.post('/:projectId/regenerate/:docType', adminOnly, manageProject, regenerateDocument);

// Send document to client
router.put('/documents/:docId/send-to-client', adminOnly, sendToClient);

module.exports = router;
