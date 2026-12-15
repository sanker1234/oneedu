const mongoose = require('mongoose');
const { slugify } = require('../utils/catalog');

const streamSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'Stream name is required'],
        unique: true,
        trim: true
    },
    slug: {
        type: String,
        unique: true,
        index: true
    },
    description: {
        type: String,
        required: [true, 'Stream description is required']
    },
    isActive: {
        type: Boolean,
        default: true,
        index: true
    }
}, { timestamps: true });

streamSchema.pre('validate', function setSlug() {
    if (this.isModified('name')) {
        this.slug = slugify(this.name);
    }
});

module.exports = mongoose.model('Stream', streamSchema);
