const express = require('express');
const mongoose = require('mongoose');
const MailJob = require('../models/MailJob.model');
const FinancialEvent = require('../models/FinancialEvent.model');
const { protect, adminOnly } = require('../middleware/auth.middleware');
const { validateId, fail } = require('../services/accessPolicy');
const { isConfigured } = require('../services/mailQueue');

const router = express.Router();
router.use(protect, adminOnly);

router.get('/mail', async (req, res, next) => {
    try {
        const query = {};
        if (req.query.status) query.status = req.query.status;
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
        const [jobs, total, counts] = await Promise.all([
            MailJob.find(query).select('to subject status attempts nextAttemptAt sentAt lastError createdAt')
                .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
            MailJob.countDocuments(query),
            MailJob.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }])
        ]);
        res.json({ success: true, configured: isConfigured(), deliveryEnabled: process.env.EMAIL_DELIVERY_ENABLED !== 'false',
            data: jobs, total, page, pages: Math.max(1, Math.ceil(total / limit)), limit,
            counts: Object.fromEntries(counts.map(group => [group._id, group.count])) });
    } catch (error) { next(error); }
});

router.post('/mail/:id/retry', async (req, res, next) => {
    try {
        const job = await MailJob.findOneAndUpdate({ _id: validateId(req.params.id), status: 'failed',
            $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }] }, {
            $set: { status: 'pending', attempts: 0, nextAttemptAt: new Date() }, $unset: { lockedUntil: 1, lastError: 1 }
        }, { returnDocument: 'after' }).select('_id status');
        if (!job) fail(409, 'Only failed, unexpired notification jobs can be retried. Request a new password link if it expired.');
        res.json({ success: true, data: job });
    } catch (error) { next(error); }
});

router.get('/financial-audit/:projectId', async (req, res, next) => {
    try {
        const projectId = new mongoose.Types.ObjectId(validateId(req.params.projectId));
        const events = await FinancialEvent.find({ project: projectId }).populate('actor', 'name').sort({ createdAt: -1 }).limit(200);
        res.json({ success: true, count: events.length, data: events });
    } catch (error) { next(error); }
});

module.exports = router;
