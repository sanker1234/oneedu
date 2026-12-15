const mongoose = require('mongoose');
const { isHttpUrl } = require('../utils/catalog');

const jobSchema = new mongoose.Schema({
    title: {
        type: String,
        required: [true, 'Job title is required']
    },
    role: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Role',
        required: true
    },
    company: {
        type: String,
        required: true
    },
    salaryRange: {
        type: String
    },
    salary: {
        type: String
    },
    currency: { type: String, trim: true, uppercase: true, maxlength: 3 },
    requirements: {
        type: [String],
        default: []
    },
    preferredSkills: [{ type: String, trim: true }],
    isActive: {
        type: Boolean,
        default: true
    },
    location: {
        type: String
    },
    link: {
        type: String,
        validate: { validator: value => !value || isHttpUrl(value) }
    },
    applicationUrl: {
        type: String,
        trim: true,
        validate: { validator: value => !value || isHttpUrl(value) }
    },
    expiresAt: Date,
    source: { type: String, trim: true },
    externalId: { type: String, trim: true },
    lastVerifiedAt: Date,
    description: {
        type: String
    }
}, { timestamps: true });

jobSchema.pre('validate', function useLegacySalary() {
    if (!this.salaryRange && this.salary) {
        this.salaryRange = this.salary;
    }
    if (!this.link && this.applicationUrl) this.link = this.applicationUrl;
    if (!this.applicationUrl && this.link) this.applicationUrl = this.link;
});

jobSchema.index({ isActive: 1, role: 1 });

module.exports = mongoose.model('Job', jobSchema);
