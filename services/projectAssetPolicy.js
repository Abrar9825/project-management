const { canReadProject, canManageProject } = require('./accessPolicy');

const canViewAsset = (asset, user, project) => {
    if (!canReadProject(user, project)) return false;
    if (user.role === 'client') return asset.visibility === 'client' && !!project.clientAccess?.enabled;
    if (asset.visibility === 'managers') return canManageProject(user, project);
    return true;
};

module.exports = { canViewAsset };
