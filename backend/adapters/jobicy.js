/**
 * Jobicy Public Jobs API Adapter for OneEdu Discovery.
 *
 * Official public endpoint:
 *   GET https://jobicy.com/api/jobs
 *
 * Public access requires no API key. This adapter intentionally supports only
 * the free public feed and never sends an Authorization header.
 *
 * Provider contract highlights:
 * - Rolling seven-day feed with a publication delay.
 * - Opaque cursor pagination via `nextCursor` / `cursor`.
 * - Public listings return the canonical Jobicy listing URL.
 * - Public use requires Jobicy attribution and preservation of the Jobicy URL.
 * - HTML descriptions must be sanitized before storage or display.
 * - Absence from the seven-day feed does not confirm that a job is closed.
 *
 * Security:
 * - Requests always target the fixed official Jobicy host. Record URLs are
 *   validated for storage only and are never fetched.
 * - Redirects are rejected so a provider response cannot redirect the adapter
 *   to an arbitrary host.
 * - Provider HTML is converted to bounded plain text; scripts, styles, unsafe
 *   elements, attributes and dangerous URL schemes are removed.
 */

const JOBICY_ORIGIN = 'https://jobicy.com';
const JOBICY_API_URL = `${JOBICY_ORIGIN}/api/jobs`;
const JOBICY_API_PATH = '/api/jobs';
const JOBICY_ALLOWED_HOSTS = new Set(['jobicy.com', 'www.jobicy.com']);

const PROVIDER_ID = 'jobicy';
const PROVIDER_NAME = 'Jobicy';

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;
const MAX_PAGE_SIZE = 100;
const MAX_PAGES = 10;
const DEFAULT_TIMEOUT_MS = 15000;
const MIN_TIMEOUT_MS = 100;
const MAX_TIMEOUT_MS = 30000;

const MAX_URL_LENGTH = 2048;
const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_SKILLS = 50;
const MAX_SKILL_LENGTH = 100;
const MAX_RAW_HTML_LENGTH = 100000;

const ALLOWED_ORDERS = new Set(['newest', 'match', 'title-az', 'title-za']);
const ALLOWED_LEVELS = new Set(['director', 'entry-level', 'junior', 'midweight', 'senior']);
const ALLOWED_TYPES = new Set(['contract', 'full-time', 'internship', 'part-time']);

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

function normalizeStringArray(value, maxItems, maxLength) {
  if (!Array.isArray(value)) return [];
  const result = [];
  const seen = new Set();
  for (const item of value) {
    const cleaned = boundedString(item, maxLength);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= maxItems) break;
  }
  return result;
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
 * This strips tags and attributes entirely rather than attempting to preserve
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

function normalizeExternalId(value) {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    return String(value);
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 200) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Validate a Jobicy listing URL. Only http(s) Jobicy URLs are accepted.
 * The URL is preserved for attribution/linking and is never fetched.
 */
function validateListingUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!JOBICY_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * Validate an optional http(s) URL for storage as metadata.
 * Never fetched by the adapter.
 */
function validateMetadataUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return trimmed;
  } catch {
    return null;
  }
}

function parsePositiveNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function normalizeSalaryCurrency(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const trimmed = String(value).trim();
  if (!/^[A-Za-z]{3}$/.test(trimmed)) return null;
  return trimmed.toUpperCase();
}

function normalizeSalaryPeriod(value) {
  return boundedString(value, 30)?.toLowerCase() || null;
}

function buildSalaryRaw(min, max, currency, period) {
  if (min === null && max === null && !currency && !period) return null;
  let range = '';
  if (min !== null && max !== null) range = `${min}-${max}`;
  else if (min !== null) range = String(min);
  else if (max !== null) range = String(max);

  const parts = [];
  if (range) parts.push(range);
  if (currency) parts.push(currency);
  if (period) parts.push(period);
  const raw = parts.join(' ').trim();
  return raw ? raw.slice(0, 200) : null;
}

function normalizeEmploymentTypes(rawTypes, rawSlugs) {
  const slugs = normalizeStringArray(rawSlugs, 10, 50)
    .map(slug => slug.toLowerCase())
    .filter(slug => ALLOWED_TYPES.has(slug));
  if (slugs.length > 0) return Array.from(new Set(slugs));

  const normalized = [];
  const seen = new Set();
  for (const raw of rawTypes) {
    const value = raw.toLowerCase().replace(/[\s_]+/g, '-');
    if (!value || seen.has(value)) continue;
    seen.add(value);
    normalized.push(value.slice(0, 50));
    if (normalized.length >= 10) break;
  }
  return normalized;
}

function extractExplicitSkills(raw) {
  if (!Array.isArray(raw.skills)) return [];
  const skills = [];
  const seen = new Set();
  for (const item of raw.skills) {
    const skill = boundedString(item, MAX_SKILL_LENGTH);
    if (!skill) continue;
    const key = skill.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    skills.push(skill);
    if (skills.length >= MAX_SKILLS) break;
  }
  return skills;
}

/**
 * Normalize one raw Jobicy job into the existing DiscoveryRecord payload
 * contract. Returns null when required identity/title/URL data is invalid.
 *
 * @param {Object} raw - Raw Jobicy job object.
 * @param {string} [providerName='Jobicy'] - Display provider name.
 * @returns {Object|null}
 */
function normalizeJob(raw, providerName = PROVIDER_NAME) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const externalId = normalizeExternalId(raw.id);
  if (!externalId) return null;

  const title = sanitizeText(raw.jobTitle ?? raw.title, MAX_TITLE_LENGTH);
  if (!title) return null;

  const externalUrl = validateListingUrl(raw.url ?? raw.externalUrl);
  if (!externalUrl) return null;

  const descriptionText = sanitizeHtml(raw.jobDescription ?? raw.description, MAX_DESCRIPTION_LENGTH);
  const description = descriptionText || null;
  const publishedDate = parseDateValue(raw.pubDate ?? raw.publishedDate);
  const expiryDate = parseDateValue(raw.expiryDate);

  const companyName = boundedString(raw.companyName, 200);
  const companyLogo = validateMetadataUrl(raw.companyLogo);
  const companySlug = boundedString(raw.companySlug, 200);
  const location = boundedString(raw.jobGeo, 300);
  const employmentTypeRaw = normalizeStringArray(raw.jobType, 10, 100);
  const employmentTypeSlugs = normalizeStringArray(raw.jobTypeSlugs, 10, 50)
    .map(slug => slug.toLowerCase())
    .filter(slug => ALLOWED_TYPES.has(slug));
  const employmentType = normalizeEmploymentTypes(employmentTypeRaw, employmentTypeSlugs);
  const level = boundedString(raw.jobLevel, 200);
  const levelSlugs = normalizeStringArray(raw.jobLevelSlugs, 10, 50)
    .map(slug => slug.toLowerCase())
    .filter(slug => ALLOWED_LEVELS.has(slug));
  const industry = normalizeStringArray(raw.jobIndustry, 20, 100);

  const salaryMin = parsePositiveNumber(raw.salaryMin);
  const salaryMax = parsePositiveNumber(raw.salaryMax);
  const salaryCurrency = normalizeSalaryCurrency(raw.salaryCurrency);
  const salaryInterval = normalizeSalaryPeriod(raw.salaryPeriod ?? raw.salaryInterval);
  const salaryRaw = buildSalaryRaw(salaryMin, salaryMax, salaryCurrency, salaryInterval);

  const applicationUrl = validateMetadataUrl(raw.applicationUrl);
  const excerpt = sanitizeText(raw.jobExcerpt, 500) || null;
  const tags = normalizeStringArray(raw.tags, 50, 100);
  const now = new Date();

  const metadata = {
    provider: PROVIDER_ID,
    providerId: PROVIDER_ID,
    companyName,
    companySlug,
    companyLogo,
    location,
    geo: location,
    employmentType,
    employmentTypeRaw,
    employmentTypeSlugs,
    level,
    levelSlugs,
    industry,
    tags,
    salaryRaw,
    salaryMin,
    salaryMax,
    salaryCurrency,
    salaryInterval,
    salaryPeriod: salaryInterval,
    applicationUrl,
    expiryDate: expiryDate ? expiryDate.toISOString() : null,
    providerStatus: boundedString(raw.status ?? raw.providerStatus, 50),
    jobExcerpt: excerpt,
    jobSlug: boundedString(raw.jobSlug, 200),
    fetchedAt: now.toISOString()
  };

  return {
    title,
    description,
    skills: extractExplicitSkills(raw),
    provider: boundedString(providerName, 120) || PROVIDER_NAME,
    publishedDate,
    lastCheckedDate: now,
    contentType: 'job',
    externalId,
    externalUrl,
    canonicalUrl: externalUrl,
    metadata
  };
}

function normalizeJobs(rawJobs, providerName = PROVIDER_NAME) {
  if (!Array.isArray(rawJobs)) return [];
  const records = [];
  for (const raw of rawJobs) {
    try {
      const record = normalizeJob(raw, providerName);
      if (record) records.push(record);
    } catch {
      // Malformed individual records are skipped without aborting the page.
    }
  }
  return records;
}

function parseCount(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) throw configError('Jobicy count must be an integer between 1 and 100.');
  return Math.min(MAX_PAGE_SIZE, Math.max(1, parsed));
}

function resolveLimit(apiConfig = {}, context = {}) {
  const raw = context.limitPerSync ?? apiConfig.limitPerSync ?? apiConfig.limit ?? DEFAULT_LIMIT;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw configError('Jobicy limitPerSync must be a positive integer.');
  }
  return Math.min(MAX_LIMIT, parsed);
}

function parseBoundedConfigString(value, name, maxLength) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw configError(`Jobicy ${name} must be a string.`);
  }
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw configError(`Jobicy ${name} must not exceed ${maxLength} characters.`);
  }
  return trimmed;
}

function parseSlugFilter(value, name, allowedValues) {
  if (value === undefined || value === null || value === '') return null;
  const values = Array.isArray(value) ? value : String(value).split(',');
  const slugs = [];
  for (const item of values) {
    const slug = String(item).trim().toLowerCase();
    if (!slug) continue;
    if (!allowedValues.has(slug)) {
      throw configError(`Jobicy ${name} contains an unsupported value: ${slug}`);
    }
    if (!slugs.includes(slug)) slugs.push(slug);
  }
  if (slugs.length === 0) return null;
  if (slugs.length > 10) throw configError(`Jobicy ${name} supports at most 10 values.`);
  return slugs.join(',');
}

function validateTimeout(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_TIMEOUT_MS;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw configError('Jobicy timeoutMs must be a number.');
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.floor(parsed)));
}

function buildQueryParams(apiConfig = {}) {
  if (!apiConfig || typeof apiConfig !== 'object' || Array.isArray(apiConfig)) {
    throw configError('Jobicy apiConfig must be an object.');
  }
  if (apiConfig.provider !== undefined && apiConfig.provider !== null &&
      String(apiConfig.provider).trim().toLowerCase() !== PROVIDER_ID) {
    throw configError('Jobicy adapter only supports provider "jobicy".');
  }

  const params = {};
  const count = parseCount(apiConfig.count);
  if (count !== null) params.count = String(count);

  const geo = parseBoundedConfigString(apiConfig.geo, 'geo', 200);
  if (geo) params.geo = geo;

  const industry = parseBoundedConfigString(apiConfig.industry, 'industry', 200);
  if (industry) params.industry = industry;

  const employer = parseBoundedConfigString(apiConfig.employer, 'employer', 2000);
  if (employer) params.employer = employer;

  if (apiConfig.tag !== undefined && apiConfig.tag !== null && String(apiConfig.tag).trim() !== '') {
    const tag = parseBoundedConfigString(apiConfig.tag, 'tag', 140);
    if (tag.length < 2) throw configError('Jobicy tag must be between 2 and 140 characters.');
    params.tag = tag;
  }

  const level = parseSlugFilter(apiConfig.level, 'level', ALLOWED_LEVELS);
  if (level) params.level = level;

  const type = parseSlugFilter(apiConfig.type, 'type', ALLOWED_TYPES);
  if (type) params.type = type;

  if (apiConfig.order !== undefined && apiConfig.order !== null && String(apiConfig.order).trim() !== '') {
    const order = String(apiConfig.order).trim().toLowerCase();
    if (!ALLOWED_ORDERS.has(order)) {
      throw configError(`Jobicy order must be one of: ${Array.from(ALLOWED_ORDERS).join(', ')}`);
    }
    params.order = order;
  }

  const cursor = parseBoundedConfigString(apiConfig.cursor, 'cursor', 2048);
  if (cursor) params.cursor = cursor;

  return params;
}

/**
 * Build the fixed Jobicy endpoint URL with validated filters.
 *
 * @param {Object} [apiConfig] - Safe source configuration.
 * @param {Object} [overrides] - Internal count/cursor overrides.
 * @returns {string}
 */
function buildUrl(apiConfig = {}, overrides = {}) {
  const params = buildQueryParams(apiConfig);

  if (overrides.count !== undefined) {
    params.count = String(Math.min(MAX_PAGE_SIZE, Math.max(1, Number(overrides.count) || 1)));
  }
  if (overrides.cursor !== undefined) {
    if (overrides.cursor === null || overrides.cursor === '') delete params.cursor;
    else params.cursor = parseBoundedConfigString(overrides.cursor, 'cursor', 2048);
  }

  const url = new URL(JOBICY_API_URL);
  if (url.origin !== JOBICY_ORIGIN || url.pathname !== JOBICY_API_PATH) {
    throw createError('Jobicy endpoint host/path mismatch.', 'INVALID_URL');
  }
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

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

/**
 * Perform one bounded HTTP request to the fixed Jobicy endpoint.
 * No automatic retries are attempted, including on 429 or 5xx responses.
 */
async function apiFetch(url, options = {}) {
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw createError('Jobicy request URL is invalid.', 'INVALID_URL');
  }
  if (
    parsedUrl.origin !== JOBICY_ORIGIN ||
    parsedUrl.pathname !== JOBICY_API_PATH ||
    parsedUrl.protocol !== 'https:'
  ) {
    throw createError('Jobicy adapter may only request the official public endpoint.', 'INVALID_URL');
  }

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
      throw createError(`Jobicy API request timed out after ${timeoutMs}ms`, 'TIMEOUT');
    }
    throw createError(`Jobicy API request failed: ${error && error.message ? error.message : 'network error'}`, 'NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
  }

  if (!response) {
    throw createError('Jobicy API returned no response.', 'NETWORK_ERROR');
  }

  if (response.status === 429) {
    const retryAfterSeconds = parseRetryAfter(getHeader(response, 'retry-after'));
    const suffix = retryAfterSeconds !== null ? ` Retry after ${retryAfterSeconds} seconds.` : '';
    throw createError(`Jobicy API rate limited the request (429).${suffix}`, 'RATE_LIMITED', {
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
    const snippet = typeof bodyText === 'string' ? bodyText.slice(0, 200) : '';
    throw createError(
      `Jobicy API responded ${response.status}${snippet ? `: ${snippet}` : ''}`,
      'HTTP_ERROR',
      { status: response.status }
    );
  }

  let data;
  try {
    if (typeof response.json !== 'function') throw new Error('missing json()');
    data = await response.json();
  } catch {
    throw createError('Jobicy API returned malformed JSON.', 'MALFORMED_RESPONSE', { status: response.status });
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Jobicy API returned a malformed response body.', 'MALFORMED_RESPONSE', { status: response.status });
  }
  if (data.success === false) {
    throw createError('Jobicy API returned an unsuccessful response.', 'API_ERROR', { status: response.status });
  }
  if (!Array.isArray(data.jobs)) {
    throw createError('Jobicy API response did not include a jobs array.', 'MALFORMED_RESPONSE', { status: response.status });
  }

  return data;
}

async function fetchPage(apiConfig, count, cursor, timeoutMs) {
  const url = buildUrl(apiConfig, { count, cursor });
  return apiFetch(url, { timeoutMs });
}

/**
 * Fetch and normalize Jobicy jobs using cursor pagination.
 *
 * @param {Object} [apiConfig] - Source filters and optional count/cursor.
 * @param {Object} [context] - Existing discovery fetch context ({ limitPerSync }).
 * @returns {Promise<Array>} Normalized DiscoveryRecord payloads (contentType: 'job').
 */
async function fetchJobs(apiConfig = {}, context = {}) {
  const config = apiConfig && typeof apiConfig === 'object' && !Array.isArray(apiConfig) ? apiConfig : {};
  const target = resolveLimit(config, context || {});
  const timeoutMs = validateTimeout(config.timeoutMs);
  const configuredPageSize = parseCount(config.count);
  const pageSize = Math.max(1, Math.min(configuredPageSize || MAX_PAGE_SIZE, MAX_PAGE_SIZE, target));
  const maxPages = Math.max(1, Math.min(MAX_PAGES, Math.ceil(target / pageSize)));
  const initialCursor = parseBoundedConfigString(config.cursor, 'cursor', 2048);

  const records = [];
  const seenCursors = new Set();
  if (initialCursor) seenCursors.add(initialCursor);

  let cursor = initialCursor;
  let pagesFetched = 0;
  let rawSeen = 0;

  while (pagesFetched < maxPages && rawSeen < target) {
    const remaining = target - rawSeen;
    const requestCount = Math.min(pageSize, remaining);
    const data = await fetchPage(config, requestCount, cursor, timeoutMs);
    pagesFetched += 1;

    const jobs = data.jobs;
    if (jobs.length === 0) break;

    for (const raw of jobs) {
      if (rawSeen >= target) break;
      rawSeen += 1;
      try {
        const record = normalizeJob(raw);
        if (record) records.push(record);
      } catch {
        // Malformed individual records are skipped without aborting the page.
      }
    }

    const nextCursor = data.nextCursor;
    if (data.hasMore === false) break;
    if (typeof nextCursor !== 'string' || nextCursor.trim() === '') break;
    if (nextCursor === cursor || seenCursors.has(nextCursor)) break;

    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }

  return records;
}

/**
 * Discovery adapter entry point. Alias kept for compatibility with adapter
 * modules that export `fetch`.
 */
const fetch = fetchJobs;

/**
 * Discovery workflow alias, mirroring the YouTube adapter's sync naming.
 */
async function syncJobicy(apiConfig, context = {}) {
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
  JOBICY_API_URL,
  PROVIDER_ID,
  PROVIDER_NAME,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  MAX_PAGE_SIZE,
  MAX_PAGES,
  DEFAULT_TIMEOUT_MS,
  MAX_DESCRIPTION_LENGTH,
  buildUrl,
  parseRetryAfter,
  apiFetch,
  fetchPage,
  fetchJobs,
  fetch,
  syncJobicy,
  normalizeJob,
  normalizeJobs,
  sanitizeHtml,
  sanitizeText,
  validateListingUrl
};
