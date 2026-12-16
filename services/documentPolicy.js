const { fail } = require('./accessPolicy');

const teamTypes = ['requirement', 'design-brief', 'stage-summary', 'fulfillment-plan', 'tracking-sheet', 'feedback-request'];

const documentScope = user => user.role === 'admin' ? {} : {
    type: { $in: teamTypes },
    ...(user.role === 'client' ? { visibility: 'client', status: { $in: ['approved', 'sent'] } } : {})
};

const checkDocument = (req, document) => {
    if (req.user.role === 'admin') return;
    if (!teamTypes.includes(document.type)) fail(403, 'This document is restricted to admins');
    if (req.user.role === 'client' && (document.visibility !== 'client' || !['approved', 'sent'].includes(document.status))) {
        fail(403, 'This document has not been shared with the client');
    }
};

const checkDocumentType = (req, res, next) => {
    if (req.user.role !== 'admin' && !teamTypes.includes(req.body.type || req.params.docType)) {
        return res.status(403).json({ success: false, error: 'Only an admin can manage this document type' });
    }
    next();
};

module.exports = { teamTypes, documentScope, checkDocument, checkDocumentType };
