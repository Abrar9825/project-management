const mongoose = require('mongoose');
const { ClientPayment, DeveloperPayment } = require('../models/Payment.model');
const Project = require('../models/Project.model');
const User = require('../models/User.model');
const FinancialEvent = require('../models/FinancialEvent.model');
const { Activity } = require('../models/Activity.model');
const { sendPaymentOverdueEmail } = require('../services/emailService');
const { fail, validateId, pick, getId } = require('../services/accessPolicy');
const { minorUnits, buildSchedule } = require('../services/paymentSchedule');
const { isOverdue } = require('../services/businessDate');

const handle = action => async (req, res, next) => {
    try { await action(req, res); } catch (error) { next(error); }
};

const transaction = async action => {
    const session = await mongoose.startSession();
    try { return await session.withTransaction(() => action(session)); } finally { await session.endSession(); }
};

const paymentDate = value => {
    const date = new Date(value || Date.now());
    if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 300000) fail(400, 'Enter a valid payment date that is not in the future');
    return date;
};

const readProject = async (projectId, session) => {
    const project = await Project.findById(validateId(getId(projectId))).session(session || null);
    if (!project) fail(404, 'Project not found');
    if (project.isActive === false) fail(409, 'Restore the project before changing financial records');
    if (session) await Project.updateOne({ _id: project._id }, { $inc: { financialVersion: 1 } }, { session });
    return project;
};

const audit = async (req, record, kind, before, reason, session) => {
    await FinancialEvent.create([{ project: record.project, actor: req.user._id, record: record._id,
        kind, before, after: record.toObject(), reason }], { session });
    await Activity.create([{ project: record.project, user: req.user._id, userName: req.user.name,
        action: kind.replace(/-/g, ' ') + (reason ? ': ' + reason : ''), type: 'payment' }], { session });
};

const notifyDeveloperPayout = async (record, project, developer, session) => {
    if (!developer?.email) return;
    const projectTotal = await DeveloperPayment.aggregate([{ $match: { project: project._id, developer: developer._id, status: 'paid' } },
        { $group: { _id: null, amount: { $sum: '$amount' } } }]).session(session);
    const total = Number(projectTotal[0]?.amount || 0);
    await require('../services/emailService').sendNotificationEmail(developer.email, developer.name, {
        title: 'Developer payment recorded: ' + project.name,
        message: `A payment of INR ${Number(record.amount).toFixed(2)} was recorded for you. Total paid to you on this project: INR ${total.toFixed(2)}.`,
        details: { Project: project.name, Payment: `INR ${Number(record.amount).toFixed(2)}`, 'Project total paid': `INR ${total.toFixed(2)}` },
        link: require('../config/publicUrl').projectUrl(project._id), linkText: 'View project', session,
        eventKey: 'developer-payment:' + record._id
    });
};

exports.generatePaymentSchedule = handle(async (req, res) => {
    const records = await transaction(async session => {
        const project = await readProject(req.params.projectId, session);
        if (await ClientPayment.exists({ project: project._id }).session(session)) fail(409, 'A payment ledger already exists. Existing financial history cannot be replaced.');
        const configFields = ['advancePercent', 'milestones', 'advanceDueDate', 'milestoneDueDate', 'milestonesData', 'paymentTerms'];
        if (Object.keys(req.body).some(field => !configFields.includes(field))) fail(400, 'Unsupported payment schedule fields');
        Object.assign(project, pick(req.body, configFields));
        await project.save({ session });
        const rows = buildSchedule(project, req.user._id);
        const payments = await ClientPayment.create(rows, { session, ordered: true });
        await FinancialEvent.create([{ project: project._id, actor: req.user._id, kind: 'schedule-created',
            after: rows, reason: 'Configured project payment schedule' }], { session });
        await Activity.create([{ project: project._id, user: req.user._id, userName: req.user.name,
            action: 'created the payment schedule', type: 'payment' }], { session });
        return payments;
    });
    res.status(201).json({ success: true, data: records });
});

exports.getClientPayments = handle(async (req, res) => {
    const payments = await ClientPayment.find({ project: validateId(req.params.projectId) }).populate('receivedBy', 'name').sort({ createdAt: 1 });
    const total = payments.filter(payment => payment.status === 'received').reduce((sum, payment) => sum + minorUnits(payment.amount), 0n);
    res.json({ success: true, count: payments.length, total: Number(total) / 100, data: payments });
});

exports.addClientPayment = handle(async (req, res) => {
    const payment = await transaction(async session => {
        const project = await readProject(req.body.project, session);
        const units = minorUnits(req.body.amount);
        if (units <= 0n) fail(400, 'Receipt amount must be positive');
        if (req.body.paymentId) {
            const scheduled = await ClientPayment.findOne({ _id: validateId(req.body.paymentId), project: project._id }).session(session);
            if (!scheduled || scheduled.status !== 'pending') fail(409, 'Select an unpaid scheduled milestone');
            if (minorUnits(scheduled.amount) !== units) fail(400, 'The receipt must match the selected milestone amount');
            const before = scheduled.toObject();
            scheduled.status = 'received';
            scheduled.date = paymentDate(req.body.date);
            scheduled.receivedBy = req.user._id;
            scheduled.note = req.body.note || '';
            await scheduled.save({ session });
            await audit(req, scheduled, 'receipt-recorded', before, scheduled.note, session);
            return scheduled;
        }
        if (await ClientPayment.exists({ project: project._id, status: 'pending' }).session(session)) {
            fail(409, 'Select an existing unpaid milestone instead of creating a duplicate receipt');
        }
        const settled = await ClientPayment.find({ project: project._id, status: 'received' }).session(session);
        if (settled.reduce((sum, record) => sum + minorUnits(record.amount), units) > minorUnits(project.totalAmount || 0)) {
            fail(409, 'This receipt exceeds the agreed project price');
        }
        const [record] = await ClientPayment.create([{ project: project._id, projectName: project.name,
            label: req.body.label || 'Other', amount: Number(units) / 100, date: paymentDate(req.body.date),
            status: 'received', note: req.body.note, receivedBy: req.user._id, createdBy: req.user._id }], { session });
        await audit(req, record, 'receipt-recorded', null, record.note, session);
        return record;
    });
    res.status(201).json({ success: true, data: payment });
});

const updateStatus = (Model, receivedStatus) => handle(async (req, res) => {
    const payment = await transaction(async session => {
        const record = await Model.findById(validateId(req.params.id)).session(session);
        if (!record) fail(404, 'Payment record not found');
        const project = await readProject(record.project, session);
        const allowedFields = ['status', 'date', 'note', ...(Model === ClientPayment ? ['dueDate'] : [])];
        if (Object.keys(req.body).some(field => !allowedFields.includes(field))) fail(400, 'Financial amounts and record ownership are immutable');
        if (!['pending', receivedStatus, 'cancelled'].includes(req.body.status)) fail(400, 'Select a valid payment status');
        if (!String(req.body.note || '').trim()) fail(400, 'A reason or payment reference is required');
        if (record.status === 'cancelled') fail(409, 'Cancelled records cannot be changed; create a new corrective record');
        if (record.status === receivedStatus && req.body.status === 'pending') fail(409, 'A confirmed payment cannot be silently reset to pending; cancel it with a reason');
        const before = record.toObject();
        if (Object.prototype.hasOwnProperty.call(req.body, 'dueDate')) {
            if (record.status !== 'pending') fail(409, 'Only an unpaid milestone can have its due date corrected');
            const value = String(req.body.dueDate);
            const dueDate = new Date(value + 'T00:00:00.000Z');
            if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(dueDate.getTime()) || dueDate.toISOString().slice(0, 10) !== value) fail(400, 'Enter a valid milestone due date');
            record.dueDate = dueDate;
        }
        record.status = req.body.status;
        record.note = req.body.note;
        if (record.status === receivedStatus) {
            record.date = paymentDate(req.body.date);
            if (Model === ClientPayment) record.receivedBy = req.user._id;
        }
        await record.save({ session });
        await audit(req, record, req.body.dueDate && before.status === record.status ? 'payment-due-date-corrected' : 'payment-status-changed', before, record.note, session);
        if (Model === DeveloperPayment && before.status !== 'paid' && record.status === 'paid') {
            const developer = await User.findById(record.developer).session(session);
            await notifyDeveloperPayout(record, project, developer, session);
        }
        return record;
    });
    res.json({ success: true, data: payment });
});

exports.updateClientPayment = updateStatus(ClientPayment, 'received');
exports.updateDeveloperPayment = updateStatus(DeveloperPayment, 'paid');

const cancel = Model => handle(async (req, res) => {
    fail(405, 'Financial records cannot be deleted. Cancel the record with a reason to preserve its audit history.');
});
exports.deleteClientPayment = cancel(ClientPayment);
exports.deleteDeveloperPayment = cancel(DeveloperPayment);

exports.sendOverdueNotice = handle(async (req, res) => {
    const payment = await ClientPayment.findById(validateId(req.params.id));
    if (!payment) fail(404, 'Payment record not found');
    const project = await readProject(payment.project);
    if (payment.status !== 'pending' || !isOverdue(payment.dueDate)) fail(409, 'This milestone is not overdue');
    if (!project.clientAccess?.clientEmail) fail(400, 'No client email is configured');
    const notification = await sendPaymentOverdueEmail(project.clientAccess.clientEmail,
        project.clientAccess.clientName || project.client, payment.toObject(), { id: project._id, name: project.name });
    res.json({ success: true, notification, message: 'Reminder queued for delivery' });
});

exports.getDeveloperPaymentsByProject = handle(async (req, res) => {
    const payments = await DeveloperPayment.find({ project: validateId(req.params.projectId) }).populate('developer', 'name email phone').sort({ date: -1 });
    const total = payments.filter(payment => payment.status === 'paid').reduce((sum, payment) => sum + minorUnits(payment.amount), 0n);
    res.json({ success: true, count: payments.length, total: Number(total) / 100, data: payments });
});

exports.getMyPayments = handle(async (req, res) => {
    const payments = await DeveloperPayment.find({ developer: req.user._id }).sort({ date: -1 });
    res.json({ success: true, count: payments.length, data: payments });
});

exports.addDeveloperPayment = handle(async (req, res) => {
    const payment = await transaction(async session => {
        const project = await readProject(req.body.project, session);
        const developer = await User.findById(validateId(req.body.developer)).session(session);
        if (!developer?.isActive || !project.team.some(member => getId(member.user) === getId(developer))) fail(400, 'Select an active project team member');
        const units = minorUnits(req.body.amount);
        if (units <= 0n) fail(400, 'Payout amount must be positive');
        const [record] = await DeveloperPayment.create([{ project: project._id, projectName: project.name,
            developer: developer._id, developerName: developer.name, role: req.body.role || '',
            amount: Number(units) / 100, date: paymentDate(req.body.date), note: req.body.note,
            status: 'paid', createdBy: req.user._id }], { session });
        await audit(req, record, 'payout-recorded', null, record.note, session);
        await notifyDeveloperPayout(record, project, developer, session);
        return record;
    });
    res.status(201).json({ success: true, data: payment });
});

exports.getDeveloperPaymentStats = handle(async (req, res) => {
    const payments = await DeveloperPayment.find({ developer: validateId(req.params.developerId), status: 'paid' });
    const byProject = {};
    for (const payment of payments) byProject[payment.projectName] = (byProject[payment.projectName] || 0) + Number(payment.amount);
    res.json({ success: true, data: { total: Number(payments.reduce((sum, payment) => sum + minorUnits(payment.amount), 0n)) / 100,
        count: payments.length, byProject } });
});
