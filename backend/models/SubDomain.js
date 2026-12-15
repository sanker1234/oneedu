const mongoose = require('mongoose');
const { slugify } = require('../utils/catalog');

const subDomainSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'Subdomain name is required'],
        trim: true
    },
    slug: {
        type: String,
        trim: true
    },
    recommendedCertifications: [
        {
            name: String,
            issuer: String,
            level: String,
            examUrl: String,
            fee: String
        }
    ],
    skills: [{
        type: String,
        trim: true
    }],
    isActive: {
        type: Boolean,
        default: true,
        index: true
    },
    description: {
        type: String
    },
    stream: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Stream',
        required: true
    }
}, { timestamps: true });

subDomainSchema.pre('validate', async function setParentScopedSlug() {
    if (this.isModified('name') || this.isModified('stream') || !this.slug) {
        const base = slugify(this.name);
        let candidate = base;
        let suffix = 2;
        while (await this.constructor.exists({
            stream: this.stream,
            slug: candidate,
            _id: { $ne: this._id }
        })) {
            candidate = `${base}-${suffix++}`;
        }
        this.slug = candidate;
    }
});

subDomainSchema.index({ stream: 1, slug: 1 }, { unique: true });
subDomainSchema.index({ stream: 1, isActive: 1 });

module.exports = mongoose.model('SubDomain', subDomainSchema);
