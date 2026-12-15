const mongoose = require('mongoose');
const { isHttpUrl, isYouTubeUrl } = require('../utils/catalog');

const courseSchema = new mongoose.Schema({
    title: {
        type: String,
        required: [true, 'Course title is required']
    },
    slug: {
        type: String,
        unique: true
    },
    skill: {
        type: String,
        required: [true, 'Associated skill is required']
    },
    skillsCovered: [{ type: String, trim: true }],
    // Optional relations to organize courses by platform hierarchy
    stream: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Stream',
        default: null
    },
    subDomain: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SubDomain',
        default: null
    },
    role: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Role',
        default: null
    },
    type: {
        type: String,
        enum: ['Free', 'Paid'],
        required: true
    },
    amount: {
        type: Number,
        min: 0
    },
    currency: { type: String, trim: true, uppercase: true, maxlength: 3 },
    provider: {
        type: String,
        required: true
    },
    externalMetadata: {
        providerId: String,
        providerUrl: { type: String, validate: { validator: value => !value || isHttpUrl(value) } },
        source: String,
        additional: mongoose.Schema.Types.Mixed
    },
    duration: {
        type: String
    },
    link: {
        type: String,
        required: true,
        validate: { validator: isHttpUrl, message: 'Course link must use http or https' }
    },
    resourceLinks: {
        type: [
            {
                label: String,
                url: { type: String, validate: { validator: value => !value || isHttpUrl(value) } },
                provider: String,
                skill: String,
                needsReview: { type: Boolean, default: true },
                isVerified: { type: Boolean, default: false },
                lastVerifiedAt: Date,
                currency: { type: String, uppercase: true, maxlength: 3 },
                type: {
                    type: String,
                    enum: ['Free', 'Paid'],
                    default: 'Free'
                },
                amount: {
                    type: Number,
                    min: 0,
                    required: function requiredResourceAmount() {
                        return this.type === 'Paid';
                    }
                }
            }
        ],
        validate: {
            validator: function linksHaveValidCountAndVerification(val) {
                return (!val || val.length <= 4) && (val || []).every(link => !link.isVerified || link.lastVerifiedAt);
            },
            message: 'Use at most 4 additional links and provide a verification date for verified links.'
        }
    },
    description: {
        type: String
    },
    // Legacy records remain readable; new course certificates use certificateLinks.
    certifications: [{
        name: String,
        issuer: String,
        level: String,
        type: {
            type: String,
            enum: ['Free', 'Paid']
        },
        link: { type: String, validate: { validator: value => !value || isHttpUrl(value) } },
        url: { type: String, validate: { validator: value => !value || isHttpUrl(value) } },
        fee: String,
        amount: Number
    }],
    targetCompanies: [String]
    ,
    level: {
        type: String,
        enum: ['Beginner', 'Intermediate', 'Advanced'],
        default: 'Beginner'
    },
    durationLabel: String,
    videoLinks: {
        type: [
            {
            title: String,
            url: { type: String, validate: { validator: value => !value || isYouTubeUrl(value) } },
            provider: { type: String, default: 'YouTube' },
            skill: String,
            needsReview: { type: Boolean, default: true },
            isVerified: { type: Boolean, default: false },
            lastVerifiedAt: Date
            }
        ],
        validate: {
            validator: values => (values || []).every(video => !video.isVerified || video.lastVerifiedAt),
            message: 'Provide a verification date for verified videos.'
        }
    },
    certificateLinks: {
        type: [
            {
                label: String,
                url: { type: String, validate: { validator: value => !value || isHttpUrl(value) } },
                type: {
                    type: String,
                    enum: ['Free', 'Paid'],
                    default: 'Paid'
                },
                amount: {
                    type: Number,
                    min: 0
                },
                currency: { type: String, uppercase: true, maxlength: 3 },
                isVerified: { type: Boolean, default: false },
                needsReview: { type: Boolean, default: true },
                lastVerifiedAt: Date
            }
        ],
        validate: {
            validator: function(val) {
                return (!val || val.length <= 5) && (val || []).every(link => !link.isVerified || link.lastVerifiedAt);
            },
            message: 'Use at most 5 certification links and provide a verification date for verified links.'
        }
    },
    isFeatured: {
        type: Boolean,
        default: false
    },
    lastVerifiedAt: Date,
    isActive: { type: Boolean, default: true, index: true }
}, { timestamps: true });

courseSchema.pre('save', function setSlug() {
    if (this.isModified('title')) {
        const base = this.title || '';
        this.slug = base
            .toString()
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9\s-]/g, '')
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-');
    }
});

courseSchema.pre('validate', function preserveLegacySkill() {
    if (this.isModified('skillsCovered') && this.skillsCovered?.length && !this.skill) {
        this.skill = this.skillsCovered[0];
    } else if (this.isModified('skill') && this.skill && !this.skillsCovered?.length) {
        this.skillsCovered = [this.skill];
    }
});

courseSchema.index({ isActive: 1, stream: 1, subDomain: 1, role: 1 });

module.exports = mongoose.model('Course', courseSchema);
