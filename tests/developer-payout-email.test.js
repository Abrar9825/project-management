const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Project = require('../models/Project.model');
const User = require('../models/User.model');
const { DeveloperPayment } = require('../models/Payment.model');
const FinancialEvent = require('../models/FinancialEvent.model');
const { Activity } = require('../models/Activity.model');
const MailJob = require('../models/MailJob.model');
const { addDeveloperPayment } = require('../controllers/payment.controller');

test('recording a developer payout queues an email with this payment and the project total', async () => {
    const original = { session: mongoose.startSession, projectFind: Project.findById, projectUpdate: Project.updateOne,
        userFind: User.findById, paymentCreate: DeveloperPayment.create, paymentAggregate: DeveloperPayment.aggregate,
        financialCreate: FinancialEvent.create, activityCreate: Activity.create, mailUpsert: MailJob.findOneAndUpdate };
    const projectId = new mongoose.Types.ObjectId();
    const developerId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    let mail;
    try {
        mongoose.startSession = async () => ({ withTransaction: action => action(), endSession: async () => {} });
        Project.findById = () => ({ session: async () => ({ _id: projectId, name: 'Website', isActive: true,
            team: [{ user: developerId, role: 'Frontend Dev' }] }) });
        Project.updateOne = async () => ({});
        User.findById = () => ({ session: async () => ({ _id: developerId, name: 'Developer', email: 'dev@example.com', isActive: true }) });
        DeveloperPayment.create = async docs => [{ ...docs[0], _id: new mongoose.Types.ObjectId(), toObject() { return { ...this }; } }];
        DeveloperPayment.aggregate = () => ({ session: async () => [{ amount: 750 }] });
        FinancialEvent.create = async () => [];
        Activity.create = async () => [];
        MailJob.findOneAndUpdate = async (filter, update) => { mail = update.$setOnInsert; return { _id: new mongoose.Types.ObjectId(), status: 'pending' }; };
        let response;
        let error;
        await addDeveloperPayment({ user: { _id: adminId, name: 'Admin' }, body: {
            project: String(projectId), developer: String(developerId), amount: 250, role: 'Frontend Dev', note: 'Milestone payout'
        } }, { status() { return this; }, json(value) { response = value; } }, failure => { error = failure; });
        if (error) throw error;
        assert.equal(response.success, true);
        assert.equal(mail.to, 'dev@example.com');
        assert.match(mail.text, /INR 250\.00/);
        assert.match(mail.text, /INR 750\.00/);
    } finally {
        mongoose.startSession = original.session;
        Project.findById = original.projectFind;
        Project.updateOne = original.projectUpdate;
        User.findById = original.userFind;
        DeveloperPayment.create = original.paymentCreate;
        DeveloperPayment.aggregate = original.paymentAggregate;
        FinancialEvent.create = original.financialCreate;
        Activity.create = original.activityCreate;
        MailJob.findOneAndUpdate = original.mailUpsert;
    }
});
