require('dotenv').config();
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const { publicOrigin } = require('./config/publicUrl');
const { protect } = require('./middleware/auth.middleware');
const privateUpload = require('./middleware/privateUpload.middleware');
const mailQueue = require('./services/mailQueue');
const AutomationEngine = require('./services/automationEngine');

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(helmet({
    contentSecurityPolicy: { directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'], fontSrc: ["'self'"], connectSrc: ["'self'"],
        frameAncestors: ["'none'"], objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"],
        upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null
    } },
    strictTransportSecurity: process.env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false
}));
app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'no-referrer');
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    const sendJson = res.json.bind(res);
    res.json = payload => sendJson(res.statusCode >= 500 ? { success: false, error: 'An unexpected server error occurred' } : payload);
    next();
});
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use('/api', rateLimit({ windowMs: 15 * 60000, limit: 1500, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { success: false, error: 'Too many requests. Please try again shortly.' } }));
app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60000, limit: 20, skipSuccessfulRequests: true,
    standardHeaders: 'draft-8', legacyHeaders: false,
    message: { success: false, error: 'Too many sign-in attempts. Please try again later.' } }));
const allowedOrigin = origin => !origin || origin === publicOrigin() || process.env.NODE_ENV === 'development' &&
    [`http://localhost:${process.env.PORT || 5000}`, `http://127.0.0.1:${process.env.PORT || 5000}`].includes(origin);
app.use(cors({
    origin: (origin, done) => {
        if (allowedOrigin(origin)) return done(null, true);
        const error = new Error('This origin is not allowed');
        error.statusCode = 403;
        done(error);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use((req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !allowedOrigin(req.headers.origin)) {
        return res.status(403).json({ success: false, error: 'Cross-origin changes are not allowed' });
    }
    next();
});
app.use('/uploads', protect, privateUpload);
app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'deny' }));
if (process.env.NODE_ENV === 'development') app.use(morgan('dev'));

const routers = {
    auth: 'auth', users: 'user', projects: 'project', tasks: 'task', payments: 'payment', timelogs: 'timeLog',
    documents: 'document', tickets: 'ticket', meetings: 'meeting', feedback: 'feedback', generator: 'generator',
    'client-tasks': 'clientTask', leads: 'lead', notifications: 'notification', workspace: 'workspace'
};
for (const [route, moduleName] of Object.entries(routers)) {
    app.use('/api/' + route, require('./routes/' + moduleName + '.routes'));
}

app.get('/', (req, res) => res.redirect('/login'));
const viewNames = ['login', 'forgot-password', 'reset-password', 'my-work', 'projects', 'add-project', 'project-detail', 'users', 'user-detail', 'profile',
    'client-panel', 'documents', 'document-center', 'client-portal', 'leads', 'create-lead', 'lead-detail', 'email-delivery', 'dashboard', 'audit', 'legacy-archive', 'guide'];
for (const viewName of viewNames) app.get('/' + viewName, (req, res) => res.render('workspace', { page: viewName, timezone: process.env.APP_TIMEZONE || 'Asia/Kolkata' }));
app.get('/history', (req, res) => res.redirect('/audit' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '')));
app.get('/create-order', (req, res) => res.redirect('/add-project'));
app.get('/orders', (req, res) => res.redirect('/projects'));
app.get('/order-detail', (req, res) => res.redirect('/projects'));

app.get('/api/health', (req, res) => res.json({ success: true, status: 'alive' }));
app.get('/api/ready', (req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ success: ready, status: ready ? 'ready' : 'not-ready' });
});

app.use((req, res) => res.status(404).json({ success: false, error: 'Route not found' }));
app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.statusCode || (error.code === 11000 || error.name === 'VersionError' ? 409 :
        ['ValidationError', 'CastError', 'MulterError'].includes(error.name) ? 400 : error.status || 500);
    const message = status >= 500 ? 'An unexpected server error occurred' :
        error.code === 11000 ? 'A record with these details already exists' : error.message;
    if (status >= 500) console.error('Request failed:', error.name || 'Error', error.code || 'INTERNAL_ERROR');
    res.status(status).json({ success: false, error: message });
});

let server;
let schedulerTimer;
let stopping = false;
let lastReminderDay;

const checkReminders = async () => {
    const now = new Date();
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: process.env.APP_TIMEZONE || 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', hourCycle: 'h23'
    }).formatToParts(now).map(part => [part.type, part.value]));
    const day = parts.year + '-' + parts.month + '-' + parts.day;
    if (Number(parts.hour) !== 9 || lastReminderDay === day) return;
    lastReminderDay = day;
    await AutomationEngine.checkAndEmailOverduePayments();
};

const start = async () => {
    publicOrigin();
    new Intl.DateTimeFormat('en-IN', { timeZone: process.env.APP_TIMEZONE || 'Asia/Kolkata' }).format(new Date());
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || /your_super_secret|change_in_production/i.test(process.env.JWT_SECRET)) {
        throw new Error('Set a strong JWT_SECRET of at least 32 characters');
    }
    if (process.env.NODE_ENV === 'production' && !process.env.MONGODB_URI) throw new Error('MONGODB_URI is required in production');
    fs.mkdirSync(path.join(__dirname, 'public/uploads'), { recursive: true });
    await connectDB();
    const port = Number(process.env.PORT || 5000);
    server = await new Promise((resolve, reject) => {
        const listener = app.listen(port, () => resolve(listener));
        listener.once('error', reject);
    });
    server.requestTimeout = 120000;
    server.headersTimeout = 65000;
    if (process.env.BACKGROUND_JOBS_ENABLED !== 'false') {
        mailQueue.startWorker();
        schedulerTimer = setInterval(() => checkReminders().catch(() => console.error('Reminder scheduling failed')), 60000);
        schedulerTimer.unref();
    }
    console.log('Project Control listening on port ' + port);
    return server;
};

const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(schedulerTimer);
    mailQueue.stopWorker();
    const deadline = setTimeout(() => process.exit(1), 15000);
    deadline.unref();
    if (server) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    clearTimeout(deadline);
};

if (require.main === module) {
    start().catch(async error => {
        console.error('Startup failed:', error.message);
        await shutdown();
        process.exitCode = 1;
    });
    for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => shutdown().catch(() => { process.exitCode = 1; }));
    process.once('unhandledRejection', () => {
        console.error('Unhandled request failure; shutting down');
        shutdown().finally(() => { process.exitCode = 1; });
    });
}

module.exports = { app, start, shutdown };
