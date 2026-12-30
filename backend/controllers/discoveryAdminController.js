/**
 * Admin review and explicit publishing bridge for discovered job records.
 *
 * Separation of concerns:
 * - Review: inspect/filter discovered job records and optionally edit values.
 * - Approve/Reject/Reconsider: change discovery review state only. Approval
 *   never creates a Job.
 * - Publish: explicit admin action that maps one approved DiscoveryRecord to
 *   one existing OneEdu Job using an explicitly selected active Role.
 *
 * All state needed for review edits, publish linkage and audit history is
 * stored inside the existing DiscoveryRecord.metadata Map (no schema change).
 */

const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const DiscoveryRecord = require('../models/DiscoveryRecord');
const Job = require('../models/Job');
const Role = require('../models/Role');
const AdminAuditLog = require('../models/AdminAuditLog');
const { sendError, safeLogError } = require('../utils/errorResponse');
const { escapeRegex, paginationOptions } = require('../utils/catalog');
const mapping = require('../utils/discoveryJobMapping');

const PUBLISH_CLAIM_TTL_MS = 60_000;
const PUBLISH_POLL_TIMEOUT_MS = 2_000;
const PUBLISH_POLL_INTERVAL_MS = 25;

function clientError(statusCode, message) {
    const error = new Error(message);
    error.status = statusCode;
    return error;
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function auditEntry(req, action, extra = {}) {
    return {
        action,
        actor: req.user?.id ? String(req.user.id) : null,
        at: new Date().toISOString(),
        ...extra
    };
}

function providerIdentity(record) {
    const provider = mapping.providerValuesFromRecord(record);
    return {
        id: provider.providerId || null,
        name: provider.providerName || provider.providerId || null,
        source: provider.source
    };
}

function serializeRecord(record, { duplicateWarnings = [] } = {}) {
    const obj = typeof record.toObject === 'function' ? record.toObject() : { ...record };
    const metadata = mapping.metadataToObject(record);
    const providerValues = mapping.providerValuesFromRecord(record);
    const adminEdits = mapping.getAdminEdits(record);
    const effectiveValues = mapping.resolveEffectiveValues(record);
    const publish = metadata.publish && typeof metadata.publish === 'object' ? metadata.publish : null;
    const publishedJobId = metadata.publishJobId || publish?.jobId || null;
    const source = obj.source;
    const sourceId = source && typeof source === 'object'
        ? (source._id || source.id || null)
        : (source || null);

    return {
        ...obj,
        metadata,
        providerValues,
        adminEdits,
        effectiveValues,
        provenance: {
            source,
            sourceId,
            provider: record.provider || null,
            providerId: metadata.providerId || null,
            externalId: record.externalId || null,
            originalListingUrl: record.externalUrl || null,
            publishedDate: record.publishedDate || null,
            expiryDate: effectiveValues.expiresAt || null,
            discoveredDate: record.discoveredDate || null,
            fetchedAt: metadata.fetchedAt || null
        },
        review: metadata.review && typeof metadata.review === 'object' ? metadata.review : null,
        publish,
        publishedJobId,
        auditHistory: Array.isArray(metadata.auditHistory) ? metadata.auditHistory : [],
        duplicateWarnings
    };
}

function buildJobFilter(query = {}) {
    const conditions = [{ contentType: 'job' }];

    if (query.approvalStatus) {
        conditions.push({ approvalStatus: query.approvalStatus });
    }
    if (query.source) {
        conditions.push({ source: query.source });
    }
    if (typeof query.provider === 'string' && query.provider.trim()) {
        const pattern = new RegExp(`^${escapeRegex(query.provider.trim().slice(0, 120))}$`, 'i');
        conditions.push({
            $or: [{ provider: pattern }, { 'metadata.providerId': pattern }]
        });
    }
    if (typeof query.q === 'string' && query.q.trim()) {
        const pattern = new RegExp(escapeRegex(query.q.trim().slice(0, 200)), 'i');
        conditions.push({
            $or: [{ title: pattern }, { 'metadata.companyName': pattern }]
        });
    }

    return conditions.length === 1 ? conditions[0] : { $and: conditions };
}

async function findDiscoveredJob(id, { populate = true } = {}) {
    let query = DiscoveryRecord.findOne({ _id: id, contentType: 'job' });
    if (populate) query = query.populate('source', 'sourceName category sourceType');
    return query;
}

async function buildBatchDuplicateWarnings(records) {
    const warningsById = new Map();
    if (!records.length) return warningsById;

    const publishIds = [];
    const externalIds = [];
    for (const record of records) {
        const metadata = mapping.metadataToObject(record);
        const publishJobId = metadata.publishJobId || metadata.publish?.jobId;
        if (publishJobId && mongoose.isValidObjectId(publishJobId)) publishIds.push(String(publishJobId));
        if (record.externalId) externalIds.push(record.externalId);
    }

    const or = [];
    if (publishIds.length) or.push({ _id: { $in: publishIds } });
    if (externalIds.length) or.push({ externalId: { $in: externalIds } });
    const jobs = or.length
        ? await Job.find({ $or: or }).select('title company source externalId isActive expiresAt role').limit(500)
        : [];
    const jobsById = new Map(jobs.map(job => [String(job._id), job]));
    const jobsByProvenance = new Map();
    for (const job of jobs) {
        if (job.source && job.externalId) {
            jobsByProvenance.set(`${String(job.source).toLowerCase()}::${job.externalId}`, job);
        }
    }

    for (const record of records) {
        const metadata = mapping.metadataToObject(record);
        const publishJobId = metadata.publishJobId || metadata.publish?.jobId;
        const warnings = [];

        if (publishJobId) {
            const job = jobsById.get(String(publishJobId));
            if (job) {
                warnings.push({
                    type: 'already-published',
                    jobId: String(job._id),
                    title: job.title,
                    company: job.company,
                    isActive: job.isActive !== false,
                    reason: 'Discovery record is linked to this published job'
                });
            } else {
                warnings.push({
                    type: 'missing-published-job',
                    jobId: String(publishJobId),
                    reason: 'Linked published job was not found'
                });
            }
        } else if (record.externalId) {
            const source = mapping.jobSourceForRecord(record).toLowerCase();
            const job = jobsByProvenance.get(`${source}::${record.externalId}`);
            if (job) {
                warnings.push({
                    type: 'existing-provenance-match',
                    jobId: String(job._id),
                    title: job.title,
                    company: job.company,
                    isActive: job.isActive !== false,
                    reason: 'A job with the same provider and external id already exists'
                });
            }
        }

        warningsById.set(String(record._id), warnings);
    }

    return warningsById;
}

async function buildDetailDuplicateWarnings(record) {
    const metadata = mapping.metadataToObject(record);
    const publishJobId = metadata.publishJobId || metadata.publish?.jobId;
    const warnings = [];

    if (publishJobId) {
        const job = mongoose.isValidObjectId(publishJobId)
            ? await Job.findById(publishJobId).select('title company source externalId isActive expiresAt role')
            : null;
        if (job) {
            warnings.push({
                type: 'already-published',
                jobId: String(job._id),
                title: job.title,
                company: job.company,
                isActive: job.isActive !== false,
                reason: 'Discovery record is linked to this published job'
            });
        } else {
            warnings.push({
                type: 'missing-published-job',
                jobId: String(publishJobId),
                reason: 'Linked published job was not found'
            });
        }
    } else {
        const source = mapping.jobSourceForRecord(record);
        const existing = await Job.findOne({ source, externalId: record.externalId })
            .select('title company source externalId isActive expiresAt role');
        if (existing) {
            warnings.push({
                type: 'existing-provenance-match',
                jobId: String(existing._id),
                title: existing.title,
                company: existing.company,
                isActive: existing.isActive !== false,
                reason: 'A job with the same provider and external id already exists'
            });
        }
    }

    const effective = mapping.resolveEffectiveValues(record);
    if (effective.title && effective.company) {
        const sameTitleAndCompany = await Job.find({
            title: new RegExp(`^${escapeRegex(effective.title)}$`, 'i'),
            company: new RegExp(`^${escapeRegex(effective.company)}$`, 'i')
        }).select('title company source externalId isActive expiresAt role').limit(5);

        for (const job of sameTitleAndCompany) {
            if (warnings.some(warning => warning.jobId === String(job._id))) continue;
            warnings.push({
                type: 'possible-manual-duplicate',
                jobId: String(job._id),
                title: job.title,
                company: job.company,
                isActive: job.isActive !== false,
                reason: 'Another job has the same title and company; publishing creates a separate job and will not overwrite it'
            });
        }
    }

    return warnings;
}

async function respondWithRecord(res, record, statusCode = 200) {
    const populated = await DiscoveryRecord.findById(record._id)
        .populate('source', 'sourceName category sourceType');
    return res.status(statusCode).json({
        success: true,
        data: serializeRecord(populated)
    });
}

// ---------------------------------------------------------------------------
// Admin review listing/detail
// ---------------------------------------------------------------------------

async function listDiscoveredJobs(req, res) {
    try {
        const { page, limit, skip } = paginationOptions(req.query);
        const filter = buildJobFilter(req.query || {});
        const [records, total] = await Promise.all([
            DiscoveryRecord.find(filter)
                .sort({ discoveredDate: -1 })
                .skip(skip)
                .limit(limit)
                .populate('source', 'sourceName category sourceType'),
            DiscoveryRecord.countDocuments(filter)
        ]);
        const warningsById = await buildBatchDuplicateWarnings(records);
        const data = records.map(record => serializeRecord(record, {
            duplicateWarnings: warningsById.get(String(record._id)) || []
        }));
        return res.status(200).json({
            success: true,
            data,
            total,
            pagination: { page, limit, total, pages: Math.ceil(total / limit) }
        });
    } catch (error) {
        return sendError(res, error, { logContext: 'Error listing discovered jobs:' });
    }
}

async function getDiscoveredJob(req, res) {
    try {
        const record = await findDiscoveredJob(req.params.id);
        if (!record) {
            return sendError(res, clientError(404, 'Discovered job not found'));
        }
        const duplicateWarnings = await buildDetailDuplicateWarnings(record);
        return res.status(200).json({
            success: true,
            data: serializeRecord(record, { duplicateWarnings })
        });
    } catch (error) {
        return sendError(res, error, { logContext: 'Error getting discovered job:' });
    }
}

// ---------------------------------------------------------------------------
// Approval / rejection / reconsideration (never publishes a Job)
// ---------------------------------------------------------------------------

async function approveDiscoveredJob(req, res) {
    try {
        const record = await findDiscoveredJob(req.params.id);
        if (!record) {
            return sendError(res, clientError(404, 'Discovered job not found'));
        }
        if (record.approvalStatus === 'approved') {
            return respondWithRecord(res, record, 200);
        }
        if (record.approvalStatus === 'rejected') {
            return sendError(
                res,
                clientError(409, 'Rejected discovery records must be reconsidered before approval')
            );
        }

        record.approvalStatus = 'approved';
        record.isActive = true;
        mapping.appendAuditHistory(record, auditEntry(req, 'approved'));
        await record.save();
        return respondWithRecord(res, record, 200);
    } catch (error) {
        return sendError(res, error, { logContext: 'Error approving discovered job:' });
    }
}

async function rejectDiscoveredJob(req, res) {
    try {
        const record = await findDiscoveredJob(req.params.id);
        if (!record) {
            return sendError(res, clientError(404, 'Discovered job not found'));
        }
        if (record.approvalStatus === 'rejected') {
            return respondWithRecord(res, record, 200);
        }

        record.approvalStatus = 'rejected';
        record.isActive = false;
        mapping.appendAuditHistory(record, auditEntry(req, 'rejected'));
        await record.save();
        return respondWithRecord(res, record, 200);
    } catch (error) {
        return sendError(res, error, { logContext: 'Error rejecting discovered job:' });
    }
}

async function reconsiderDiscoveredJob(req, res) {
    try {
        const record = await findDiscoveredJob(req.params.id);
        if (!record) {
            return sendError(res, clientError(404, 'Discovered job not found'));
        }
        if (record.approvalStatus !== 'rejected') {
            return sendError(res, clientError(409, 'Only rejected discovery records can be reconsidered'));
        }

        record.approvalStatus = 'pending';
        record.isActive = false;
        mapping.appendAuditHistory(record, auditEntry(req, 'reconsidered'));
        await record.save();
        return respondWithRecord(res, record, 200);
    } catch (error) {
        return sendError(res, error, { logContext: 'Error reconsidering discovered job:' });
    }
}

// ---------------------------------------------------------------------------
// Admin review edits (stored separately from provider data)
// ---------------------------------------------------------------------------

async function reviewDiscoveredJob(req, res) {
    try {
        const record = await findDiscoveredJob(req.params.id);
        if (!record) {
            return sendError(res, clientError(404, 'Discovered job not found'));
        }

        const metadata = mapping.metadataToObject(record);
        if (metadata.publishJobId || metadata.publish?.jobId) {
            return sendError(res, clientError(409, 'Published discovery records cannot be edited'));
        }

        const validation = mapping.validateReviewInput(req.body);
        if (validation.errors.length > 0) {
            return sendError(res, clientError(400, validation.errors.join('; ')));
        }

        const existingReview = metadata.review && typeof metadata.review === 'object' && !Array.isArray(metadata.review)
            ? metadata.review
            : {};
        const editedFields = existingReview.editedFields && typeof existingReview.editedFields === 'object'
            ? { ...existingReview.editedFields }
            : {};

        for (const [field, value] of Object.entries(validation.fields)) {
            if (value === null) delete editedFields[field];
            else editedFields[field] = value;
        }

        const now = new Date().toISOString();
        record.metadata.set('review', {
            editedFields,
            updatedAt: now,
            updatedBy: String(req.user.id)
        });
        record.markModified('metadata');

        const auditExtra = { fields: Object.keys(validation.fields) };
        if (validation.note) auditExtra.note = validation.note;
        mapping.appendAuditHistory(record, auditEntry(req, 'reviewed', auditExtra));

        await record.save();
        return respondWithRecord(res, record, 200);
    } catch (error) {
        return sendError(res, error, { logContext: 'Error reviewing discovered job:' });
    }
}

// ---------------------------------------------------------------------------
// Explicit publish bridge
// ---------------------------------------------------------------------------

async function claimPublish(recordId, token) {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - PUBLISH_CLAIM_TTL_MS);
    return DiscoveryRecord.findOneAndUpdate(
        {
            _id: recordId,
            contentType: 'job',
            approvalStatus: 'approved',
            'metadata.publishJobId': { $exists: false },
            $or: [
                { 'metadata.publishClaimToken': { $exists: false } },
                { 'metadata.publishClaimAt': { $exists: false } },
                { 'metadata.publishClaimAt': { $lt: staleBefore } }
            ]
        },
        {
            $set: {
                'metadata.publishClaimToken': token,
                'metadata.publishClaimAt': now
            }
        },
        { new: true }
    );
}

async function releasePublishClaim(recordId, token) {
    try {
        await DiscoveryRecord.updateOne(
            { _id: recordId, 'metadata.publishClaimToken': token },
            { $unset: { 'metadata.publishClaimToken': '', 'metadata.publishClaimAt': '' } }
        );
    } catch (error) {
        safeLogError('Failed to release discovery publish claim:', error);
    }
}

function buildPublishInfo(record, job, req) {
    const provider = mapping.providerValuesFromRecord(record);
    const now = new Date();
    return {
        status: 'published',
        jobId: String(job._id),
        jobTitle: job.title,
        publishedAt: now.toISOString(),
        publishedBy: String(req.user.id),
        provider: provider.providerName || null,
        providerId: provider.providerId || null,
        externalId: record.externalId,
        sourceUrl: record.externalUrl,
        role: job.role ? String(job.role) : null
    };
}

async function finalizePublishedRecord(record, job, req, token) {
    const publishInfo = buildPublishInfo(record, job, req);
    const audit = auditEntry(req, 'published', {
        fields: ['jobId'],
        jobId: String(job._id)
    });
    const updated = await DiscoveryRecord.findOneAndUpdate(
        { _id: record._id, 'metadata.publishClaimToken': token },
        {
            $set: {
                'metadata.publish': publishInfo,
                'metadata.publishJobId': String(job._id)
            },
            $unset: {
                'metadata.publishClaimToken': '',
                'metadata.publishClaimAt': ''
            },
            $push: {
                'metadata.auditHistory': { $each: [audit], $slice: -mapping.MAX_AUDIT_HISTORY }
            }
        },
        { new: true }
    );
    if (!updated) {
        throw new Error('Discovery publish claim was lost before finalization');
    }
    return updated;
}

async function linkExistingJob(record, job, req) {
    const publishInfo = buildPublishInfo(record, job, req);
    const audit = auditEntry(req, 'published', {
        fields: ['jobId'],
        jobId: String(job._id),
        recovered: true
    });
    const updated = await DiscoveryRecord.findOneAndUpdate(
        { _id: record._id, 'metadata.publishJobId': { $exists: false } },
        {
            $set: {
                'metadata.publish': publishInfo,
                'metadata.publishJobId': String(job._id)
            },
            $unset: {
                'metadata.publishClaimToken': '',
                'metadata.publishClaimAt': ''
            },
            $push: {
                'metadata.auditHistory': { $each: [audit], $slice: -mapping.MAX_AUDIT_HISTORY }
            }
        },
        { new: true }
    );
    return updated || DiscoveryRecord.findById(record._id);
}

async function logJobPublishAudit(req, job, record) {
    try {
        await AdminAuditLog.create({
            actor: req.user.id,
            action: 'created',
            entityType: 'job',
            entityId: job._id,
            entityName: job.title,
            changedFields: ['publishedFromDiscovery', 'source', 'externalId']
        });
    } catch (error) {
        safeLogError('Admin job publish audit logging failed:', error);
    }
}

async function publishResponse(res, recordId, job, { alreadyPublished, statusCode }) {
    const populated = await DiscoveryRecord.findById(recordId)
        .populate('source', 'sourceName category sourceType');
    return res.status(statusCode).json({
        success: true,
        data: {
            record: serializeRecord(populated),
            job,
            alreadyPublished,
            provider: providerIdentity(populated)
        }
    });
}

async function publishDiscoveredJob(req, res) {
    let claimedToken = null;
    let claimedRecordId = null;

    try {
        const record = await findDiscoveredJob(req.params.id);
        if (!record) {
            return sendError(res, clientError(404, 'Discovered job not found'));
        }

        // Idempotent fast path: already linked to a Job.
        const metadata = mapping.metadataToObject(record);
        const existingPublishId = metadata.publishJobId || metadata.publish?.jobId;
        if (existingPublishId) {
            const existingJob = mongoose.isValidObjectId(existingPublishId)
                ? await Job.findById(existingPublishId)
                : null;
            if (existingJob) {
                return publishResponse(res, record._id, existingJob, {
                    alreadyPublished: true,
                    statusCode: 200
                });
            }
            return sendError(res, clientError(409, 'Linked published job was not found'));
        }

        if (record.approvalStatus !== 'approved') {
            return sendError(res, clientError(409, 'Discovery record must be approved before publishing'));
        }

        // Recover a prior successful Job creation whose linkage was not saved.
        const providerValues = mapping.providerValuesFromRecord(record);
        const existingByProvenance = await Job.findOne({
            source: providerValues.source,
            externalId: providerValues.externalId
        }).select('_id');
        if (existingByProvenance) {
            await linkExistingJob(record, existingByProvenance, req);
            const existingJob = await Job.findById(existingByProvenance._id);
            return publishResponse(res, record._id, existingJob, {
                alreadyPublished: true,
                statusCode: 200
            });
        }

        const role = await Role.findOne({ _id: req.body?.role, isActive: { $ne: false } });
        if (!role) {
            return sendError(res, clientError(400, 'Choose an active role'));
        }

        const build = mapping.buildJobPayload(record, role._id, new Date());
        if (build.errors.length > 0) {
            return sendError(res, clientError(400, build.errors.join('; ')));
        }

        // Atomic claim on the discovery record prevents concurrent publishes
        // from creating duplicate Jobs. Bounded polling lets a concurrent
        // request observe the winner's published linkage.
        let claimed = null;
        for (let attempt = 0; attempt < 3 && !claimed; attempt += 1) {
            const token = randomUUID();
            const candidate = await claimPublish(record._id, token);
            if (candidate) {
                claimed = candidate;
                claimedToken = token;
                claimedRecordId = candidate._id;
                break;
            }

            const deadline = Date.now() + PUBLISH_POLL_TIMEOUT_MS;
            let retry = false;
            while (Date.now() < deadline) {
                await sleep(PUBLISH_POLL_INTERVAL_MS);
                const fresh = await DiscoveryRecord.findById(record._id);
                if (!fresh) {
                    return sendError(res, clientError(404, 'Discovered job not found'));
                }
                const freshMetadata = mapping.metadataToObject(fresh);
                const publishedId = freshMetadata.publishJobId || freshMetadata.publish?.jobId;
                if (publishedId) {
                    const job = mongoose.isValidObjectId(publishedId)
                        ? await Job.findById(publishedId)
                        : null;
                    if (job) {
                        return publishResponse(res, fresh._id, job, {
                            alreadyPublished: true,
                            statusCode: 200
                        });
                    }
                }
                if (!freshMetadata.publishClaimToken) {
                    retry = true;
                    break;
                }
            }
            if (!retry) {
                return sendError(res, clientError(409, 'Publishing is already in progress for this discovery record'));
            }
        }

        if (!claimed) {
            return sendError(res, clientError(409, 'Publishing is already in progress for this discovery record'));
        }

        // Re-read inside the claim so the latest review edits/approval state win.
        const freshRecord = await DiscoveryRecord.findById(record._id);
        if (!freshRecord) {
            await releasePublishClaim(claimedRecordId, claimedToken);
            claimedToken = null;
            return sendError(res, clientError(404, 'Discovered job not found'));
        }
        if (freshRecord.approvalStatus !== 'approved') {
            await releasePublishClaim(claimedRecordId, claimedToken);
            claimedToken = null;
            return sendError(res, clientError(409, 'Discovery record must be approved before publishing'));
        }

        const freshBuild = mapping.buildJobPayload(freshRecord, role._id, new Date());
        if (freshBuild.errors.length > 0) {
            await releasePublishClaim(claimedRecordId, claimedToken);
            claimedToken = null;
            return sendError(res, clientError(400, freshBuild.errors.join('; ')));
        }

        const raceMatch = await Job.findOne({
            source: freshBuild.effective.source,
            externalId: freshBuild.effective.externalId
        }).select('_id');
        if (raceMatch) {
            await releasePublishClaim(claimedRecordId, claimedToken);
            claimedToken = null;
            await linkExistingJob(freshRecord, raceMatch, req);
            const existingJob = await Job.findById(raceMatch._id);
            return publishResponse(res, freshRecord._id, existingJob, {
                alreadyPublished: true,
                statusCode: 200
            });
        }

        const job = await Job.create(freshBuild.payload);
        // The Job now exists. Link the discovery record; if finalization fails,
        // retries recover via the provenance match above without creating a
        // second Job.
        try {
            await finalizePublishedRecord(freshRecord, job, req, claimedToken);
        } catch (finalizeError) {
            safeLogError('Failed to finalize discovery publish metadata:', finalizeError);
            try {
                await linkExistingJob(freshRecord, job, req);
            } catch (linkError) {
                safeLogError('Failed to link published discovery job:', linkError);
            }
        }
        claimedToken = null;

        await logJobPublishAudit(req, job, freshRecord);
        return publishResponse(res, freshRecord._id, job, {
            alreadyPublished: false,
            statusCode: 201
        });
    } catch (error) {
        if (claimedToken && claimedRecordId) {
            await releasePublishClaim(claimedRecordId, claimedToken);
        }
        return sendError(res, error, { logContext: 'Error publishing discovered job:' });
    }
}

module.exports = {
    listDiscoveredJobs,
    getDiscoveredJob,
    approveDiscoveredJob,
    rejectDiscoveredJob,
    reconsiderDiscoveredJob,
    reviewDiscoveredJob,
    publishDiscoveredJob,
    // Exported for focused tests
    buildJobFilter,
    serializeRecord
};
