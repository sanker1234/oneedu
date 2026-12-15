const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const asString = value => typeof value === 'string' ? value : '';
const asArray = value => Array.isArray(value) ? value : [];

function normalizeResume(value) {
    const source = isRecord(value) ? value : {};
    const personalInfo = isRecord(source.personalInfo) ? source.personalInfo : {};

    return {
        personalInfo: {
            fullName: asString(personalInfo.fullName || personalInfo.name),
            email: asString(personalInfo.email),
            phone: asString(personalInfo.phone),
            address: asString(personalInfo.address || personalInfo.location),
            linkedin: asString(personalInfo.linkedin),
            github: asString(personalInfo.github),
            website: asString(personalInfo.website)
        },
        summary: asString(source.summary),
        experience: asArray(source.experience).filter(isRecord).map(item => ({
            company: asString(item.company),
            position: asString(item.position || item.title),
            location: asString(item.location),
            startDate: asString(item.startDate),
            endDate: asString(item.endDate),
            current: item.current === true,
            description: asString(item.description)
        })),
        education: asArray(source.education).filter(isRecord).map(item => ({
            institution: asString(item.institution),
            degree: asString(item.degree),
            field: asString(item.field),
            location: asString(item.location),
            startDate: asString(item.startDate),
            endDate: asString(item.endDate || item.graduationDate),
            current: item.current === true,
            gpa: asString(item.gpa)
        })),
        skills: asArray(source.skills).filter(skill => typeof skill === 'string'),
        certifications: asArray(source.certifications).filter(isRecord).map(item => ({
            name: asString(item.name),
            issuer: asString(item.issuer),
            date: asString(item.date),
            url: asString(item.url || item.link)
        })),
        projects: asArray(source.projects).filter(isRecord).map(item => ({
            name: asString(item.name),
            description: asString(item.description),
            technologies: asArray(item.technologies).filter(technology => typeof technology === 'string'),
            url: asString(item.url),
            github: asString(item.github)
        })),
        languages: asArray(source.languages).filter(isRecord).map(item => ({
            language: asString(item.language),
            proficiency: asString(item.proficiency)
        }))
    };
}

function mergeResume(existingValue, updateValue) {
    const existing = normalizeResume(existingValue);
    const update = isRecord(updateValue) ? updateValue : {};
    const incoming = normalizeResume(update);
    const incomingPersonalInfo = isRecord(update.personalInfo) ? update.personalInfo : {};
    const personalInfo = { ...existing.personalInfo };
    const personalInfoFields = {
        fullName: ['fullName', 'name'],
        email: ['email'],
        phone: ['phone'],
        address: ['address', 'location'],
        linkedin: ['linkedin'],
        github: ['github'],
        website: ['website']
    };

    for (const [field, aliases] of Object.entries(personalInfoFields)) {
        const suppliedAlias = aliases.find(alias => Object.hasOwn(incomingPersonalInfo, alias));
        if (suppliedAlias) personalInfo[field] = incomingPersonalInfo[suppliedAlias];
    }

    const merged = { ...existing, personalInfo };
    for (const field of ['summary', 'experience', 'education', 'skills', 'certifications', 'projects', 'languages']) {
        if (Object.hasOwn(update, field)) merged[field] = incoming[field];
    }
    return merged;
}

function parseStreamSelection(body) {
    if (!isRecord(body) || !Object.hasOwn(body, 'stream')) {
        return { valid: false, stream: null };
    }
    if (body.stream === null) {
        return { valid: true, stream: null };
    }
    if (typeof body.stream === 'string' && /^[a-f\d]{24}$/i.test(body.stream)) {
        return { valid: true, stream: body.stream };
    }
    return { valid: false, stream: null };
}

const normalizedCertificate = item => {
    const result = {
        name: asString(item.name || item.label) || 'Certification',
        issuer: asString(item.issuer),
        level: asString(item.level),
        link: asString(item.link || item.url || item.examUrl),
        type: asString(item.type),
        fee: asString(item.fee),
        isVerified: item.isVerified === true,
        needsReview: item.needsReview !== false,
        lastVerifiedAt: item.lastVerifiedAt || null,
        currency: asString(item.currency)
    };
    if (typeof item.amount === 'number') result.amount = item.amount;
    return result;
};

function normalizeCourseCertifications(course) {
    const value = typeof course?.toObject === 'function' ? course.toObject() : course;
    const source = isRecord(value) ? value : {};
    const merged = new Map();

    for (const item of [...asArray(source.certifications), ...asArray(source.certificateLinks)]) {
        if (!isRecord(item)) continue;
        const certificate = normalizedCertificate(item);
        const key = certificate.link
            ? `url:${certificate.link.toLowerCase()}`
            : `name:${certificate.name.toLowerCase()}|${certificate.issuer.toLowerCase()}`;
        const existing = merged.get(key) || {};
        for (const [field, fieldValue] of Object.entries(certificate)) {
            if (fieldValue !== '') existing[field] = fieldValue;
        }
        merged.set(key, existing);
    }

    return [...merged.values()];
}

function normalizeJob(value) {
    if (!value) return null;
    const job = typeof value.toObject === 'function' ? value.toObject() : value;
    if (!isRecord(job)) return null;

    return {
        ...job,
        salaryRange: asString(job.salaryRange || job.salary) || null,
        requirements: asArray(job.requirements).filter(skill => typeof skill === 'string'),
        isActive: job.isActive !== false && (!job.expiresAt || new Date(job.expiresAt) >= new Date())
    };
}

function availableJobFilter(now = new Date()) {
    return {
        $and: [
            { isActive: { $ne: false } },
            { $or: [{ expiresAt: { $gt: now } }, { expiresAt: { $exists: false } }, { expiresAt: null }] }
        ]
    };
}

function normalizeApplicationStatus(status) {
    switch (status) {
        case 'pending': return 'applied';
        case 'accepted': return 'offered';
        case 'interview_scheduled': return 'interviewing';
        default: return status;
    }
}

function calculateApplicationAnalytics(applications) {
    const counts = {
        applied: 0,
        interviewing: 0,
        offered: 0,
        rejected: 0,
        withdrawn: 0
    };

    for (const application of asArray(applications)) {
        const status = normalizeApplicationStatus(application?.status);
        if (Object.hasOwn(counts, status)) counts[status] += 1;
    }

    const totalApplications = asArray(applications).length;
    return {
        totalApplications,
        pendingApplications: counts.applied,
        appliedApplications: counts.applied,
        interviewingApplications: counts.interviewing,
        offeredApplications: counts.offered,
        acceptedApplications: counts.offered,
        rejectedApplications: counts.rejected,
        withdrawnApplications: counts.withdrawn,
        interviewRate: totalApplications > 0
            ? Math.round(((counts.interviewing + counts.offered) / totalApplications) * 100)
            : 0
    };
}

function escapeSearchTerm(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

module.exports = {
    availableJobFilter,
    calculateApplicationAnalytics,
    escapeSearchTerm,
    mergeResume,
    normalizeApplicationStatus,
    normalizeCourseCertifications,
    normalizeJob,
    normalizeResume,
    parseStreamSelection
};
