require('dotenv').config();
const mongoose = require('mongoose');

const audit = async () => {
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000, autoIndex: false });
    const database = mongoose.connection.db;
    const [projects, users] = await Promise.all([
        database.collection('projects').find({}, { projection: { _id: 1, team: 1, totalAmount: 1 } }).toArray(),
        database.collection('users').find({}, { projection: { _id: 1 } }).toArray()
    ]);
    const projectIds = new Set(projects.map(project => String(project._id)));
    const userIds = new Set(users.map(user => String(user._id)));
    const findings = [];
    for (const collection of ['tasks', 'clientpayments', 'developerpayments', 'documents', 'timelogs', 'meetings', 'clienttasks', 'feedbacks', 'supporttickets', 'monthlyreports', 'fulfillments']) {
        for await (const record of database.collection(collection).find({}, { projection: { _id: 1, project: 1, dueDate: 1, status: 1 } })) {
            if (!record.project || !projectIds.has(String(record.project))) findings.push({ collection, recordId: String(record._id), kind: 'missing-project', projectId: String(record.project || '') });
            if (collection === 'clientpayments' && record.status === 'pending' && !record.dueDate) findings.push({ collection, recordId: String(record._id), kind: 'missing-due-date' });
        }
    }
    for (const project of projects) for (const member of project.team || []) {
        if (!member.user || !userIds.has(String(member.user))) findings.push({ collection: 'projects', recordId: String(project._id), kind: 'missing-team-user', userId: String(member.user || '') });
    }
    for await (const lead of database.collection('leads').find({ status: 'converted' }, { projection: { _id: 1, convertedToProjectId: 1 } })) {
        if (!lead.convertedToProjectId || !projectIds.has(String(lead.convertedToProjectId))) findings.push({ collection: 'leads', recordId: String(lead._id), kind: 'missing-converted-project', projectId: String(lead.convertedToProjectId || '') });
    }
    const counts = {};
    for (const finding of findings) counts[finding.collection + ':' + finding.kind] = (counts[finding.collection + ':' + finding.kind] || 0) + 1;
    console.log(JSON.stringify({ generatedAt: new Date().toISOString(), mode: 'read-only', projectCount: projects.length, userCount: users.length, counts, findings }, null, 2));
};

audit().catch(error => { console.error('Data audit failed:', error.name); process.exitCode = 1; }).finally(() => mongoose.disconnect());
