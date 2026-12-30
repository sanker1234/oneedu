/**
 * Greenhouse Public Job Board API Adapter for OneEdu Discovery.
 *
 * Official public endpoints (verified against Greenhouse Job Board API docs):
 *   List jobs:    GET https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs
 *                 Optional ?content=true includes description, departments and
 *                 offices in the same listing response.
 *   Retrieve job: GET https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs/{job_id}
 *
 * This adapter only uses the list endpoint with ?content=true. The detail
 * endpoint is not called because the list response already contains every
 * field OneEdu normalizes; avoiding per-job detail requests keeps the sync to
 * one bounded HTTP request per configured employer board.
 *
 * Public read-only access needs no API key and this adapter never sends an
 * Authorization header. Only administrator-configured board tokens are used;
 * arbitrary user-supplied API URLs are rejected.
 *
 * Security:
 * - Requests always target the fixed official Greenhouse API host. The board
 *   token is validated before URL construction and encoded into the path.
 * - Redirects are rejected so a provider response cannot redirect the adapter
 *   to another host.
 * - Response size, processed record count and request duration are bounded.
 * - Provider HTML is converted to bounded plain text; scripts, styles, unsafe
 *   elements, attributes and dangerous URL schemes are removed.
 * - Record listing URLs are validated for storage only and are never fetched.
 * - Greenhouse employer board listings do not supply salary, employment type,
 *   skills, expiry dates or application URLs, so those values are never
 *   invented.
 */

const net = require('node:net');

const GREENHOUSE_ORIGIN = 'https://boards-api.greenhouse.io';
const GREENHOUSE_HOST = 'boards-api.greenhouse.io';
const GREENHOUSE_API_PREFIX = '/v1/boards';

const PROVIDER_ID = 'greenhouse';
const PROVIDER_NAME = 'Greenhouse';

const BOARD_TOKEN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;
const DEFAULT_TIMEOUT_MS = 15000;
const MIN_TIMEOUT_MS = 100;
const MAX_TIMEOUT_MS = 30000;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB

const MAX_URL_LENGTH = 2048;
const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_COMPANY_LENGTH = 200;
const MAX_LOCATION_LENGTH = 300;
const MAX_LIST_ITEMS = 20;
const MAX_LIST_ITEM_LENGTH = 150;
const MAX_METADATA_ENTRIES = 20;
const MAX_METADATA_NAME_LENGTH = 100;
const MAX_METADATA_VALUE_LENGTH = 300;
const MAX_RAW_HTML_LENGTH = 100000;
const MAX_ERROR_SNIPPET_LENGTH = 200;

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
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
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
 * Convert provider HTML to safe, bounded plain text.
 * Tags and attributes are removed entirely rather than attempting to preserve
 * markup, so provider HTML is never stored as renderable HTML.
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

// ---------------------------------------------------------------------------
// URL and config validation
// ---------------------------------------------------------------------------

function isProhibitedIPv4(ip) {
  if (!ip) return true;
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return false;
  const octets = ip.split('.').map(part => Number.parseInt(part, 10));
  if (octets.some(octet => octet < 0 || octet > 255)) return false;
  if (octets[0] === 127) return true;
  if (octets[0] === 10) return true;
  if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
  if (octets[0] === 192 && octets[1] === 168) return true;
  if (octets[0] === 169 && octets[1] === 254) return true;
  if (octets[0] >= 224 && octets[0] <= 239) return true;
  if (octets[0] === 0) return true;
  return false;
}

function isProhibitedIPv6(ip) {
  if (!ip) return true;
  const normalized = String(ip).toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1') return true;
  if (normalized === '::' || normalized === '0:0:0:0:0:0:0:0') return true;
  if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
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
 * Validate an optional listing URL for storage only. The URL is never fetched.
 * Greenhouse boards may host absolute_url on boards.greenhouse.io or on the
 * employer's own careers site, so any public http(s) URL without embedded
 * credentials is accepted.
 */
function validateListingUrl(value) {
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

/**
 * Validate and trim the administrator-configured Greenhouse board token.
 * Tokens are public employer board identifiers, never secrets.
 */
function normalizeBoardToken(value) {
  if (value === undefined || value === null) {
    throw configError('Greenhouse board token is not configured for this source.');
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw configError('Greenhouse board token must be a string.');
  }
  const token = String(value).trim();
  if (!token) {
    throw configError('Greenhouse board token is not configured for this source.');
  }
  if (!BOARD_TOKEN_PATTERN.test(token)) {
    throw configError(
      'Greenhouse boardToken must be 1-100 characters containing only letters, numbers, hyphens and underscores.'
    );
  }
  return token;
}

function assertConfigObject(apiConfig) {
  if (!apiConfig || typeof apiConfig !== 'object' || Array.isArray(apiConfig)) {
    throw configError('Greenhouse apiConfig must be an object.');
  }
  if (
    apiConfig.provider !== undefined &&
    apiConfig.provider !== null &&
    String(apiConfig.provider).trim().toLowerCase() !== PROVIDER_ID
  ) {
    throw configError('Greenhouse adapter only supports provider "greenhouse".');
  }
}

function validateLimit(value, sourceName = 'limitPerSync') {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw configError(`Greenhouse ${sourceName} must be a positive integer.`);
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
  if (!Number.isFinite(parsed)) throw configError('Greenhouse timeoutMs must be a number.');
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.floor(parsed)));
}

/**
 * Build the fixed official Greenhouse job board listing URL for the
 * configured board token. No other host, path or query override is accepted.
 *
 * @param {Object} [apiConfig] - { boardToken, provider? }
 * @returns {string}
 */
function buildUrl(apiConfig = {}) {
  assertConfigObject(apiConfig);
  const boardToken = normalizeBoardToken(apiConfig.boardToken);
  const url = new URL(`${GREENHOUSE_API_PREFIX}/${encodeURIComponent(boardToken)}/jobs`, GREENHOUSE_ORIGIN);
  if (
    url.origin !== GREENHOUSE_ORIGIN ||
    url.hostname !== GREENHOUSE_HOST ||
    url.protocol !== 'https:'
  ) {
    throw createError('Greenhouse endpoint host mismatch.', 'INVALID_URL');
  }
  url.searchParams.set('content', 'true');
  return url.toString();
}

/**
 * Ensure a request URL targets only the official Greenhouse API host and a
 * valid board listing path. Used by apiFetch so arbitrary URLs are rejected.
 */
function validateRequestUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw createError('Greenhouse request URL is invalid.', 'INVALID_URL');
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.origin !== GREENHOUSE_ORIGIN ||
    parsed.hostname !== GREENHOUSE_HOST ||
    parsed.username ||
    parsed.password
  ) {
    throw createError('Greenhouse adapter may only request the official public API host.', 'INVALID_URL');
  }
  const match = new RegExp(`^${GREENHOUSE_API_PREFIX}/([A-Za-z0-9][A-Za-z0-9_-]{0,99})/jobs$`).exec(parsed.pathname);
  if (!match || !BOARD_TOKEN_PATTERN.test(match[1])) {
    throw createError('Greenhouse adapter may only request a valid board jobs listing.', 'INVALID_URL');
  }
  for (const [key, value] of parsed.searchParams.entries()) {
    if (key !== 'content' || value !== 'true') {
      throw createError('Greenhouse adapter received an unsupported query parameter.', 'INVALID_URL');
    }
  }
  if (parsed.searchParams.getAll('content').length > 1) {
    throw createError('Greenhouse adapter received a duplicate query parameter.', 'INVALID_URL');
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
      throw createError('Greenhouse API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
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
          throw createError('Greenhouse API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
            status
          });
        }
        chunks.push(Buffer.from(value));
      }
    } catch (error) {
      if (error && error.code === 'RESPONSE_TOO_LARGE') throw error;
      throw createError('Greenhouse API response could not be read.', 'MALFORMED_RESPONSE', { status });
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  if (typeof response.text === 'function') {
    let text;
    try {
      text = await response.text();
    } catch {
      throw createError('Greenhouse API response could not be read.', 'MALFORMED_RESPONSE', { status });
    }
    if (typeof text !== 'string') {
      throw createError('Greenhouse API response body was not readable.', 'MALFORMED_RESPONSE', { status });
    }
    if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
      throw createError('Greenhouse API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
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
      throw createError('Greenhouse API returned malformed JSON.', 'MALFORMED_RESPONSE', { status });
    }
    let serialized;
    try {
      serialized = JSON.stringify(data);
    } catch {
      throw createError('Greenhouse API returned malformed JSON.', 'MALFORMED_RESPONSE', { status });
    }
    if (typeof serialized !== 'string') {
      throw createError('Greenhouse API returned a malformed response body.', 'MALFORMED_RESPONSE', { status });
    }
    if (Buffer.byteLength(serialized, 'utf8') > MAX_RESPONSE_BYTES) {
      throw createError('Greenhouse API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
        status
      });
    }
    return serialized;
  }

  throw createError('Greenhouse API response body was not readable.', 'MALFORMED_RESPONSE', { status });
}

/**
 * Perform one bounded HTTP request to the fixed official Greenhouse endpoint.
 * No automatic retries are attempted, including on 429 or 5xx responses.
 * Redirects are rejected so provider responses cannot change the target host.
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
      throw createError(`Greenhouse API request timed out after ${timeoutMs}ms`, 'TIMEOUT');
    }
    throw createError(
      `Greenhouse API request failed: ${error && error.message ? error.message : 'network error'}`,
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response) {
    throw createError('Greenhouse API returned no response.', 'NETWORK_ERROR');
  }

  if (response.status === 404) {
    throw createError('Greenhouse job board was not found or is not public (404).', 'HTTP_ERROR', {
      status: 404
    });
  }

  if (response.status === 429) {
    const retryAfterSeconds = parseRetryAfter(getHeader(response, 'retry-after'));
    const suffix = retryAfterSeconds !== null ? ` Retry after ${retryAfterSeconds} seconds.` : '';
    throw createError(`Greenhouse API rate limited the request (429).${suffix}`, 'RATE_LIMITED', {
      status: 429,
      retryAfterSeconds
    });
  }

  if (!response.ok) {
    let bodyText = '';
    try {
      if (typeof response.text === 'function') bodyText = await response.text();
    } catch {
      bodyText = '';
    }
    const snippet = typeof bodyText === 'string'
      ? sanitizeText(bodyText, MAX_ERROR_SNIPPET_LENGTH)
      : '';
    throw createError(
      `Greenhouse API responded ${response.status}${snippet ? `: ${snippet}` : ''}`,
      'HTTP_ERROR',
      { status: response.status }
    );
  }

  const text = await readBoundedBody(response);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw createError('Greenhouse API returned malformed JSON.', 'MALFORMED_RESPONSE', {
      status: response.status
    });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Greenhouse API returned a malformed response body.', 'MALFORMED_RESPONSE', {
      status: response.status
    });
  }
  if (!Array.isArray(data.jobs)) {
    throw createError('Greenhouse API response did not include a jobs array.', 'MALFORMED_RESPONSE', {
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
  if (!/^[1-9]\d{0,199}$/.test(trimmed)) return null;
  return trimmed;
}

function extractLocation(raw) {
  if (!raw) return null;
  if (typeof raw.location === 'string') return normalizeText(raw.location, MAX_LOCATION_LENGTH);
  if (raw.location && typeof raw.location === 'object' && !Array.isArray(raw.location)) {
    return normalizeText(raw.location.name, MAX_LOCATION_LENGTH);
  }
  return null;
}

function normalizeNamedList(value, key, maxLength = MAX_LIST_ITEM_LENGTH) {
  if (!Array.isArray(value)) return [];
  const result = [];
  const seen = new Set();
  for (const item of value) {
    if (result.length >= MAX_LIST_ITEMS) break;
    let rawName = null;
    if (typeof item === 'string') rawName = item;
    else if (item && typeof item === 'object' && !Array.isArray(item)) rawName = item[key];
    const name = normalizeText(rawName, maxLength);
    if (!name) continue;
    const dedupeKey = name.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(name);
  }
  return result;
}

function normalizeOfficeLocations(offices) {
  if (!Array.isArray(offices)) return [];
  const result = [];
  const seen = new Set();
  for (const office of offices) {
    if (result.length >= MAX_LIST_ITEMS) break;
    if (!office || typeof office !== 'object' || Array.isArray(office)) continue;
    const location = normalizeText(office.location, MAX_LOCATION_LENGTH);
    if (!location) continue;
    const key = location.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(location);
  }
  return result;
}

/**
 * Keep a bounded, plain-text representation of Greenhouse custom metadata
 * fields. Unknown/nested values are serialized then sanitized/truncated.
 */
function normalizeProviderMetadata(value) {
  if (value === undefined || value === null) return null;
  const entries = [];
  const push = (name, rawValue) => {
    if (entries.length >= MAX_METADATA_ENTRIES) return;
    const cleanName = normalizeText(name, MAX_METADATA_NAME_LENGTH);
    if (!cleanName) return;
    let textValue = null;
    if (typeof rawValue === 'string' || typeof rawValue === 'number' || typeof rawValue === 'boolean') {
      textValue = normalizeText(rawValue, MAX_METADATA_VALUE_LENGTH);
    } else if (rawValue !== undefined && rawValue !== null) {
      try {
        const serialized = JSON.stringify(rawValue);
        textValue = typeof serialized === 'string'
          ? normalizeText(serialized.slice(0, 2000), MAX_METADATA_VALUE_LENGTH)
          : null;
      } catch {
        textValue = null;
      }
    }
    if (!textValue) return;
    entries.push({ name: cleanName, value: textValue });
  };

  if (Array.isArray(value)) {
    for (const item of value) {
      if (entries.length >= MAX_METADATA_ENTRIES) break;
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      push(item.name ?? item.key, item.value);
    }
  } else if (typeof value === 'object') {
    for (const [key, itemValue] of Object.entries(value)) {
      if (entries.length >= MAX_METADATA_ENTRIES) break;
      push(key, itemValue);
    }
  }
  return entries.length > 0 ? entries : null;
}

function resolveNormalizeOptions(options) {
  if (typeof options === 'string') return { providerName: options, boardToken: null };
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    return { providerName: null, boardToken: null };
  }
  return {
    providerName: boundedString(options.providerName, 120),
    boardToken: boundedString(options.boardToken, 100)
  };
}

/**
 * Normalize one raw Greenhouse job post into the existing DiscoveryRecord
 * payload contract. Returns null when required identity/title/URL data is
 * invalid or missing.
 *
 * @param {Object} raw - Raw Greenhouse job object.
 * @param {Object|string} [options] - { boardToken?, providerName? } or provider name.
 * @returns {Object|null}
 */
function normalizeJob(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { providerName, boardToken } = resolveNormalizeOptions(options);

  const externalId = normalizeExternalId(raw.id);
  if (!externalId) return null;

  const title = normalizeText(raw.title, MAX_TITLE_LENGTH);
  if (!title) return null;

  const externalUrl = validateListingUrl(raw.absolute_url);
  if (!externalUrl) return null;

  const descriptionText = sanitizeHtml(raw.content, MAX_DESCRIPTION_LENGTH);
  const description = descriptionText || null;
  const publishedDate = parseDateValue(raw.first_published);
  const now = new Date();

  const companyName = normalizeText(raw.company_name, MAX_COMPANY_LENGTH);
  const location = extractLocation(raw);
  const departments = normalizeNamedList(raw.departments, 'name');
  const offices = normalizeNamedList(raw.offices, 'name');
  const officeLocations = normalizeOfficeLocations(raw.offices);

  const metadata = {
    provider: PROVIDER_ID,
    providerId: PROVIDER_ID,
    boardToken,
    companyName,
    location,
    geo: location,
    departments,
    offices,
    officeLocations,
    requisitionId: normalizeText(raw.requisition_id, 100),
    internalJobId: normalizeExternalId(raw.internal_job_id),
    language: normalizeText(raw.language, 20),
    updatedAt: toIsoOrNull(raw.updated_at),
    firstPublished: toIsoOrNull(raw.first_published),
    applicationDeadline: toIsoOrNull(raw.application_deadline),
    providerMetadata: normalizeProviderMetadata(raw.metadata),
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
 * Normalize a list of raw Greenhouse jobs, skipping malformed entries and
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
 * Fetch and normalize public jobs for one administrator-configured Greenhouse
 * employer board. One bounded request is made per sync.
 *
 * @param {Object} [apiConfig] - { provider: 'greenhouse', boardToken, limit?, limitPerSync?, timeoutMs? }
 * @param {Object} [context] - Existing discovery fetch context ({ limitPerSync }).
 * @returns {Promise<Array>} Normalized DiscoveryRecord payloads (contentType: 'job').
 */
async function fetchJobs(apiConfig = {}, context = {}) {
  const config = apiConfig && typeof apiConfig === 'object' && !Array.isArray(apiConfig) ? apiConfig : {};
  assertConfigObject(config);
  const boardToken = normalizeBoardToken(config.boardToken);
  const limit = resolveLimit(config, context || {});
  const timeoutMs = validateTimeout(config.timeoutMs);
  const url = buildUrl(config);

  const data = await apiFetch(url, { timeoutMs });
  const boundedJobs = data.jobs.slice(0, limit);
  const records = [];
  const seen = new Set();

  for (const raw of boundedJobs) {
    try {
      const record = normalizeJob(raw, { boardToken });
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
async function syncGreenhouse(apiConfig, context = {}) {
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
  GREENHOUSE_ORIGIN,
  GREENHOUSE_HOST,
  GREENHOUSE_API_PREFIX,
  PROVIDER_ID,
  PROVIDER_NAME,
  BOARD_TOKEN_PATTERN,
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
  syncGreenhouse,
  normalizeBoardToken,
  normalizeJob,
  normalizeJobs,
  sanitizeHtml,
  sanitizeText,
  validateListingUrl
};
