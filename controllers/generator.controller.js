const Document = require('../models/Document.model');
const Project = require('../models/Project.model');
const { ClientPayment } = require('../models/Payment.model');
const Task = require('../models/Task.model');
const TimeLog = require('../models/TimeLog.model');
const Feedback = require('../models/Feedback.model');
const Meeting = require('../models/Meeting.model');
const MonthlyReport = require('../models/MonthlyReport.model');
const { Activity } = require('../models/Activity.model');
const DocumentGenerator = require('../services/documentGenerator');
const AIService = require('../services/aiService');
const { documentScope, teamTypes } = require('../services/documentPolicy');
const { sendDocumentSharedEmail } = require('../services/emailService');


// @desc    Generate a specific document type
// @route   POST /api/generator/:projectId/generate/:docType
// @access  Private/Admin/SubAdmin
exports.generateDocument = async (req, res) => {
    try {
        const project = await Project.findById(req.params.projectId)
            .populate('team.user', 'name email');
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        const docType = req.params.docType;
        let doc;

        switch (docType) {
            case 'contract':
                doc = await DocumentGenerator.generateContract(project, req.user);
                break;
            case 'welcome-doc':
                doc = await DocumentGenerator.generateWelcomeDoc(project, req.user);
                break;
            case 'payment-plan':
                doc = await DocumentGenerator.generatePaymentPlan(project, req.user);
                break;
            case 'client-access-sheet':
                doc = await DocumentGenerator.generateClientAccessSheet(project, req.user);
                break;
            case 'fulfillment-plan':
                doc = await DocumentGenerator.generateFulfillmentPlan(project, req.user);
                break;
            case 'tracking-sheet':
                doc = await DocumentGenerator.generateTrackingSheet(project, req.user);
                break;
            case 'monthly-report':
                doc = await DocumentGenerator.generateMonthlyReport(project, req.user, req.body.month, req.body.year);
                break;
            case 'stage-summary':
                if (!req.body.stageId) return res.status(400).json({ success: false, error: 'stageId is required' });
                doc = await DocumentGenerator.generateStageSummary(project, req.body.stageId, req.user);
                break;
            case 'handover':
                doc = await DocumentGenerator.generateHandoverKit(project, req.user);
                break;
            case 'maintenance-agreement':
                doc = await DocumentGenerator.generateMaintenanceAgreement(project, req.user);
                break;
            default:
                return res.status(400).json({ success: false, error: `Unknown document type: ${docType}` });
        }

        res.status(201).json({ success: true, data: doc });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Generate ALL documents for a project
// @route   POST /api/generator/:projectId/generate-all
// @access  Private/Admin
exports.generateAll = async (req, res) => {
    try {
        const project = await Project.findById(req.params.projectId)
            .populate('team.user', 'name email');
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        const results = await DocumentGenerator.generateAll(project, req.user);

        res.status(201).json({ success: true, data: results });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Regenerate a document (delete old + create new)
// @route   POST /api/generator/:projectId/regenerate/:docType
// @access  Private/Admin/SubAdmin
exports.regenerateDocument = async (req, res) => {
    try {
        const project = await Project.findById(req.params.projectId)
            .populate('team.user', 'name email');
        if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

        const docType = req.params.docType;

        // Delete existing documents of this type

        // Generate new one
        let doc;
        switch (docType) {
            case 'contract':
                doc = await DocumentGenerator.generateContract(project, req.user);
                break;
            case 'welcome-doc':
                doc = await DocumentGenerator.generateWelcomeDoc(project, req.user);
                break;
            case 'payment-plan':
                doc = await DocumentGenerator.generatePaymentPlan(project, req.user);
                break;
            case 'client-access-sheet':
                doc = await DocumentGenerator.generateClientAccessSheet(project, req.user);
                break;
            case 'fulfillment-plan':
                doc = await DocumentGenerator.generateFulfillmentPlan(project, req.user);
                break;
            case 'tracking-sheet':
                doc = await DocumentGenerator.generateTrackingSheet(project, req.user);
                break;
            case 'monthly-report':
                doc = await DocumentGenerator.generateMonthlyReport(project, req.user, req.body.month, req.body.year);
                break;
            case 'handover':
                doc = await DocumentGenerator.generateHandoverKit(project, req.user);
                break;
            case 'maintenance-agreement':
                doc = await DocumentGenerator.generateMaintenanceAgreement(project, req.user);
                break;
            default:
                return res.status(400).json({ success: false, error: `Unknown document type: ${docType}` });
        }

        res.status(201).json({ success: true, data: doc });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Get all generated documents for a project (Document Center)
// @route   GET /api/generator/:projectId/documents
// @access  Private
exports.getDocumentCenter = async (req, res) => {
    try {
        const documents = await Document.find({ $and: [{ project: req.params.projectId }, documentScope(req.user)] })
            .populate('generatedBy', 'name')
            .sort({ createdAt: -1 });

        // Group by type
        const grouped = {};
        documents.forEach(doc => {
            if (!grouped[doc.type]) grouped[doc.type] = [];
            grouped[doc.type].push(doc);
        });

        res.status(200).json({
            success: true,
            count: documents.length,
            data: documents,
            grouped
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Send document to client (mark as sent)
// @route   PUT /api/generator/documents/:docId/send-to-client
// @access  Private/Admin/SubAdmin
exports.sendToClient = async (req, res) => {
    try {
        const doc = await Document.findById(req.params.docId);
        if (!doc) return res.status(404).json({ success: false, error: 'Document not found' });
        if (!teamTypes.includes(doc.type)) return res.status(403).json({ success: false, error: 'Financial and credential documents remain admin-only' });
        if (!['approved', 'sent'].includes(doc.status)) return res.status(409).json({ success: false, error: 'Approve the document before sharing it' });
        const project = req.project;
        if (!project.clientAccess?.enabled || !project.clientAccess.clientEmail) {
            return res.status(409).json({ success: false, error: 'Enable a bound client account before sharing documents' });
        }
        const notification = await sendDocumentSharedEmail(project.clientAccess.clientEmail,
            project.clientAccess.clientName || project.client, { title: doc.title, type: doc.type, project: project._id, projectName: project.name });

        doc.status = 'sent';
        doc.visibility = 'client';
        await doc.save();

        await Activity.create({
            project: doc.project,
            user: req.user.id,
            userName: req.user.name,
            action: `shared "${doc.title}" with client; notification queued`,
            icon: '📧',
            type: 'general'
        });

        res.status(200).json({ success: true, data: doc, notification });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Get client-visible documents for a project
// @route   GET /api/generator/:projectId/client-documents
// @access  Private
exports.getClientDocuments = async (req, res) => {
    try {
        const documents = await Document.find({
            project: req.params.projectId,
            status: { $in: ['sent', 'approved'] },
            visibility: 'client',
            type: { $in: teamTypes }
        }).sort({ createdAt: -1 });

        res.status(200).json({ success: true, count: documents.length, data: documents });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Generate a Monthly Report and save to MonthlyReport collection
// @route   POST /api/generator/:projectId/monthly-report
// @access  Private/Admin/SubAdmin
exports.generateMonthlyReportRecord = async (req, res, next) => {
    try {
        const project = req.project;
        const period = require('../services/reportPeriod')(req.body.month, req.body.year);
        const range = { $gte: period.startDate, $lt: period.endDate };
        const [tasks, timeLogs, payments] = await Promise.all([
            Task.find({ project: project._id, $or: [{ createdAt: range }, { completedAt: range }] }),
            TimeLog.find({ project: project._id, date: range }),
            ClientPayment.find({ project: project._id, $or: [{ date: range }, { dueDate: range }] })
        ]);
        const inPeriod = value => value && new Date(value) >= period.startDate && new Date(value) < period.endDate;
        const completedTasks = tasks.filter(task => inPeriod(task.completedAt));
        const hoursByMember = {};
        for (const log of timeLogs) hoursByMember[log.userName] = (hoursByMember[log.userName] || 0) + Number(log.duration || 0) / 3600;
        const { minorUnits } = require('../services/paymentSchedule');
        const totalReceived = Number(payments.filter(payment => payment.status === 'received' && inPeriod(payment.date))
            .reduce((sum, payment) => sum + minorUnits(payment.amount), 0n)) / 100;
        const totalPending = Number(payments.filter(payment => payment.status === 'pending' && inPeriod(payment.dueDate))
            .reduce((sum, payment) => sum + minorUnits(payment.amount), 0n)) / 100;
        const report = await MonthlyReport.create({
            project: project._id, projectName: project.name, reportMonth: period.month, reportYear: period.year,
            period: { startDate: period.startDate, endDate: period.endDate, timezone: period.timezone },
            snapshotAt: new Date(),
            calculationBasis: 'Period activity is bounded by work, completion, receipt and due dates; endDate is exclusive. Stage progress and task states are current snapshots at generation, not reconstructed month-end states. Historical edits and cancellations of legacy records cannot be reconstructed.',
            stageProgress: project.stages.map(stage => ({ stageName: stage.name, status: stage.status,
                progressPercent: stage.status === 'completed' ? 100 : stage.items?.length ? Math.round(stage.items.filter(item => item.done).length / stage.items.length * 100) : 0 })),
            overallProgress: project.progress,
            tasksSummary: { total: tasks.length, completed: completedTasks.length,
                inProgress: tasks.filter(task => task.status === 'in-progress').length,
                pending: tasks.filter(task => task.status === 'pending').length,
                blocked: tasks.filter(task => task.status === 'blocked').length },
            completedTasks: completedTasks.map(task => ({ title: task.title, completedAt: task.completedAt, assignee: task.assigneeName })),
            hoursSummary: { totalHours: timeLogs.reduce((sum, log) => sum + Number(log.duration || 0), 0) / 3600,
                byMember: Object.entries(hoursByMember).map(([name, hours]) => ({ name, hours })) },
            paymentSummary: { totalAmount: project.totalAmount, received: totalReceived, pending: totalPending,
                overdue: payments.filter(payment => payment.status === 'pending' && inPeriod(payment.dueDate) && require('../services/businessDate').isOverdue(payment.dueDate)).length,
                payments: payments.map(payment => ({ label: payment.displayLabel || payment.label, amount: payment.amount, status: payment.status, date: payment.date })) },
            generatedBy: req.user._id, generatedByName: req.user.name
        });
        res.status(201).json({ success: true, data: report });
    } catch (error) {
        next(error);
    }
};

// @desc    Get monthly reports for a project
// @route   GET /api/generator/:projectId/monthly-reports
// @access  Private
exports.getMonthlyReports = async (req, res) => {
    try {
        const reports = await MonthlyReport.find({ project: req.params.projectId })
            .sort({ reportYear: -1, reportMonth: -1 });

        res.status(200).json({ success: true, count: reports.length, data: reports });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

// @desc    Summarize a project description using AI
// @route   POST /api/generator/summarize
// @access  Private
exports.summarizeDescription = async (req, res) => {
    try {
        const { description, maxLength } = req.body;
        
        if (!description) {
            return res.status(400).json({ success: false, error: 'Description is required' });
        }

        const summary = await AIService.summarizeDescription(description, maxLength || 200);
        
        res.status(200).json({ success: true, data: { summary } });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
};

