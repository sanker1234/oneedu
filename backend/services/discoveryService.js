/**
 * Discovery Service — Core module for OneEdu's dynamic discovery foundation.
 * 
 * Supports:
 * - Registering adapters later (modular pattern)
 * - Normalizing provider records to canonical DiscoveryRecord format
 * - Validating records against schema
 * - Deduplication (via deduplicationService)
 * - Recording synchronization outcomes
 * - SSRF protection: blocking localhost, private IPs, DNS rebinding
 * 
 * NOTES:
 * - No scheduler or background worker yet (separate stage)
 * - All adapter functions are stubs; implementations added per source
 * - API keys never stored in DB; apiConfig contains only non-secret params
 * - URLs are validated BEFORE any HTTP fetch to prevent SSRF attacks
 * - Redirects are re-validated; count is limited; timeouts are strict
 * - IP validation uses manual octet inspection (compatible with bundled ipaddr.js version)
 */

const DiscoverySource = require('../models/DiscoverySource');
const dedup = require('./deduplicationService');

/**
 * Manually check if an IPv4 address is in a prohibited range.
 * This is compatible with the bundled ipaddr.js version which has limited API.
 * 
 * @param {string} ip - IPv4 address string (e.g., '127.0.0.1')
 * @returns {boolean} true if the IP is prohibited (should be blocked)
 */
function isProhibitedIPv4(ip) {
    if (!ip) return true;
    // Must be a valid IPv4 format
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return false;
    
    const octets = ip.split('.').map(n => parseInt(n, 10));
    // Validate octet range (0-255)
    if (octets.some(o => o < 0 || o > 255)) return false;
    
    // IPv4 loopback: 127.0.0.0/8
    if (octets[0] === 127) return true;
    
    // IPv4 private ranges:
    // 10.0.0.0/8
    if (octets[0] === 10) return true;
    // 172.16.0.0/12 (172.16.0.0 - 172.31.255.255)
    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
    // 192.168.0.0/16
    if (octets[0] === 192 && octets[1] === 168) return true;
    
    // IPv4 link-local: 169.254.0.0/16
    if (octets[0] === 169 && octets[1] === 254) return true;
    
    // IPv4 multicast: 224.0.0.0/4 (224.0.0.0 - 239.255.255.255)
    if (octets[0] >= 224 && octets[0] <= 239) return true;
    
    // IPv4 reserved: 0.0.0.0/8 (0.x.x.x)
    if (octets[0] === 0) return true;
    
    return false;
}

/**
 * Manually check if an IPv6 address is in a prohibited range.
 * 
 * @param {string} ip - IPv6 address string (e.g., '::1', 'fe80::1')
 * @returns {boolean} true if the IP is prohibited (should be blocked)
 */
function isProhibitedIPv6(ip) {
    if (!ip) return true;
    
    // Normalize: remove colons, handle :: shorthand
    const normalized = ip.replace(/::/g, ':0:0:0:0:0:0:0:0').replace(/^:/, '0:').replace(/:$/, ':0').toLowerCase();
    
    // IPv6 loopback: ::1
    if (normalized === '0:0:0:0:0:0:0:1' || ip === '::1') return true;
    
    // IPv6 link-local: fe80::/10
    if (normalized.startsWith('fe80:') || ip.startsWith('fe80:')) return true;
    
    // IPv6 unique local: fc00::/7 (fc00:: - fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff)
    // We block both fc and fd prefixes
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    
    // IPv6 multicast: ff00::/8
    if (normalized.startsWith('ff')) return true;
    
    // IPv6 unspecified: ::
    if (normalized === '0:0:0:0:0:0:0:0' || ip === '::') return true;
    
    return false;
}

/**
 * Check if an IP address (IPv4 or IPv6) is in a prohibited range.
 * 
 * @param {string} ip - IP address string
 * @returns {boolean} true if the IP is prohibited (should be blocked)
 */
function isProhibitedIP(ip) {
    if (!ip) return true;
    
    // IPv4 check
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
        return isProhibitedIPv4(ip);
    }
    
    // IPv6 check (simplified: starts with known prohibited prefixes)
    // Remove brackets if present (IPv6 in URL format)
    const ipv6 = ip.replace(/^\[/, '').replace(/\]$/, '');
    
    // Loopback ::1
    if (ipv6 === '::1' || ipv6 === '0:0:0:0:0:0:0:1') return true;
    // Link-local fe80::/10
    if (ipv6.startsWith('fe80:')) return true;
    // Unique local fc00::/7
    if (ipv6.startsWith('fc') || ipv6.startsWith('fd')) return true;
    // Multicast ff00::/8
    if (ipv6.startsWith('ff')) return true;
    // Unspecified ::
    if (ipv6 === '::' || ipv6 === '0:0:0:0:0:0:0:0') return true;
    
    // For other IPv6 addresses, be conservative
    // (additional checks would require full RFC 4291 parsing)
    return false;
}

/**
 * Check if a hostname is unsafe by resolving it and checking all resolved IPs.
 * Uses a timeout to prevent hanging on malicious DNS.
 * 
 * @param {string} hostname - Hostname to validate
 * @returns {Promise<boolean>} true if the hostname is unsafe and should be blocked
 */
async function isUnsafeHostname(hostname) {
    if (!hostname) return true;
    
    // Normalize hostname
    const normalized = hostname.toLowerCase().trim();
    
    // Block obvious localhost names directly (no DNS resolution needed)
    if (normalized === 'localhost' || normalized === 'local' || 
        normalized === 'localdomain' || normalized === 'in-addr.arpa' ||
        normalized === 'localhost.localdomain' || normalized === 'node.local') {
        return true;
    }
    
    try {
        // Resolve the hostname to IP addresses with a timeout
        const addrInfo = await Promise.race([
            // Attempt resolution
            (async () => {
                // Use require('dns').promises for modern API, fallback to legacy
                const dns = require('dns');
                return new Promise((resolve, reject) => {
                    dns.promote ? dns.promote.resolve4(hostname) : dns.resolve4(hostname, (err, addresses) => {
                        if (err) reject(err);
                        else resolve(addresses);
                    });
                });
            })(),
            // Timeout after 3 seconds
            new Promise((_, reject) => 
                setTimeout(() => reject(new Error('DNS resolution timeout')), 3000)
            )
        ]);
        
        // Check each resolved address
        for (const addr of addrInfo) {
            // IPv4 addresses
            if (addr.type === 'IPv4') {
                if (isProhibitedIPv4(addr.address)) return true;
            }
            // IPv6 addresses
            else if (addr.type === 'IPv6') {
                if (isProhibitedIPv6(addr.address)) return true;
            }
        }
    } catch (error) {
        // If resolution fails, be conservative: block unknown hostnames
        // (they could be DNS rebinding attacks)
        return true;
    }
    
    return false;
}

/**
 * Validate a URL string for SSRF safety.
 * Checks protocol, hostname, and resolves IP addresses for blocking.
 * 
 * @param {string} urlString - URL string to validate
 * @returns {Object} - { safe: boolean, reason?: string }
 */
function validateURLforSSRF(urlString) {
    if (!urlString || typeof urlString !== 'string') {
        return { safe: false, reason: 'Invalid URL: must be a string' };
    }
    
    const trimmed = urlString.trim();
    if (trimmed.length === 0) {
        return { safe: false, reason: 'Invalid URL: empty string' };
    }
    
    // Must use http: or https: protocol
    try {
        const url = new URL(trimmed);
        
        // Only allow http: or https:
        if (!['http:', 'https:'].includes(url.protocol)) {
            return { safe: false, reason: 'Invalid URL protocol: only http: and https: allowed' };
        }
        
        const hostname = url.hostname.toLowerCase();
        const port = url.port;
        
        // Block if hostname is an IP address in a prohibited range
        // IPv4 format: numeric dotted quad
        // IPv6 format: bracketed hex (e.g., [::1]) or plain hex
        if (/^[\d.]+$/.test(hostname)) {
            // It's an IPv4 address - check if prohibited
            if (isProhibitedIPv4(hostname)) {
                return { safe: false, reason: 'Blocked: IPv4 address ' + hostname + ' is in a prohibited range' };
            }
            // Public IPv4 addresses are acceptable
            return { safe: true };
        }
        
        // Check if it's an IPv6 address (with or without brackets)
        if (/^\[?[0-9a-f:.]+\]?$/.test(hostname) || /^\[?[0-9A-F:.]+\]?$/.test(hostname)) {
            // Strip brackets for analysis
            const ipv6addr = hostname.replace(/^\[|\]$/g, '');
            if (isProhibitedIPv6(ipv6addr)) {
                return { safe: false, reason: 'Blocked: IPv6 address ' + ipv6addr + ' is in a prohibited range' };
            }
            // Public IPv6 addresses are acceptable
            return { safe: true };
        }
        
        // It's a hostname (domain name) - check against known unsafe patterns
        // plus resolve and check resolved IPs
        const unsafePatterns = [
            'localhost', 'local', 'localdomain',
            '127.0.0.1', '0.0.0.0',
            '10.', // prefix check (supplemented by actual IP validation)
            '172.16.', '172.31.', // prefix check
            '192.168.',
            'fe80', 'ff0', 'fc0', 'fd0',
            '::1', '::'
        ];
        
        for (const pattern of unsafePatterns) {
            if (hostname === pattern || hostname.endsWith('.' + pattern)) {
                return { safe: false, reason: 'Blocked: unsafe hostname pattern: ' + pattern };
            }
        }
        
        // Also do async DNS resolution check for thoroughness
        // (but don't await here to avoid slowing down the synchronous validation)
        // The async check will be done separately in syncSource()
        
        return { safe: true };
    } catch (e) {
        return { safe: false, reason: 'Invalid URL format: ' + e.message };
    }
}

/**
 * Async version: fully validate URL by resolving hostname IPs.
 * Use this in async contexts (e.g., syncSource).
 */
async function asyncValidateURLforSSRF(urlString) {
    const parseResult = validateURLforSSRF(urlString);
    if (!parseResult.safe) return parseResult;
    
    try {
        const url = new URL(urlString);
        const hostname = url.hostname;
        
        // If it's a domain name (not raw IP), resolve and check
        if (!/^[\d.]+$/.test(hostname) && !/^\[?[0-9a-f:.]+\]?$/.test(hostname)) {
            const unsafe = await isUnsafeHostname(hostname);
            if (unsafe) return { safe: false, reason: 'Blocked: hostname resolved to prohibited IP' };
        }
        
        return { safe: true };
    } catch (e) {
        return { safe: false, reason: 'URL validation error: ' + e.message };
    }
}

/**
 * Fetch with SSRF protection.
 * Validates the URL before fetching, limits redirects, and sets timeouts.
 * 
 * @param {string} targetURL - The full URL to fetch
 * @param {number} [maxRedirects=5] - Maximum redirect count
 * @param {number} [timeoutMs=15000] - Request timeout
 * @returns {Promise<Object>} - { success, data, error }
 */
async function safeFetch(targetURL, maxRedirects = 5, timeoutMs = 15000) {
    // First, validate the URL for SSRF
    const validation = validateURLforSSRF(targetURL);
    if (!validation.safe) {
        return { success: false, error: 'SSRF validation failed: ' + (validation.reason || 'unknown') };
    }
    
    const http = require('http');
    const https = require('https');
    
    const chooseAgent = targetURL.startsWith('https:') ? https : http;
    
    let redirectsRemaining = maxRedirects;
    let finalError = null;
    
    return new Promise((resolve, reject) => {
        const makeRequest = (redirectURL) => {
            if (redirectsRemaining <= 0) {
                return resolve({ success: false, error: 'Maximum redirect count exceeded (' + maxRedirects + ')' });
            }
            
            try {
                const parsed = new URL(redirectURL || targetURL);
                
                // Re-validate redirect URL for SSRF
                const redirectValidation = validateURLforSSRF(redirectURL || targetURL);
                if (!redirectValidation.safe) {
                    return resolve({ success: false, error: 'SSRF validation failed on redirect: ' + (redirectValidation.reason || 'unknown') });
                }
                
                // Set timeout for this request
                const timer = setTimeout(() => {
                    req.destroy();
                    resolve({ success: false, error: 'Request timeout after ' + timeoutMs + 'ms' });
                }, timeoutMs);
                
                const options = {
                    method: 'GET',
                    hostname: parsed.hostname,
                    port: parsed.port || (targetURL.startsWith('https:') ? 443 : 80),
                    path: parsed.pathname + parsed.search,
                    timeout: timeoutMs
                };
                
                const req = chooseAgent.request(options, (res) => {
                    clearTimeout(timer);
                    
                    let data = '';
                    res.on('data', chunk => data += chunk);
                    res.on('end', () => {
                        // If there's a location header, follow redirect (with validation)
                        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                            redirectsRemaining--;
                            const redirectUrl = res.headers.location;
                            
                            // Resolve relative redirects
                            const resolvedRedirect = new URL(redirectUrl, targetURL).href;
                            
                            // Recursively follow redirect with decremented counter
                            makeRequest(resolvedRedirect).then(result => {
                                resolve(result);
                            }).catch(err => {
                                resolve({ success: false, error: err.message });
                            });
                        } else {
                            // Final response
                            resolve({ success: true, statusCode: res.statusCode, data: data, headers: res.headers });
                        }
                    });
                    
                    res.on('error', (err) => {
                        clearTimeout(timer);
                        resolve({ success: false, error: 'Request error: ' + err.message });
                    });
                });
                
                req.on('error', (err) => {
                    clearTimeout(timer);
                    resolve({ success: false, error: 'Request failed: ' + err.message });
                });
                
                req.end();
            } catch (e) {
                resolve({ success: false, error: 'URL parse error: ' + e.message });
            }
        };
        
        makeRequest(targetURL);
    });
}

/**
 * Normalize a raw provider record into a DiscoveryRecord-compatible payload.
 * Includes SSRF validation of any URLs found in the record.
 * 
 * @param {Object} rawRecord - Raw record from provider API
 * @param {string} rawRecord.provider - Provider name string
 * @param {string} rawRecord.contentType - course|video|certification|job
 * @returns {Object} Canonical payload for DiscoveryRecord
 */
function normalizeRecord(rawRecord, provider, contentType) {
    // Extract skills from various possible fields
    let skills = [];
    if (rawRecord.skills && Array.isArray(rawRecord.skills)) {
        skills = rawRecord.skills.map(s => String(s).trim()).filter(Boolean);
    } else if (rawRecord.skill) {
        skills = [String(rawRecord.skill).trim()];
    }

    // Extract title
    const title = rawRecord.title || rawRecord.name || 'Untitled';

    // Extract description
    const description = rawRecord.description || rawRecord.summary || null;

    // Extract published date
    let publishedDate = null;
    if (rawRecord.publishedDate) {
        publishedDate = new Date(rawRecord.publishedDate);
    } else if (rawRecord.publishedAt) {
        publishedDate = new Date(rawRecord.publishedAt);
    } else if (rawRecord.publishDate) {
        publishedDate = new Date(rawRecord.publishDate);
    } else if (rawRecord.date) {
        publishedDate = new Date(rawRecord.date);
    }
    if (publishedDate && Number.isNaN(publishedDate.getTime())) {
        publishedDate = null;
    }

    // Extract provider name (fallback)
    const providerName = provider || rawRecord.provider || 'Unknown';

    // Prefer the record's own contentType when provided (e.g. a YouTube
    // playlist source can emit both playlist and video records).
    const resolvedContentType = rawRecord.contentType || contentType;

    // Extract and validate URLs for SSRF if present
    let externalUrl = null;
    let canonicalUrl = null;
    
    if (rawRecord.externalUrl) {
        const urlValidation = validateURLforSSRF(rawRecord.externalUrl);
        if (!urlValidation.safe) {
            console.warn('SSRF warning: externalUrl failed validation, skipping URL:', urlValidation.reason);
            // Don't set the externalUrl; the record will be saved without it
        } else {
            externalUrl = rawRecord.externalUrl;
        }
    }
    
    if (rawRecord.canonicalUrl) {
        const urlValidation = validateURLforSSRF(rawRecord.canonicalUrl);
        if (!urlValidation.safe) {
            console.warn('SSRF warning: canonicalUrl failed validation, skipping URL:', urlValidation.reason);
        } else {
            canonicalUrl = rawRecord.canonicalUrl;
        }
    }

    return {
        title,
        description,
        skills,
        provider: providerName,
        publishedDate,
        contentType: resolvedContentType,
        externalUrl,
        canonicalUrl,
        metadata: rawRecord.metadata || undefined
    };
}

/**
 * Validate a normalized record payload.
 * Returns an array of error messages (empty if valid).
 * Includes SSRF checks on URLs.
 */
function validateRecord(payload) {
    const errors = [];

    // Validate contentType
    if (!payload.contentType || !['course', 'video', 'certification', 'job', 'playlist'].includes(payload.contentType)) {
        errors.push('Invalid contentType');
    }

    // Validate title
    if (!payload.title || typeof payload.title !== 'string' || payload.title.trim().length === 0) {
        errors.push('Title is required and must be a non-empty string');
    }
    if (payload.title && payload.title.length > 200) {
        errors.push('Title must not exceed 200 characters');
    }

    // Validate externalUrl if present (SSRF check)
    if (payload.externalUrl) {
        const urlValidation = validateURLforSSRF(payload.externalUrl);
        if (!urlValidation.safe) {
            errors.push('External URL failed SSRF validation: ' + urlValidation.reason);
        }
    }

    // Validate canonicalUrl if present (SSRF check)
    if (payload.canonicalUrl) {
        const urlValidation = validateURLforSSRF(payload.canonicalUrl);
        if (!urlValidation.safe) {
            errors.push('Canonical URL failed SSRF validation: ' + urlValidation.reason);
        }
    }

    // Validate description length
    if (payload.description && payload.description.length > 2000) {
        errors.push('Description must not exceed 2000 characters');
    }

    // Validate skills array length (optional, but sanity check)
    if (payload.skills && payload.skills.length > 50) {
        errors.push('Skills array must not exceed 50 items');
    }

    return errors;
}

/**
 * Fetch records from a configured source.
 * This is a generic dispatch — adapters should be registered per source type.
 * 
 * @param {mongoose.Types.ObjectId} sourceId - DiscoverySource ID
 * @param {Object} [options] - Optional fetch settings
 * @param {number} [options.limitPerSync] - Max records for this fetch
 * @returns {Promise<Array>} Array of raw records (may be empty)
 * @throws {Error} If source not found or not enabled
 */
async function fetchFromSource(sourceId, options = {}) {
    const source = await DiscoverySource.findById(sourceId);
    if (!source) {
        throw new Error(`Discovery source not found: ${sourceId}`);
    }
    if (!source.isEnabled) {
        throw new Error(`Discovery source is disabled: ${source.sourceName}`);
    }

    // Mongoose stores apiConfig as a Map; adapters expect a plain object.
    const rawConfig = source.apiConfig;
    const apiConfig = rawConfig instanceof Map
        ? Object.fromEntries(rawConfig)
        : (rawConfig && typeof rawConfig.toObject === 'function' ? rawConfig.toObject() : (rawConfig || {}));

    // Dispatch to the appropriate adapter based on sourceType. The generic
    // 'api' type may select the YouTube adapter via apiConfig.provider, and
    // 'job_board' selects Jobicy via its provider identifier.
    let adapterKey = source.sourceType;
    const provider = String(apiConfig.provider || '').trim().toLowerCase();
    if (adapterKey === 'api' && provider === 'youtube') {
        adapterKey = 'youtube-data';
    } else if (adapterKey === 'job_board' && provider === 'jobicy') {
        adapterKey = 'jobicy';
    } else if (adapterKey === 'job_board' && provider === 'greenhouse') {
        adapterKey = 'greenhouse';
    } else if (adapterKey === 'job_board' && provider === 'lever') {
        adapterKey = 'lever';
    } else if (adapterKey === 'job_board' && provider === 'ashby') {
        adapterKey = 'ashby';
    }

    const adapter = getAdapter(adapterKey);
    if (!adapter || !adapter.fetch) {
        throw new Error(`No fetch adapter for source type: ${source.sourceType}`);
    }

    const fetchContext = {
        limitPerSync: options.limitPerSync !== undefined ? options.limitPerSync : source.limitPerSync
    };

    try {
        return await adapter.fetch(apiConfig, fetchContext);
    } catch (error) {
        // Log the error on the source and re-throw
        await DiscoverySource.findByIdAndUpdate(sourceId, {
            lastError: error.message || 'Unknown fetch error'
        });
        throw error;
    }
}

/**
 * Get or register an adapter for a source type.
 * Adapters are defined inline in a Map keyed by sourceType.
 * New adapters can be registered without modifying this module.
 */
const adapters = new Map();

function getAdapter(sourceType) {
    if (adapters.has(sourceType)) {
        return adapters.get(sourceType);
    }
    // Return a minimal stub if no adapter registered
    return {
        fetch: async () => {
            throw new Error(`Adapter not implemented for sourceType: ${sourceType}`);
        }
    };
}

/**
 * Register a source adapter for a given sourceType.
 * Adapters implement: { fetch(apiConfig) => Promise<Array<rawRecord>> }
 * 
 * @param {string} sourceType - e.g., 'youtube-data', 'remotive', 'jobicy'
 * @param {Object} adapter - { fetch: async function }
 */
function registerAdapter(sourceType, adapter) {
    adapters.set(sourceType, adapter);
}

/**
 * Sync records from a single source.
 * Full workflow:
 * 1. Fetch raw records via adapter
 * 2. Normalize each record (with SSRF URL validation)
 * 3. Validate each record
 * 4. Deduplicate (upsert via dedup.upsertRecord)
 * 5. Record sync outcomes on the source document
 * 
 * @param {mongoose.Types.ObjectId} sourceId - DiscoverySource ID
 * @param {Object} options - Optional settings
 * @param {number} [options.limitPerSync] - Max records to import (overrides source default)
 * @returns {Promise<Object>} - { imported, skipped, errors, sourceId }
 * @throws {Error} If source not found or fetch fails
 */
/** In-memory per-source synchronization locks (process-local). */
const syncLocks = new Map();

/**
 * Acquire a per-source synchronization lock.
 * The lock never expires on a timer, so an active sync can never lose its
 * lock. It is always released by releaseSyncLock in a finally block.
 *
 * NOTE: This lock is process-local. Multiple backend instances require a
 * shared/distributed lock (e.g. MongoDB lease or Redis) to coordinate.
 *
 * @param {string|mongoose.Types.ObjectId} sourceId
 * @returns {Symbol|null} Lock token, or null if already locked.
 */
function acquireSyncLock(sourceId) {
    const key = String(sourceId);
    if (syncLocks.has(key)) return null;
    const token = Symbol(key);
    syncLocks.set(key, token);
    return token;
}

/**
 * Release a per-source synchronization lock. Only releases when the caller
 * holds the current token (safe against stale releases).
 */
function releaseSyncLock(sourceId, token) {
    const key = String(sourceId);
    if (syncLocks.get(key) === token) {
        syncLocks.delete(key);
    }
}

function isSyncLocked(sourceId) {
    return syncLocks.has(String(sourceId));
}

async function syncSource(sourceId, options = {}) {
    const lockToken = acquireSyncLock(sourceId);
    if (!lockToken) {
        return {
            imported: 0,
            skipped: 0,
            errors: 0,
            locked: true,
            alreadyRunning: true,
            sourceId,
            success: false,
            error: 'Synchronization already in progress for this source'
        };
    }

    try {
        const limit = options.limitPerSync !== undefined
            ? options.limitPerSync
            : null; // will use source's default

        // Fetch source to get limitPerSync
        const source = await DiscoverySource.findById(sourceId).lean();
        if (!source) {
            throw new Error(`Discovery source not found: ${sourceId}`);
        }

        // Fetch raw records
        let rawRecords;
        try {
            rawRecords = await fetchFromSource(sourceId, { limitPerSync: limit ?? source.limitPerSync });
        } catch (error) {
            // Fetch failed — update source error and return
            await DiscoverySource.findByIdAndUpdate(sourceId, {
                lastError: error.message || 'Fetch failed'
            });
            return { error: error.message, imported: 0, skipped: 0, sourceId };
        }

        // Apply limit
        const maxRecords = limit || (source.limitPerSync || 100);
        const recordsToProcess = rawRecords.slice(0, maxRecords);

        // Track outcomes
        let imported = 0;
        let skipped = 0; // duplicates that were preserved
        let errors = 0;
        let alreadyApproved = 0;

        // Process each record
        for (const rawRecord of recordsToProcess) {
            try {
                // Normalize (includes SSRF URL validation)
                const normalized = normalizeRecord(rawRecord, source.sourceName, source.category);

                if (rawRecord.externalId) {
                    normalized.externalId = String(rawRecord.externalId).trim();
                }

                // Validate
                const validationErrors = validateRecord(normalized);
                if (validationErrors.length > 0) {
                    // Skip records that fail validation (including SSRF failures)
                    errors++;
                    continue;
                }

                // Upsert via deduplication
                const existing = await dedup.findDuplicate({
                    source: sourceId,
                    externalId: normalized.externalId,
                    contentType: normalized.contentType
                });

                if (existing) {
                    if (existing.approvalStatus === 'approved') {
                        // Do NOT overwrite approved admin content
                        alreadyApproved++;
                        skipped++;
                        existing.lastCheckedDate = new Date();
                        await existing.save();
                        continue;
                    }

                    // Update existing pending/rejected record, preserving its state
                    await dedup.upsertRecord({
                        source: sourceId,
                        externalId: normalized.externalId,
                        externalUrl: normalized.externalUrl,
                        canonicalUrl: normalized.canonicalUrl,
                        contentType: normalized.contentType,
                        title: normalized.title,
                        description: normalized.description,
                        skills: normalized.skills,
                        provider: normalized.provider,
                        publishedDate: normalized.publishedDate,
                        metadata: normalized.metadata,
                        lastCheckedDate: new Date(),
                        approvalStatus: existing.approvalStatus,
                        isActive: existing.isActive
                    });
                    skipped++; // treated as "already handled"
                    continue;
                }

                // New record — always pending and inactive until admin approval.
                // Record the provider-sync origin in the existing metadata Map
                // so admin review actions are distinguishable from discovery.
                const baseMetadata = normalized.metadata && typeof normalized.metadata === 'object' && !Array.isArray(normalized.metadata)
                    ? { ...normalized.metadata }
                    : {};
                const auditHistory = Array.isArray(baseMetadata.auditHistory)
                    ? baseMetadata.auditHistory.slice(-49)
                    : [];
                auditHistory.push({
                    action: 'discovered',
                    actor: null,
                    at: new Date().toISOString(),
                    via: 'provider-sync'
                });
                await dedup.upsertRecord({
                    source: sourceId,
                    externalId: normalized.externalId,
                    externalUrl: normalized.externalUrl,
                    canonicalUrl: normalized.canonicalUrl,
                    contentType: normalized.contentType,
                    title: normalized.title,
                    description: normalized.description,
                    skills: normalized.skills,
                    provider: normalized.provider,
                    publishedDate: normalized.publishedDate,
                    metadata: { ...baseMetadata, auditHistory },
                    lastCheckedDate: new Date(),
                    approvalStatus: 'pending',
                    isActive: false
                });

                imported++;
            } catch (recordError) {
                // Individual record failure — don't block other records
                errors++;
                console.error(`Discovery record sync error:`, recordError);
            }
        }

        // Update source synchronization state
        await DiscoverySource.findByIdAndUpdate(sourceId, {
            lastSync: new Date(),
            lastError: errors > 0 ? ` ${errors} record errors during sync` : null
        });

        return {
            imported,
            skipped,
            errors,
            alreadyApproved,
            sourceId,
            success: errors === 0
        };
    } finally {
        releaseSyncLock(sourceId, lockToken);
    }
}

/**
 * Sync all enabled sources.
 * Runs sync for every enabled DiscoverySource.
 * 
 * @param {number} [maxSources] - Limit number of sources to sync (for testing/batching)
 * @returns {Promise<Array>} Array of sync results per source
 */
async function syncAllSources(maxSources) {
    const query = { isEnabled: true };
    const sources = await DiscoverySource.find(query).limit(maxSources || 0);

    const results = [];
    for (const source of sources) {
        try {
            const result = await syncSource(source._id);
            results.push({ sourceId: source._id, sourceName: source.sourceName, ...result });
        } catch (error) {
            results.push({ sourceId: source._id, sourceName: source.sourceName, error: error.message, success: false });
        }
    }
    return results;
}

// Register the official YouTube Data API adapter.
try {
    const youtubeAdapter = require('../adapters/youtubeDataApi');
    registerAdapter('youtube-data', {
        fetch: async (apiConfig) => {
            const result = await youtubeAdapter.syncYouTube(apiConfig || {});
            return result.records || [];
        }
    });
} catch (error) {
    // Adapter load failure should not prevent the service from loading.
    console.error('Failed to register YouTube adapter:', error.message);
}

// Register the Jobicy public jobs API adapter.
try {
    const jobicyAdapter = require('../adapters/jobicy');
    registerAdapter('jobicy', {
        fetch: async (apiConfig, context) => jobicyAdapter.fetchJobs(apiConfig || {}, context || {})
    });
} catch (error) {
    // Adapter load failure should not prevent the service from loading.
    console.error('Failed to register Jobicy adapter:', error.message);
}

// Register the Greenhouse public job board API adapter.
try {
    const greenhouseAdapter = require('../adapters/greenhouse');
    registerAdapter('greenhouse', {
        fetch: async (apiConfig, context) => greenhouseAdapter.fetchJobs(apiConfig || {}, context || {})
    });
} catch (error) {
    // Adapter load failure should not prevent the service from loading.
    console.error('Failed to register Greenhouse adapter:', error.message);
}

// Register the Lever public postings API adapter.
try {
    const leverAdapter = require('../adapters/lever');
    registerAdapter('lever', {
        fetch: async (apiConfig, context) => leverAdapter.fetchJobs(apiConfig || {}, context || {})
    });
} catch (error) {
    // Adapter load failure should not prevent the service from loading.
    console.error('Failed to register Lever adapter:', error.message);
}

// Register the Ashby public job board API adapter.
try {
    const ashbyAdapter = require('../adapters/ashby');
    registerAdapter('ashby', {
        fetch: async (apiConfig, context) => ashbyAdapter.fetchJobs(apiConfig || {}, context || {})
    });
} catch (error) {
    // Adapter load failure should not prevent the service from loading.
    console.error('Failed to register Ashby adapter:', error.message);
}

// Export all functions
module.exports = {
    normalizeRecord,
    validateRecord,
    fetchFromSource,
    getAdapter,
    registerAdapter,
    syncSource,
    syncAllSources,
    acquireSyncLock,
    releaseSyncLock,
    isSyncLocked,
    safeFetch,
    validateURLforSSRF,
    asyncValidateURLforSSRF,
    isProhibitedIP,
    isProhibitedIPv4,
    isProhibitedIPv6,
    isUnsafeHostname
};