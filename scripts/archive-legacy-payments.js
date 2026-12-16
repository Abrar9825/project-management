require('dotenv').config();
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const archive = async () => {
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
    const apply = process.argv.includes('--apply');
    const keyHex = process.env.LEGACY_ARCHIVE_BACKUP_KEY || '';
    if (apply && !/^[a-f0-9]{64}$/i.test(keyHex)) throw new Error('Set LEGACY_ARCHIVE_BACKUP_KEY to a securely stored 32-byte hexadecimal key before applying');
    await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, serverSelectionTimeoutMS: 15000 });
    const database = mongoose.connection.db;
    const { EJSON } = mongoose.mongo.BSON;
    const projectIds = new Set((await database.collection('projects').find({}, { projection: { _id: 1 } }).toArray()).map(project => String(project._id)));
    const records = (await database.collection('clientpayments').find({}).toArray()).filter(record => !record.project || !projectIds.has(String(record.project)));
    if (!apply || !records.length) {
        console.log(JSON.stringify({ mode: 'read-only', orphanedClientPayments: records.length, writes: 0 }));
        return;
    }
    const session = await mongoose.startSession();
    try {
        const snapshot = { version: 1, database: database.databaseName, createdAt: new Date(), collections: {}, indexes: {}, collectionOptions: {} };
        const collections = (await database.listCollections().toArray()).filter(collection => !collection.name.startsWith('system.') && collection.type !== 'view');
        for (const collection of collections) {
            snapshot.indexes[collection.name] = await database.collection(collection.name).listIndexes().toArray();
            snapshot.collectionOptions[collection.name] = collection.options || {};
        }
        await session.withTransaction(async () => {
            for (const collection of collections.filter(collection => !collection.name.startsWith('system.'))) {
                snapshot.collections[collection.name] = await database.collection(collection.name).find({}, { session }).toArray();
            }
        }, { readConcern: { level: 'snapshot' } });
        const migrationId = crypto.randomUUID();
        const directory = path.resolve(__dirname, '..', 'backups');
        fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
        const plaintext = Buffer.from(EJSON.stringify(snapshot, { relaxed: false }));
        const iv = crypto.randomBytes(12);
        const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(keyHex, 'hex'), iv);
        const ciphertext = Buffer.concat([cipher.update(zlib.gzipSync(plaintext)), cipher.final()]);
        const encrypted = Buffer.concat([Buffer.from('KINBACK1'), iv, cipher.getAuthTag(), ciphertext]);
        const backupPath = path.join(directory, 'legacy-' + migrationId + '.backup');
        fs.writeFileSync(backupPath, encrypted, { flag: 'wx', mode: 0o600 });
        const readback = fs.readFileSync(backupPath);
        const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(keyHex, 'hex'), readback.subarray(8, 20));
        decipher.setAuthTag(readback.subarray(20, 36));
        const verified = zlib.gunzipSync(Buffer.concat([decipher.update(readback.subarray(36)), decipher.final()]));
        if (!crypto.timingSafeEqual(crypto.createHash('sha256').update(verified).digest(), crypto.createHash('sha256').update(plaintext).digest())) throw new Error('Backup verification failed; no records archived');
        const backupDigest = crypto.createHash('sha256').update(readback).digest('hex');
        const backedUp = new Map(snapshot.collections.clientpayments.map(record => [String(record._id), EJSON.stringify(record, { relaxed: false })]));
        await database.collection('legacyarchives').createIndex({ sourceCollection: 1, sourceId: 1 }, { unique: true });
        await session.withTransaction(async () => {
            for (const record of records) {
                const current = await database.collection('clientpayments').findOne({ _id: record._id }, { session });
                if (!current || EJSON.stringify(current, { relaxed: false }) !== backedUp.get(String(record._id))) throw new Error('A source record changed after backup; retry during a maintenance window');
                const referencedId = typeof current.project === 'string' && mongoose.isObjectIdOrHexString(current.project) ? new mongoose.Types.ObjectId(current.project) : current.project;
                if (referencedId && await database.collection('projects').findOne({ _id: referencedId }, { session, projection: { _id: 1 } })) throw new Error('A missing project has been restored; audit again before archiving');
                await database.collection('legacyarchives').insertOne({
                    sourceCollection: 'clientpayments', sourceId: current._id, original: current,
                    reason: 'Referenced project is missing; preserved without inventing a replacement mapping',
                    migrationId, archivedAt: new Date(), backupDigest
                }, { session });
                const removed = await database.collection('clientpayments').deleteOne({ _id: current._id }, { session });
                if (removed.deletedCount !== 1) throw new Error('Source record could not be moved safely');
            }
        });
        const preserved = await database.collection('legacyarchives').countDocuments({ migrationId });
        if (preserved !== records.length) throw new Error('Archive count verification failed; retain the verified backup and investigate');
        fs.writeFileSync(backupPath + '.manifest.json', JSON.stringify({ migrationId, createdAt: snapshot.createdAt,
            backupDigest, collections: Object.fromEntries(Object.entries(snapshot.collections).map(([name, documents]) => [name, documents.length])),
            archivedClientPayments: preserved }, null, 2), { flag: 'wx', mode: 0o600 });
        console.log(JSON.stringify({ mode: 'archived', preserved, backupVerified: true, backupPath, backupDigest, originals: 'Preserved in legacyarchives.original with original IDs and values' }));
    } finally {
        await session.endSession();
    }
};

archive().catch(error => { console.error('Legacy archive failed:', error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
