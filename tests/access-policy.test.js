const test = require('node:test');
const assert = require('node:assert/strict');
const {
    projectScope, canReadProject, canManageProject, capabilities
} = require('../services/accessPolicy');
const { canViewAsset } = require('../services/projectAssetPolicy');

const subadminId = '507f1f77bcf86cd799439011';
const ownerId = '507f1f77bcf86cd799439012';
const developerId = '507f1f77bcf86cd799439013';
const project = {
    createdBy: ownerId,
    team: [
        { user: subadminId, role: 'Frontend Dev' },
        { user: developerId, role: 'Backend Dev' }
    ],
    isActive: true
};

test('SubAdmin can read a project where they are a developer without gaining manager rights', () => {
    const user = { _id: subadminId, role: 'subadmin' };
    assert.deepEqual(projectScope(user), { $or: [{ createdBy: subadminId }, { 'team.user': subadminId }] });
    assert.equal(canReadProject(user, project), true);
    assert.equal(canManageProject(user, project), false);
    assert.equal(capabilities(user, project).manageTasks, false);
});

test('Admin sees all projects while developers remain scoped to their memberships', () => {
    assert.deepEqual(projectScope({ _id: ownerId, role: 'admin' }), {});
    assert.equal(canReadProject({ _id: ownerId, role: 'admin' }, project), true);
    assert.equal(canReadProject({ _id: developerId, role: 'developer' }, project), true);
    assert.equal(canReadProject({ _id: ownerId, role: 'developer' }, project), false);
});

test('Team files follow manager, developer and client visibility rules', () => {
    const clientId = '507f1f77bcf86cd799439014';
    const clientProject = { ...project, clientAccess: { enabled: true, users: [clientId] } };
    const manager = { _id: ownerId, role: 'admin' };
    const subadminDeveloper = { _id: subadminId, role: 'subadmin' };
    const developer = { _id: developerId, role: 'developer' };
    const client = { _id: clientId, role: 'client' };
    assert.equal(canViewAsset({ visibility: 'managers' }, manager, clientProject), true);
    assert.equal(canViewAsset({ visibility: 'managers' }, subadminDeveloper, clientProject), false);
    assert.equal(canViewAsset({ visibility: 'team' }, developer, clientProject), true);
    assert.equal(canViewAsset({ visibility: 'team' }, client, clientProject), false);
    assert.equal(canViewAsset({ visibility: 'client' }, client, clientProject), true);
    assert.equal(canViewAsset({ visibility: 'client' }, { _id: ownerId, role: 'client' }, clientProject), false);
    assert.equal(canViewAsset({ visibility: 'client' }, client, { ...clientProject, clientAccess: { enabled: false, users: [clientId] } }), false);
});
