const mongoose = require('mongoose');

const MailJobSchema = new mongoose.Schema({
    eventKey: { type: String, required: true, unique: true },
    to: { type: String, required: true },
    subject: { type: String, required: true },
    html: { type: String, required: true },
    text: { type: String, required: true },
    icalEvent: mongoose.Schema.Types.Mixed,
    status: { type: String, enum: ['pending', 'sending', 'sent', 'failed'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    expiresAt: Date,
    lockedUntil: Date,
    sentAt: Date,
    lastError: String
}, { timestamps: true });

MailJobSchema.index({ status: 1, nextAttemptAt: 1, lockedUntil: 1 });
MailJobSchema.index({ createdAt: -1 });
MailJobSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('MailJob', MailJobSchema);
