const mongoose = require('mongoose');
const { isHttpUrl } = require('../utils/catalog');

const certificationSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    issuer: {
        type: String,
        required: true,
        trim: true
    },
    examName: { type: String, trim: true },
    examCode: { type: String, trim: true },
    examUrl: {
        type: String,
        trim: true,
        validate: { validator: value => !value || isHttpUrl(value) }
    },
    officialUrl: {
        type: String,
        trim: true,
        validate: { validator: value => !value || isHttpUrl(value) }
    },
    amount: { type: Number, min: 0 },
    currency: { type: String, trim: true, uppercase: true, maxlength: 3 },
    difficulty: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'] },
    subDomain: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SubDomain',
        required: true
    },
    roles: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Role'
    }],
    verificationStatus: {
        type: String,
        enum: ['unverified', 'pending', 'verified', 'expired'],
        default: 'unverified'
    },
    lastVerifiedAt: Date,
    isActive: { type: Boolean, default: true, index: true }
}, { timestamps: true });

certificationSchema.index({ subDomain: 1, name: 1, issuer: 1 }, { unique: true });
certificationSchema.index({ roles: 1, isActive: 1 });

module.exports = mongoose.model('Certification', certificationSchema);
