const test = require('node:test');
const assert = require('node:assert/strict');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const { createAdmin, createUser } = require('./factories');
const DiscoverySource = require('../../models/DiscoverySource');
const DiscoveryRecord = require('../../models/DiscoveryRecord');
const adapter = require('../../adapters/youtubeDataApi');

setupTestHooks();

const ORIGINAL_FETCH = globalThis.fetch;
const ORIGINAL_KEY = process.env.YOUTUBE_API_KEY;
const TEST_KEY = 'integration-test-youtube-key';

function jsonResponse(body) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body)
  };
}

function searchItem(videoId, title) {
  return {
    kind: 'youtube#searchResult',
    id: { kind: 'youtube#video', videoId },
    snippet: {
      title,
      description: `${title} description`,
      channelTitle: 'Test Channel',
      channelId: 'UC-test',
      publishedAt: '2024-01-02T03:04:05Z',
      thumbnails: { high: { url: 'https://i.ytimg.com/vi/x/hq.jpg' } }
    }
  };
}

function installMockYouTube(handlers = {}) {
  const calls = [];
  globalThis.fetch = async (url) => {
    const urlString = String(url);
    calls.push(urlString);
    if (urlString.includes('/search?')) {
      const items = typeof handlers.search === 'function' ? handlers.search(urlString) : (handlers.search || []);
      return jsonResponse({ items });
    }
    if (urlString.includes('/playlists?')) {
      return jsonResponse({ items: handlers.playlists || [] });
    }
    if (urlString.includes('/playlistItems?')) {
      return jsonResponse({ items: handlers.playlistItems || [] });
    }
    if (urlString.includes('/videos?')) {
      return jsonResponse({ items: [] });
    }
    throw new Error(`Unexpected mocked URL: ${urlString}`);
  };
  return calls;
}

async function adminHeaders() {
  return authHeader(await createAdmin());
}

async function studentHeaders() {
  return authHeader(await createUser());
}

async function createSourceViaApi(headers, payload = {}) {
  const response = await api()
    .post('/api/discovery/sources')
    .set(headers)
    .send({
      sourceName: `YouTube ${Math.random().toString(36).slice(2)}`,
      category: 'video',
      sourceType: 'youtube-data',
      apiConfig: { baseSearchQuery: 'react' },
      ...payload
    });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.data;
}

async function createSourceInDb(overrides = {}) {
  return DiscoverySource.create({
    sourceName: `DB Source ${Math.random().toString(36).slice(2)}`,
    category: 'video',
    sourceType: 'youtube-data',
    apiConfig: { baseSearchQuery: 'react' },
    ...overrides
  });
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

test('authorization: admin-only management/sync routes reject students; students can read approved feed', async () => {
  const admin = await adminHeaders();
  const student = await studentHeaders();
  const source = await createSourceInDb();
  const record = await DiscoveryRecord.create({
    source: source._id,
    externalId: 'vid-auth',
    externalUrl: 'https://www.youtube.com/watch?v=vid-auth',
    canonicalUrl: 'https://www.youtube.com/watch?v=vid-auth',
    contentType: 'video',
    title: 'Auth video',
    approvalStatus: 'pending',
    isActive: false
  });

  // Unauthenticated
  assert.equal((await api().get('/api/discovery/sources')).status, 401);
  assert.equal((await api().get('/api/discovery/approved')).status, 401);

  // Students are blocked from every admin route
  assert.equal((await api().get('/api/discovery/sources').set(student)).status, 403);
  assert.equal(
    (await api().post('/api/discovery/sources').set(student).send({
      sourceName: 'Blocked source',
      category: 'video',
      sourceType: 'youtube-data'
    })).status,
    403
  );
  assert.equal((await api().get(`/api/discovery/sources/${source._id}/sync`).set(student)).status, 403);
  assert.equal((await api().get('/api/discovery/pending').set(student)).status, 403);
  assert.equal((await api().post(`/api/discovery/pending/${record._id}/approve`).set(student)).status, 403);
  assert.equal((await api().post(`/api/discovery/pending/${record._id}/reject`).set(student)).status, 403);

  // Students can read the approved feed
  const feed = await api().get('/api/discovery/approved').set(student);
  assert.equal(feed.status, 200);
  assert.equal(Array.isArray(feed.body.data), true);

  // Admin can access management routes
  assert.equal((await api().get('/api/discovery/sources').set(admin)).status, 200);
  assert.equal((await api().get('/api/discovery/pending').set(admin)).status, 200);
});

test('missing API key: sync returns a clear configuration error and makes no HTTP request', async () => {
  const admin = await adminHeaders();
  const source = await createSourceViaApi(admin, { apiConfig: { baseSearchQuery: 'react' } });
  delete process.env.YOUTUBE_API_KEY;

  const calls = installMockYouTube();
  const response = await api()
    .get(`/api/discovery/sources/${source._id}/sync`)
    .set(admin);

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
  assert.match(response.body.message, /not configured/i);
  assert.equal(calls.length, 0);
  assert.equal(await DiscoveryRecord.countDocuments(), 0);
  assert.equal(adapter.totalUnitsUsed(), 0);
});

test('admin sync creates pending/inactive discoveries; approval exposes them to students; dedupe preserves provenance', async () => {
  const admin = await adminHeaders();
  const student = await studentHeaders();
  installMockYouTube({ search: [searchItem('vid-a', 'React A'), searchItem('vid-b', 'React B')] });

  const sourceA = await createSourceViaApi(admin, { apiConfig: { baseSearchQuery: 'react' } });
  const syncA = await api().get(`/api/discovery/sources/${sourceA._id}/sync`).set(admin);
  assert.equal(syncA.status, 200);
  assert.equal(syncA.body.data.imported, 2);

  const pending = await api().get('/api/discovery/pending').set(admin);
  assert.equal(pending.status, 200);
  assert.equal(pending.body.total, 2);
  assert.equal(pending.body.data.every(r => r.approvalStatus === 'pending' && r.isActive === false), true);

  // Nothing approved yet -> student feed is empty
  const emptyFeed = await api().get('/api/discovery/approved').set(student);
  assert.equal(emptyFeed.status, 200);
  assert.equal(emptyFeed.body.data.length, 0);

  // Approve all source A pending records
  for (const record of pending.body.data) {
    const approved = await api().post(`/api/discovery/pending/${record._id}/approve`).set(admin);
    assert.equal(approved.status, 200);
    assert.equal(approved.body.data.approvalStatus, 'approved');
    assert.equal(approved.body.data.isActive, true);
  }

  // Second source discovers the same vid-a via another search topic, plus vid-c
  installMockYouTube({ search: [searchItem('vid-a', 'React A (duplicate topic)'), searchItem('vid-c', 'React C')] });
  const sourceB = await createSourceViaApi(admin, { apiConfig: { baseSearchQuery: 'react advanced' } });
  const syncB = await api().get(`/api/discovery/sources/${sourceB._id}/sync`).set(admin);
  assert.equal(syncB.status, 200);
  assert.equal(syncB.body.data.imported, 2);

  const pendingB = await api().get('/api/discovery/pending').set(admin);
  assert.equal(pendingB.body.total, 2);
  for (const record of pendingB.body.data) {
    const approved = await api().post(`/api/discovery/pending/${record._id}/approve`).set(admin);
    assert.equal(approved.status, 200);
  }

  // DB keeps all 4 approved records (source provenance preserved for auditing)
  assert.equal(await DiscoveryRecord.countDocuments({ approvalStatus: 'approved', isActive: true }), 4);

  // Student feed shows the shared video only once, with provenance metadata
  const feed = await api().get('/api/discovery/approved').set(student);
  assert.equal(feed.status, 200);
  assert.equal(feed.body.data.length, 3);
  const videoIds = feed.body.data.map(r => r.externalId);
  assert.deepEqual(videoIds.slice().sort(), ['vid-a', 'vid-b', 'vid-c']);
  assert.equal(feed.body.data.every(r => r.approvalStatus === 'approved' && r.isActive === true), true);
  assert.equal(feed.body.deduplication.duplicatesRemoved, 1);
  assert.equal(feed.body.deduplication.provenance.length, 1);
  assert.equal(feed.body.deduplication.provenance[0].canonicalUrl, 'https://www.youtube.com/watch?v=vid-a');
  assert.ok(feed.body.deduplication.provenance[0].keptSource);
  assert.ok(feed.body.deduplication.provenance[0].duplicateSource);
  assert.notEqual(
    String(feed.body.deduplication.provenance[0].keptSource),
    String(feed.body.deduplication.provenance[0].duplicateSource)
  );

  // Typed student feed works
  const typed = await api().get('/api/discovery/approved/typed/video').set(student);
  assert.equal(typed.status, 200);
  assert.equal(typed.body.data.length, 3);
  const playlists = await api().get('/api/discovery/approved/typed/playlist').set(student);
  assert.equal(playlists.status, 200);
  assert.equal(playlists.body.data.length, 0);
  const badType = await api().get('/api/discovery/approved/typed/notatype').set(student);
  assert.equal(badType.status, 400);
});

test('student feed shows only approved AND active records', async () => {
  const student = await studentHeaders();
  const source = await createSourceInDb();

  const makeRecord = (externalId, approvalStatus, isActive) => DiscoveryRecord.create({
    source: source._id,
    externalId,
    externalUrl: `https://www.youtube.com/watch?v=${externalId}`,
    canonicalUrl: `https://www.youtube.com/watch?v=${externalId}`,
    contentType: 'video',
    title: externalId,
    approvalStatus,
    isActive
  });

  await makeRecord('approved-active', 'approved', true);
  await makeRecord('approved-inactive', 'approved', false);
  await makeRecord('pending-active', 'pending', true);
  await makeRecord('rejected-active', 'rejected', true);
  await makeRecord('pending-inactive', 'pending', false);

  const feed = await api().get('/api/discovery/approved').set(student);
  assert.equal(feed.status, 200);
  assert.deepEqual(feed.body.data.map(r => r.externalId), ['approved-active']);
});

test('re-sync preserves an approved record and does not consume quota on missing key', async () => {
  const admin = await adminHeaders();
  const source = await createSourceViaApi(admin, { apiConfig: { baseSearchQuery: 'react' } });

  installMockYouTube({ search: [searchItem('vid-keep', 'Original title')] });
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200);
  assert.equal(first.body.data.imported, 1);
  assert.equal(adapter.quotaStats.requests.search, 1);
  assert.equal(adapter.quotaStats.units.search, 100);

  const record = await DiscoveryRecord.findOne({ source: source._id, externalId: 'vid-keep' });
  record.approvalStatus = 'approved';
  record.isActive = true;
  record.title = 'Admin curated title';
  await record.save();

  installMockYouTube({ search: [searchItem('vid-keep', 'Provider changed title')] });
  const second = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(second.status, 200);
  assert.equal(second.body.data.imported, 0);
  assert.equal(second.body.data.skipped, 1);
  assert.equal(second.body.data.alreadyApproved, 1);

  const after = await DiscoveryRecord.findById(record._id);
  assert.equal(after.title, 'Admin curated title');
  assert.equal(after.approvalStatus, 'approved');
  assert.equal(after.isActive, true);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);
  assert.equal(adapter.quotaStats.requests.search, 2);
  assert.equal(adapter.quotaStats.units.search, 200);
});

test('playlist source sync stores playlist metadata and ordered lessons, skipping unavailable items', async () => {
  const admin = await adminHeaders();
  const source = await createSourceViaApi(admin, {
    category: 'playlist',
    apiConfig: { playlistId: 'PLINT' }
  });

  installMockYouTube({
    playlists: [{
      kind: 'youtube#playlist',
      id: 'PLINT',
      snippet: {
        title: 'Integration Playlist',
        description: 'Playlist description',
        channelTitle: 'Channel',
        publishedAt: '2024-01-01T00:00:00Z'
      },
      contentDetails: { itemCount: 2 }
    }],
    playlistItems: [
      {
        kind: 'youtube#playlistItem',
        id: 'item-1',
        snippet: {
          title: 'Lesson One',
          position: 0,
          resourceId: { kind: 'youtube#video', videoId: 'les-1' }
        }
      },
      {
        kind: 'youtube#playlistItem',
        id: 'item-deleted',
        snippet: {
          title: 'Deleted video',
          position: 1,
          resourceId: { kind: 'youtube#video', videoId: 'gone' }
        }
      },
      {
        kind: 'youtube#playlistItem',
        id: 'item-2',
        snippet: {
          title: 'Lesson Two',
          position: 2,
          resourceId: { kind: 'youtube#video', videoId: 'les-2' }
        }
      }
    ]
  });

  const response = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.imported, 3);

  const records = await DiscoveryRecord.find({ source: source._id });
  const playlist = records.find(r => r.contentType === 'playlist');
  assert.ok(playlist);
  assert.equal(playlist.externalId, 'PLINT');
  assert.equal(playlist.metadata.get('itemCount'), 2);

  const lessons = records
    .filter(r => r.contentType === 'video')
    .sort((a, b) => a.metadata.get('playlistPosition') - b.metadata.get('playlistPosition'));
  assert.deepEqual(lessons.map(r => r.externalId), ['les-1', 'les-2']);
  assert.deepEqual(lessons.map(r => r.metadata.get('playlistPosition')), [1, 2]);
  assert.equal(lessons.every(r => r.metadata.get('playlistId') === 'PLINT'), true);

  assert.equal(adapter.quotaStats.requests.playlists, 1);
  assert.equal(adapter.quotaStats.requests.playlistItems, 1);
  assert.equal(adapter.quotaStats.units.playlists, 1);
  assert.equal(adapter.quotaStats.units.playlistItems, 1);
});
