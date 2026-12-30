/**
 * Lever Public Postings API Adapter for OneEdu Discovery.
 *
 * Official public endpoint (verified against https://github.com/lever/postings-api):
 *   GET https://api.lever.co/v0/postings/{SITE}?mode=json
 *
 * Official documentation notes:
 * - All published postings are public and read-only; no authentication or API
 *   key is required for the list endpoint.
 * - Supported query parameters include `skip`, `limit`, and optional filters
 *   (`location`, `commitment`, `team`, `department`, `level`, `group`).
 * - The endpoint returns a JSON array of posting objects when `mode=json` (or
 *   Accept: application/json).
 *
 * This adapter intentionally makes exactly one fixed listing request with only
 * the documented `mode=json` parameter and bounds the processed records
 * locally. It does not paginate across multiple requests, apply filters, or
 * use the optional detail endpoint, keeping provider load to one bounded
 * request per sync.
 *
 * Public access needs no credentials and this adapter never sends an
 * Authorization header or API key. Only administrator-configured employer site
 * identifiers are used; arbitrary user-supplied API URLs are rejected.
 *
 * Security:
 * - Requests always target the fixed official Lever API host. The site
 *   identifier is validated before URL construction and encoded into the path.
 * - Redirects are rejected so a provider response cannot redirect the adapter
 *   to another host.
 * - Response size, processed record count, field lengths and request duration
 *   are bounded.
 * - Provider HTML is converted to bounded plain text; scripts, styles, unsafe
 *   elements, attributes and dangerous URL schemes are removed.
 * - Listing and application URLs are validated for storage only and are never
 *   fetched.
 * - Lever postings do not supply company identity, skills or expiry dates, so
 *   those values are never invented. Categories are not converted to skills.
 */

const net = require('node:net');

const LEVER_ORIGIN = 'https://api.lever.co';
const LEVER_HOST = 'api.lever.co';
const LEVER_API_PREFIX = '/v0/postings';

const PROVIDER_ID = 'lever';
const PROVIDER_NAME = 'Lever';

const SITE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;
const DEFAULT_TIMEOUT_MS = 15000;
const MIN_TIMEOUT_MS = 100;
const MAX_TIMEOUT_MS = 30000;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_ERROR_BODY_BYTES = 4096;

const MAX_URL_LENGTH = 2048;
const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_LOCATION_LENGTH = 300;
const MAX_CATEGORY_LENGTH = 200;
const MAX_LIST_ITEMS = 20;
const MAX_LIST_ITEM_LENGTH = 150;
const MAX_PROVIDER_LISTS = 10;
const MAX_PROVIDER_LIST_TITLE_LENGTH = 120;
const MAX_PROVIDER_LIST_CONTENT_LENGTH = 500;
const MAX_SALARY_DESCRIPTION_LENGTH = 1000;
const MAX_RAW_HTML_LENGTH = 100000;
const MAX_ERROR_SNIPPET_LENGTH = 200;
const MAX_SALARY_AMOUNT = 1e12;

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '\u2013',
  mdash: '\u2014',
  hellip: '\u2026',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122'
};

function createError(message, code, extra = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, extra);
  return error;
}

function configError(message) {
  return createError(message, 'INVALID_CONFIG');
}

function boundedString(value, maxLength) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function parseDateValue(value) {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Lever createdAt is typically epoch milliseconds; tolerate numeric strings
  // and ISO date strings without guessing missing values.
  const date = /^\d{10,16}$/.test(trimmed) ? new Date(Number(trimmed)) : new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toIsoOrNull(value) {
  const date = parseDateValue(value);
  return date ? date.toISOString() : null;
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

/**
 * Convert provider HTML (or provider plain text that may contain markup) to
 * safe, bounded plain text. Tags and attributes are removed entirely rather
 * than attempting to preserve markup, so provider HTML is never stored as
 * renderable HTML.
 *
 * @param {*} input - Raw provider HTML/text.
 * @param {number} [maxLength=2000] - Maximum output length.
 * @returns {string} Sanitized plain text, or empty string when nothing remains.
 */
function sanitizeHtml(input, maxLength = MAX_DESCRIPTION_LENGTH) {
  if (typeof input !== 'string') return '';
  const limit = Number.isInteger(maxLength) && maxLength > 0 ? maxLength : MAX_DESCRIPTION_LENGTH;
  let text = input.slice(0, MAX_RAW_HTML_LENGTH);

  // Remove comments and dangerous elements including their content.
  text = text.replace(/<!--[\s\S]*?-->/g, ' ');
  text = text.replace(
    /<(script|style|noscript|template|iframe|object|embed|svg|math|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    ' '
  );
  // Remove unclosed dangerous elements through the end of the input.
  text = text.replace(
    /<(script|style|noscript|template|iframe|object|embed|svg|math|form)\b[^>]*>[\s\S]*$/gi,
    ' '
  );

  // Preserve readable line structure before stripping the remaining tags.
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(p|div|li|h[1-6]|tr|section|article|ul|ol)\s*>/gi, '\n');
  text = text.replace(/<li\b[^>]*>/gi, '\n- ');
  text = text.replace(/<[^>]*>/g, ' ');
  text = text.replace(/<[^>]*$/g, ' ');

  // Decode entities after tag removal, then repeat dangerous-element removal
  // so encoded markup such as &lt;script&gt; cannot survive as text.
  text = decodeHtmlEntities(text);
  text = text.replace(
    /<(script|style|noscript|template|iframe|object|embed|svg|math|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    ' '
  );
  text = text.replace(
    /<(script|style|noscript|template|iframe|object|embed|svg|math|form)\b[^>]*>[\s\S]*$/gi,
    ' '
  );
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

function sanitizeText(input, maxLength) {
  const cleaned = sanitizeHtml(input, maxLength);
  return cleaned.replace(/\s+/g, ' ').trim();
}

function normalizeText(value, maxLength) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const cleaned = sanitizeText(String(value), maxLength);
  return cleaned || null;
}

function firstSanitizedText(candidates, maxLength) {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const cleaned = sanitizeHtml(candidate, maxLength);
    if (cleaned) return cleaned;
  }
  return null;
}

// ---------------------------------------------------------------------------
// URL and config validation
// ---------------------------------------------------------------------------

function isProhibitedIPv4(ip) {
  if (!ip) return true;
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return false;
  const octets = ip.split('.').map(part => Number.parseInt(part, 10));
  if (octets.some(octet => octet < 0 || octet > 255)) return false;
  const [first, second, third] = octets;
  if (first === 0) return true;
  if (first === 10) return true;
  if (first === 100 && second >= 64 && second <= 127) return true; // CGNAT
  if (first === 127) return true;
  if (first === 169 && second === 254) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  if (first === 192 && second === 0 && third === 0) return true;
  if (first === 192 && second === 0 && third === 2) return true;
  if (first === 192 && second === 168) return true;
  if (first === 198 && (second === 18 || second === 19)) return true;
  if (first === 198 && second === 51 && third === 100) return true;
  if (first === 203 && second === 0 && third === 113) return true;
  if (first >= 224) return true; // multicast and reserved/broadcast
  return false;
}

function isProhibitedIPv6(ip) {
  if (!ip) return true;
  const normalized = String(ip).toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  if (normalized === '::' || normalized === '::1' || normalized === '0:0:0:0:0:0:0:0' || normalized === '0:0:0:0:0:0:0:1') {
    return true;
  }
  if (normalized.startsWith('::ffff:')) return true; // IPv4-mapped forms
  if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  if (normalized.startsWith('ff')) return true;
  return false;
}

function isUnsafeHostname(hostname) {
  if (!hostname) return true;
  const normalized = hostname.toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  if (
    normalized === 'localhost' ||
    normalized === 'local' ||
    normalized === 'localdomain' ||
    normalized === 'in-addr.arpa' ||
    normalized === 'localhost.localdomain' ||
    normalized === 'node.local' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local')
  ) {
    return true;
  }
  const ipVersion = net.isIP(normalized);
  if (ipVersion === 4) return isProhibitedIPv4(normalized);
  if (ipVersion === 6) return isProhibitedIPv6(normalized);
  return false;
}

/**
 * Validate a public http(s) URL for storage only (listing or application URL).
 * Rejects credentials, unsafe protocols, internal/private hosts and overly long
 * values. The URL is never fetched by the adapter.
 */
function validatePublicUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (!parsed.hostname || isUnsafeHostname(parsed.hostname)) return null;
  return trimmed;
}

function validateListingUrl(value) {
  return validatePublicUrl(value);
}

function validateApplicationUrl(value) {
  return validatePublicUrl(value);
}

/**
 * Validate and trim the administrator-configured Lever site identifier.
 * Site identifiers are public employer postings identifiers, never secrets.
 */
function normalizeSite(value) {
  if (value === undefined || value === null) {
    throw configError('Lever site is not configured for this source.');
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw configError('Lever site must be a string.');
  }
  const site = String(value).trim();
  if (!site) {
    throw configError('Lever site is not configured for this source.');
  }
  if (!SITE_PATTERN.test(site)) {
    throw configError(
      'Lever site must be 1-100 characters containing only letters, numbers, hyphens and underscores.'
    );
  }
  return site;
}

function assertConfigObject(apiConfig) {
  if (!apiConfig || typeof apiConfig !== 'object' || Array.isArray(apiConfig)) {
    throw configError('Lever apiConfig must be an object.');
  }
  if (
    apiConfig.provider !== undefined &&
    apiConfig.provider !== null &&
    String(apiConfig.provider).trim().toLowerCase() !== PROVIDER_ID
  ) {
    throw configError('Lever adapter only supports provider "lever".');
  }
}

function validateLimit(value, sourceName = 'limitPerSync') {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw configError(`Lever ${sourceName} must be a positive integer.`);
  }
  return Math.min(MAX_LIMIT, parsed);
}

function resolveLimit(apiConfig = {}, context = {}) {
  const raw = context.limitPerSync ?? apiConfig.limitPerSync ?? apiConfig.limit ?? DEFAULT_LIMIT;
  return validateLimit(raw);
}

function validateTimeout(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_TIMEOUT_MS;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw configError('Lever timeoutMs must be a number.');
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.floor(parsed)));
}

/**
 * Build the fixed official Lever public postings URL for the configured site.
 * No other host, path or query parameter is accepted.
 *
 * @param {Object} [apiConfig] - { site, provider? }
 * @returns {string}
 */
function buildUrl(apiConfig = {}) {
  assertConfigObject(apiConfig);
  const site = normalizeSite(apiConfig.site);
  const url = new URL(`${LEVER_API_PREFIX}/${encodeURIComponent(site)}`, LEVER_ORIGIN);
  if (
    url.origin !== LEVER_ORIGIN ||
    url.hostname !== LEVER_HOST ||
    url.protocol !== 'https:'
  ) {
    throw createError('Lever endpoint host mismatch.', 'INVALID_URL');
  }
  url.searchParams.set('mode', 'json');
  return url.toString();
}

/**
 * Ensure a request URL targets only the official Lever API host, a valid site
 * postings path and the fixed JSON mode. Used by apiFetch so arbitrary URLs
 * are rejected.
 */
function validateRequestUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw createError('Lever request URL is invalid.', 'INVALID_URL');
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.origin !== LEVER_ORIGIN ||
    parsed.hostname !== LEVER_HOST ||
    parsed.username ||
    parsed.password
  ) {
    throw createError('Lever adapter may only request the official public API host.', 'INVALID_URL');
  }
  const match = new RegExp(`^${LEVER_API_PREFIX}/([A-Za-z0-9][A-Za-z0-9_-]{0,99})$`).exec(parsed.pathname);
  if (!match || !SITE_PATTERN.test(match[1])) {
    throw createError('Lever adapter may only request a valid site postings listing.', 'INVALID_URL');
  }
  const modeValues = parsed.searchParams.getAll('mode');
  if (modeValues.length !== 1 || modeValues[0] !== 'json') {
    throw createError('Lever adapter only supports mode=json listings.', 'INVALID_URL');
  }
  for (const [key] of parsed.searchParams.entries()) {
    if (key !== 'mode') {
      throw createError('Lever adapter received an unsupported query parameter.', 'INVALID_URL');
    }
  }
  return parsed;
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

function getHeader(response, name) {
  if (!response || !response.headers) return null;
  if (typeof response.headers.get === 'function') {
    const value = response.headers.get(name);
    if (value !== null && value !== undefined) return value;
  }
  const lower = name.toLowerCase();
  if (typeof response.headers === 'object') {
    for (const [key, value] of Object.entries(response.headers)) {
      if (key.toLowerCase() === lower) return value;
    }
  }
  return null;
}

/**
 * Parse Retry-After as delta-seconds or HTTP-date. Returns seconds, or null.
 */
function parseRetryAfter(value, nowMs = Date.now()) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10);
  const dateMs = Date.parse(raw);
  if (Number.isNaN(dateMs)) return null;
  return Math.max(0, Math.ceil((dateMs - nowMs) / 1000));
}

async function readBoundedBody(response) {
  const contentLength = getHeader(response, 'content-length');
  if (contentLength !== null && /^\d+$/.test(String(contentLength).trim())) {
    if (Number(contentLength) > MAX_RESPONSE_BYTES) {
      throw createError('Lever API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
        status: response.status
      });
    }
  }

  const status = response.status;

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > MAX_RESPONSE_BYTES) {
          try {
            await reader.cancel();
          } catch {
            // Ignore cancellation errors after exceeding the limit.
          }
          throw createError('Lever API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
            status
          });
        }
        chunks.push(Buffer.from(value));
      }
    } catch (error) {
      if (error && error.code === 'RESPONSE_TOO_LARGE') throw error;
      throw createError('Lever API response could not be read.', 'MALFORMED_RESPONSE', { status });
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  if (typeof response.text === 'function') {
    let text;
    try {
      text = await response.text();
    } catch {
      throw createError('Lever API response could not be read.', 'MALFORMED_RESPONSE', { status });
    }
    if (typeof text !== 'string') {
      throw createError('Lever API response body was not readable.', 'MALFORMED_RESPONSE', { status });
    }
    if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
      throw createError('Lever API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
        status
      });
    }
    return text;
  }

  if (typeof response.json === 'function') {
    let data;
    try {
      data = await response.json();
    } catch {
      throw createError('Lever API returned malformed JSON.', 'MALFORMED_RESPONSE', { status });
    }
    let serialized;
    try {
      serialized = JSON.stringify(data);
    } catch {
      throw createError('Lever API returned malformed JSON.', 'MALFORMED_RESPONSE', { status });
    }
    if (typeof serialized !== 'string') {
      throw createError('Lever API returned a malformed response body.', 'MALFORMED_RESPONSE', { status });
    }
    if (Buffer.byteLength(serialized, 'utf8') > MAX_RESPONSE_BYTES) {
      throw createError('Lever API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
        status
      });
    }
    return serialized;
  }

  throw createError('Lever API response body was not readable.', 'MALFORMED_RESPONSE', { status });
}

async function readBoundedErrorSnippet(response) {
  if (!response) return '';
  try {
    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      while (total < MAX_ERROR_BODY_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        const chunk = Buffer.from(value);
        const remaining = MAX_ERROR_BODY_BYTES - total;
        chunks.push(chunk.subarray(0, remaining));
        total += Math.min(chunk.byteLength, remaining);
        if (total >= MAX_ERROR_BODY_BYTES) {
          try {
            await reader.cancel();
          } catch {
            // Ignore cancellation errors while bounding error text.
          }
          break;
        }
      }
      return Buffer.concat(chunks).toString('utf8');
    }
    if (typeof response.text === 'function') {
      const text = await response.text();
      if (typeof text !== 'string') return '';
      return Buffer.from(text, 'utf8').subarray(0, MAX_ERROR_BODY_BYTES).toString('utf8');
    }
    if (typeof response.json === 'function') {
      const serialized = JSON.stringify(await response.json());
      if (typeof serialized !== 'string') return '';
      return Buffer.from(serialized, 'utf8').subarray(0, MAX_ERROR_BODY_BYTES).toString('utf8');
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Perform one bounded HTTP request to the fixed official Lever listing
 * endpoint. No automatic retries are attempted, including on 429 or 5xx
 * responses. Redirects are rejected so provider responses cannot change the
 * target host.
 */
async function apiFetch(url, options = {}) {
  const parsedUrl = validateRequestUrl(url);

  const fetchFn = globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw createError('Global fetch is not available in this Node runtime.', 'FETCH_UNAVAILABLE');
  }

  const timeoutMs = validateTimeout(options.timeoutMs);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof timer.unref === 'function') timer.unref();

  let response;
  try {
    response = await fetchFn(parsedUrl.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: controller.signal
    });
  } catch (error) {
    if (error && (error.name === 'AbortError' || error.code === 'ABORT_ERR')) {
      throw createError(`Lever API request timed out after ${timeoutMs}ms`, 'TIMEOUT');
    }
    throw createError(
      `Lever API request failed: ${error && error.message ? error.message : 'network error'}`,
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response) {
    throw createError('Lever API returned no response.', 'NETWORK_ERROR');
  }

  if (response.status === 404) {
    throw createError('Lever site was not found or is not public (404).', 'HTTP_ERROR', {
      status: 404
    });
  }

  if (response.status === 429) {
    const retryAfterSeconds = parseRetryAfter(getHeader(response, 'retry-after'));
    const suffix = retryAfterSeconds !== null ? ` Retry after ${retryAfterSeconds} seconds.` : '';
    throw createError(`Lever API rate limited the request (429).${suffix}`, 'RATE_LIMITED', {
      status: 429,
      retryAfterSeconds
    });
  }

  if (!response.ok) {
    const bodyText = await readBoundedErrorSnippet(response);
    const snippet = sanitizeText(bodyText, MAX_ERROR_SNIPPET_LENGTH);
    throw createError(
      `Lever API responded ${response.status}${snippet ? `: ${snippet}` : ''}`,
      'HTTP_ERROR',
      { status: response.status }
    );
  }

  const text = await readBoundedBody(response);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw createError('Lever API returned malformed JSON.', 'MALFORMED_RESPONSE', {
      status: response.status
    });
  }
  if (!Array.isArray(data)) {
    throw createError('Lever API response did not include a postings array.', 'MALFORMED_RESPONSE', {
      status: response.status
    });
  }
  return data;
}

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

function normalizeExternalId(value) {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    return String(value);
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 200) return null;
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(trimmed)) return null;
  return trimmed;
}

function normalizeStringList(value, maxItems = MAX_LIST_ITEMS, maxLength = MAX_LIST_ITEM_LENGTH) {
  if (!Array.isArray(value)) return [];
  const result = [];
  const seen = new Set();
  for (const item of value) {
    if (result.length >= maxItems) break;
    if (typeof item !== 'string' && typeof item !== 'number') continue;
    const cleaned = normalizeText(item, maxLength);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

function parseSalaryNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 && value <= MAX_SALARY_AMOUNT ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= MAX_SALARY_AMOUNT ? parsed : null;
  }
  return null;
}

function normalizeSalaryCurrency(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const trimmed = String(value).trim();
  if (!/^[A-Za-z]{3}$/.test(trimmed)) return null;
  return trimmed.toUpperCase();
}

function normalizeSalaryInterval(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const cleaned = normalizeText(value, 40);
  return cleaned ? cleaned.toLowerCase() : null;
}

function buildSalaryRaw(min, max, currency, interval) {
  if (min === null && max === null && !currency && !interval) return null;
  let range = '';
  if (min !== null && max !== null) range = `${min}-${max}`;
  else if (min !== null) range = String(min);
  else if (max !== null) range = String(max);

  const parts = [];
  if (range) parts.push(range);
  if (currency) parts.push(currency);
  if (interval) parts.push(interval);
  const raw = parts.join(' ').trim();
  return raw ? raw.slice(0, 200) : null;
}

function normalizeSalaryRange(value) {
  const result = {
    salaryRaw: null,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryInterval: null,
    salaryPeriod: null
  };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  const salaryMin = parseSalaryNumber(value.min);
  const salaryMax = parseSalaryNumber(value.max);
  const salaryCurrency = normalizeSalaryCurrency(value.currency);
  const salaryInterval = normalizeSalaryInterval(value.interval);
  return {
    salaryRaw: buildSalaryRaw(salaryMin, salaryMax, salaryCurrency, salaryInterval),
    salaryMin,
    salaryMax,
    salaryCurrency,
    salaryInterval,
    salaryPeriod: salaryInterval
  };
}

function normalizeProviderLists(value) {
  if (!Array.isArray(value)) return [];
  const result = [];
  const seen = new Set();
  for (const item of value) {
    if (result.length >= MAX_PROVIDER_LISTS) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const title = normalizeText(item.text, MAX_PROVIDER_LIST_TITLE_LENGTH);
    const content = sanitizeHtml(item.content, MAX_PROVIDER_LIST_CONTENT_LENGTH);
    if (!title && !content) continue;
    const key = `${title || ''}|${content || ''}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      title: title || null,
      content: content || null
    });
  }
  return result;
}

function resolveNormalizeOptions(options) {
  if (typeof options === 'string') return { providerName: options, site: null };
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    return { providerName: null, site: null };
  }
  return {
    providerName: boundedString(options.providerName, 120),
    site: boundedString(options.site, 100)
  };
}

/**
 * Normalize one raw Lever posting into the existing DiscoveryRecord payload
 * contract. Returns null when required identity/title/URL data is invalid or
 * missing.
 *
 * @param {Object} raw - Raw Lever posting object.
 * @param {Object|string} [options] - { site?, providerName? } or provider name.
 * @returns {Object|null}
 */
function normalizeJob(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { providerName, site } = resolveNormalizeOptions(options);

  const externalId = normalizeExternalId(raw.id);
  if (!externalId) return null;

  const title = normalizeText(raw.text, MAX_TITLE_LENGTH);
  if (!title) return null;

  const externalUrl = validateListingUrl(raw.hostedUrl);
  if (!externalUrl) return null;

  const description = firstSanitizedText(
    [
      raw.descriptionPlain,
      raw.description,
      raw.descriptionBodyPlain,
      raw.descriptionBody,
      raw.openingPlain,
      raw.opening,
      raw.additionalPlain,
      raw.additional
    ],
    MAX_DESCRIPTION_LENGTH
  );
  const additionalDescription = firstSanitizedText(
    [raw.additionalPlain, raw.additional],
    MAX_DESCRIPTION_LENGTH
  );

  const publishedDate = parseDateValue(raw.createdAt);
  const now = new Date();

  const categories = raw.categories && typeof raw.categories === 'object' && !Array.isArray(raw.categories)
    ? raw.categories
    : {};
  const locations = normalizeStringList(categories.allLocations, MAX_LIST_ITEMS, MAX_LOCATION_LENGTH);
  const location = normalizeText(categories.location, MAX_LOCATION_LENGTH) || locations[0] || null;
  const department = normalizeText(categories.department, MAX_CATEGORY_LENGTH);
  const team = normalizeText(categories.team, MAX_CATEGORY_LENGTH);
  const commitment = normalizeText(categories.commitment, 100);
  const employmentType = commitment ? [commitment] : [];

  const salary = normalizeSalaryRange(raw.salaryRange);
  const applicationUrl = validateApplicationUrl(raw.applyUrl);
  const salaryDescription = firstSanitizedText(
    [raw.salaryDescriptionPlain, raw.salaryDescription],
    MAX_SALARY_DESCRIPTION_LENGTH
  );
  const providerLists = normalizeProviderLists(raw.lists);

  const metadata = {
    provider: PROVIDER_ID,
    providerId: PROVIDER_ID,
    site,
    companyName: null,
    location,
    geo: location,
    locations,
    department,
    team,
    commitment,
    employmentType,
    workplaceType: normalizeText(raw.workplaceType, 50),
    country: normalizeText(raw.country, 10),
    salaryRaw: salary.salaryRaw,
    salaryMin: salary.salaryMin,
    salaryMax: salary.salaryMax,
    salaryCurrency: salary.salaryCurrency,
    salaryInterval: salary.salaryInterval,
    salaryPeriod: salary.salaryPeriod,
    salaryDescription,
    applicationUrl,
    createdAt: publishedDate ? publishedDate.toISOString() : null,
    additionalDescription,
    providerLists,
    fetchedAt: now.toISOString()
  };

  return {
    title,
    description,
    skills: [],
    provider: providerName || PROVIDER_NAME,
    publishedDate,
    lastCheckedDate: now,
    contentType: 'job',
    externalId,
    externalUrl,
    canonicalUrl: externalUrl,
    metadata
  };
}

/**
 * Normalize a list of raw Lever postings, skipping malformed entries and
 * duplicate provider IDs (first occurrence wins).
 */
function normalizeJobs(rawJobs, options = {}) {
  if (!Array.isArray(rawJobs)) return [];
  const records = [];
  const seen = new Set();
  for (const raw of rawJobs) {
    try {
      const record = normalizeJob(raw, options);
      if (!record) continue;
      if (seen.has(record.externalId)) continue;
      seen.add(record.externalId);
      records.push(record);
    } catch {
      // Malformed individual records are skipped without aborting the page.
    }
  }
  return records;
}

// ---------------------------------------------------------------------------
// Discovery workflow
// ---------------------------------------------------------------------------

/**
 * Fetch and normalize public jobs for one administrator-configured Lever
 * employer site. One bounded request is made per sync.
 *
 * @param {Object} [apiConfig] - { provider: 'lever', site, limit?, limitPerSync?, timeoutMs? }
 * @param {Object} [context] - Existing discovery fetch context ({ limitPerSync }).
 * @returns {Promise<Array>} Normalized DiscoveryRecord payloads (contentType: 'job').
 */
async function fetchJobs(apiConfig = {}, context = {}) {
  const config = apiConfig && typeof apiConfig === 'object' && !Array.isArray(apiConfig) ? apiConfig : {};
  assertConfigObject(config);
  const site = normalizeSite(config.site);
  const limit = resolveLimit(config, context || {});
  const timeoutMs = validateTimeout(config.timeoutMs);
  const url = buildUrl(config);

  const data = await apiFetch(url, { timeoutMs });
  const boundedPostings = data.slice(0, limit);
  const records = [];
  const seen = new Set();

  for (const raw of boundedPostings) {
    try {
      const record = normalizeJob(raw, { site });
      if (!record) continue;
      if (seen.has(record.externalId)) continue;
      seen.add(record.externalId);
      records.push(record);
    } catch {
      // Malformed individual records are skipped without aborting the sync.
    }
  }

  return records;
}

/**
 * Discovery adapter entry point. Alias kept for compatibility with adapter
 * modules that export `fetch`.
 */
const fetch = fetchJobs;

/**
 * Discovery workflow alias, mirroring the Jobicy/YouTube sync naming.
 */
async function syncLever(apiConfig, context = {}) {
  const records = await fetchJobs(apiConfig, context);
  return {
    imported: records.length,
    skipped: 0,
    errors: 0,
    records,
    success: true
  };
}

module.exports = {
  LEVER_ORIGIN,
  LEVER_HOST,
  LEVER_API_PREFIX,
  PROVIDER_ID,
  PROVIDER_NAME,
  SITE_PATTERN,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  DEFAULT_TIMEOUT_MS,
  MAX_RESPONSE_BYTES,
  MAX_DESCRIPTION_LENGTH,
  buildUrl,
  validateRequestUrl,
  parseRetryAfter,
  apiFetch,
  fetchJobs,
  fetch,
  syncLever,
  normalizeSite,
  normalizeJob,
  normalizeJobs,
  sanitizeHtml,
  sanitizeText,
  validatePublicUrl,
  validateListingUrl,
  validateApplicationUrl
};
