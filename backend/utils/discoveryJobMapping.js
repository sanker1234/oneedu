/**
 * Pure helpers for reviewing and publishing discovered job records.
 *
 * Design notes:
 * - No schema changes are required. Admin review edits, publish linkage and
 *   audit history are stored inside DiscoveryRecord.metadata (already Mixed).
 * - Provider-supplied values are never mutated. Admin edits live under
 *   metadata.review.editedFields and are merged over provider values only when
 *   resolving the values that will be published.
 * - Provider HTML is never stored as renderable content.
 */

const { validateURLforSSRF } = require('../services/discoveryService');

const REVIEW_FIELDS = [
    'title',
    'company',
    'description',
    'location',
    'salaryRange',
    'currency',
    'requirements',
    'preferredSkills',
    'applicationUrl',
    'expiresAt'
];

const MAX_TITLE_LENGTH = 180;
const MAX_COMPANY_LENGTH = 180;
const MAX_DESCRIPTION_LENGTH = 8000;
const MAX_LOCATION_LENGTH = 180;
const MAX_SALARY_LENGTH = 120;
const MAX_URL_LENGTH = 2048;
const MAX_LIST_ITEMS = 50;
const MAX_LIST_ITEM_LENGTH = 100;
const MAX_NOTE_LENGTH = 500;
const MAX_AUDIT_HISTORY = 50;
const MAX_RAW_TEXT_LENGTH = 100000;

const NAMED_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' '
};

function metadataToObject(source) {
    if (!source) return {};
    const metadata = source.metadata !== undefined && source.metadata !== null
        ? source.metadata
        : source;
    if (!metadata) return {};
    if (metadata instanceof Map) return Object.fromEntries(metadata);
    if (typeof metadata.toObject === 'function') {
        const converted = metadata.toObject();
        return converted && typeof converted === 'object' ? { ...converted } : {};
    }
    if (typeof metadata === 'object' && !Array.isArray(metadata)) return { ...metadata };
    return {};
}

function decodeHtmlEntities(text) {
    return String(text).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, entity) => {
        if (entity[0] === '#') {
            const isHex = entity[1] === 'x' || entity[1] === 'X';
            const parsed = Number.parseInt(isHex ? entity.slice(2) : entity.slice(1), isHex ? 16 : 10);
            if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 0x10ffff) return '';
            if (parsed >= 0xd800 && parsed <= 0xdfff) return '';
            try {
                return String.fromCodePoint(parsed);
            } catch {
                return '';
            }
        }
        const key = entity.toLowerCase();
        return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key) ? NAMED_ENTITIES[key] : match;
    });
}

function stripDangerousElements(text) {
    let result = text.replace(
        /<(script|style|noscript|template|iframe|object|embed|svg|math|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
        ' '
    );
    result = result.replace(
        /<(script|style|noscript|template|iframe|object|embed|svg|math|form)\b[^>]*>[\s\S]*$/gi,
        ' '
    );
    return result;
}

/**
 * Convert untrusted/provider HTML into bounded plain text.
 * Tags and attributes are removed entirely; no markup is preserved.
 */
function sanitizePlainText(input, maxLength = MAX_DESCRIPTION_LENGTH) {
    if (typeof input !== 'string') return '';
    const limit = Number.isInteger(maxLength) && maxLength > 0 ? maxLength : MAX_DESCRIPTION_LENGTH;
    let text = input.slice(0, MAX_RAW_TEXT_LENGTH);

    text = text.replace(/<!--[\s\S]*?-->/g, ' ');
    text = stripDangerousElements(text);
    text = text.replace(/<br\s*\/?>/gi, '\n');
    text = text.replace(/<\/(p|div|li|h[1-6]|tr|section|article|ul|ol)\s*>/gi, '\n');
    text = text.replace(/<li\b[^>]*>/gi, '\n- ');
    text = text.replace(/<[^>]*>/g, ' ');
    text = text.replace(/<[^>]*$/g, ' ');

    text = decodeHtmlEntities(text);
    text = stripDangerousElements(text);
    text = text.replace(/<[^>]*>/g, ' ');
    text = text.replace(/[<>]/g, ' ');

    text = text.replace(/\r\n?/g, '\n');
    text = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
    text = text.replace(/[ \t\f\v]+/g, ' ');
    text = text.replace(/ *\n */g, '\n');
    text = text.replace(/\n{3,}/g, '\n\n').trim();

    if (!text) return '';
    return text.length > limit ? text.slice(0, limit).trimEnd() : text;
}

function normalizeStringList(value, { maxItems = MAX_LIST_ITEMS, maxLength = MAX_LIST_ITEM_LENGTH } = {}) {
    if (!Array.isArray(value)) return null;
    const result = [];
    const seen = new Set();
    for (const item of value) {
        if (typeof item !== 'string') return null;
        const trimmed = item.trim();
        if (!trimmed || trimmed.length > maxLength) return null;
        const key = trimmed.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(trimmed);
        if (result.length > maxItems) return null;
    }
    return result;
}

/**
 * Validate a URL that will be stored/linked on a Job.
 * Accepts only http(s), rejects embedded credentials, unsafe hosts and
 * overly long values. The URL is never fetched by this helper.
 */
function validateHttpUrl(value) {
    if (typeof value !== 'string') return { url: null, error: 'URL must be a string' };
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > MAX_URL_LENGTH) {
        return { url: null, error: `URL must be between 1 and ${MAX_URL_LENGTH} characters` };
    }
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        return { url: null, error: 'URL must be a valid http(s) URL' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { url: null, error: 'URL must use http or https' };
    }
    if (parsed.username || parsed.password) {
        return { url: null, error: 'URL must not contain credentials' };
    }
    const safety = validateURLforSSRF(trimmed);
    if (!safety.safe) {
        return { url: null, error: 'URL is not allowed' };
    }
    return { url: trimmed, error: null };
}

function parseIsoDate(value) {
    if (value === undefined || value === null || value === '') return null;
    if (!(typeof value === 'string' || value instanceof Date)) return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString();
}

function providerValuesFromRecord(record) {
    const metadata = metadataToObject(record);
    const providerName = typeof record.provider === 'string' ? record.provider.trim() : '';
    const providerId = typeof metadata.providerId === 'string'
        ? metadata.providerId.trim().toLowerCase()
        : '';
    const skills = Array.isArray(record.skills)
        ? record.skills.filter(skill => typeof skill === 'string' && skill.trim()).map(skill => skill.trim())
        : [];
    const metadataPreferred = Array.isArray(metadata.preferredSkills)
        ? metadata.preferredSkills.filter(skill => typeof skill === 'string' && skill.trim()).map(skill => skill.trim())
        : [];
    const preferredSkills = skills.length > 0 ? skills : metadataPreferred;
    const metadataRequirements = Array.isArray(metadata.requirements)
        ? metadata.requirements.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim())
        : [];
    const currency = typeof metadata.salaryCurrency === 'string' && /^[A-Za-z]{3}$/.test(metadata.salaryCurrency.trim())
        ? metadata.salaryCurrency.trim().toUpperCase()
        : '';
    const applicationUrl = typeof metadata.applicationUrl === 'string' && metadata.applicationUrl.trim()
        ? metadata.applicationUrl.trim()
        : (typeof record.externalUrl === 'string' ? record.externalUrl.trim() : '');

    return {
        title: typeof record.title === 'string' ? record.title.trim() : '',
        company: typeof metadata.companyName === 'string' ? metadata.companyName.trim() : '',
        description: typeof record.description === 'string' ? record.description : '',
        location: typeof metadata.location === 'string' && metadata.location.trim()
            ? metadata.location.trim()
            : (typeof metadata.geo === 'string' ? metadata.geo.trim() : ''),
        salaryRange: typeof metadata.salaryRaw === 'string' ? metadata.salaryRaw.trim() : '',
        currency,
        requirements: metadataRequirements,
        preferredSkills,
        applicationUrl,
        expiresAt: parseIsoDate(metadata.expiryDate),
        externalUrl: typeof record.externalUrl === 'string' ? record.externalUrl.trim() : '',
        externalId: typeof record.externalId === 'string' ? record.externalId.trim() : '',
        providerName,
        providerId,
        source: providerId || providerName || 'discovery'
    };
}

function getAdminEdits(record) {
    const metadata = metadataToObject(record);
    const review = metadata.review;
    if (!review || typeof review !== 'object' || Array.isArray(review)) return {};
    const edits = review.editedFields;
    if (!edits || typeof edits !== 'object' || Array.isArray(edits)) return {};
    return { ...edits };
}

/**
 * Resolve the values that will be published by applying admin review edits
 * over provider-supplied values. Provider data is never mutated.
 */
function resolveEffectiveValues(record) {
    const providerValues = providerValuesFromRecord(record);
    const edits = getAdminEdits(record);
    const effective = { ...providerValues };

    for (const field of REVIEW_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(edits, field)) {
            effective[field] = edits[field];
        }
    }

    effective.title = typeof effective.title === 'string' ? effective.title.trim() : '';
    effective.company = typeof effective.company === 'string' ? effective.company.trim() : '';
    effective.description = sanitizePlainText(
        typeof effective.description === 'string' ? effective.description : '',
        MAX_DESCRIPTION_LENGTH
    );
    effective.location = typeof effective.location === 'string' ? effective.location.trim() : '';
    effective.salaryRange = typeof effective.salaryRange === 'string' ? effective.salaryRange.trim() : '';
    effective.currency = typeof effective.currency === 'string' ? effective.currency.trim().toUpperCase() : '';
    effective.requirements = Array.isArray(effective.requirements) ? effective.requirements : [];
    effective.preferredSkills = Array.isArray(effective.preferredSkills) ? effective.preferredSkills : [];
    effective.applicationUrl = typeof effective.applicationUrl === 'string' ? effective.applicationUrl.trim() : '';
    effective.expiresAt = parseIsoDate(effective.expiresAt);

    return effective;
}

function validateReviewInput(body) {
    const errors = [];
    const fields = {};
    let providedFieldCount = 0;
    let note = null;

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { errors: ['Review payload must be an object'], fields, note };
    }

    const allowedKeys = new Set([...REVIEW_FIELDS, 'note']);
    for (const key of Object.keys(body)) {
        if (!allowedKeys.has(key)) {
            errors.push(`Field "${key}" cannot be edited`);
        }
    }

    const has = key => Object.prototype.hasOwnProperty.call(body, key);
    const validateText = (field, maxLength, { allowEmptyClear = true } = {}) => {
        providedFieldCount += 1;
        const value = body[field];
        if (value === null) {
            fields[field] = null;
            return;
        }
        if (value === '' && allowEmptyClear) {
            fields[field] = null;
            return;
        }
        if (typeof value !== 'string') {
            errors.push(`${field} must be a string`);
            return;
        }
        const trimmed = value.trim();
        if (!trimmed) {
            if (allowEmptyClear) fields[field] = null;
            else errors.push(`${field} must not be empty`);
            return;
        }
        if (trimmed.length > maxLength) {
            errors.push(`${field} must not exceed ${maxLength} characters`);
            return;
        }
        fields[field] = trimmed;
    };

    if (has('title')) validateText('title', MAX_TITLE_LENGTH, { allowEmptyClear: false });
    if (has('company')) validateText('company', MAX_COMPANY_LENGTH, { allowEmptyClear: false });
    if (has('location')) validateText('location', MAX_LOCATION_LENGTH);
    if (has('salaryRange')) validateText('salaryRange', MAX_SALARY_LENGTH);

    if (has('description')) {
        providedFieldCount += 1;
        const value = body.description;
        if (value === null || value === '') {
            fields.description = null;
        } else if (typeof value !== 'string') {
            errors.push('description must be a string');
        } else {
            const sanitized = sanitizePlainText(value, MAX_DESCRIPTION_LENGTH + 1);
            if (!sanitized) {
                errors.push('description must contain readable text');
            } else if (sanitized.length > MAX_DESCRIPTION_LENGTH) {
                errors.push(`description must not exceed ${MAX_DESCRIPTION_LENGTH} characters`);
            } else {
                fields.description = sanitized;
            }
        }
    }

    if (has('currency')) {
        providedFieldCount += 1;
        const value = body.currency;
        if (value === null || value === '') {
            fields.currency = null;
        } else if (typeof value !== 'string' || !/^[A-Za-z]{3}$/.test(value.trim())) {
            errors.push('currency must be a 3-letter currency code');
        } else {
            fields.currency = value.trim().toUpperCase();
        }
    }

    for (const field of ['requirements', 'preferredSkills']) {
        if (!has(field)) continue;
        providedFieldCount += 1;
        const value = body[field];
        if (value === null) {
            fields[field] = null;
            continue;
        }
        if (!Array.isArray(value)) {
            errors.push(`${field} must be an array of strings`);
            continue;
        }
        const normalized = normalizeStringList(value);
        if (!normalized) {
            errors.push(`${field} must contain at most ${MAX_LIST_ITEMS} non-empty strings of at most ${MAX_LIST_ITEM_LENGTH} characters`);
            continue;
        }
        fields[field] = normalized;
    }

    if (has('applicationUrl')) {
        providedFieldCount += 1;
        const value = body.applicationUrl;
        if (value === null || value === '') {
            fields.applicationUrl = null;
        } else if (typeof value !== 'string') {
            errors.push('applicationUrl must be a valid http(s) URL');
        } else {
            const { url, error } = validateHttpUrl(value);
            if (error) errors.push('applicationUrl must be a valid http(s) URL');
            else fields.applicationUrl = url;
        }
    }

    if (has('expiresAt')) {
        providedFieldCount += 1;
        const value = body.expiresAt;
        if (value === null || value === '') {
            fields.expiresAt = null;
        } else {
            const iso = parseIsoDate(value);
            if (!iso) errors.push('expiresAt must be a valid date');
            else fields.expiresAt = iso;
        }
    }

    if (has('note')) {
        const value = body.note;
        if (value === null || value === '') {
            note = null;
        } else if (typeof value !== 'string') {
            errors.push('note must be a string');
        } else if (value.trim().length > MAX_NOTE_LENGTH) {
            errors.push(`note must not exceed ${MAX_NOTE_LENGTH} characters`);
        } else {
            note = value.trim();
        }
    }

    if (providedFieldCount === 0) {
        errors.push('At least one review field is required');
    }

    return { errors, fields, note };
}

/**
 * Build the Job payload from a DiscoveryRecord using only provider-supplied
 * or explicitly admin-reviewed values.
 */
function buildJobPayload(record, roleId, now = new Date()) {
    const effective = resolveEffectiveValues(record);
    const errors = [];

    if (!effective.title) errors.push('Job title is required');
    else if (effective.title.length > MAX_TITLE_LENGTH) errors.push(`Job title must not exceed ${MAX_TITLE_LENGTH} characters`);

    if (!effective.company) errors.push('Company is required');
    else if (effective.company.length > MAX_COMPANY_LENGTH) errors.push(`Company must not exceed ${MAX_COMPANY_LENGTH} characters`);

    const external = validateHttpUrl(effective.externalUrl);
    if (external.error) errors.push('A valid source listing URL is required');

    const application = validateHttpUrl(effective.applicationUrl || effective.externalUrl);
    if (application.error) errors.push('Application URL must be a valid http(s) URL');

    if (effective.currency && !/^[A-Z]{3}$/.test(effective.currency)) {
        errors.push('Currency must be a 3-letter code');
    }

    if (effective.expiresAt) {
        const expiry = new Date(effective.expiresAt);
        if (Number.isNaN(expiry.getTime())) errors.push('Expiry date is invalid');
        else if (expiry.getTime() <= now.getTime()) errors.push('Expired listings cannot be published');
    }

    if (errors.length > 0) {
        return { errors, payload: null, effective };
    }

    const payload = {
        title: effective.title,
        company: effective.company,
        role: roleId,
        requirements: effective.requirements,
        preferredSkills: effective.preferredSkills,
        link: effective.externalUrl,
        applicationUrl: application.url,
        source: effective.source,
        externalId: effective.externalId,
        lastVerifiedAt: now,
        isActive: true
    };

    if (effective.salaryRange) {
        payload.salaryRange = effective.salaryRange;
        payload.salary = effective.salaryRange;
    }
    if (effective.currency) payload.currency = effective.currency;
    if (effective.location) payload.location = effective.location;
    if (effective.description) payload.description = effective.description;
    if (effective.expiresAt) payload.expiresAt = new Date(effective.expiresAt);

    return { errors: [], payload, effective };
}

function appendAuditHistory(record, entry, limit = MAX_AUDIT_HISTORY) {
    const metadata = metadataToObject(record);
    const existing = Array.isArray(metadata.auditHistory) ? metadata.auditHistory : [];
    const next = [...existing, entry].slice(-limit);
    record.metadata.set('auditHistory', next);
    record.markModified('metadata');
    return next;
}

function jobSourceForRecord(record) {
    return providerValuesFromRecord(record).source;
}

module.exports = {
    REVIEW_FIELDS,
    MAX_TITLE_LENGTH,
    MAX_COMPANY_LENGTH,
    MAX_DESCRIPTION_LENGTH,
    MAX_LOCATION_LENGTH,
    MAX_SALARY_LENGTH,
    MAX_URL_LENGTH,
    MAX_LIST_ITEMS,
    MAX_LIST_ITEM_LENGTH,
    MAX_NOTE_LENGTH,
    MAX_AUDIT_HISTORY,
    metadataToObject,
    sanitizePlainText,
    normalizeStringList,
    validateHttpUrl,
    parseIsoDate,
    providerValuesFromRecord,
    getAdminEdits,
    resolveEffectiveValues,
    validateReviewInput,
    buildJobPayload,
    appendAuditHistory,
    jobSourceForRecord
};
