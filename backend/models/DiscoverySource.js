const mongoose = require('mongoose');

const sourceSchema = new mongoose.Schema({
    sourceName: {
        type: String,
        required: [true, 'Source name is required'],
        trim: true,
        maxlength: [120, 'Source name must not exceed 120 characters']
    },
    category: {
        type: String,
        required: [true, 'Category is required'],
        enum: ['course', 'video', 'certification', 'job', 'learning_path', 'playlist'],
        trim: true
    },
    sourceType: {
        type: String,
        required: [true, 'Source type is required'],
        enum: ['api', 'rss', 'job_board', 'manual', 'youtube-data'],
        trim: true
    },
    isEnabled: {
        type: Boolean,
        default: true
    },
    refreshInterval: {
        type: Number,
        minimum: [1, 'Refresh interval must be at least 1 minute'],
        default: 1440
    },
    limitPerSync: {
        type: Number,
        minimum: [1, 'Limit per sync must be at least 1'],
        maximum: [500, 'Limit per sync must not exceed 500'],
        default: 100
    },
    lastSync: {
        type: Date
    },
    lastError: {
        type: String,
        trim: true
    },
    apiConfig: {
        type: Map,
        of: String,
        default: {}
    },
}, { timestamps: true });

module.exports = mongoose.model('DiscoverySource', sourceSchema);