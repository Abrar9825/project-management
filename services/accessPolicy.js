const mongoose = require('mongoose');

const getId = value => value ? String(value._id || value.id || value) : '';

const fail = (statusCode, message) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    throw error;
};

const validateId = value => {
    if (typeof value !== 'string' || !mongoose.isObjectIdOrHexString(value)) {
        fail(400, 'A valid record ID is required');
    }
    return value;
};

const projectScope = user => {
    if (user.role === 'admin') return {};
    if (user.role === 'client') {
        return { 'clientAccess.enabled': true, 'clientAccess.users': user._id || user.id };
    }
    const userId = user._id || user.id;
    if (user.role === 'subadmin') {
        return { $or: [{ createdBy: userId }, { team: { $elemMatch: { user: userId, role: 'Project Manager' } } }] };
    }
    return { 'team.user': userId };
};

const activityScope = user => user.role === 'admin' ? {} : {
    type: { $ne: 'payment' },
    action: { $not: /(?:₹|\b(?:INR|payment|payout|receipt|invoice|salary|quote|quoted|quotation|rate|budget)\b)/i }
};

const isProjectMember = (user, project) => (project.team || []).some(member => getId(member.user) === getId(user));

const canManageProject = (user, project) => {
    if (!user || !project) return false;
    if (user.role === 'admin') return true;
    return user.role === 'subadmin' && (getId(project.createdBy) === getId(user) || (project.team || [])
        .some(member => member.role === 'Project Manager' && getId(member.user) === getId(user)));
};

const canReadProject = (user, project) => {
    if (!user || !project) return false;
    if (user.role === 'admin') return true;
    if (user.role === 'client') {
        return !!project.clientAccess?.enabled && (project.clientAccess.users || []).some(client => getId(client) === getId(user));
    }
    if (user.role === 'subadmin') return canManageProject(user, project);
    return user.role === 'developer' && isProjectMember(user, project);
};

const canViewQuote = (user, record) => !!user && (user.role === 'admin' ||
    (user.role === 'subadmin' && getId(record.createdBy) === getId(user)));

const capabilities = (user, project) => ({
    read: canReadProject(user, project),
    manage: canManageProject(user, project),
    manageTasks: canManageProject(user, project) && project.isActive !== false,
    manageTeam: canManageProject(user, project) && project.isActive !== false,
    viewFinance: user.role === 'admin',
    manageFinance: user.role === 'admin',
    viewQuote: canViewQuote(user, project),
    manageQuote: canViewQuote(user, project) && project.isActive !== false,
    approve: user.role === 'admin',
    archived: project.isActive === false
});

const financialFields = new Set([
    'totalAmount', 'advancePercent', 'advanceDueDate', 'milestoneDueDate', 'milestones',
    'milestonesData', 'paymentTerms', 'paymentMedium', 'latePaymentPolicy', 'paymentDetails',
    'paymentSummary', 'payments', 'linkedPaymentMilestone', 'hourRate', 'hourlyRate',
    'budget', 'amount', 'totalPaid', 'projectEarning', 'paymentBreakdown', 'quotation', 'rate', 'subtotal', 'tax', 'discount',
    'totalRevenue', 'totalPending', 'totalReceived', 'totalBudget', 'salary', 'cost', 'paymentInfo', 'financialSummary', 'financialVersion'
]);

const redactFinance = (value, user) => {
    if (Array.isArray(value)) return value.map(child => redactFinance(child, user));
    if (!value || typeof value !== 'object') return value;
    const ownsQuote = canViewQuote(user, value);
    const quoteField = ownsQuote && value.createdBy
        ? (value.name && value.client ? 'totalAmount' : value.firstName && value.company ? 'budget' : null)
        : null;
    return Object.fromEntries(Object.entries(value)
        .filter(([key]) => (!financialFields.has(key) || key === quoteField) && !(key === 'documents' && value.stages && value.createdBy))
        .map(([key, child]) => [key, redactFinance(child, user)]));
};

const serializeProject = (project, user) => {
    const data = JSON.parse(JSON.stringify(project));
    const permissions = capabilities(user, project);
    if (user.role === 'client') {
        return {
            _id: data._id,
            id: data._id,
            name: data.name,
            client: data.client,
            type: data.type,
            mode: data.mode,
            progress: data.progress,
            currentStage: data.currentStage,
            dueDate: data.dueDate,
            isActive: data.isActive,
            capabilities: permissions
        };
    }
    if (user.role !== 'admin') delete data.documents;
    return { ...(user.role === 'admin' ? data : redactFinance(data, user)), capabilities: permissions };
};

const pick = (value, fields) => Object.fromEntries(fields
    .filter(field => Object.prototype.hasOwnProperty.call(value, field))
    .map(field => [field, value[field]]));

module.exports = { getId, fail, validateId, projectScope, activityScope, isProjectMember, canReadProject, canManageProject, canViewQuote, capabilities, redactFinance, serializeProject, pick };
