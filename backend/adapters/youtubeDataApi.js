/**
 * YouTube Data API v3 Adapter for OneEdu Discovery.
 *
 * Discovers:
 * - Individual educational videos (contentType: 'video').
 * - Genuine YouTube playlists (contentType: 'playlist') with ordered lesson videos.
 *
 * Uses only official Google endpoints:
 *   GET https://www.googleapis.com/youtube/v3/search
 *   GET https://www.googleapis.com/youtube/v3/videos
 *   GET https://www.googleapis.com/youtube/v3/playlistItems
 *   GET https://www.googleapis.com/youtube/v3/playlists
 *
 * Requires: YOUTUBE_API_KEY in the backend environment.
 *
 * Official quota costs (per request, NOT per result):
 *   - search.list:       100 units
 *   - videos.list:         1 unit
 *   - playlists.list:      1 unit
 *   - playlistItems.list:  1 unit
 *
 * Never stores or logs API keys.
 */

/** YouTube API key is read from the backend environment at call time. */
function getApiKey() {
  const key = process.env.YOUTUBE_API_KEY;
  return typeof key === 'string' && key.trim().length > 0 ? key.trim() : null;
}

/** Base URL for all YouTube Data API v3 requests. */
const YOUTUBE_BASE = 'https://www.googleapis.com/youtube/v3';

/** Default limits to prevent unbounded searches. */
const DEFAULT_SEARCH_RESULTS = 50;
const DEFAULT_PLAYLIST_ITERESULTS = 50;
const MAX_SYNC_RESULTS = 200;
const MAX_VIDEOS_BATCH = 50;

/** Minimum video duration to qualify as a 'lesson' (ISO 8601 format, seconds). */
const MIN_DURATION_SECONDS = 60;

/** Quota tracking: requests by endpoint and estimated units consumed. */
const quotaStats = {
  requests: { search: 0, videos: 0, playlists: 0, playlistItems: 0 },
  units: { search: 0, videos: 0, playlists: 0, playlistItems: 0 },
  dailyBudget: 10000, // YouTube free tier: 10,000 units/day
  lastReset: Date.now()
};

function createConfigError() {
  const err = new Error('YouTube API key not configured. Set YOUTUBE_API_KEY in the backend environment.');
  err.code = 'MISSING_API_KEY';
  return err;
}

function createQuotaError(endpoint, needed) {
  const err = new Error(
    `YouTube API quota budget exhausted before ${endpoint} (needs ${needed} units, ${quotaRemaining()} remaining).`
  );
  err.code = 'QUOTA_EXHAUSTED';
  return err;
}

function isPropagatedError(error) {
  return Boolean(error) && (
    error.code === 'MISSING_API_KEY' ||
    error.code === 'QUOTA_EXHAUSTED' ||
    error.code === 'TIMEOUT'
  );
}

/**
 * Build a fetch URL with the API key appended as a query parameter.
 * Throws a configuration error before constructing any URL when the key is missing.
 *
 * @param {string} endpoint - The API endpoint path (e.g. '/search').
 * @param {Object} params - Query parameters (key will be added automatically).
 * @returns {string} Complete URL with API key.
 */
function buildUrl(endpoint, params = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw createConfigError();
  }
  const paramsWithKey = { ...params, key: apiKey };
  const searchParams = new URLSearchParams(paramsWithKey).toString();
  return `${YOUTUBE_BASE}${endpoint}?${searchParams}`;
}

function totalUnitsUsed() {
  return (
    quotaStats.units.search +
    quotaStats.units.videos +
    quotaStats.units.playlists +
    quotaStats.units.playlistItems
  );
}

// Helper: remaining budget = dailyBudget - total units consumed
function quotaRemaining() {
  return Math.max(0, quotaStats.dailyBudget - totalUnitsUsed());
}

function isQuotaExhausted() {
  return totalUnitsUsed() >= quotaStats.dailyBudget;
}

function assertQuota(endpoint, needed) {
  if (totalUnitsUsed() + needed > quotaStats.dailyBudget) {
    throw createQuotaError(endpoint, needed);
  }
}

function recordQuota(endpoint, units) {
  quotaStats.requests[endpoint] += 1;
  quotaStats.units[endpoint] += units;
}

/**
 * Snapshot of quota usage for reporting/administration.
 */
function quotaSummary() {
  const totalUnits = totalUnitsUsed();
  return {
    requests: { ...quotaStats.requests },
    units: { ...quotaStats.units },
    totalUnits,
    dailyBudget: quotaStats.dailyBudget,
    remaining: Math.max(0, quotaStats.dailyBudget - totalUnits),
    exhausted: totalUnits >= quotaStats.dailyBudget,
    lastReset: quotaStats.lastReset
  };
}

/**
 * Reset in-memory quota counters (used by tests and daily resets).
 */
function resetQuotaStats(options = {}) {
  quotaStats.requests = { search: 0, videos: 0, playlists: 0, playlistItems: 0 };
  quotaStats.units = { search: 0, videos: 0, playlists: 0, playlistItems: 0 };
  quotaStats.dailyBudget = typeof options.dailyBudget === 'number' && options.dailyBudget >= 0
    ? options.dailyBudget
    : 10000;
  quotaStats.lastReset = Date.now();
  return quotaStats;
}

/**
 * Parse an ISO 8601 duration string (e.g. "PT4M13S") to total seconds.
 *
 * @param {string} isoDuration
 * @returns {number}
 */
function parseIsoDuration(isoDuration) {
  if (!isoDuration || typeof isoDuration !== 'string') return 0;
  const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseFloat(match[3] || '0', 10);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Check whether a video duration meets the minimum lesson threshold.
 *
 * @param {string} isoDuration
 * @returns {boolean}
 */
function isValidLessonDuration(isoDuration) {
  return parseIsoDuration(isoDuration) >= MIN_DURATION_SECONDS;
}

/**
 * Human-readable duration from seconds.
 *
 * @param {number} seconds
 * @returns {string}
 */
function formatDurationSeconds(seconds) {
  if (seconds < 60) return `${seconds}s`;
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}min`;
}

/** ---------------------------------------------------------------------------
 *  Core fetch helper.
 * --------------------------------------------------------------------------- */

async function apiFetch(url, timeoutMs = 15000) {
  const fetchFn = globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    const err = new Error('Global fetch is not available in this Node runtime.');
    err.code = 'FETCH_UNAVAILABLE';
    throw err;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof timer.unref === 'function') timer.unref();

  let response;
  try {
    response = await fetchFn(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
  } catch (error) {
    if (error && error.name === 'AbortError') {
      const err = new Error(`YouTube API request timed out after ${timeoutMs}ms`);
      err.code = 'TIMEOUT';
      throw err;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const text = await response.text().catch(() => 'unknown error');
    const err = new Error(`YouTube API responded ${response.status}: ${text}`);
    err.status = response.status;
    throw err;
  }

  return response.json();
}

/** ---------------------------------------------------------------------------
 *  Adapter functions (YouTube Data API v3).
 * --------------------------------------------------------------------------- */

/**
 * Search YouTube for videos matching a query.
 *
 * @param {Object} apiConfig - Must contain { baseSearchQuery: string }.
 * @param {number} [maxResults=50] - Max results to return.
 * @returns {Promise<Array>} Raw YouTube search result items.
 */
async function search(apiConfig, maxResults = DEFAULT_SEARCH_RESULTS) {
  const query = (apiConfig && apiConfig.baseSearchQuery) || '';
  if (!query || query.trim().length === 0) {
    console.warn('YouTube search: empty query, returning empty results.');
    return [];
  }

  // Build URL first: missing API key throws before any quota or network activity.
  const url = buildUrl('/search', {
    part: 'snippet,id',
    q: query.trim(),
    type: 'video',
    maxResults: Math.min(Math.max(1, maxResults), DEFAULT_SEARCH_RESULTS),
    relevanceLanguage: 'en',
    order: 'relevance',
  });

  // Track quota: search.list = 100 units per request.
  assertQuota('search.list', 100);
  recordQuota('search', 100);

  try {
    const data = await apiFetch(url);
    return data.items || [];
  } catch (error) {
    if (isPropagatedError(error)) throw error;
    // Quota exceeded reported by the API — re-throw with clear context.
    if (error.message?.toLowerCase().includes('quota') || error.status === 403) {
      throw error;
    }
    console.error('YouTube search adapter error:', error.message);
    return [];
  }
}

/**
 * Fetch video details by ID (batched, max 50 per request).
 * Each batch request costs exactly 1 quota unit.
 *
 * @param {Object} apiConfig - Not used beyond key validation.
 * @param {string[]} videoIds - YouTube video IDs.
 * @returns {Promise<Array>} YouTube video resource objects.
 */
async function videosById(apiConfig, videoIds) {
  if (!videoIds || videoIds.length === 0) return [];

  const results = [];

  for (let i = 0; i < videoIds.length; i += MAX_VIDEOS_BATCH) {
    const batch = videoIds.slice(i, i + MAX_VIDEOS_BATCH);
    const idsParam = batch.join(',');

    const url = buildUrl('/videos', {
      part: 'snippet,contentDetails,statistics',
      id: idsParam,
    });

    // Track quota: videos.list = 1 unit per REQUEST (not per ID).
    assertQuota('videos.list', 1);
    recordQuota('videos', 1);

    try {
      const data = await apiFetch(url);
      if (data.items) results.push(...data.items);
    } catch (error) {
      if (isPropagatedError(error)) throw error;
      console.error('YouTube videos-by-id adapter error:', error.message);
    }
  }

  return results;
}

/**
 * Fetch playlist items from a YouTube playlist, following pagination.
 * Each page request costs exactly 1 quota unit and is counted separately.
 *
 * @param {Object} apiConfig - Not used beyond key validation.
 * @param {string} playlistId - YouTube playlist ID.
 * @param {number} [maxResults=50] - Max items to return.
 * @returns {Promise<Array>} YouTube playlistItem resources in playlist order.
 */
async function playlistItems(apiConfig, playlistId, maxResults = DEFAULT_PLAYLIST_ITERESULTS) {
  if (!playlistId) return [];

  const target = Math.max(1, Math.min(maxResults || DEFAULT_PLAYLIST_ITERESULTS, MAX_SYNC_RESULTS));
  const pageSize = Math.min(target, DEFAULT_PLAYLIST_ITERESULTS);
  const items = [];
  let pageToken = null;
  let pageCount = 0;
  const maxPages = Math.ceil(target / pageSize) + 1;
  const seenTokens = new Set();

  while (items.length < target && pageCount < maxPages) {
    const params = {
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: pageSize,
    };
    if (pageToken) params.pageToken = pageToken;

    const url = buildUrl('/playlistItems', params);

    // Track quota: playlistItems.list = 1 unit per page request.
    assertQuota('playlistItems.list', 1);
    recordQuota('playlistItems', 1);

    let data;
    try {
      data = await apiFetch(url);
    } catch (error) {
      if (isPropagatedError(error)) throw error;
      console.error('YouTube playlistItems adapter error:', error.message);
      break;
    }

    pageCount++;
    const pageItems = data.items || [];
    items.push(...pageItems);

    const nextToken = data.nextPageToken;
    if (!nextToken || !pageItems.length || seenTokens.has(nextToken)) break;
    seenTokens.add(nextToken);
    pageToken = nextToken;
  }

  return items.slice(0, target);
}

/**
 * Fetch a playlist's metadata.
 *
 * @param {Object} apiConfig - Not used beyond key validation.
 * @param {string} playlistId - YouTube playlist ID.
 * @returns {Promise<Object>} YouTube playlist resource (kind: youtube#playlist).
 */
async function playlistsById(apiConfig, playlistId) {
  if (!playlistId) return {};

  const url = buildUrl('/playlists', {
    part: 'snippet,contentDetails,statistics',
    id: playlistId,
  });

  // Track quota: playlists.list = 1 unit per request.
  assertQuota('playlists.list', 1);
  recordQuota('playlists', 1);

  try {
    const data = await apiFetch(url);
    if (data.items && data.items.length > 0) return data.items[0];
    return {};
  } catch (error) {
    if (isPropagatedError(error)) throw error;
    console.error('YouTube playlists-by-id adapter error:', error.message);
    return {};
  }
}

function pickThumbnail(thumbnails) {
  if (!thumbnails) return null;
  return thumbnails.high?.url || thumbnails.medium?.url || thumbnails.default?.url || null;
}

/**
 * Normalize a YouTube search result item into a DiscoveryRecord payload.
 * Search results are always normalized as individual videos (contentType: 'video').
 * Never classify a search result as a playlist from `youtube#playlistVideo`.
 *
 * @param {Object} raw - YouTube search result item.
 * @param {string} provider - Provider name string.
 * @returns {Object|null} Canonical payload for DiscoveryRecord, or null if unusable.
 */
function normalizeSearchResult(raw, provider) {
  const kind = raw?.id?.kind;
  // Only genuine video search results are accepted; ignore playlist/playlistVideo kinds.
  if (kind && kind !== 'youtube#video') return null;

  const videoId = raw?.id?.videoId;
  if (!videoId) return null;

  const snippet = raw.snippet || {};
  const externalUrl = `https://www.youtube.com/watch?v=${videoId}`;

  return {
    title: snippet.title || 'Untitled',
    description: snippet.description || null,
    skills: [],
    provider,
    publishedDate: snippet.publishedAt ? new Date(snippet.publishedAt) : null,
    contentType: 'video',
    externalId: videoId,
    externalUrl,
    canonicalUrl: externalUrl,
    metadata: {
      rawChannelTitle: snippet.channelTitle || null,
      rawChannelId: snippet.channelId || null,
      rawPublishDate: snippet.publishedAt || null,
      rawThumbnails: snippet.thumbnails || null,
    }
  };
}

/**
 * Normalize a YouTube video resource (from videos.list) into a DiscoveryRecord payload.
 *
 * @param {Object} raw - YouTube video resource (kind: youtube#video).
 * @param {string} provider - Provider name string.
 * @returns {Object|null} Canonical payload for DiscoveryRecord.
 */
function normalizeVideoResource(raw, provider) {
  if (!raw || !raw.id) return null;
  if (raw.kind && raw.kind !== 'youtube#video') return null;

  const snippet = raw.snippet || {};
  const contentDetails = raw.contentDetails || {};
  const statistics = raw.statistics || {};

  const durationIso = contentDetails.duration || null;
  const durationSeconds = parseIsoDuration(durationIso);
  const durationValid = isValidLessonDuration(durationIso);

  let viewCount = null;
  if (statistics.viewCount !== undefined && statistics.viewCount !== null) {
    const parsed = parseInt(statistics.viewCount, 10);
    viewCount = Number.isNaN(parsed) ? null : parsed;
  }

  const videoId = raw.id;
  const externalUrl = `https://www.youtube.com/watch?v=${videoId}`;

  return {
    title: snippet.title || 'Untitled',
    description: snippet.description || null,
    skills: [],
    provider,
    publishedDate: snippet.publishedAt ? new Date(snippet.publishedAt) : null,
    contentType: 'video',
    externalId: videoId,
    externalUrl,
    canonicalUrl: externalUrl,
    metadata: {
      durationIso,
      durationSeconds,
      durationValid,
      viewCount,
      definition: snippet.definition || null,
      caption: snippet.caption || null,
      licensable: snippet.licensable ?? null,
      contentRating: snippet.contentRating || null,
      channelId: snippet.channelId || null,
      channelTitle: snippet.channelTitle || null,
    }
  };
}

/**
 * Normalize a YouTube playlist resource (from playlists.list) into a DiscoveryRecord payload.
 *
 * @param {Object} raw - YouTube playlist resource (kind: youtube#playlist).
 * @param {string} provider - Provider name string.
 * @returns {Object|null} Canonical payload for DiscoveryRecord.
 */
function normalizePlaylistResource(raw, provider) {
  if (!raw || !raw.id) return null;
  if (raw.kind && raw.kind !== 'youtube#playlist') return null;

  const snippet = raw.snippet || {};
  const contentDetails = raw.contentDetails || {};
  const statistics = raw.statistics || {};

  let itemCount = 0;
  if (contentDetails.itemCount !== undefined && contentDetails.itemCount !== null) {
    const parsed = parseInt(contentDetails.itemCount, 10);
    itemCount = Number.isNaN(parsed) ? 0 : parsed;
  }

  let viewCount = null;
  if (statistics.viewCount !== undefined && statistics.viewCount !== null) {
    const parsed = parseInt(statistics.viewCount, 10);
    viewCount = Number.isNaN(parsed) ? null : parsed;
  }

  const playlistId = raw.id;
  const externalUrl = `https://www.youtube.com/playlist?list=${playlistId}`;

  return {
    title: snippet.title || 'Untitled Playlist',
    description: snippet.description || null,
    skills: [],
    provider,
    publishedDate: snippet.publishedAt ? new Date(snippet.publishedAt) : null,
    contentType: 'playlist',
    externalId: playlistId,
    externalUrl,
    canonicalUrl: externalUrl,
    metadata: {
      channelId: snippet.channelId || null,
      channelTitle: snippet.channelTitle || null,
      itemCount,
      videoCount: itemCount,
      viewCount,
      rawThumbnails: snippet.thumbnails || null,
    }
  };
}

/** ---------------------------------------------------------------------------
 *  Discovery workflow: fetch + normalize.
 *  Public functions used by the discovery service.
 * --------------------------------------------------------------------------- */

/**
 * Search YouTube for educational videos matching a topic.
 *
 * @param {Object} apiConfig - Must contain { baseSearchQuery: string }.
 * @param {number} [maxResults=50] - Max results to return.
 * @returns {Promise<Array>} Canonical DiscoveryRecord payloads (contentType: 'video').
 */
async function discoverVideos(apiConfig, maxResults = DEFAULT_SEARCH_RESULTS) {
  const rawItems = await search(apiConfig, maxResults);
  const records = [];

  for (const raw of rawItems) {
    try {
      const record = normalizeSearchResult(raw, 'YouTube');
      if (!record || !record.externalId) continue;
      records.push(record);
    } catch (err) {
      console.error('YouTube video normalization error:', err.message);
    }
  }

  return records;
}

const UNAVAILABLE_TITLES = new Set(['deleted video', 'private video', 'unavailable video']);

/**
 * Discover a YouTube playlist and normalize its ordered lesson sequence.
 *
 * @param {string} playlistId - YouTube playlist ID.
 * @param {Object} apiConfig - Not used beyond key validation.
 * @param {number} [maxItems=200] - Max playlist items to fetch.
 * @returns {Promise<Array>} Canonical DiscoveryRecord payloads:
 *  - The playlist itself (contentType: 'playlist').
 *  - Each available lesson video (contentType: 'video') in playlist order.
 *  Deleted/private/unavailable lessons are skipped.
 */
async function discoverPlaylist(playlistId, apiConfig, maxItems = MAX_SYNC_RESULTS) {
  if (!playlistId) return [];

  const limit = Math.max(1, Math.min(maxItems || MAX_SYNC_RESULTS, MAX_SYNC_RESULTS));

  // 1) Playlist metadata (playlists.list -> youtube#playlist).
  const playlistMeta = await playlistsById(apiConfig, playlistId);
  const records = [];

  if (playlistMeta && playlistMeta.id) {
    const playlistRecord = normalizePlaylistResource(playlistMeta, 'YouTube');
    if (playlistRecord) records.push(playlistRecord);
  }

  // 2) Playlist items (playlistItems.list -> youtube#playlistItem).
  const items = await playlistItems(apiConfig, playlistId, limit);
  let position = 0;

  for (const raw of items) {
    try {
      if (!raw) continue;
      // Ignore resources that are not genuine playlist items.
      if (raw.kind && raw.kind !== 'youtube#playlistItem') continue;

      const resource = raw.snippet?.resourceId || {};
      if (resource.kind && resource.kind !== 'youtube#video') continue;

      const videoId = resource.videoId || raw.contentDetails?.videoId;
      if (!videoId) continue;

      const rawTitle = raw.snippet?.title || '';
      if (UNAVAILABLE_TITLES.has(rawTitle.trim().toLowerCase())) continue;

      const videoResource = {
        kind: 'youtube#video',
        id: videoId,
        snippet: {
          title: rawTitle || 'Lesson',
          description: raw.snippet?.description || null,
          channelTitle: raw.snippet?.channelTitle || null,
          channelId: raw.snippet?.channelId || null,
          publishedAt: raw.snippet?.publishedAt || null,
          thumbnails: raw.snippet?.thumbnails || null,
        },
        contentDetails: {
          duration: raw.contentDetails?.duration || null,
        },
        statistics: {
          viewCount: raw.statistics?.viewCount,
        },
      };

      const videoRecord = normalizeVideoResource(videoResource, 'YouTube');
      if (!videoRecord) continue;

      position++;
      videoRecord.metadata = {
        ...videoRecord.metadata,
        playlistId,
        playlistItemId: raw.id || null,
        playlistPosition: position,
        rawPosition: raw.snippet?.position ?? null,
      };
      records.push(videoRecord);
    } catch (err) {
      console.error('YouTube playlist item error:', err.message);
    }
  }

  return records;
}

/**
 * Full YouTube sync: search-based video discovery + optional playlist discovery.
 *
 * @param {Object} apiConfig - Configuration: { baseSearchQuery?, playlistId?, playlistIds? }.
 * @param {Object} [options] - { maxSearchResults, maxPlaylistItems }.
 * @returns {Promise<Object>} Sync result: { imported, skipped, errors, records, success }.
 */
async function syncYouTube(apiConfig, options = {}) {
  const maxSearchResults = options.maxSearchResults ?? DEFAULT_SEARCH_RESULTS;
  const maxPlaylistItems = options.maxPlaylistItems ?? MAX_SYNC_RESULTS;

  let totalErrors = 0;
  const records = [];

  // 1) Search-based video discovery.
  const searchQuery = apiConfig && apiConfig.baseSearchQuery;
  if (searchQuery && String(searchQuery).trim()) {
    try {
      const searchRecords = await discoverVideos(apiConfig, maxSearchResults);
      records.push(...searchRecords);
    } catch (error) {
      if (isPropagatedError(error)) throw error;
      console.error('YouTube search sync error:', error.message);
      totalErrors++;
    }
  }

  // 2) Playlist discovery for explicitly configured playlist IDs.
  const playlistIds = [];
  if (apiConfig && apiConfig.playlistId) playlistIds.push(apiConfig.playlistId);
  if (apiConfig && apiConfig.playlistIds) {
    for (const id of String(apiConfig.playlistIds).split(',')) {
      const trimmed = id.trim();
      if (trimmed && !playlistIds.includes(trimmed)) playlistIds.push(trimmed);
    }
  }

  for (const playlistId of playlistIds) {
    try {
      const playlistRecords = await discoverPlaylist(playlistId, apiConfig, maxPlaylistItems);
      records.push(...playlistRecords);
    } catch (error) {
      if (isPropagatedError(error)) throw error;
      console.error('YouTube playlist sync error:', error.message);
      totalErrors++;
    }
  }

  return {
    imported: records.length,
    skipped: 0,
    errors: totalErrors,
    records,
    success: totalErrors === 0
  };
}

// ============================================================================
// Exports
// ============================================================================

module.exports = {
  buildUrl,
  apiFetch,
  search,
  videosById,
  playlistItems,
  playlistsById,
  normalizeSearchResult,
  normalizeVideoResource,
  normalizePlaylistResource,
  discoverVideos,
  discoverPlaylist,
  syncYouTube,
  quotaStats,
  quotaRemaining,
  quotaSummary,
  resetQuotaStats,
  totalUnitsUsed,
  isQuotaExhausted,
  parseIsoDuration,
  isValidLessonDuration,
  formatDurationSeconds,
  getApiKey,
};

// Backwards-compatible dynamic property: never caches a secret.
Object.defineProperty(module.exports, 'YOUTUBE_API_KEY', {
  enumerable: true,
  get: getApiKey,
});
