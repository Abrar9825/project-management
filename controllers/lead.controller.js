const Lead = require('../models/Lead.model');
const Project = require('../models/Project.model');
const User = require('../models/User.model');
const { Activity } = require('../models/Activity.model');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { randomUUID } = require('crypto');

// ======================== MULTER CONFIGURATION ========================

// Ensure lead uploads directory exists
const leadUploadsDir = path.join(__dirname, '../public/uploads/leads');
if (!fs.existsSync(leadUploadsDir)) {
    fs.mkdirSync(leadUploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, leadUploadsDir);
    },
    filename: (req, file, cb) => {
        const leadId = req.params.id || 'new';
        const timestamp = randomUUID();
        const ext = path.extname(file.originalname);
        cb(null, `${leadId}_${timestamp}${ext}`);
    }
});

const ALLOWED_MIMES = new Map([
    ['.doc', ['application/msword', 'application/octet-stream']],
    ['.docx', ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/octet-stream']],
    ['.pdf', ['application/pdf']],
    ['.txt', ['text/plain']],
    ['.jpg', ['image/jpeg']],
    ['.jpeg', ['image/jpeg']],
    ['.png', ['image/png']],
    ['.gif', ['image/gif']],
    ['.webp', ['image/webp']]
]);

const CONTENT_TYPES = {
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp'
};

const fileFilter = (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedMimes = ALLOWED_MIMES.get(ext);
    if (allowedMimes && allowedMimes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error('Only images (JPG, PNG, GIF, WEBP), PDF, DOC, DOCX, and TXT files are allowed'), false);
    }
};

const upload = multer({
    storage,
    fileFilter,
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB
});

exports.uploadMiddleware = upload.array('documents', 10); // Max 10 files
exports.uploadSingleMiddleware = upload.single('document');

const resolveAttachmentPath = (attachment) => {
    const fileName = path.basename(String(attachment?.filePath || ''));
    if (!fileName) return null;
    const absolutePath = path.resolve(leadUploadsDir, fileName);
    return absolutePath.startsWith(leadUploadsDir + path.sep) ? absolutePath : null;
};

const sanitizeDisplayName = (input, fallbackExt = '') => {
    const cleaned = path.basename(String(input || '').trim())
        .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_')
        .trim()
        .slice(0, 180);
    if (!cleaned) return '';
    return fallbackExt && !path.extname(cleaned) ? cleaned + fallbackExt : cleaned;
};

const decodeXmlEntities = (value) => value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(parseInt(num, 10)))
    .replace(/&amp;/g, '&');

// Read word/document.xml via the ZIP central directory so data-descriptor DOCX files work without extra deps.
const readZipEntry = (buffer, targetName) => {
    let eocdOffset = -1;
    const minOffset = Math.max(0, buffer.length - 65557);
    for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
        if (buffer.readUInt32LE(i) === 0x06054b50) { eocdOffset = i; break; }
    }
    if (eocdOffset === -1) return null;
    const entryCount = buffer.readUInt16LE(eocdOffset + 10);
    let offset = buffer.readUInt32LE(eocdOffset + 16);
    for (let i = 0; i < entryCount && offset + 46 <= buffer.length; i += 1) {
        if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
        const method = buffer.readUInt16LE(offset + 10);
        const compressedSize = buffer.readUInt32LE(offset + 20);
        const nameLen = buffer.readUInt16LE(offset + 28);
        const extraLen = buffer.readUInt16LE(offset + 30);
        const commentLen = buffer.readUInt16LE(offset + 32);
        const localHeaderOffset = buffer.readUInt32LE(offset + 42);
        const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLen);
        offset += 46 + nameLen + extraLen + commentLen;
        if (name !== targetName) continue;
        if (localHeaderOffset + 30 > buffer.length) return null;
        const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
        const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const dataEnd = dataStart + compressedSize;
        if (dataEnd > buffer.length) return null;
        const slice = buffer.subarray(dataStart, dataEnd);
        if (method === 0) return slice;
        if (method === 8) return zlib.inflateRawSync(slice, { maxOutputLength: 10 * 1024 * 1024 });
        return null;
    }
    return null;
};

const extractDocxText = (filePath) => {
    const buffer = fs.readFileSync(filePath);
    const xmlBuffer = readZipEntry(buffer, 'word/document.xml');
    if (!xmlBuffer) return '';
    const xml = xmlBuffer.toString('utf8')
        .replace(/<w:tab\/>/g, '\t')
        .replace(/<w:br[^>]*\/>/g, '\n')
        .replace(/<\/w:p>/g, '\n')
        .replace(/<\/w:tr>/g, '\n')
        .replace(/<\/w:tc>/g, '\t');
    return decodeXmlEntities(xml.replace(/<[^>]+>/g, ''))
        .replace(/\r/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, 100000);
};

// Best-effort text extraction for legacy binary .doc files.
const extractLegacyDocText = (filePath) => {
    const buffer = fs.readFileSync(filePath);
    const asciiRuns = buffer.toString('latin1').match(/[\x20-\x7e\r\n\t]{20,}/g) || [];
    const filtered = asciiRuns
        .map(s => s.trim())
        .filter(s => /[a-zA-Z]{3,}\s+[a-zA-Z]{2,}/.test(s) && !/^Root Entry|Word\.Document|Microsoft Office|Normal\.dotm|Times New Roman|Calibri/.test(s));
    return filtered.join('\n\n').slice(0, 50000);
};

const isAdminUser = (user) => user && user.role === 'admin';

const canAccessLead = (user, lead) => {
    if (!user || !lead) {
        return false;
    }

    if (isAdminUser(user)) {
        return true;
    }

    if (user.role === 'subadmin') {
        return String(lead.createdBy) === String(user.id);
    }

    return false;
};

const applyLeadVisibilityQuery = (user, query = {}) => {
    if (user && user.role === 'subadmin') {
        query.createdBy = user.id;
    }

    return query;
};

// ======================== CONTROLLER FUNCTIONS ========================

// @desc    Create a new lead
// @route   POST /api/leads
// @access  Private/Admin/SubAdmin
exports.createLead = async (req, res) => {
    try {
        const { firstName, lastName, company, email, phone, description, projectType, budget, leadSource } = req.body;

        // Validate required fields
        if (!firstName || !company || !email) {
            return res.status(400).json({
                success: false,
                error: 'firstName, company, and email are required'
            });
        }

        // Process uploaded files
        let attachments = [];
        if (req.files && req.files.length > 0) {
            attachments = req.files.map(file => ({
                filename: file.filename,
                originalName: file.originalname,
                mimeType: file.mimetype,
                size: file.size,
                filePath: `/uploads/leads/${file.filename}`,
                uploadedBy: req.user.id
            }));
        }

        const lead = await Lead.create({
            firstName,
            lastName,
            company,
            email,
            phone,
            description,
            projectType,
            budget,
            leadSource,
            attachments,
            createdBy: req.user.id,
            status: 'new'
        });

        // Log activity
        await Activity.create({
            user: req.user.id,
            userName: req.user.name,
            action: `created new lead for ${company}`,
            icon: '📌',
            type: 'lead'
        });

        res.status(201).json({
            success: true,
            data: lead
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Get all leads
// @route   GET /api/leads
// @access  Private/Admin/SubAdmin
exports.getLeads = async (req, res) => {
    try {
        let query = {};

        // Filter by status
        if (req.query.status) {
            query.status = req.query.status;
        }

        // Search by company, email, or name
        if (req.query.search) {
            const safeSearch = String(req.query.search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.$or = [
                { company: { $regex: safeSearch, $options: 'i' } },
                { email: { $regex: safeSearch, $options: 'i' } },
                { firstName: { $regex: safeSearch, $options: 'i' } },
                { lastName: { $regex: safeSearch, $options: 'i' } }
            ];
        }

        // Filter by conversion status
        if (req.query.converted === 'true') {
            query.convertedToProjectId = { $ne: null };
        } else if (req.query.converted === 'false') {
            query.convertedToProjectId = null;
        }

        query = applyLeadVisibilityQuery(req.user, query);

        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
        const [leads, total] = await Promise.all([
            Lead.find(query)
                .populate('createdBy', 'name email')
                .populate('assignedTo', 'name email')
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Lead.countDocuments(query)
        ]);

        res.status(200).json({
            success: true,
            count: leads.length,
            total,
            page,
            pages: Math.max(1, Math.ceil(total / limit)),
            limit,
            data: leads
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Get single lead
// @route   GET /api/leads/:id
// @access  Private
exports.getLead = async (req, res) => {
    try {
        let lead = await Lead.findById(req.params.id);

        if (!lead) {
            return res.status(404).json({
                success: false,
                error: 'Lead not found'
            });
        }

        if (!canAccessLead(req.user, lead)) {
            return res.status(403).json({
                success: false,
                error: 'Not authorized to access this lead'
            });
        }

        lead = await lead.populate('createdBy', 'name email');
        lead = await lead.populate('assignedTo', 'name email');
        lead = await lead.populate('convertedToProjectId', 'name');

        res.status(200).json({
            success: true,
            data: lead
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Update lead
// @route   PUT /api/leads/:id
// @access  Private/Admin/SubAdmin
exports.updateLead = async (req, res) => {
    try {
        const { firstName, lastName, company, email, phone, description, projectType, budget, status, assignedTo } = req.body;

        let lead = await Lead.findById(req.params.id);

        if (!lead) {
            return res.status(404).json({
                success: false,
                error: 'Lead not found'
            });
        }

        if (!canAccessLead(req.user, lead)) {
            return res.status(403).json({
                success: false,
                error: 'Not authorized to update this lead'
            });
        }

        // Update fields
        if (firstName) lead.firstName = firstName;
        if (lastName) lead.lastName = lastName;
        if (company) lead.company = company;
        if (email) lead.email = email;
        if (phone) lead.phone = phone;
        if (description) lead.description = description;
        if (projectType) lead.projectType = projectType;
        if (budget !== undefined) lead.budget = budget;

        // Handle status change
        if (status && status !== lead.status) {
            lead.status = status;
            lead.lastStatusChange = new Date();
        }

        // Handle assignment
        if (assignedTo) {
            lead.assignedTo = assignedTo;
            const assignedUser = await User.findById(assignedTo);
            lead.assignedByName = assignedUser ? assignedUser.name : '';
            lead.assignedDate = new Date();
        }

        lead = await lead.save();

        // Log activity
        await Activity.create({
            user: req.user.id,
            userName: req.user.name,
            action: `updated lead for ${lead.company}`,
            icon: '📝',
            type: 'lead'
        });

        res.status(200).json({
            success: true,
            data: lead
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Delete lead
// @route   DELETE /api/leads/:id
// @access  Private/Admin/SubAdmin
exports.deleteLead = async (req, res) => {
    try {
        const lead = await Lead.findById(req.params.id);

        if (!lead) {
            return res.status(404).json({
                success: false,
                error: 'Lead not found'
            });
        }

        if (!canAccessLead(req.user, lead)) {
            return res.status(403).json({
                success: false,
                error: 'Not authorized to delete this lead'
            });
        }

        await lead.deleteOne();

        // Delete attached files
        if (lead.attachments && lead.attachments.length > 0) {
            lead.attachments.forEach(attachment => {
                const filePath = path.join(__dirname, '../public', attachment.filePath);
                if (fs.existsSync(filePath)) {
                    fs.unlinkSync(filePath);
                }
            });
        }

        // Log activity
        await Activity.create({
            user: req.user.id,
            userName: req.user.name,
            action: `deleted lead for ${lead.company}`,
            icon: '🗑️',
            type: 'lead'
        });

        res.status(200).json({
            success: true,
            message: 'Lead deleted successfully'
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Upload document to lead
// @route   POST /api/leads/:id/upload
// @access  Private
exports.uploadDocument = async (req, res) => {
    try {
        const lead = await Lead.findById(req.params.id);

        if (!lead) {
            return res.status(404).json({
                success: false,
                error: 'Lead not found'
            });
        }

        if (!canAccessLead(req.user, lead)) {
            return res.status(403).json({
                success: false,
                error: 'Not authorized to upload documents for this lead'
            });
        }

        if (!req.files || req.files.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'No files uploaded'
            });
        }

        // Add files to attachments
        const newAttachments = req.files.map(file => ({
            filename: file.filename,
            originalName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
            filePath: `/uploads/leads/${file.filename}`,
            uploadedBy: req.user.id
        }));

        lead.attachments.push(...newAttachments);
        await lead.save();

        res.status(200).json({
            success: true,
            message: `${req.files.length} file(s) uploaded successfully`,
            data: lead
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Update (rename / replace) document on lead
// @route   PUT /api/leads/:id/documents/:docId
// @access  Private/Admin/SubAdmin
exports.updateDocument = async (req, res) => {
    const cleanupUploaded = () => {
        if (req.file && req.file.path && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
    };
    try {
        const lead = await Lead.findById(req.params.id);
        if (!lead) { cleanupUploaded(); return res.status(404).json({ success: false, error: 'Lead not found' }); }
        if (!canAccessLead(req.user, lead)) { cleanupUploaded(); return res.status(403).json({ success: false, error: 'Not authorized to update documents for this lead' }); }

        const attachment = lead.attachments.id(req.params.docId);
        if (!attachment) { cleanupUploaded(); return res.status(404).json({ success: false, error: 'Document not found' }); }

        const oldPath = resolveAttachmentPath(attachment);
        const targetExt = req.file
            ? path.extname(req.file.originalname).toLowerCase()
            : path.extname(attachment.originalName || attachment.filename || '').toLowerCase();

        if (req.file) {
            attachment.filename = req.file.filename;
            attachment.originalName = sanitizeDisplayName(req.body.originalName || req.file.originalname, targetExt) || req.file.originalname;
            attachment.mimeType = req.file.mimetype;
            attachment.size = req.file.size;
            attachment.filePath = `/uploads/leads/${req.file.filename}`;
            attachment.uploadedAt = new Date();
            attachment.uploadedBy = req.user.id;
        } else if (req.body.originalName !== undefined) {
            const nextName = sanitizeDisplayName(req.body.originalName, targetExt);
            if (!nextName) return res.status(400).json({ success: false, error: 'Document name is required' });
            attachment.originalName = nextName;
        } else {
            return res.status(400).json({ success: false, error: 'Provide a new document name or replacement file' });
        }

        await lead.save();
        if (req.file && oldPath && oldPath !== resolveAttachmentPath(attachment) && fs.existsSync(oldPath)) {
            fs.unlinkSync(oldPath);
        }

        res.status(200).json({ success: true, message: 'Document updated successfully', data: lead });
    } catch (err) {
        cleanupUploaded();
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Preview lead document inline (images, PDF, TXT)
// @route   GET /api/leads/:id/documents/:docId/preview
// @access  Private/Admin/SubAdmin
exports.previewDocument = async (req, res) => {
    try {
        const lead = await Lead.findById(req.params.id);
        if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
        if (!canAccessLead(req.user, lead)) return res.status(403).json({ success: false, error: 'Not authorized to view this document' });

        const attachment = lead.attachments.id(req.params.docId);
        if (!attachment) return res.status(404).json({ success: false, error: 'Document not found' });

        const filePath = resolveAttachmentPath(attachment);
        if (!filePath || !fs.existsSync(filePath)) return res.status(404).json({ success: false, error: 'File not found on server' });

        const ext = path.extname(attachment.originalName || attachment.filename || '').toLowerCase();
        const contentType = CONTENT_TYPES[ext] || attachment.mimeType || 'application/octet-stream';
        const safeName = sanitizeDisplayName(attachment.originalName || attachment.filename, ext) || 'document';

        res.set('Cache-Control', 'private, no-store');
        res.set('X-Content-Type-Options', 'nosniff');
        // Allow same-origin iframe embedding so PDFs preview cleanly inside the Drive-style viewer.
        res.set('X-Frame-Options', 'SAMEORIGIN');
        res.set('Content-Security-Policy', "frame-ancestors 'self'");
        res.set('Content-Type', contentType);
        res.set('Content-Disposition', `inline; filename="${safeName.replace(/"/g, '')}"`);
        res.sendFile(filePath);
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Extract text preview for TXT, DOCX, and DOC lead documents
// @route   GET /api/leads/:id/documents/:docId/preview-text
// @access  Private/Admin/SubAdmin
exports.previewDocumentText = async (req, res) => {
    try {
        const lead = await Lead.findById(req.params.id);
        if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
        if (!canAccessLead(req.user, lead)) return res.status(403).json({ success: false, error: 'Not authorized to view this document' });

        const attachment = lead.attachments.id(req.params.docId);
        if (!attachment) return res.status(404).json({ success: false, error: 'Document not found' });

        const filePath = resolveAttachmentPath(attachment);
        if (!filePath || !fs.existsSync(filePath)) return res.status(404).json({ success: false, error: 'File not found on server' });

        const ext = path.extname(attachment.originalName || attachment.filename || '').toLowerCase();
        let text = '';
        if (ext === '.txt') {
            text = fs.readFileSync(filePath, 'utf8').slice(0, 100000);
        } else if (ext === '.docx') {
            try { text = extractDocxText(filePath); } catch { text = ''; }
        } else if (ext === '.doc') {
            try { text = extractLegacyDocText(filePath); } catch { text = ''; }
        } else {
            return res.status(400).json({ success: false, error: 'Text preview is only available for TXT, DOC, and DOCX files' });
        }

        res.status(200).json({ success: true, data: { ext, name: attachment.originalName || attachment.filename, text } });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Download lead document with its current display name
// @route   GET /api/leads/:id/documents/:docId/download
// @access  Private/Admin/SubAdmin
exports.downloadDocument = async (req, res) => {
    try {
        const lead = await Lead.findById(req.params.id);
        if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
        if (!canAccessLead(req.user, lead)) return res.status(403).json({ success: false, error: 'Not authorized to download this document' });

        const attachment = lead.attachments.id(req.params.docId);
        if (!attachment) return res.status(404).json({ success: false, error: 'Document not found' });

        const filePath = resolveAttachmentPath(attachment);
        if (!filePath || !fs.existsSync(filePath)) return res.status(404).json({ success: false, error: 'File not found on server' });

        const ext = path.extname(attachment.filePath || '').toLowerCase();
        const downloadName = sanitizeDisplayName(attachment.originalName || attachment.filename, ext) || path.basename(filePath);
        res.set('Cache-Control', 'private, no-store');
        res.set('X-Content-Type-Options', 'nosniff');
        res.download(filePath, downloadName, (error) => {
            if (error && !res.headersSent) res.status(500).json({ success: false, error: 'Failed to download document' });
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Delete document from lead
// @route   DELETE /api/leads/:id/documents/:docId
// @access  Private/Admin/SubAdmin
exports.deleteDocument = async (req, res) => {
    try {
        const lead = await Lead.findById(req.params.id);

        if (!lead) {
            return res.status(404).json({
                success: false,
                error: 'Lead not found'
            });
        }

        if (!canAccessLead(req.user, lead)) {
            return res.status(403).json({
                success: false,
                error: 'Not authorized to delete documents from this lead'
            });
        }

        const attachment = lead.attachments.id(req.params.docId);

        if (!attachment) {
            return res.status(404).json({
                success: false,
                error: 'Document not found'
            });
        }

        // Delete file from filesystem
        const filePath = resolveAttachmentPath(attachment);
        if (filePath && fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }

        // Remove from database
        lead.attachments.id(req.params.docId).deleteOne();
        await lead.save();

        res.status(200).json({
            success: true,
            message: 'Document deleted successfully',
            data: lead
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Convert lead to project
// @route   POST /api/leads/:id/convert-to-project
// @access  Private/Admin/SubAdmin
exports.convertToProject = async (req, res, next) => {
    const session = await require('mongoose').startSession();
    let project;
    let lead;
    let created = false;
    try {
        await session.withTransaction(async () => {
            lead = await Lead.findById(req.params.id).session(session);
            if (!lead) return require('../services/accessPolicy').fail(404, 'Lead not found');
            if (!canAccessLead(req.user, lead)) return require('../services/accessPolicy').fail(403, 'You do not have access to this lead');
            if (lead.convertedToProjectId) {
                project = await Project.findById(lead.convertedToProjectId).session(session);
                if (!project) return require('../services/accessPolicy').fail(409, 'The linked project needs administrator reconciliation');
                return;
            }
            const { projectName, team, totalAmount, priority, dueDate } = req.body;
            const { fail, getId } = require('../services/accessPolicy');
            if (!projectName || !String(projectName).trim()) fail(400, 'Project name is required');
            if (req.user.role !== 'admin' && ['advancePercent', 'milestones', 'paymentTerms', 'paymentMedium'].some(field => req.body[field] !== undefined)) {
                fail(403, 'Only an admin can configure payment schedules');
            }
            const requestedTeam = Array.isArray(team) ? [...team] : [];
            const owner = await User.findById(lead.createdBy).session(session);
            if (owner?.isActive && ['admin', 'subadmin'].includes(owner.role) &&
                !requestedTeam.some(member => member.role === 'Project Manager' && getId(member.user) === getId(owner))) {
                requestedTeam.push({ user: owner._id, role: 'Project Manager' });
            }
            const safeTeam = await require('../services/teamService').normalizeTeam(requestedTeam, req.user);
            const clientUser = await User.findOne({ email: lead.email.toLowerCase(), role: 'client', isActive: true }).session(session);
            [project] = await Project.create([{
                name: String(projectName).trim(), client: [lead.firstName, lead.lastName].filter(Boolean).join(' '),
                type: lead.projectType, priority: priority || 'medium', startDate: new Date(),
                dueDate: dueDate || new Date(Date.now() + 30 * 86400000), description: lead.description,
                totalAmount: totalAmount ?? lead.budget ?? 0, team: safeTeam, stages: require('../services/projectDefaults'),
                createdBy: lead.createdBy, sourceLead: lead._id,
                clientAccess: { enabled: !!clientUser, users: clientUser ? [clientUser._id] : [],
                    clientName: [lead.firstName, lead.lastName].filter(Boolean).join(' '), clientEmail: lead.email }
            }], { session });
            lead.convertedToProjectId = project._id;
            lead.convertedDate = new Date();
            lead.status = 'converted';
            await lead.save({ session });
            await Activity.create([{
                project: project._id, user: req.user.id, userName: req.user.name,
                action: 'converted lead "' + lead.company + '" to project "' + project.name + '"', type: 'lead'
            }], { session });
            created = true;
        });
        res.status(created ? 201 : 200).json({ success: true, message: created ? 'Lead converted to project' : 'Lead is already converted',
            data: { lead, project: require('../services/accessPolicy').serializeProject(project, req.user) } });
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
};
