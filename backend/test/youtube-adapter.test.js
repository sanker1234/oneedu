const test = require('node:test');
const assert = require('node:assert/strict');

const adapter = require('../adapters/youtubeDataApi');

const ORIGINAL_FETCH = globalThis.fetch;
const ORIGINAL_KEY = process.env.YOUTUBE_API_KEY;
const TEST_KEY = 'test-youtube-key-do-not-log';

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body)
  };
}

function installFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const urlString = String(url);
    calls.push({ url: urlString, options });
    return handler(urlString, options, calls.length);
  };
  return calls;
}

function searchItem(videoId, title = 'Lesson') {
  return {
    kind: 'youtube#searchResult',
    id: { kind: 'youtube#video', videoId },
    snippet: {
      title,
      description: 'desc',
      channelTitle: 'Channel',
      channelId: 'UC123',
      publishedAt: '2024-01-02T03:04:05Z',
      thumbnails: { high: { url: 'https://i.ytimg.com/vi/x/hq.jpg' } }
    }
  };
}

function playlistResource(id = 'PL123', itemCount = 3) {
  return {
    kind: 'youtube#playlist',
    id,
    snippet: {
      title: 'React Playlist',
      description: 'A playlist',
      channelTitle: 'Channel',
      channelId: 'UC123',
      publishedAt: '2024-02-03T04:05:06Z',
      thumbnails: { high: { url: 'https://i.ytimg.com/vi/x/hq.jpg' } }
    },
    contentDetails: { itemCount },
    statistics: { viewCount: '42' }
  };
}

function playlistItem(videoId, title, position) {
  return {
    kind: 'youtube#playlistItem',
    id: `item-${position}`,
    snippet: {
      title,
      position,
      channelTitle: 'Channel',
      channelId: 'UC123',
      publishedAt: '2024-02-03T04:05:06Z',
      resourceId: { kind: 'youtube#video', videoId }
    },
    contentDetails: { videoId }
  };
}

test.beforeEach(() => {
  process.env.YOUTUBE_API_KEY = TEST_KEY;
  adapter.resetQuotaStats();
});

test.afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  if (ORIGINAL_KEY === undefined) delete process.env.YOUTUBE_API_KEY;
  else process.env.YOUTUBE_API_KEY = ORIGINAL_KEY;
  adapter.resetQuotaStats();
});

test('missing API key: buildUrl throws before constructing URL and never exposes a key', () => {
  delete process.env.YOUTUBE_API_KEY;
  assert.throws(
    () => adapter.buildUrl('/search', { q: 'react' }),
    err => err.code === 'MISSING_API_KEY' && /not configured/i.test(err.message)
  );
  assert.equal(adapter.getApiKey(), null);
});

test('missing API key: no network request is attempted by any adapter entry point', async () => {
  delete process.env.YOUTUBE_API_KEY;
  const calls = installFetch(() => {
    throw new Error('network must not be called');
  });

  await assert.rejects(() => adapter.search({ baseSearchQuery: 'react' }), err => err.code === 'MISSING_API_KEY');
  await assert.rejects(() => adapter.videosById({}, ['vid1']), err => err.code === 'MISSING_API_KEY');
  await assert.rejects(() => adapter.playlistItems({}, 'PL123'), err => err.code === 'MISSING_API_KEY');
  await assert.rejects(() => adapter.playlistsById({}, 'PL123'), err => err.code === 'MISSING_API_KEY');
  await assert.rejects(() => adapter.discoverVideos({ baseSearchQuery: 'react' }), err => err.code === 'MISSING_API_KEY');
  await assert.rejects(() => adapter.discoverPlaylist('PL123', {}), err => err.code === 'MISSING_API_KEY');
  await assert.rejects(
    () => adapter.syncYouTube({ baseSearchQuery: 'react', playlistId: 'PL123' }),
    err => err.code === 'MISSING_API_KEY'
  );

  assert.equal(calls.length, 0, 'no HTTP request should be made without an API key');
  assert.equal(adapter.totalUnitsUsed(), 0, 'quota must not be consumed without a key');
});

test('missing API key error/log output never contains a previously configured key', async () => {
  const logs = [];
  const originalError = console.error;
  const originalWarn = console.warn;
  const originalLog = console.log;
  console.error = (...args) => logs.push(args.join(' '));
  console.warn = (...args) => logs.push(args.join(' '));
  console.log = (...args) => logs.push(args.join(' '));

  try {
    process.env.YOUTUBE_API_KEY = TEST_KEY;
    adapter.buildUrl('/search', { q: 'x' });
    delete process.env.YOUTUBE_API_KEY;
    await assert.rejects(() => adapter.search({ baseSearchQuery: 'react' }));
  } finally {
    console.error = originalError;
    console.warn = originalWarn;
    console.log = originalLog;
  }

  assert.equal(logs.some(line => line.includes(TEST_KEY)), false);
});

test('quota accounting: search.list costs 100 units per request regardless of result count', async () => {
  const calls = installFetch(() => jsonResponse({
    items: [searchItem('a'), searchItem('b'), searchItem('c')]
  }));

  const items = await adapter.search({ baseSearchQuery: 'react' }, 50);
  assert.equal(items.length, 3);
  assert.equal(calls.length, 1);
  assert.equal(adapter.quotaStats.requests.search, 1);
  assert.equal(adapter.quotaStats.units.search, 100);
  assert.equal(adapter.quotaRemaining(), 9900);
  assert.match(calls[0].url, /\/search\?/);
});

test('quota accounting: videos.list costs 1 unit per request, not per video ID', async () => {
  const calls = installFetch(url => {
    const ids = new URL(url).searchParams.get('id').split(',');
    return jsonResponse({
      items: ids.map(id => ({ kind: 'youtube#video', id, snippet: { title: id } }))
    });
  });

  const items = await adapter.videosById({}, ['v1', 'v2', 'v3', 'v4', 'v5']);
  assert.equal(items.length, 5);
  assert.equal(calls.length, 1);
  assert.equal(adapter.quotaStats.requests.videos, 1);
  assert.equal(adapter.quotaStats.units.videos, 1);
  assert.equal(adapter.quotaRemaining(), 9999);
});

test('quota accounting: videos.list batches over 50 IDs into separate 1-unit requests', async () => {
  const ids = Array.from({ length: 60 }, (_, i) => `v${i}`);
  const calls = installFetch(() => jsonResponse({ items: [] }));

  await adapter.videosById({}, ids);
  assert.equal(calls.length, 2);
  assert.equal(adapter.quotaStats.requests.videos, 2);
  assert.equal(adapter.quotaStats.units.videos, 2);
});

test('quota accounting: playlists.list and playlistItems.list cost 1 unit per request', async () => {
  const calls = installFetch(url => {
    if (url.includes('/playlists?')) {
      return jsonResponse({ items: [playlistResource('PL123')] });
    }
    if (url.includes('/playlistItems?')) {
      return jsonResponse({ items: [playlistItem('v1', 'One', 0)] });
    }
    throw new Error(`unexpected URL ${url}`);
  });

  const meta = await adapter.playlistsById({}, 'PL123');
  assert.equal(meta.id, 'PL123');
  const items = await adapter.playlistItems({}, 'PL123');
  assert.equal(items.length, 1);

  assert.equal(calls.length, 2);
  assert.equal(adapter.quotaStats.requests.playlists, 1);
  assert.equal(adapter.quotaStats.units.playlists, 1);
  assert.equal(adapter.quotaStats.requests.playlistItems, 1);
  assert.equal(adapter.quotaStats.units.playlistItems, 1);
  assert.equal(adapter.totalUnitsUsed(), 2);
});

test('quota accounting: pagination requests are counted separately per page', async () => {
  const calls = installFetch(url => {
    const parsed = new URL(url);
    const token = parsed.searchParams.get('pageToken');
    const pageSize = Number(parsed.searchParams.get('maxResults'));
    assert.equal(pageSize, 50);

    if (!token) {
      return jsonResponse({
        items: Array.from({ length: 50 }, (_, i) => playlistItem(`p1-${i}`, `Lesson ${i}`, i)),
        nextPageToken: 'TOKEN_2'
      });
    }
    if (token === 'TOKEN_2') {
      return jsonResponse({
        items: Array.from({ length: 50 }, (_, i) => playlistItem(`p2-${i}`, `Lesson ${50 + i}`, 50 + i)),
        nextPageToken: 'TOKEN_3'
      });
    }
    if (token === 'TOKEN_3') {
      return jsonResponse({
        items: Array.from({ length: 20 }, (_, i) => playlistItem(`p3-${i}`, `Lesson ${100 + i}`, 100 + i))
      });
    }
    throw new Error(`unexpected pageToken ${token}`);
  });

  const items = await adapter.playlistItems({}, 'PL123', 120);
  assert.equal(items.length, 120);
  assert.equal(calls.length, 3);
  assert.equal(adapter.quotaStats.requests.playlistItems, 3);
  assert.equal(adapter.quotaStats.units.playlistItems, 3);
  assert.match(calls[1].url, /pageToken=TOKEN_2/);
  assert.match(calls[2].url, /pageToken=TOKEN_3/);
});

test('quota exhaustion: requests stop before network when configured budget is exhausted', async () => {
  adapter.resetQuotaStats({ dailyBudget: 150 });
  const calls = installFetch(() => jsonResponse({ items: [] }));

  await adapter.search({ baseSearchQuery: 'first' });
  assert.equal(calls.length, 1);
  assert.equal(adapter.quotaRemaining(), 50);

  await assert.rejects(
    () => adapter.search({ baseSearchQuery: 'second' }),
    err => err.code === 'QUOTA_EXHAUSTED'
  );
  assert.equal(calls.length, 1, 'exhausted quota must not trigger another HTTP request');
  assert.equal(adapter.quotaStats.requests.search, 1);
  assert.equal(adapter.quotaStats.units.search, 100);
  assert.equal(adapter.isQuotaExhausted(), false);

  // 50 remaining is enough for 1-unit requests, but not for another 100-unit search.
  await adapter.playlistsById({}, 'PL123');
  assert.equal(calls.length, 2);
  assert.equal(adapter.quotaRemaining(), 49);
});

test('quota exhaustion: zero budget blocks all endpoints before any HTTP request', async () => {
  adapter.resetQuotaStats({ dailyBudget: 0 });
  const calls = installFetch(() => jsonResponse({ items: [] }));

  await assert.rejects(() => adapter.playlistsById({}, 'PL123'), err => err.code === 'QUOTA_EXHAUSTED');
  await assert.rejects(() => adapter.videosById({}, ['v1']), err => err.code === 'QUOTA_EXHAUSTED');
  await assert.rejects(() => adapter.playlistItems({}, 'PL123'), err => err.code === 'QUOTA_EXHAUSTED');
  await assert.rejects(() => adapter.search({ baseSearchQuery: 'react' }), err => err.code === 'QUOTA_EXHAUSTED');
  assert.equal(calls.length, 0);
  assert.equal(adapter.isQuotaExhausted(), true);
});

test('quotaSummary reports requests, units, total, remaining and exhaustion', async () => {
  installFetch(() => jsonResponse({ items: [searchItem('a')] }));
  await adapter.search({ baseSearchQuery: 'react' });

  const summary = adapter.quotaSummary();
  assert.deepEqual(summary.requests, { search: 1, videos: 0, playlists: 0, playlistItems: 0 });
  assert.deepEqual(summary.units, { search: 100, videos: 0, playlists: 0, playlistItems: 0 });
  assert.equal(summary.totalUnits, 100);
  assert.equal(summary.dailyBudget, 10000);
  assert.equal(summary.remaining, 9900);
  assert.equal(summary.exhausted, false);
});

test('classification: search results are always videos; youtube#playlistVideo is never a playlist', () => {
  const video = adapter.normalizeSearchResult(searchItem('vid123', 'React Hooks'), 'YouTube');
  assert.equal(video.contentType, 'video');
  assert.equal(video.externalId, 'vid123');
  assert.equal(video.externalUrl, 'https://www.youtube.com/watch?v=vid123');
  assert.equal(video.canonicalUrl, video.externalUrl);
  assert.equal(video.publishedDate instanceof Date, true);

  const playlistVideo = adapter.normalizeSearchResult({
    kind: 'youtube#searchResult',
    id: { kind: 'youtube#playlistVideo', playlistId: 'PL999', videoId: 'vid999' },
    snippet: { title: 'Playlist item' }
  }, 'YouTube');
  assert.equal(playlistVideo, null, 'youtube#playlistVideo must not become a playlist record');

  const playlistSearch = adapter.normalizeSearchResult({
    kind: 'youtube#searchResult',
    id: { kind: 'youtube#playlist', playlistId: 'PL999' },
    snippet: { title: 'Playlist result' }
  }, 'YouTube');
  assert.equal(playlistSearch, null);
});

test('classification: playlist resource normalization uses youtube#playlist metadata and itemCount', () => {
  const record = adapter.normalizePlaylistResource(playlistResource('PL123', 7), 'YouTube');
  assert.equal(record.contentType, 'playlist');
  assert.equal(record.externalId, 'PL123');
  assert.equal(record.externalUrl, 'https://www.youtube.com/playlist?list=PL123');
  assert.equal(record.canonicalUrl, record.externalUrl);
  assert.equal(record.metadata.itemCount, 7);
  assert.equal(record.metadata.videoCount, 7);
  assert.equal(record.metadata.viewCount, 42);

  const wrongKind = adapter.normalizePlaylistResource({
    ...playlistResource('PL123'),
    kind: 'youtube#playlistVideo'
  }, 'YouTube');
  assert.equal(wrongKind, null, 'youtube#playlistVideo is not a playlist resource');
});

test('discoverPlaylist: retrieves metadata and items, preserves order, skips deleted/unavailable lessons', async () => {
  const calls = installFetch(url => {
    if (url.includes('/playlists?')) {
      return jsonResponse({ items: [playlistResource('PL123', 3)] });
    }
    if (url.includes('/playlistItems?')) {
      return jsonResponse({
        items: [
          playlistItem('vid-c', 'Third lesson', 0),
          playlistItem('vid-a', 'First lesson', 1),
          {
            kind: 'youtube#playlistItem',
            id: 'item-deleted',
            snippet: {
              title: 'Deleted video',
              resourceId: { kind: 'youtube#video', videoId: 'gone1' }
            }
          },
          playlistItem('vid-b', 'Second lesson', 2),
          {
            kind: 'youtube#playlistItem',
            id: 'item-missing',
            snippet: { title: 'Missing resource', resourceId: {} }
          },
          playlistItem('vid-private', 'Private video', 3),
          {
            kind: 'youtube#playlistItem',
            id: 'item-not-video',
            snippet: {
              title: 'Channel item',
              resourceId: { kind: 'youtube#channel', channelId: 'UC1' }
            }
          }
        ]
      });
    }
    throw new Error(`unexpected URL ${url}`);
  });

  const records = await adapter.discoverPlaylist('PL123', {});
  assert.equal(calls.length, 2);

  const playlistRecords = records.filter(r => r.contentType === 'playlist');
  const videoRecords = records.filter(r => r.contentType === 'video');
  assert.equal(playlistRecords.length, 1);
  assert.equal(playlistRecords[0].externalId, 'PL123');
  assert.equal(playlistRecords[0].title, 'React Playlist');

  // API order is preserved as returned; deleted/private/missing/non-video are skipped.
  assert.deepEqual(videoRecords.map(r => r.externalId), ['vid-c', 'vid-a', 'vid-b']);
  assert.deepEqual(videoRecords.map(r => r.metadata.playlistPosition), [1, 2, 3]);
  assert.equal(videoRecords.every(r => r.metadata.playlistId === 'PL123'), true);
  assert.equal(videoRecords.every(r => r.contentType === 'video'), true);
  assert.equal(videoRecords.some(r => r.externalId === 'gone1'), false);
  assert.equal(videoRecords.some(r => r.externalId === 'vid-private'), false);

  // Quota: 1 playlists.list + 1 playlistItems.list
  assert.equal(adapter.quotaStats.requests.playlists, 1);
  assert.equal(adapter.quotaStats.units.playlists, 1);
  assert.equal(adapter.quotaStats.requests.playlistItems, 1);
  assert.equal(adapter.quotaStats.units.playlistItems, 1);
});

test('discoverPlaylist: paginates playlist items and counts each page separately', async () => {
  const calls = installFetch(url => {
    if (url.includes('/playlists?')) {
      return jsonResponse({ items: [playlistResource('PLPAGE', 60)] });
    }
    const parsed = new URL(url);
    if (!parsed.searchParams.get('pageToken')) {
      return jsonResponse({
        items: Array.from({ length: 50 }, (_, i) => playlistItem(`v${i}`, `Lesson ${i}`, i)),
        nextPageToken: 'NEXT'
      });
    }
    return jsonResponse({
      items: Array.from({ length: 10 }, (_, i) => playlistItem(`v${50 + i}`, `Lesson ${50 + i}`, 50 + i))
    });
  });

  const records = await adapter.discoverPlaylist('PLPAGE', {}, 60);
  const videos = records.filter(r => r.contentType === 'video');
  assert.equal(videos.length, 60);
  assert.equal(videos[0].externalId, 'v0');
  assert.equal(videos[59].externalId, 'v59');
  assert.equal(videos[59].metadata.playlistPosition, 60);
  assert.equal(calls.length, 3); // playlists.list + 2 playlistItems pages
  assert.equal(adapter.quotaStats.requests.playlists, 1);
  assert.equal(adapter.quotaStats.requests.playlistItems, 2);
  assert.equal(adapter.quotaStats.units.playlistItems, 2);
});

test('syncYouTube: supports search and explicit playlist discovery', async () => {
  const calls = installFetch(url => {
    if (url.includes('/search?')) {
      return jsonResponse({ items: [searchItem('searchVid', 'Search Lesson')] });
    }
    if (url.includes('/playlists?')) {
      return jsonResponse({ items: [playlistResource('PLSYNC', 1)] });
    }
    if (url.includes('/playlistItems?')) {
      return jsonResponse({ items: [playlistItem('lessonVid', 'Lesson 1', 0)] });
    }
    throw new Error(`unexpected URL ${url}`);
  });

  const result = await adapter.syncYouTube({ baseSearchQuery: 'node', playlistId: 'PLSYNC' });
  assert.equal(result.success, true);
  assert.equal(result.errors, 0);
  assert.deepEqual(
    result.records.map(r => [r.contentType, r.externalId]),
    [
      ['video', 'searchVid'],
      ['playlist', 'PLSYNC'],
      ['video', 'lessonVid']
    ]
  );
  assert.equal(calls.length, 3);
  assert.equal(adapter.quotaStats.requests.search, 1);
  assert.equal(adapter.quotaStats.requests.playlists, 1);
  assert.equal(adapter.quotaStats.requests.playlistItems, 1);
  assert.equal(adapter.totalUnitsUsed(), 102);
});
