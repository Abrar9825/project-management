const mongoose = require('mongoose');

const FinancialEventSchema = new mongoose.Schema({
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, immutable: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    record: { type: mongoose.Schema.Types.ObjectId, immutable: true },
    kind: { type: String, enum: ['schedule-created', 'receipt-recorded', 'payout-recorded', 'payment-status-changed', 'payment-due-date-corrected', 'quote-changed'], required: true, immutable: true },
    reason: { type: String, maxlength: 500, immutable: true },
    before: { type: mongoose.Schema.Types.Mixed, immutable: true },
    after: { type: mongoose.Schema.Types.Mixed, immutable: true },
    createdAt: { type: Date, default: Date.now, immutable: true }
}, { versionKey: false });

FinancialEventSchema.index({ project: 1, createdAt: -1 });

module.exports = mongoose.model('FinancialEvent', FinancialEventSchema);
