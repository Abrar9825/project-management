const nodemailer = require('nodemailer');
const { createHash } = require('crypto');
const MailJob = require('../models/MailJob.model');
const { publicOrigin } = require('../config/publicUrl');

const settings = () => {
    const user = process.env.EMAIL_USER || process.env.SMTP_USER || process.env.SMTP_EMAIL;
    const pass = process.env.EMAIL_PASS || process.env.SMTP_PASSWORD;
    return {
        user,
        pass,
        from: process.env.FROM_EMAIL || user,
        name: process.env.FROM_NAME || 'Kinnovance Projects',
        replyTo: process.env.REPLY_TO_EMAIL || process.env.FROM_EMAIL || user
    };
};

const isConfigured = () => {
    const config = settings();
    return !!config.from && (!!process.env.SMTP_HOST || !!(config.user && config.pass));
};

const enqueue = async (message, session) => {
    const to = String(message.to || '').trim().toLowerCase();
    if (!/^[^\s@<>\r\n,;]+@[^\s@<>\r\n,;]+\.[^\s@<>\r\n,;]+$/.test(to)) throw new Error('A valid notification recipient is required');
    const eventKey = message.eventKey || createHash('sha256')
        .update(`${new Date().toISOString().slice(0, 10)}|${to}|${message.subject}|${message.html}`).digest('hex');
    const payload = { ...message, to, eventKey };
    let job;
    try {
        job = await MailJob.findOneAndUpdate({ eventKey }, { $setOnInsert: payload }, { upsert: true, returnDocument: 'after', runValidators: true, ...(session ? { session } : {}) });
    } catch (error) {
        if (error.code !== 11000 || session) throw error;
        job = await MailJob.findOne({ eventKey });
    }
    return { queued: job.status !== 'sent', status: job.status, id: String(job._id) };
};

const createTransport = () => {
    const config = settings();
    const auth = config.user && config.pass ? { user: config.user, pass: config.pass } : undefined;
    const port = Number(process.env.SMTP_PORT || 587);
    return nodemailer.createTransport({
        ...(process.env.SMTP_HOST
            ? { host: process.env.SMTP_HOST, port, secure: port === 465, requireTLS: port !== 465 }
            : { service: 'gmail' }),
        auth,
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 30000,
        disableFileAccess: true,
        disableUrlAccess: true
    });
};

let transport;
let workerTimer;
let running = false;

const processQueue = async () => {
    if (running || process.env.EMAIL_DELIVERY_ENABLED === 'false' || !isConfigured()) return;
    running = true;
    try {
        await MailJob.updateMany({ expiresAt: { $lte: new Date() },
            $or: [{ status: 'pending' }, { status: 'sending', lockedUntil: { $lte: new Date() } }] }, {
            $set: { status: 'failed', lastError: 'NOTIFICATION_EXPIRED' }, $unset: { lockedUntil: 1 }
        });
        await MailJob.updateMany({ status: 'sending', attempts: { $gte: 6 }, lockedUntil: { $lte: new Date() } }, {
            $set: { status: 'failed', lastError: 'DELIVERY_LEASE_EXPIRED' }, $unset: { lockedUntil: 1 }
        });
        transport ||= createTransport();
        for (let processed = 0; processed < 20; processed += 1) {
            const now = new Date();
            const job = await MailJob.findOneAndUpdate({
                attempts: { $lt: 6 },
                $and: [{ $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }] }],
                $or: [
                    { status: 'pending', nextAttemptAt: { $lte: now } },
                    { status: 'sending', lockedUntil: { $lte: now } }
                ]
            }, { $set: { status: 'sending', lockedUntil: new Date(Date.now() + 120000) }, $inc: { attempts: 1 } }, { returnDocument: 'after', sort: { createdAt: 1 } });
            if (!job) break;
            try {
                const config = settings();
                const result = await transport.sendMail({
                    from: { name: config.name, address: config.from },
                    replyTo: config.replyTo,
                    to: job.to,
                    subject: job.subject,
                    html: job.html,
                    text: job.text,
                    icalEvent: job.icalEvent,
                    messageId: `<${job._id}@${new URL(publicOrigin()).hostname}>`
                });
                if (!result.accepted?.length) throw new Error('SMTP did not accept the recipient');
                await MailJob.updateOne({ _id: job._id, status: 'sending' }, {
                    $set: { status: 'sent', sentAt: new Date() }, $unset: { lockedUntil: 1, lastError: 1 }
                });
            } catch (error) {
                await MailJob.updateOne({ _id: job._id }, { $set: {
                    status: job.attempts >= 6 ? 'failed' : 'pending',
                    nextAttemptAt: new Date(Date.now() + Math.min(3600000, 30000 * 2 ** job.attempts)),
                    lastError: String(error.code || 'SMTP_DELIVERY_FAILED').slice(0, 100)
                }, $unset: { lockedUntil: 1 } });
            }
        }
    } finally {
        running = false;
    }
};

const startWorker = () => {
    if (workerTimer || process.env.EMAIL_DELIVERY_ENABLED === 'false') return;
    workerTimer = setInterval(() => processQueue().catch(() => console.error('Mail queue processing failed')), 10000);
    workerTimer.unref();
};

const stopWorker = () => {
    clearInterval(workerTimer);
    workerTimer = undefined;
    if (transport?.close) transport.close();
};

module.exports = { enqueue, processQueue, startWorker, stopWorker, isConfigured };
