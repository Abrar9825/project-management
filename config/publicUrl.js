const publicOrigin = () => {
    const configured = process.env.APP_URL || process.env.FRONTEND_URL;
    if (!configured && process.env.NODE_ENV === 'production') throw new Error('APP_URL is required in production');
    const url = new URL(configured || `http://localhost:${process.env.PORT || 5000}`);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('APP_URL must be a public HTTP(S) origin');
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') throw new Error('APP_URL must use HTTPS in production');
    return url.origin;
};

const projectUrl = (projectId, client = false) => {
    const url = new URL(client ? '/client-portal' : '/project-detail', publicOrigin());
    if (projectId) url.searchParams.set('id', String(projectId._id || projectId));
    return url.href;
};

const safeUrl = value => {
    if (!value) return '';
    try {
        const url = new URL(value, publicOrigin());
        return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
    } catch {
        return '';
    }
};

module.exports = { publicOrigin, projectUrl, safeUrl };
