const jwt = require('jsonwebtoken');
const User = require('../models/User.model');
const { redactFinance } = require('../services/accessPolicy');

exports.protect = async (req, res, next) => {
    const authorization = req.headers.authorization || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : req.cookies?.token;
    if (!token || token === 'none') {
        return res.status(401).json({ success: false, error: 'Please sign in to continue' });
    }
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        const user = await User.findById(decoded.id).select('+tokenVersion');
        if (!user || !user.isActive || Number(decoded.version || 0) !== Number(user.tokenVersion || 0)) {
            return res.status(401).json({ success: false, error: 'Your session has expired. Please sign in again' });
        }
        req.user = user;
        if (user.mustChangePassword && !['/api/auth/me', '/api/auth/updatepassword', '/api/auth/logout'].includes(req.originalUrl.split('?')[0])) {
            return res.status(403).json({ success: false, code: 'PASSWORD_CHANGE_REQUIRED', error: 'Change your temporary password before accessing the workspace' });
        }
        if (user.role !== 'admin') {
            const sendJson = res.json.bind(res);
            res.json = payload => sendJson(redactFinance(JSON.parse(JSON.stringify(payload)), user));
        }
        next();
    } catch (error) {
        if (['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError', 'CastError'].includes(error.name)) {
            return res.status(401).json({ success: false, error: 'Your session has expired. Please sign in again' });
        }
        next(error);
    }
};

exports.authorize = (...roles) => (req, res, next) => {
    if (!roles.includes(req.user.role)) {
        return res.status(403).json({ success: false, error: 'You do not have permission to perform this action' });
    }
    next();
};

exports.adminOnly = exports.authorize('admin');
exports.adminSubadminOnly = exports.authorize('admin', 'subadmin');
