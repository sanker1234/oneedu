const mongoose = require('mongoose');

const adminAuditLogSchema = new mongoose.Schema({
    actor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    action: {
        type: String,
        enum: ['created', 'updated', 'deactivated'],
        required: true
    },
    entityType: {
        type: String,
        enum: ['stream', 'subDomain', 'role', 'course', 'certification', 'job'],
        required: true
    },
    entityId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    entityName: { type: String, required: true },
    changedFields: [{ type: String }]
}, { timestamps: true });

adminAuditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AdminAuditLog', adminAuditLogSchema);
