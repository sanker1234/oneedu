const Stream = require('../models/Stream');
const SubDomain = require('../models/SubDomain');
const Role = require('../models/Role');
const Course = require('../models/Course');
const Certification = require('../models/Certification');
const Job = require('../models/Job');
const AdminAuditLog = require('../models/AdminAuditLog');
const { escapeRegex, paginationOptions } = require('../utils/catalog');
const { createMutationHandlers } = require('../utils/catalogMutationHandlers');

const entityConfig = {
    stream: {
        model: Stream,
        fields: ['name', 'description', 'isActive'],
        searchFields: ['name', 'slug', 'description'],
        nameField: 'name',
        duplicateFilter: payload => ({
            name: new RegExp(`^${escapeRegex(payload.name.trim())}$`, 'i')
        })
    },
    subDomain: {
        model: SubDomain,
        fields: ['name', 'description', 'stream', 'skills', 'recommendedCertifications', 'isActive'],
        searchFields: ['name', 'slug', 'description'],
        populate: [{ path: 'stream', select: 'name slug isActive' }],
        nameField: 'name',
        duplicateFilter: payload => ({
            stream: payload.stream,
            name: new RegExp(`^${escapeRegex(payload.name.trim())}$`, 'i')
        })
    },
    role: {
        model: Role,
        fields: ['title', 'description', 'subDomain', 'skills', 'requiredSkills', 'preferredSkills', 'careerInfo', 'isActive'],
        searchFields: ['title', 'description', 'skills'],
        populate: [{ path: 'subDomain', populate: { path: 'stream', select: 'name slug' } }],
        nameField: 'title',
        duplicateFilter: payload => ({
            subDomain: payload.subDomain,
            title: new RegExp(`^${escapeRegex(payload.title.trim())}$`, 'i')
        })
    },
    course: {
        model: Course,
        fields: [
            'title', 'description', 'skill', 'skillsCovered', 'provider', 'type', 'amount', 'currency',
            'duration', 'durationLabel', 'level', 'link', 'stream', 'subDomain', 'role', 'resourceLinks',
            'certificateLinks', 'certifications', 'targetCompanies', 'videoLinks', 'externalMetadata',
            'lastVerifiedAt', 'isActive', 'isFeatured'
        ],
        searchFields: ['title', 'description', 'skill', 'skillsCovered', 'provider'],
        populate: [
            { path: 'stream', select: 'name slug' },
            { path: 'subDomain', select: 'name slug stream' },
            { path: 'role', select: 'title subDomain' }
        ],
        nameField: 'title',
        duplicateFilter: payload => ({
            provider: new RegExp(`^${escapeRegex(payload.provider.trim())}$`, 'i'),
            title: new RegExp(`^${escapeRegex(payload.title.trim())}$`, 'i')
        })
    },
    certification: {
        model: Certification,
        fields: [
            'name', 'issuer', 'examName', 'examCode', 'examUrl', 'officialUrl', 'amount', 'currency',
            'difficulty', 'subDomain', 'roles', 'verificationStatus', 'lastVerifiedAt', 'isActive'
        ],
        searchFields: ['name', 'issuer', 'examName', 'examCode'],
        populate: [
            { path: 'subDomain', select: 'name slug stream' },
            { path: 'roles', select: 'title' }
        ],
        nameField: 'name',
        duplicateFilter: payload => ({
            subDomain: payload.subDomain,
            name: new RegExp(`^${escapeRegex(payload.name.trim())}$`, 'i'),
            issuer: new RegExp(`^${escapeRegex(payload.issuer.trim())}$`, 'i')
        })
    },
    job: {
        model: Job,
        fields: [
            'company', 'title', 'role', 'requirements', 'preferredSkills', 'salaryRange', 'salary', 'currency',
            'location', 'link', 'applicationUrl', 'description', 'expiresAt', 'isActive', 'source', 'externalId', 'lastVerifiedAt'
        ],
        searchFields: ['company', 'title', 'location', 'description', 'source'],
        populate: [{ path: 'role', select: 'title subDomain' }],
        nameField: 'title',
        duplicateFilter: payload => ({
            role: payload.role,
            company: new RegExp(`^${escapeRegex(payload.company.trim())}$`, 'i'),
            title: new RegExp(`^${escapeRegex(payload.title.trim())}$`, 'i')
        })
    }
};

const createHttpError = (status, message) => Object.assign(new Error(message), { status });

const sendError = (res, error) => {
    if (error.code === 11000) {
        return res.status(409).json({ success: false, message: 'A matching catalogue record already exists' });
    }
    const status = error.status || (error.name === 'ValidationError' || error.name === 'CastError' ? 400 : 500);
    if (status === 500) console.error('Catalogue admin operation failed:', error.message);
    return res.status(status).json({ success: false, message: status === 500 ? 'Catalogue operation failed' : error.message });
};

const logAdminChange = async (req, action, entityType, entity) => {
    try {
        await AdminAuditLog.create({
            actor: req.user.id,
            action,
            entityType,
            entityId: entity._id,
            entityName: entity.name || entity.title,
            changedFields: req.catalogChangedFields || []
        });
    } catch (error) {
        console.error('Admin catalog audit logging failed:', error.message);
    }
};

const duplicateExists = async (config, payload, id) => {
    const filter = config.duplicateFilter(payload);
    if (id) filter._id = { $ne: id };
    return Boolean(await config.model.exists(filter));
};

const validateSubDomainReferences = async payload => {
    const stream = await Stream.findById(payload.stream);
    if (!stream || stream.isActive === false) throw createHttpError(400, 'Choose an active engineering branch');
};

const validateRoleReferences = async payload => {
    const subDomain = await SubDomain.findOne({ _id: payload.subDomain, isActive: { $ne: false } });
    if (!subDomain) throw createHttpError(400, 'Choose an active specialization');
};

const resolveCourseReferences = async payload => {
    const [stream, subDomain, role] = await Promise.all([
        payload.stream ? Stream.findOne({ _id: payload.stream, isActive: { $ne: false } }) : null,
        payload.subDomain ? SubDomain.findOne({ _id: payload.subDomain, isActive: { $ne: false } }) : null,
        payload.role ? Role.findOne({ _id: payload.role, isActive: { $ne: false } }) : null
    ]);
    if (payload.stream && !stream) throw createHttpError(400, 'Active engineering branch not found');
    if (payload.subDomain && !subDomain) throw createHttpError(400, 'Active specialization not found');
    if (payload.role && !role) throw createHttpError(400, 'Active role not found');
    return { stream, subDomain, role };
};

const assertCourseHierarchy = (payload, subDomain, role) => {
    if (subDomain && payload.stream && subDomain.stream.toString() !== payload.stream.toString()) {
        throw createHttpError(400, 'Specialization does not belong to the selected branch');
    }
    if (role && payload.subDomain && role.subDomain.toString() !== payload.subDomain.toString()) {
        throw createHttpError(400, 'Role does not belong to the selected specialization');
    }
};

const inheritCourseHierarchy = async (payload, subDomain, role) => {
    let resolvedSubDomain = subDomain;
    if (role && !resolvedSubDomain) {
        resolvedSubDomain = await SubDomain.findOne({ _id: role.subDomain, isActive: { $ne: false } });
        if (!resolvedSubDomain) throw createHttpError(400, 'Role specialization is inactive');
        payload.subDomain = resolvedSubDomain._id;
    }
    if (resolvedSubDomain && !payload.stream) payload.stream = resolvedSubDomain.stream;
};

const validateCourseReferences = async payload => {
    const { subDomain, role } = await resolveCourseReferences(payload);
    assertCourseHierarchy(payload, subDomain, role);
    await inheritCourseHierarchy(payload, subDomain, role);
};

const validateCertificationReferences = async payload => {
    const subDomain = await SubDomain.findOne({ _id: payload.subDomain, isActive: { $ne: false } });
    if (!subDomain) throw createHttpError(400, 'Choose an active specialization');
    if (payload.verificationStatus === 'verified' && (!payload.officialUrl || !payload.lastVerifiedAt)) {
        throw createHttpError(400, 'Verified certifications require an official URL and verification date');
    }
    if (payload.roles?.length) {
        const roles = await Role.find({ _id: { $in: payload.roles }, subDomain: subDomain._id, isActive: { $ne: false } }).select('_id');
        if (roles.length !== payload.roles.length) {
            throw createHttpError(400, 'Every associated role must belong to the selected specialization');
        }
    }
};

const validateJobReferences = async payload => {
    const role = await Role.findOne({ _id: payload.role, isActive: { $ne: false } });
    if (!role) throw createHttpError(400, 'Choose an active role');
    if (payload.expiresAt && Number.isNaN(new Date(payload.expiresAt).getTime())) {
        throw createHttpError(400, 'Expiry date is invalid');
    }
    if (payload.isActive !== false && payload.expiresAt && new Date(payload.expiresAt) <= new Date()) {
        throw createHttpError(400, 'An already expired job must be inactive');
    }
};

const referenceValidators = {
    subDomain: validateSubDomainReferences,
    role: validateRoleReferences,
    course: validateCourseReferences,
    certification: validateCertificationReferences,
    job: validateJobReferences
};

const validateReferences = async (entityType, payload) => {
    const validator = referenceValidators[entityType];
    if (validator) await validator(payload);
};

const createListHandler = entityType => async (req, res) => {
    const config = entityConfig[entityType];
    try {
        const { page, limit, skip } = paginationOptions(req.query);
        const filter = {};
        if (req.query.status === 'active') filter.isActive = { $ne: false };
        if (req.query.status === 'inactive') filter.isActive = false;
        if (typeof req.query.q === 'string' && req.query.q.trim()) {
            const query = req.query.q.trim().slice(0, 100);
            const pattern = new RegExp(escapeRegex(query), 'i');
            filter.$or = config.searchFields.map(field => ({ [field]: pattern }));
        }
        let findQuery = config.model.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit);
        for (const populate of config.populate || []) findQuery = findQuery.populate(populate);
        const [data, total] = await Promise.all([findQuery, config.model.countDocuments(filter)]);
        res.status(200).json({
            success: true,
            data,
            total,
            pagination: { page, limit, total, pages: Math.ceil(total / limit) }
        });
    } catch (error) {
        return sendError(res, error);
    }
};

const mutationHandlers = entityType => createMutationHandlers({
    config: entityConfig[entityType],
    entityType,
    validateReferences,
    duplicateExists,
    logAdminChange,
    sendError
});

const streams = { ...mutationHandlers('stream'), list: createListHandler('stream') };
const subDomains = { ...mutationHandlers('subDomain'), list: createListHandler('subDomain') };
const roles = { ...mutationHandlers('role'), list: createListHandler('role') };
const courses = { ...mutationHandlers('course'), list: createListHandler('course') };
const certifications = { ...mutationHandlers('certification'), list: createListHandler('certification') };
const jobs = { ...mutationHandlers('job'), list: createListHandler('job') };

const getAuditLogs = async (req, res) => {
    try {
        const { page, limit, skip } = paginationOptions(req.query);
        const [data, total] = await Promise.all([
            AdminAuditLog.find().populate('actor', 'name email').sort({ createdAt: -1 }).skip(skip).limit(limit),
            AdminAuditLog.countDocuments()
        ]);
        res.status(200).json({ success: true, data, total, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
    } catch (error) {
        return sendError(res, error);
    }
};

module.exports = {
    createCertification: certifications.create,
    createCourse: courses.create,
    createJob: jobs.create,
    createRole: roles.create,
    createStream: streams.create,
    createSubDomain: subDomains.create,
    deactivateCertification: certifications.deactivate,
    deactivateCourse: courses.deactivate,
    deactivateJob: jobs.deactivate,
    deactivateRole: roles.deactivate,
    deactivateStream: streams.deactivate,
    deactivateSubDomain: subDomains.deactivate,
    getAuditLogs,
    getCertifications: certifications.list,
    getCourses: courses.list,
    getJobs: jobs.list,
    getRoles: roles.list,
    getStreams: streams.list,
    getSubDomains: subDomains.list,
    updateCertification: certifications.update,
    updateCourse: courses.update,
    updateJob: jobs.update,
    updateRole: roles.update,
    updateStream: streams.update,
    updateSubDomain: subDomains.update
};
