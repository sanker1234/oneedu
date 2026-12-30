const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const { setupTestHooks } = require('./integration/setup');
const DiscoverySource = require('../models/DiscoverySource');
const DiscoveryRecord = require('../models/DiscoveryRecord');
const discoveryService = require('../services/discoveryService');

setupTestHooks();

let fetchImpl = async () => [];
discoveryService.registerAdapter('rss', {
  fetch: (apiConfig) => fetchImpl(apiConfig)
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const makeSource = (overrides = {}) => DiscoverySource.create({
  sourceName: `Fake Source ${Math.random().toString(36).slice(2)}`,
  category: 'video',
  sourceType: 'rss',
  apiConfig: { query: 'default' },
  ...overrides
});

const makeRawRecord = (overrides = {}) => ({
  externalId: 'vid-1',
  externalUrl: 'https://www.youtube.com/watch?v=vid-1',
  canonicalUrl: 'https://www.youtube.com/watch?v=vid-1',
  contentType: 'video',
  title: 'Lesson 1',
  description: 'Description',
  provider: 'YouTube',
  publishedDate: new Date('2024-01-01T00:00:00Z'),
  metadata: { durationSeconds: 120 },
  ...overrides
});

test.beforeEach(() => {
  fetchImpl = async () => [];
});

test('validateRecord accepts playlist contentType and rejects unknown types', () => {
  assert.deepEqual(
    discoveryService.validateRecord({
      title: 'Playlist',
      contentType: 'playlist',
      externalUrl: 'https://www.youtube.com/playlist?list=PL1'
    }),
    []
  );
  assert.ok(
    discoveryService.validateRecord({ title: 'Bad', contentType: 'unknown' })
      .includes('Invalid contentType')
  );
});

test('normalizeRecord preserves raw record contentType, publishedDate and metadata', () => {
  const normalized = discoveryService.normalizeRecord(
    makeRawRecord({
      contentType: 'playlist',
      publishedDate: new Date('2024-05-06T00:00:00Z'),
      externalUrl: 'https://www.youtube.com/playlist?list=PL1',
      canonicalUrl: 'https://www.youtube.com/playlist?list=PL1',
      metadata: { itemCount: 4 }
    }),
    'YouTube',
    'video'
  );

  assert.equal(normalized.contentType, 'playlist');
  assert.equal(normalized.metadata.itemCount, 4);
  assert.equal(normalized.publishedDate.toISOString(), '2024-05-06T00:00:00.000Z');
  assert.equal(normalized.provider, 'YouTube');
});

test('syncSource stores new discoveries as pending/inactive and preserves playlist order metadata', async () => {
  const source = await makeSource({ category: 'playlist' });
  fetchImpl = async () => [
    makeRawRecord({
      externalId: 'PL1',
      contentType: 'playlist',
      title: 'Playlist 1',
      externalUrl: 'https://www.youtube.com/playlist?list=PL1',
      canonicalUrl: 'https://www.youtube.com/playlist?list=PL1',
      metadata: { itemCount: 3 }
    }),
    makeRawRecord({ externalId: 'v1', title: 'Lesson 1', metadata: { playlistPosition: 1, playlistId: 'PL1' } }),
    makeRawRecord({ externalId: 'v2', title: 'Lesson 2', metadata: { playlistPosition: 2, playlistId: 'PL1' } }),
    makeRawRecord({ externalId: 'v3', title: 'Lesson 3', metadata: { playlistPosition: 3, playlistId: 'PL1' } })
  ];

  const result = await discoveryService.syncSource(source._id);
  assert.equal(result.success, true);
  assert.equal(result.imported, 4);
  assert.equal(result.errors, 0);

  const records = await DiscoveryRecord.find({ source: source._id });
  assert.equal(records.length, 4);
  assert.equal(records.every(r => r.approvalStatus === 'pending'), true);
  assert.equal(records.every(r => r.isActive === false), true);

  const playlist = records.find(r => r.contentType === 'playlist');
  assert.ok(playlist);
  assert.equal(playlist.externalId, 'PL1');

  const lessons = records
    .filter(r => r.contentType === 'video')
    .sort((a, b) => a.metadata.get('playlistPosition') - b.metadata.get('playlistPosition'));
  assert.deepEqual(lessons.map(r => r.externalId), ['v1', 'v2', 'v3']);
  assert.deepEqual(lessons.map(r => r.metadata.get('playlistPosition')), [1, 2, 3]);
});

test('syncSource does not overwrite approved records on re-sync', async () => {
  const source = await makeSource();
  fetchImpl = async () => [makeRawRecord({ title: 'Original title' })];

  await discoveryService.syncSource(source._id);
  const created = await DiscoveryRecord.findOne({ source: source._id });
  created.approvalStatus = 'approved';
  created.isActive = true;
  created.title = 'Admin curated title';
  await created.save();

  fetchImpl = async () => [makeRawRecord({ title: 'Provider changed title' })];
  const result = await discoveryService.syncSource(source._id);

  assert.equal(result.imported, 0);
  assert.equal(result.skipped, 1);
  assert.equal(result.alreadyApproved, 1);

  const after = await DiscoveryRecord.findById(created._id);
  assert.equal(after.approvalStatus, 'approved');
  assert.equal(after.isActive, true);
  assert.equal(after.title, 'Admin curated title');
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);
});

test('sync lock prevents concurrent sync for the same source and releases in finally', async () => {
  const source = await makeSource();
  const gate = deferred();
  const started = deferred();
  let fetchCalls = 0;

  fetchImpl = async () => {
    fetchCalls++;
    started.resolve();
    await gate.promise;
    return [makeRawRecord()];
  };

  const first = discoveryService.syncSource(source._id);
  await started.promise;

  assert.equal(discoveryService.isSyncLocked(source._id), true);
  const second = await discoveryService.syncSource(source._id);
  assert.equal(second.locked, true);
  assert.equal(second.alreadyRunning, true);
  assert.equal(second.imported, 0);
  assert.equal(fetchCalls, 1, 'second concurrent sync must not call the adapter');

  gate.resolve();
  const firstResult = await first;
  assert.equal(firstResult.imported, 1);
  assert.equal(discoveryService.isSyncLocked(source._id), false, 'lock must be released after completion');

  // Subsequent sync works again.
  const third = await discoveryService.syncSource(source._id);
  assert.equal(third.locked, undefined);
  assert.equal(third.success, true);
  assert.equal(third.skipped, 1);
});

test('sync lock is released when the adapter throws and when the source does not exist', async () => {
  const source = await makeSource();
  fetchImpl = async () => {
    throw new Error('adapter exploded');
  };

  const failed = await discoveryService.syncSource(source._id);
  assert.equal(failed.error, 'adapter exploded');
  assert.equal(discoveryService.isSyncLocked(source._id), false);

  fetchImpl = async () => [makeRawRecord()];
  const recovered = await discoveryService.syncSource(source._id);
  assert.equal(recovered.success, true);
  assert.equal(recovered.imported, 1);

  const missingId = new mongoose.Types.ObjectId();
  await assert.rejects(() => discoveryService.syncSource(missingId), /not found/i);
  assert.equal(discoveryService.isSyncLocked(missingId), false);
});

test('sync lock is released on cancellation/abort errors', async () => {
  const source = await makeSource();
  fetchImpl = async () => {
    const err = new Error('The operation was aborted');
    err.name = 'AbortError';
    throw err;
  };

  const result = await discoveryService.syncSource(source._id);
  assert.equal(result.error, 'The operation was aborted');
  assert.equal(discoveryService.isSyncLocked(source._id), false);
});

test('different sources can synchronize independently and concurrently', async () => {
  const sourceA = await makeSource({ apiConfig: { query: 'a' } });
  const sourceB = await makeSource({ apiConfig: { query: 'b' } });
  const gateA = deferred();
  const gateB = deferred();
  const startedA = deferred();
  const startedB = deferred();

  fetchImpl = async (apiConfig) => {
    if (apiConfig.query === 'a') {
      startedA.resolve();
      await gateA.promise;
      return [makeRawRecord({ externalId: 'a-vid', title: 'A' })];
    }
    startedB.resolve();
    await gateB.promise;
    return [makeRawRecord({ externalId: 'b-vid', title: 'B' })];
  };

  const syncA = discoveryService.syncSource(sourceA._id);
  const syncB = discoveryService.syncSource(sourceB._id);
  await Promise.all([startedA.promise, startedB.promise]);

  assert.equal(discoveryService.isSyncLocked(sourceA._id), true);
  assert.equal(discoveryService.isSyncLocked(sourceB._id), true);

  gateA.resolve();
  const resultA = await syncA;
  assert.equal(resultA.imported, 1);
  assert.equal(discoveryService.isSyncLocked(sourceA._id), false);
  assert.equal(discoveryService.isSyncLocked(sourceB._id), true, 'source B lock must be unaffected');

  gateB.resolve();
  const resultB = await syncB;
  assert.equal(resultB.imported, 1);
  assert.equal(discoveryService.isSyncLocked(sourceB._id), false);
});

test('lock token safety: stale release cannot unlock an active lock', () => {
  const token = discoveryService.acquireSyncLock('source-x');
  assert.ok(token);
  assert.equal(discoveryService.acquireSyncLock('source-x'), null);

  discoveryService.releaseSyncLock('source-x', Symbol('stale'));
  assert.equal(discoveryService.isSyncLocked('source-x'), true);

  discoveryService.releaseSyncLock('source-x', token);
  assert.equal(discoveryService.isSyncLocked('source-x'), false);
});

test('lock does not expire on a timer while synchronization remains active', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const token = discoveryService.acquireSyncLock('long-source');
  assert.ok(token);

  t.mock.timers.tick(120000); // well past the old 60-second timeout
  assert.equal(discoveryService.isSyncLocked('long-source'), true);
  assert.equal(discoveryService.acquireSyncLock('long-source'), null);

  discoveryService.releaseSyncLock('long-source', token);
  assert.equal(discoveryService.isSyncLocked('long-source'), false);
});
