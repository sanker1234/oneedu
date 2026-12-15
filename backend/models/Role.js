const mongoose = require('mongoose');

const roleSchema = new mongoose.Schema({
    title: {
        type: String,
        required: [true, 'Role title is required']
    },
    description: {
        type: String
    },
    subDomain: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SubDomain',
        required: true
    },
    skills: [{
        type: String // Skill names
    }],
    requiredSkills: [{
        name: { type: String, trim: true, required: true },
        weight: { type: Number, min: 0, max: 1, default: 1 },
        importance: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'high' }
    }],
    preferredSkills: [{
        name: { type: String, trim: true, required: true },
        weight: { type: Number, min: 0, max: 1, default: 0.5 },
        importance: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' }
    }],
    careerInfo: {
        summary: String,
        responsibilities: [String],
        workEnvironment: String,
        outlook: String
    },
    isActive: {
        type: Boolean,
        default: true,
        index: true
    }
}, { timestamps: true });

roleSchema.pre('validate', function preserveLegacySkills() {
    if (this.isModified('requiredSkills') && this.requiredSkills?.length) {
        this.skills = this.requiredSkills.map(skill => skill.name).filter(Boolean);
    } else if (this.isModified('skills') && this.skills?.length && !this.requiredSkills?.length) {
        this.requiredSkills = this.skills.map(name => ({ name, weight: 1, importance: 'high' }));
    }
});

roleSchema.index({ subDomain: 1, isActive: 1 });

module.exports = mongoose.model('Role', roleSchema);
