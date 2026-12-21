const mongoose = require('mongoose');

const ProjectAssetSchema = new mongoose.Schema({
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    fileName: { type: String, required: true },
    fileUrl: { type: String, required: true, unique: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    visibility: { type: String, enum: ['managers', 'team', 'client'], required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedByName: { type: String, required: true }
}, { timestamps: true });

ProjectAssetSchema.index({ project: 1, createdAt: -1 });

module.exports = mongoose.model('ProjectAsset', ProjectAssetSchema);
