const express = require('express');
const router = express.Router();
const { protect, adminSubadminOnly } = require('../middleware/auth.middleware');
const {
    createLead,
    getLeads,
    getLead,
    updateLead,
    deleteLead,
    uploadDocument,
    updateDocument,
    previewDocument,
    previewDocumentText,
    downloadDocument,
    deleteDocument,
    convertToProject,
    uploadMiddleware,
    uploadSingleMiddleware
} = require('../controllers/lead.controller');

// Protect all routes
router.use(protect);
router.use(adminSubadminOnly);

// ======================== LEAD CRUD ROUTES ========================

// @route   POST /api/leads
// @desc    Create new lead (with optional file upload)
// @access  Private/Admin/SubAdmin
router.post('/', uploadMiddleware, createLead);

// @route   GET /api/leads
// @desc    Get all leads with filtering
// @access  Private/Admin/SubAdmin
router.get('/', getLeads);

// @route   GET /api/leads/:id
// @desc    Get single lead
// @access  Private
router.get('/:id', getLead);

// @route   PUT /api/leads/:id
// @desc    Update lead
// @access  Private/Admin/SubAdmin
router.put('/:id', updateLead);

// @route   DELETE /api/leads/:id
// @desc    Delete lead
// @access  Private/Admin/SubAdmin
router.delete('/:id', deleteLead);

// ======================== DOCUMENT ROUTES ========================

// @route   POST /api/leads/:id/upload
// @desc    Upload document(s) to lead
// @access  Private
router.post('/:id/upload', uploadMiddleware, uploadDocument);

// @route   GET /api/leads/:id/documents/:docId/preview
// @desc    Preview lead document inline
// @access  Private/Admin/SubAdmin
router.get('/:id/documents/:docId/preview', previewDocument);

// @route   GET /api/leads/:id/documents/:docId/preview-text
// @desc    Extract text preview for TXT, DOC, and DOCX lead documents
// @access  Private/Admin/SubAdmin
router.get('/:id/documents/:docId/preview-text', previewDocumentText);

// @route   GET /api/leads/:id/documents/:docId/download
// @desc    Download lead document
// @access  Private/Admin/SubAdmin
router.get('/:id/documents/:docId/download', downloadDocument);

// @route   PUT /api/leads/:id/documents/:docId
// @desc    Rename or replace document on lead
// @access  Private/Admin/SubAdmin
router.put('/:id/documents/:docId', uploadSingleMiddleware, updateDocument);

// @route   DELETE /api/leads/:id/documents/:docId
// @desc    Delete document from lead
// @access  Private/Admin/SubAdmin
router.delete('/:id/documents/:docId', deleteDocument);

// ======================== CONVERSION ROUTES ========================

// @route   POST /api/leads/:id/convert-to-project
// @desc    Convert lead to project
// @access  Private/Admin/SubAdmin
router.post('/:id/convert-to-project', convertToProject);

module.exports = router;
