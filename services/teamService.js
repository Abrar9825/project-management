const User = require('../models/User.model');
const { getId, fail, validateId } = require('./accessPolicy');

const roles = ['Project Manager', 'Designer', 'Frontend Dev', 'Backend Dev', 'QA Engineer', 'DevOps'];

const normalizeTeam = async (members, actor, existingProject) => {
    if (!Array.isArray(members) || members.length > 100) fail(400, 'A project can have up to 100 team assignments');
    const entries = members.map(member => ({ user: validateId(getId(member.user)), role: member.role === 'QA' ? 'QA Engineer' : member.role }));
    if (entries.some(member => !roles.includes(member.role))) fail(400, 'Select a valid project role for each member');
    const assignments = entries.map(member => member.user + ':' + member.role);
    if (new Set(assignments).size !== assignments.length) fail(400, 'A team member cannot have the same role twice');
    const users = await User.find({ _id: { $in: entries.map(member => member.user) }, isActive: true, role: { $in: ['admin', 'subadmin', 'developer'] } });
    const userMap = new Map(users.map(user => [getId(user), user]));
    const existingIds = new Set((existingProject?.team || []).map(member => getId(member.user)));
    return entries.map(member => {
        const user = userMap.get(member.user);
        if (!user) fail(400, 'Every team member must be an active internal user');
        if (member.role === 'Project Manager' && !['admin', 'subadmin'].includes(user.role)) fail(400, 'Select an admin or SubAdmin as project manager');
        if (actor.role !== 'admin' && getId(user) !== getId(actor) && getId(user.createdBy) !== getId(actor) && !existingIds.has(getId(user))) {
            fail(403, 'You can assign your own team members or existing members of this project');
        }
        return { user: member.user, role: member.role, name: user.name };
    });
};

module.exports = { roles, normalizeTeam };
