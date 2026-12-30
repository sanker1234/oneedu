/**
 * Deduplication service for DiscoveryRecord objects.
 *
 * Rules:
 * - Duplicate detection uses: source + externalId + contentType
 * - Repeated sync must not create duplicate records
 * - Existing approved records must NOT be reset to pending or overwritten
 * - Repeated discovery must update metadata and lastCheckedDate
 * - Admin-approved content must not be overwritten with untrusted provider data
 * - Unrelated jobs with matching titles must NOT be merged
 */

const DiscoveryRecord = require('../models/DiscoveryRecord');

/**
 * Check if a record with the given source/externalId/contentType already exists.
 * Returns the existing document if found, null otherwise.
 */
async function findDuplicate({ source, externalId, contentType }) {
    return DiscoveryRecord.findOne({
        source: source,
        externalId: externalId,
        contentType: contentType
    });
}

function mergeMetadata(existingMetadata, incomingMetadata) {
    if (!incomingMetadata) return existingMetadata;

    let base = {};
    if (existingMetadata) {
        // Mongoose stores Map fields as a MongooseMap; its .toObject() returns
        // another Map, so spreading it directly would discard existing keys.
        // Convert Maps to plain objects so provider refreshes preserve admin
        // review edits and audit history stored alongside provider metadata.
        if (existingMetadata instanceof Map) {
            base = Object.fromEntries(existingMetadata);
        } else if (typeof existingMetadata.toObject === 'function') {
            const converted = existingMetadata.toObject();
            if (converted instanceof Map) {
                base = Object.fromEntries(converted);
            } else if (converted && typeof converted === 'object') {
                base = { ...converted };
            }
        } else if (typeof existingMetadata === 'object') {
            base = { ...existingMetadata };
        }
    }

    return { ...base, ...incomingMetadata };
}

/**
 * Attempt to upsert a discovery record.
 * - If a duplicate exists with the same source/externalId/contentType:
 *   - If the existing record is approved, do NOT overwrite it (only refresh lastCheckedDate)
 *   - If the existing record is pending/rejected, update metadata and lastCheckedDate
 *     while preserving approvalStatus and isActive
 * - If no duplicate exists, create a new record (defaults to pending/inactive)
 *
 * @param {Object} recordData - The record data to save
 * @returns {Promise<Object>} - The saved/updated record
 */
async function upsertRecord(recordData) {
    const { source, externalId, contentType, ...rest } = recordData;

    // Find existing duplicate
    const existing = await findDuplicate({ source, externalId, contentType });

    if (existing) {
        // Approved admin content is never overwritten with provider data.
        if (existing.approvalStatus === 'approved') {
            existing.lastCheckedDate = new Date();
            await existing.save();
            return existing;
        }

        // Existing record is pending or rejected — refresh metadata while
        // preserving its review state.
        existing.lastCheckedDate = recordData.lastCheckedDate || new Date();

        if (recordData.title !== undefined && recordData.title !== null) {
            existing.title = recordData.title;
        }
        if (recordData.description !== undefined) {
            existing.description = recordData.description;
        }
        if (recordData.skills !== undefined) {
            existing.skills = recordData.skills;
        }
        if (recordData.provider !== undefined && recordData.provider !== null) {
            existing.provider = recordData.provider;
        }
        if (recordData.publishedDate) {
            existing.publishedDate = recordData.publishedDate;
        }
        if (recordData.externalUrl) {
            existing.externalUrl = recordData.externalUrl;
        }
        if (recordData.canonicalUrl) {
            existing.canonicalUrl = recordData.canonicalUrl;
        }
        if (recordData.metadata) {
            existing.metadata = mergeMetadata(existing.metadata, recordData.metadata);
        }

        await existing.save();
        return existing;
    }

    // No duplicate — create new record. New discoveries always start
    // pending and inactive unless explicitly set by the caller.
    const newRecord = new DiscoveryRecord({
        source,
        externalId,
        externalUrl: recordData.externalUrl,
        canonicalUrl: recordData.canonicalUrl,
        contentType,
        title: recordData.title,
        description: recordData.description,
        skills: recordData.skills,
        provider: recordData.provider,
        publishedDate: recordData.publishedDate,
        discoveredDate: recordData.discoveredDate,
        lastCheckedDate: recordData.lastCheckedDate,
        approvalStatus: recordData.approvalStatus || 'pending',
        isActive: recordData.isActive ?? false,
        duplicateOf: recordData.duplicateOf,
        metadata: recordData.metadata
    });

    await newRecord.save();
    return newRecord;
}

module.exports = {
    findDuplicate,
    upsertRecord
};
