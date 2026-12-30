const mongoose = require('mongoose');
const { isHttpUrl } = require('../utils/catalog');

const recordSchema = new mongoose.Schema({
    source: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DiscoverySource',
        required: [true, 'Source reference is required']
    },
    externalId: {
        type: String,
        required: [true, 'External identifier is required'],
        trim: true,
        maxlength: [200, 'External ID must not exceed 200 characters']
    },
    externalUrl: {
        type: String,
        required: [true, 'External URL is required'],
        validate: { validator: value => isHttpUrl(value), message: 'External URL must use http or https' }
    },
    canonicalUrl: {
        type: String,
        validate: { validator: value => !value || isHttpUrl(value), message: 'Canonical URL must use http or https' }
    },
    contentType: {
        type: String,
        required: [true, 'Content type is required'],
        enum: ['course', 'video', 'certification', 'job', 'playlist'],
        trim: true
    },
    title: {
        type: String,
        required: [true, 'Title is required'],
        trim: true,
        maxlength: [200, 'Title must not exceed 200 characters']
    },
    description: {
        type: String,
        trim: true,
        maxlength: [2000, 'Description must not exceed 2000 characters']
    },
    skills: [{
        type: String,
        trim: true,
        maxlength: [100, 'Skill name must not exceed 100 characters']
    }],
    provider: {
        type: String,
        trim: true,
        maxlength: [120, 'Provider name must not exceed 120 characters']
    },
    publishedDate: Date,
    discoveredDate: {
        type: Date,
        default: Date.now
    },
    lastCheckedDate: Date,
    approvalStatus: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending'
    },
    isActive: {
        type: Boolean,
        default: false
    },
    duplicateOf: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DiscoveryRecord'
    },
    metadata: {
        type: Map,
        of: mongoose.Schema.Types.Mixed,
        default: {}
    }
}, { timestamps: true });

// Index for source-specific external identifier deduplication
recordSchema.index({ source: 1, externalId: 1, contentType: 1 }, { unique: true, name: 'dup_source_externalid_contenttype' });

// Index for content type and approval status queries (student-facing)
recordSchema.index({ contentType: 1, approvalStatus: 1, isActive: 1 });

// Index for latest discovery queries
recordSchema.index({ lastCheckedDate: 1 });

// Index for per-source filtering
recordSchema.index({ source: 1, isActive: 1 });

module.exports = mongoose.model('DiscoveryRecord', recordSchema);