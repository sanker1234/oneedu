const DiscoverySource = require('../models/DiscoverySource');
const DiscoveryRecord = require('../models/DiscoveryRecord');
const discoveryService = require('../services/discoveryService');
const { sendError } = require('../utils/errorResponse');
const { paginationOptions } = require('../utils/catalog');
const { appendAuditHistory } = require('../utils/discoveryJobMapping');

const APPROVED_CONTENT_TYPES = ['course', 'video', 'certification', 'job', 'playlist'];
const SECRET_KEY_PATTERN = /(key|token|secret|password|credential)/i;
// Public, non-secret provider configuration keys that are safe to persist
// even though their names contain a secret-like word. Greenhouse's board
// token is a public employer board identifier, not a credential.
const PUBLIC_API_CONFIG_KEYS = new Set(['boardToken']);

function clientError(statusCode, message) {
    const err = new Error(message);
    err.status = statusCode;
    return err;
}

function sanitizeApiConfig(rawConfig) {
    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) return {};
    const sanitized = {};
    for (const [key, value] of Object.entries(rawConfig)) {
        if (SECRET_KEY_PATTERN.test(key) && !PUBLIC_API_CONFIG_KEYS.has(key)) continue; // never store secrets in DB
        if (value === undefined || value === null) continue;
        sanitized[key] = typeof value === 'string' ? value : String(value);
    }
    return sanitized;
}

function canonicalKeyForRecord(record) {
    if (!record) return null;
    if (record.canonicalUrl) return record.canonicalUrl;
    if (record.externalUrl) return record.externalUrl;
    if (record.contentType && record.externalId) return `${record.contentType}:${record.externalId}`;
    return null;
}

function sourceIdOf(record) {
    if (!record || !record.source) return null;
    if (typeof record.source === 'object') return record.source._id || record.source.id || null;
    return record.source;
}

/**
 * Display-level deduplicate records by canonical URL / canonical ID.
 * Preserves source-specific records in the database for auditing and keeps
 * the first (newest) record in the student-facing feed. Duplicate provenance
 * is reported separately without merging unrelated records.
 *
 * @param {Array} records - DiscoveryRecord documents/objects.
 * @returns {{ records: Array, provenance: Array }}
 */
function dedupeByCanonicalUrl(records) {
    const seen = new Map(); // canonical key -> kept record
    const provenance = [];

    for (const record of records) {
        const key = canonicalKeyForRecord(record);
        if (!key) {
            provenance.push({
                canonicalUrl: null,
                duplicateRecordId: record._id || null,
                duplicateSource: sourceIdOf(record),
                keptRecordId: null,
                keptSource: null,
                reason: 'missing-canonical-identifier'
            });
            continue;
        }

        if (seen.has(key)) {
            const kept = seen.get(key);
            provenance.push({
                canonicalUrl: key,
                duplicateRecordId: record._id || null,
                duplicateSource: sourceIdOf(record),
                keptRecordId: kept._id || null,
                keptSource: sourceIdOf(kept)
            });
            continue;
        }

        seen.set(key, record);
    }

    return { records: Array.from(seen.values()), provenance };
}

function paginatedResponse(res, records, page, limit, total, dedupeInfo) {
    const payload = {
        success: true,
        data: records,
        total,
        pagination: {
            page,
            limit,
            total,
            pages: Math.ceil(total / limit)
        }
    };
    if (dedupeInfo) payload.deduplication = dedupeInfo;
    return res.status(200).json(payload);
}

/**
 * GET /api/discovery/sources (admin)
 * List all configured discovery sources.
 */
async function listSources(req, res) {
    try {
        const sources = await DiscoverySource.find().sort({ createdAt: -1 });
        return res.status(200).json({ success: true, count: sources.length, data: sources });
    } catch (error) {
        return sendError(res, error, { logContext: 'Error listing discovery sources:' });
    }
}

/**
 * POST /api/discovery/sources (admin)
 * Register a new discovery source. Secrets are never accepted/stored.
 */
async function createSource(req, res) {
    try {
        const { sourceName, category, sourceType, refreshInterval, limitPerSync, apiConfig } = req.body || {};

        const source = await DiscoverySource.create({
            sourceName,
            category,
            sourceType,
            refreshInterval,
            limitPerSync,
            apiConfig: sanitizeApiConfig(apiConfig),
            isEnabled: req.body?.isEnabled === undefined ? true : Boolean(req.body.isEnabled)
        });

        return res.status(201).json({ success: true, data: source });
    } catch (error) {
        return sendError(res, error, { logContext: 'Error creating discovery source:' });
    }
}

/**
 * PUT /api/discovery/sources/:id (admin)
 * Toggle a source's enabled state.
 */
async function toggleSource(req, res) {
    try {
        const source = await DiscoverySource.findById(req.params.id);
        if (!source) {
            return sendError(res, clientError(404, 'Discovery source not found'));
        }

        source.isEnabled = Boolean(req.body?.isEnabled);
        await source.save();

        return res.status(200).json({ success: true, data: source });
    } catch (error) {
        return sendError(res, error, { logContext: 'Error toggling discovery source:' });
    }
}

/**
 * GET /api/discovery/sources/:id/sync (admin)
 * Manually synchronize one source.
 */
async function manualSync(req, res) {
    try {
        const result = await discoveryService.syncSource(req.params.id);

        if (result && result.locked) {
            return res.status(409).json({
                success: false,
                message: result.error || 'Synchronization already in progress for this source',
                locked: true
            });
        }

        if (result && result.error) {
            const statusCode = /not configured|quota/i.test(result.error) ? 503 : 502;
            return res.status(statusCode).json({
                success: false,
                message: result.error,
                data: result
            });
        }

        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        if (error && /not found/i.test(error.message || '')) {
            return sendError(res, clientError(404, error.message));
        }
        return sendError(res, error, { logContext: 'Error synchronizing discovery source:' });
    }
}

/**
 * GET /api/discovery/pending (admin)
 * List discoveries awaiting review.
 */
async function listPending(req, res) {
    try {
        const { page, limit, skip } = paginationOptions(req.query);
        const filter = { approvalStatus: 'pending' };

        if (req.query.contentType && APPROVED_CONTENT_TYPES.includes(req.query.contentType)) {
            filter.contentType = req.query.contentType;
        }

        const [data, total] = await Promise.all([
            DiscoveryRecord.find(filter)
                .sort({ discoveredDate: -1 })
                .skip(skip)
                .limit(limit)
                .populate('source', 'sourceName category'),
            DiscoveryRecord.countDocuments(filter)
        ]);

        return paginatedResponse(res, data, page, limit, total);
    } catch (error) {
        return sendError(res, error, { logContext: 'Error listing pending discoveries:' });
    }
}

/**
 * POST /api/discovery/pending/:id/approve (admin)
 * Approve and activate a discovery record.
 */
async function approveRecord(req, res) {
    try {
        const record = await DiscoveryRecord.findById(req.params.id);
        if (!record) {
            return sendError(res, clientError(404, 'Discovery record not found'));
        }

        if (record.approvalStatus === 'rejected') {
            return sendError(res, clientError(409, 'Rejected discovery records must be reconsidered before approval'));
        }
        if (record.approvalStatus !== 'approved') {
            record.approvalStatus = 'approved';
            record.isActive = true;
            appendAuditHistory(record, {
                action: 'approved',
                actor: req.user?.id ? String(req.user.id) : null,
                at: new Date().toISOString(),
                via: 'legacy'
            });
            await record.save();
        }

        return res.status(200).json({ success: true, data: record });
    } catch (error) {
        return sendError(res, error, { logContext: 'Error approving discovery record:' });
    }
}

/**
 * POST /api/discovery/pending/:id/reject (admin)
 * Reject and deactivate a discovery record.
 */
async function rejectRecord(req, res) {
    try {
        const record = await DiscoveryRecord.findById(req.params.id);
        if (!record) {
            return sendError(res, clientError(404, 'Discovery record not found'));
        }

        if (record.approvalStatus !== 'rejected') {
            record.approvalStatus = 'rejected';
            record.isActive = false;
            appendAuditHistory(record, {
                action: 'rejected',
                actor: req.user?.id ? String(req.user.id) : null,
                at: new Date().toISOString(),
                via: 'legacy'
            });
            await record.save();
        }

        return res.status(200).json({ success: true, data: record });
    } catch (error) {
        return sendError(res, error, { logContext: 'Error rejecting discovery record:' });
    }
}

/**
 * GET /api/discovery/approved (student)
 * List approved, active discoveries. Display-level deduplication by
 * canonical URL prevents the same YouTube video appearing multiple times
 * when discovered by different search topics, while preserving provenance.
 */
async function listApproved(req, res) {
    try {
        const { page, limit, skip } = paginationOptions(req.query);
        const filter = { approvalStatus: 'approved', isActive: true };

        if (req.query.contentType && APPROVED_CONTENT_TYPES.includes(req.query.contentType)) {
            filter.contentType = req.query.contentType;
        }

        const [data, total] = await Promise.all([
            DiscoveryRecord.find(filter)
                .sort({ discoveredDate: -1 })
                .skip(skip)
                .limit(limit)
                .populate('source', 'sourceName category'),
            DiscoveryRecord.countDocuments(filter)
        ]);

        const deduped = dedupeByCanonicalUrl(data);
        const dedupeInfo = {
            duplicatesRemoved: data.length - deduped.records.length,
            provenance: deduped.provenance
        };

        return paginatedResponse(res, deduped.records, page, limit, total, dedupeInfo);
    } catch (error) {
        return sendError(res, error, { logContext: 'Error listing approved discoveries:' });
    }
}

/**
 * GET /api/discovery/approved/typed/:contentType (student)
 * List approved, active discoveries filtered by content type.
 */
async function listApprovedByType(req, res) {
    try {
        const { contentType } = req.params;
        if (!APPROVED_CONTENT_TYPES.includes(contentType)) {
            return sendError(res, clientError(400, 'Invalid content type'));
        }

        const { page, limit, skip } = paginationOptions(req.query);
        const filter = { contentType, approvalStatus: 'approved', isActive: true };

        const [data, total] = await Promise.all([
            DiscoveryRecord.find(filter)
                .sort({ discoveredDate: -1 })
                .skip(skip)
                .limit(limit)
                .populate('source', 'sourceName category'),
            DiscoveryRecord.countDocuments(filter)
        ]);

        const deduped = dedupeByCanonicalUrl(data);
        const dedupeInfo = {
            duplicatesRemoved: data.length - deduped.records.length,
            provenance: deduped.provenance
        };

        return paginatedResponse(res, deduped.records, page, limit, total, dedupeInfo);
    } catch (error) {
        return sendError(res, error, { logContext: 'Error listing approved discoveries by type:' });
    }
}

module.exports = {
    dedupeByCanonicalUrl,
    listSources,
    createSource,
    toggleSource,
    manualSync,
    listPending,
    approveRecord,
    rejectRecord,
    listApproved,
    listApprovedByType
};
