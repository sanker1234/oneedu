/**
 * Ashby Public Job Posting API Adapter for OneEdu Discovery.
 *
 * Official public endpoint (verified against https://developers.ashbyhq.com/docs/public-job-posting-api):
 *   GET https://api.ashbyhq.com/posting-api/job-board/{JOB_BOARD_NAME}
 *   Optional: ?includeCompensation=true
 *
 * Public read-only access needs no API key and this adapter never sends an
 * Authorization header. Only administrator-configured employer job-board names
 * are used; arbitrary user-supplied API URLs are rejected.
 *
 * Official documentation notes:
 * - The endpoint returns `{ apiVersion, jobs: [...] }`.
 * - `includeCompensation=true` is the documented optional query parameter for
 *   including per-job compensation data. Without it, compensation is omitted;
 *   the adapter defaults to omitting it.
 * - No pagination parameters are documented. This adapter makes exactly one
 *   fixed bounded listing request per sync and bounds processed records
 *   locally.
 * - Jobs with `isListed: false` are not publicly listed on the job board and
 *   are explicitly excluded.
 *
 * Security:
 * - Requests always target the fixed official Ashby API host. The job-board
 *   name is validated before URL construction and encoded into the path.
 * - Redirects are rejected so a provider response cannot redirect the adapter
 *   to another host.
 * - Response size, processed record count, field lengths and request duration
 *   are bounded.
 * - Provider HTML is converted to bounded plain text; scripts, styles, unsafe
 *   elements, attributes and dangerous URL schemes are removed.
 * - Listing and application URLs are validated for storage only and are never
 *   fetched.
 * - Ashby postings do not supply company identity, skills or expiry dates, so
 *   those values are never invented. Workplace type and employment type are
 *   mapped only when explicitly supplied.
 */

const net = require('node:net');

const ASHBY_ORIGIN = 'https://api.ashbyhq.com';
const ASHBY_HOST = 'api.ashbyhq.com';
const ASHBY_API_PREFIX = '/posting-api/job-board';

const PROVIDER_ID = 'ashby';
const PROVIDER_NAME = 'Ashby';

const JOB_BOARD_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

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
const MAX_ADDRESS_PART_LENGTH = 150;
const MAX_EMPLOYMENT_TYPE_LENGTH = 100;
const MAX_WORKPLACE_TYPE_LENGTH = 50;
const MAX_COMPENSATION_SUMMARY_LENGTH = 500;
const MAX_COMPENSATION_COMPONENTS = 10;
const MAX_COMPONENT_SUMMARY_LENGTH = 300;
const MAX_SALARY_AMOUNT = 1e12;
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
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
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
  if (first === 100 && second >= 64 && second <= 127) return true;
  if (first === 127) return true;
  if (first === 169 && second === 254) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  if (first === 192 && second === 0 && third === 0) return true;
  if (first === 192 && second === 0 && third === 2) return true;
  if (first === 192 && second === 168) return true;
  if (first === 198 && (second === 18 || second === 19)) return true;
  if (first === 198 && second === 51 && third === 100) return true;
  if (first === 203 && second === 0 && third === 113) return true;
  if (first >= 224) return true;
  return false;
}

function isProhibitedIPv6(ip) {
  if (!ip) return true;
  const normalized = String(ip).toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  if (
    normalized === '::' ||
    normalized === '::1' ||
    normalized === '0:0:0:0:0:0:0:0' ||
    normalized === '0:0:0:0:0:0:0:1'
  ) {
    return true;
  }
  if (normalized.startsWith('::ffff:')) return true;
  if (
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb')
  ) {
    return true;
  }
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
 * Validate and trim the administrator-configured Ashby job-board name.
 * Board names are public employer job-board identifiers, never secrets.
 */
function normalizeJobBoardName(value) {
  if (value === undefined || value === null) {
    throw configError('Ashby jobBoardName is not configured for this source.');
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw configError('Ashby jobBoardName must be a string.');
  }
  const name = String(value).trim();
  if (!name) {
    throw configError('Ashby jobBoardName is not configured for this source.');
  }
  if (!JOB_BOARD_NAME_PATTERN.test(name)) {
    throw configError(
      'Ashby jobBoardName must be 1-100 characters containing only letters, numbers, hyphens and underscores.'
    );
  }
  return name;
}

function parseBooleanOption(value, name) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  throw configError(`Ashby ${name} must be a boolean.`);
}

function resolveIncludeCompensation(apiConfig = {}) {
  const parsed = parseBooleanOption(apiConfig.includeCompensation, 'includeCompensation');
  return parsed === null ? false : parsed;
}

function assertConfigObject(apiConfig) {
  if (!apiConfig || typeof apiConfig !== 'object' || Array.isArray(apiConfig)) {
    throw configError('Ashby apiConfig must be an object.');
  }
  if (
    apiConfig.provider !== undefined &&
    apiConfig.provider !== null &&
    String(apiConfig.provider).trim().toLowerCase() !== PROVIDER_ID
  ) {
    throw configError('Ashby adapter only supports provider "ashby".');
  }
}

function validateLimit(value, sourceName = 'limitPerSync') {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw configError(`Ashby ${sourceName} must be a positive integer.`);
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
  if (!Number.isFinite(parsed)) throw configError('Ashby timeoutMs must be a number.');
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.floor(parsed)));
}

/**
 * Build the fixed official Ashby public job board URL for the configured
 * board. No other host, path or query parameter is accepted.
 *
 * @param {Object} [apiConfig] - { jobBoardName, includeCompensation?, provider? }
 * @returns {string}
 */
function buildUrl(apiConfig = {}) {
  assertConfigObject(apiConfig);
  const jobBoardName = normalizeJobBoardName(apiConfig.jobBoardName);
  const includeCompensation = resolveIncludeCompensation(apiConfig);
  const url = new URL(`${ASHBY_API_PREFIX}/${encodeURIComponent(jobBoardName)}`, ASHBY_ORIGIN);
  if (
    url.origin !== ASHBY_ORIGIN ||
    url.hostname !== ASHBY_HOST ||
    url.protocol !== 'https:'
  ) {
    throw createError('Ashby endpoint host mismatch.', 'INVALID_URL');
  }
  if (includeCompensation) {
    url.searchParams.set('includeCompensation', 'true');
  }
  return url.toString();
}

/**
 * Ensure a request URL targets only the official Ashby API host, a valid board
 * path and the documented optional compensation parameter. Used by apiFetch so
 * arbitrary URLs are rejected.
 */
function validateRequestUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw createError('Ashby request URL is invalid.', 'INVALID_URL');
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.origin !== ASHBY_ORIGIN ||
    parsed.hostname !== ASHBY_HOST ||
    parsed.username ||
    parsed.password
  ) {
    throw createError('Ashby adapter may only request the official public API host.', 'INVALID_URL');
  }
  const match = new RegExp(`^${ASHBY_API_PREFIX}/([A-Za-z0-9][A-Za-z0-9_-]{0,99})$`).exec(parsed.pathname);
  if (!match || !JOB_BOARD_NAME_PATTERN.test(match[1])) {
    throw createError('Ashby adapter may only request a valid job board listing.', 'INVALID_URL');
  }
  const compensationValues = parsed.searchParams.getAll('includeCompensation');
  if (compensationValues.length > 1) {
    throw createError('Ashby adapter received a duplicate query parameter.', 'INVALID_URL');
  }
  if (
    compensationValues.length === 1 &&
    compensationValues[0] !== 'true' &&
    compensationValues[0] !== 'false'
  ) {
    throw createError('Ashby includeCompensation must be "true" or "false".', 'INVALID_URL');
  }
  for (const [key] of parsed.searchParams.entries()) {
    if (key !== 'includeCompensation') {
      throw createError('Ashby adapter received an unsupported query parameter.', 'INVALID_URL');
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
      throw createError('Ashby API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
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
          throw createError('Ashby API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
            status
          });
        }
        chunks.push(Buffer.from(value));
      }
    } catch (error) {
      if (error && error.code === 'RESPONSE_TOO_LARGE') throw error;
      throw createError('Ashby API response could not be read.', 'MALFORMED_RESPONSE', { status });
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  if (typeof response.text === 'function') {
    let text;
    try {
      text = await response.text();
    } catch {
      throw createError('Ashby API response could not be read.', 'MALFORMED_RESPONSE', { status });
    }
    if (typeof text !== 'string') {
      throw createError('Ashby API response body was not readable.', 'MALFORMED_RESPONSE', { status });
    }
    if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
      throw createError('Ashby API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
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
      throw createError('Ashby API returned malformed JSON.', 'MALFORMED_RESPONSE', { status });
    }
    let serialized;
    try {
      serialized = JSON.stringify(data);
    } catch {
      throw createError('Ashby API returned malformed JSON.', 'MALFORMED_RESPONSE', { status });
    }
    if (typeof serialized !== 'string') {
      throw createError('Ashby API returned a malformed response body.', 'MALFORMED_RESPONSE', { status });
    }
    if (Buffer.byteLength(serialized, 'utf8') > MAX_RESPONSE_BYTES) {
      throw createError('Ashby API response exceeded the response size limit.', 'RESPONSE_TOO_LARGE', {
        status
      });
    }
    return serialized;
  }

  throw createError('Ashby API response body was not readable.', 'MALFORMED_RESPONSE', { status });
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
 * Perform one bounded HTTP request to the fixed official Ashby listing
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
      throw createError(`Ashby API request timed out after ${timeoutMs}ms`, 'TIMEOUT');
    }
    throw createError(
      `Ashby API request failed: ${error && error.message ? error.message : 'network error'}`,
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response) {
    throw createError('Ashby API returned no response.', 'NETWORK_ERROR');
  }

  if (response.status === 404) {
    throw createError('Ashby job board was not found or is not public (404).', 'HTTP_ERROR', {
      status: 404
    });
  }

  if (response.status === 429) {
    const retryAfterSeconds = parseRetryAfter(getHeader(response, 'retry-after'));
    const suffix = retryAfterSeconds !== null ? ` Retry after ${retryAfterSeconds} seconds.` : '';
    throw createError(`Ashby API rate limited the request (429).${suffix}`, 'RATE_LIMITED', {
      status: 429,
      retryAfterSeconds
    });
  }

  if (!response.ok) {
    const bodyText = await readBoundedErrorSnippet(response);
    const snippet = sanitizeText(bodyText, MAX_ERROR_SNIPPET_LENGTH);
    throw createError(
      `Ashby API responded ${response.status}${snippet ? `: ${snippet}` : ''}`,
      'HTTP_ERROR',
      { status: response.status }
    );
  }

  const text = await readBoundedBody(response);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw createError('Ashby API returned malformed JSON.', 'MALFORMED_RESPONSE', {
      status: response.status
    });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.jobs)) {
    throw createError('Ashby API response did not include a jobs array.', 'MALFORMED_RESPONSE', {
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

function normalizeStringList(value, maxItems = MAX_LIST_ITEMS, maxLength = MAX_LOCATION_LENGTH) {
  if (!Array.isArray(value)) return [];
  const result = [];
  const seen = new Set();
  for (const item of value) {
    if (result.length >= maxItems) break;
    let rawValue = null;
    if (typeof item === 'string' || typeof item === 'number') rawValue = item;
    else if (item && typeof item === 'object' && !Array.isArray(item)) rawValue = item.location;
    const cleaned = normalizeText(rawValue, maxLength);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

function normalizeAddress(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const postal = value.postalAddress && typeof value.postalAddress === 'object' && !Array.isArray(value.postalAddress)
    ? value.postalAddress
    : value;
  const locality = normalizeText(postal.addressLocality, MAX_ADDRESS_PART_LENGTH);
  const region = normalizeText(postal.addressRegion, MAX_ADDRESS_PART_LENGTH);
  const country = normalizeText(postal.addressCountry, MAX_ADDRESS_PART_LENGTH);
  if (!locality && !region && !country) return null;
  return { locality, region, country };
}

function parseNonNegativeNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 && value <= MAX_SALARY_AMOUNT ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= MAX_SALARY_AMOUNT ? parsed : null;
  }
  return null;
}

function normalizeCurrency(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const trimmed = String(value).trim();
  if (!/^[A-Za-z]{3}$/.test(trimmed)) return null;
  return trimmed.toUpperCase();
}

function normalizeInterval(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const cleaned = normalizeText(value, 50);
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

function collectCompensationComponents(compensation) {
  const rawComponents = [];
  if (Array.isArray(compensation.summaryComponents)) {
    rawComponents.push(...compensation.summaryComponents);
  }
  if (Array.isArray(compensation.compensationTiers)) {
    for (const tier of compensation.compensationTiers) {
      if (!tier || typeof tier !== 'object' || Array.isArray(tier)) continue;
      if (Array.isArray(tier.components)) rawComponents.push(...tier.components);
      if (rawComponents.length >= MAX_COMPENSATION_COMPONENTS * 4) break;
    }
  }

  const components = [];
  const seen = new Set();
  for (const raw of rawComponents) {
    if (components.length >= MAX_COMPENSATION_COMPONENTS) break;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const type = normalizeText(raw.compensationType, 50);
    const summary = normalizeText(raw.summary, MAX_COMPONENT_SUMMARY_LENGTH);
    const interval = normalizeInterval(raw.interval);
    const currency = normalizeCurrency(raw.currencyCode);
    const min = parseNonNegativeNumber(raw.minValue);
    const max = parseNonNegativeNumber(raw.maxValue);
    if (!summary && !currency && min === null && max === null) continue;
    const key = JSON.stringify([type, summary, interval, currency, min, max]);
    if (seen.has(key)) continue;
    seen.add(key);
    components.push({ type, summary, interval, currency, min, max });
  }
  return components;
}

/**
 * Normalize Ashby compensation only when it was explicitly requested/returned.
 * Structured salary fields feed the existing review mapping; other explicit
 * compensation details remain bounded plain-text metadata.
 */
function normalizeCompensation(value, includeCompensation) {
  if (!includeCompensation) {
    return {
      tierSummary: null,
      salarySummary: null,
      salaryRaw: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryInterval: null,
      salaryPeriod: null,
      components: []
    };
  }
  const empty = {
    tierSummary: null,
    salarySummary: null,
    salaryRaw: null,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryInterval: null,
    salaryPeriod: null,
    components: []
  };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return empty;

  const tierSummary = normalizeText(value.compensationTierSummary, MAX_COMPENSATION_SUMMARY_LENGTH);
  const salarySummary = normalizeText(value.scrapeableCompensationSalarySummary, MAX_COMPENSATION_SUMMARY_LENGTH);
  const components = collectCompensationComponents(value);
  const salaryComponent = components.find(component =>
    typeof component.type === 'string' && component.type.toLowerCase() === 'salary'
  ) || null;

  const salaryMin = salaryComponent ? salaryComponent.min : null;
  const salaryMax = salaryComponent ? salaryComponent.max : null;
  const salaryCurrency = salaryComponent ? salaryComponent.currency : null;
  const salaryInterval = salaryComponent ? salaryComponent.interval : null;
  const builtRaw = buildSalaryRaw(salaryMin, salaryMax, salaryCurrency, salaryInterval);
  const salaryRaw = salarySummary ? salarySummary.slice(0, 200) : builtRaw;

  if (!tierSummary && !salarySummary && components.length === 0 && !salaryRaw) return empty;

  return {
    tierSummary,
    salarySummary,
    salaryRaw,
    salaryMin,
    salaryMax,
    salaryCurrency,
    salaryInterval,
    salaryPeriod: salaryInterval,
    components
  };
}

function resolveNormalizeOptions(options) {
  if (typeof options === 'string') {
    return { providerName: options, jobBoardName: null, includeCompensation: true };
  }
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    return { providerName: null, jobBoardName: null, includeCompensation: true };
  }
  let includeCompensation = true;
  const parsedInclude = parseBooleanOption(options.includeCompensation, 'includeCompensation');
  if (parsedInclude !== null) includeCompensation = parsedInclude;
  return {
    providerName: boundedString(options.providerName, 120),
    jobBoardName: boundedString(options.jobBoardName, 100),
    includeCompensation
  };
}

/**
 * Normalize one raw Ashby job posting into the existing DiscoveryRecord
 * payload contract. Returns null when required identity/title/URL data is
 * invalid or missing, or when the job is explicitly unlisted.
 *
 * @param {Object} raw - Raw Ashby job object.
 * @param {Object|string} [options] - { jobBoardName?, providerName?, includeCompensation? } or provider name.
 * @returns {Object|null}
 */
function normalizeJob(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.isListed === false) return null;
  const { providerName, jobBoardName, includeCompensation } = resolveNormalizeOptions(options);

  const externalId = normalizeExternalId(raw.id);
  if (!externalId) return null;

  const title = normalizeText(raw.title, MAX_TITLE_LENGTH);
  if (!title) return null;

  const externalUrl = validateListingUrl(raw.jobUrl);
  if (!externalUrl) return null;

  const description = firstSanitizedText(
    [raw.descriptionPlain, raw.descriptionHtml],
    MAX_DESCRIPTION_LENGTH
  );
  const publishedDate = parseDateValue(raw.publishedAt);
  const now = new Date();

  const location = normalizeText(raw.location, MAX_LOCATION_LENGTH);
  const secondaryLocations = normalizeStringList(
    raw.secondaryLocations,
    MAX_LIST_ITEMS,
    MAX_LOCATION_LENGTH
  ).filter(item => item.toLowerCase() !== (location || '').toLowerCase());
  const department = normalizeText(raw.department, MAX_CATEGORY_LENGTH);
  const team = normalizeText(raw.team, MAX_CATEGORY_LENGTH);
  const isRemote = typeof raw.isRemote === 'boolean' ? raw.isRemote : null;
  const workplaceType = normalizeText(raw.workplaceType, MAX_WORKPLACE_TYPE_LENGTH);
  const employmentType = normalizeText(raw.employmentType, MAX_EMPLOYMENT_TYPE_LENGTH);
  const address = normalizeAddress(raw.address);
  const compensation = normalizeCompensation(raw.compensation, includeCompensation);
  const applicationUrl = validateApplicationUrl(raw.applyUrl);

  const metadata = {
    provider: PROVIDER_ID,
    providerId: PROVIDER_ID,
    jobBoardName,
    companyName: null,
    location,
    geo: location,
    secondaryLocations,
    address,
    department,
    team,
    isListed: typeof raw.isListed === 'boolean' ? raw.isListed : null,
    isRemote,
    workplaceType,
    employmentType: employmentType ? [employmentType] : [],
    publishedAt: publishedDate ? publishedDate.toISOString() : null,
    compensationTierSummary: compensation.tierSummary,
    compensationSalarySummary: compensation.salarySummary,
    salaryRaw: compensation.salaryRaw,
    salaryMin: compensation.salaryMin,
    salaryMax: compensation.salaryMax,
    salaryCurrency: compensation.salaryCurrency,
    salaryInterval: compensation.salaryInterval,
    salaryPeriod: compensation.salaryPeriod,
    compensationComponents: compensation.components,
    applicationUrl,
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
 * Normalize a list of raw Ashby jobs, skipping malformed/unlisted entries and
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
 * Fetch and normalize public jobs for one administrator-configured Ashby job
 * board. One bounded request is made per sync.
 *
 * @param {Object} [apiConfig] - { provider: 'ashby', jobBoardName, includeCompensation?, limit?, limitPerSync?, timeoutMs? }
 * @param {Object} [context] - Existing discovery fetch context ({ limitPerSync }).
 * @returns {Promise<Array>} Normalized DiscoveryRecord payloads (contentType: 'job').
 */
async function fetchJobs(apiConfig = {}, context = {}) {
  const config = apiConfig && typeof apiConfig === 'object' && !Array.isArray(apiConfig) ? apiConfig : {};
  assertConfigObject(config);
  const jobBoardName = normalizeJobBoardName(config.jobBoardName);
  const includeCompensation = resolveIncludeCompensation(config);
  const limit = resolveLimit(config, context || {});
  const timeoutMs = validateTimeout(config.timeoutMs);
  const url = buildUrl(config);

  const data = await apiFetch(url, { timeoutMs });
  const boundedJobs = data.jobs.slice(0, limit);
  const records = [];
  const seen = new Set();

  for (const raw of boundedJobs) {
    try {
      const record = normalizeJob(raw, { jobBoardName, includeCompensation });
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
 * Discovery workflow alias, mirroring the other job board adapters.
 */
async function syncAshby(apiConfig, context = {}) {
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
  ASHBY_ORIGIN,
  ASHBY_HOST,
  ASHBY_API_PREFIX,
  PROVIDER_ID,
  PROVIDER_NAME,
  JOB_BOARD_NAME_PATTERN,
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
  syncAshby,
  normalizeJobBoardName,
  normalizeJob,
  normalizeJobs,
  sanitizeHtml,
  sanitizeText,
  validatePublicUrl,
  validateListingUrl,
  validateApplicationUrl
};
