const Lead = require('../models/Lead.model');
const Project = require('../models/Project.model');
const User = require('../models/User.model');
const { Activity } = require('../models/Activity.model');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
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

const fileFilter = (req, file, cb) => {
    const allowedMimes = ['application/msword', 
                         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                         'application/pdf',
                         'text/plain'];
    const allowedExts = ['.doc', '.docx', '.pdf', '.txt'];
    
    const ext = path.extname(file.originalname).toLowerCase();
    
    if (allowedMimes.includes(file.mimetype) && allowedExts.includes(ext)) {
        cb(null, true);
    } else {
        cb(new Error('Only DOC, DOCX, PDF, and TXT files are allowed'), false);
    }
};

const upload = multer({
    storage,
    fileFilter,
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB
});

exports.uploadMiddleware = upload.array('documents', 10); // Max 10 files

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

        // Search by company or email
        if (req.query.search) {
            query.$or = [
                { company: { $regex: req.query.search, $options: 'i' } },
                { email: { $regex: req.query.search, $options: 'i' } },
                { firstName: { $regex: req.query.search, $options: 'i' } }
            ];
        }

        // Filter by conversion status
        if (req.query.converted === 'true') {
            query.convertedToProjectId = { $ne: null };
        } else if (req.query.converted === 'false') {
            query.convertedToProjectId = null;
        }

        query = applyLeadVisibilityQuery(req.user, query);

        const leads = await Lead.find(query)
            .populate('createdBy', 'name email')
            .populate('assignedTo', 'name email')
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: leads.length,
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
        const filePath = path.join(__dirname, '../public', attachment.filePath);
        if (fs.existsSync(filePath)) {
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
