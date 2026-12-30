const test = require('node:test');
const assert = require('node:assert/strict');

const { setupTestHooks } = require('./integration/setup');
const DiscoverySource = require('../models/DiscoverySource');
const DiscoveryRecord = require('../models/DiscoveryRecord');
const dedup = require('../services/deduplicationService');

setupTestHooks();

const makeSource = (overrides = {}) => DiscoverySource.create({
  sourceName: `YouTube Test ${Math.random().toString(36).slice(2)}`,
  category: 'video',
  sourceType: 'youtube-data',
  apiConfig: { baseSearchQuery: 'react' },
  ...overrides
});

const baseRecord = (source, overrides = {}) => ({
  source: source._id,
  externalId: 'vid-1',
  externalUrl: 'https://www.youtube.com/watch?v=vid-1',
  canonicalUrl: 'https://www.youtube.com/watch?v=vid-1',
  contentType: 'video',
  title: 'Original title',
  description: 'Original description',
  provider: 'YouTube',
  approvalStatus: 'pending',
  isActive: false,
  ...overrides
});

test('upsertRecord creates a new record as pending and inactive by default', async () => {
  const source = await makeSource();
  const saved = await dedup.upsertRecord({
    ...baseRecord(source),
    approvalStatus: undefined,
    isActive: undefined
  });

  assert.equal(saved.approvalStatus, 'pending');
  assert.equal(saved.isActive, false);
  assert.equal(saved.externalId, 'vid-1');
  assert.equal(await DiscoveryRecord.countDocuments(), 1);
});

test('findDuplicate matches source + externalId + contentType', async () => {
  const source = await makeSource();
  await dedup.upsertRecord(baseRecord(source));

  const found = await dedup.findDuplicate({
    source: source._id,
    externalId: 'vid-1',
    contentType: 'video'
  });
  assert.ok(found);
  assert.equal(found._id.toString(), (await DiscoveryRecord.findOne())._id.toString());

  const notFoundType = await dedup.findDuplicate({
    source: source._id,
    externalId: 'vid-1',
    contentType: 'playlist'
  });
  assert.equal(notFoundType, null);
});

test('repeated upsert does not create duplicates and refreshes pending metadata', async () => {
  const source = await makeSource();
  const first = await dedup.upsertRecord(baseRecord(source));

  const second = await dedup.upsertRecord(baseRecord(source, {
    title: 'Updated title',
    description: 'Updated description',
    metadata: { durationSeconds: 120 }
  }));

  assert.equal(second._id.toString(), first._id.toString());
  assert.equal(await DiscoveryRecord.countDocuments(), 1);
  assert.equal(second.title, 'Updated title');
  assert.equal(second.description, 'Updated description');
  assert.equal(second.metadata.get('durationSeconds'), 120);
  assert.equal(second.approvalStatus, 'pending');
  assert.equal(second.isActive, false);
  assert.ok(second.lastCheckedDate instanceof Date);
});

test('approved record is not overwritten by provider data on re-sync', async () => {
  const source = await makeSource();
  const created = await dedup.upsertRecord(baseRecord(source));

  created.approvalStatus = 'approved';
  created.isActive = true;
  created.title = 'Admin curated title';
  created.description = 'Admin curated description';
  created.metadata = { curated: true };
  await created.save();

  const before = await DiscoveryRecord.findById(created._id);
  const result = await dedup.upsertRecord(baseRecord(source, {
    title: 'Untrusted provider title',
    description: 'Untrusted provider description',
    externalUrl: 'https://www.youtube.com/watch?v=vid-1&t=999',
    metadata: { untrusted: true }
  }));

  assert.equal(result._id.toString(), created._id.toString());
  assert.equal(result.approvalStatus, 'approved');
  assert.equal(result.isActive, true);
  assert.equal(result.title, 'Admin curated title');
  assert.equal(result.description, 'Admin curated description');
  assert.equal(result.externalUrl, before.externalUrl);
  assert.equal(result.metadata.get('curated'), true);
  assert.equal(result.metadata.get('untrusted'), undefined);
  assert.ok(result.lastCheckedDate instanceof Date);
});

test('same externalId with different contentType is stored separately (video vs playlist)', async () => {
  const source = await makeSource({ category: 'playlist' });
  await dedup.upsertRecord(baseRecord(source, { externalId: 'same-id', contentType: 'video' }));
  await dedup.upsertRecord(baseRecord(source, {
    externalId: 'same-id',
    contentType: 'playlist',
    externalUrl: 'https://www.youtube.com/playlist?list=same-id',
    canonicalUrl: 'https://www.youtube.com/playlist?list=same-id',
    title: 'Playlist record'
  }));

  assert.equal(await DiscoveryRecord.countDocuments(), 2);
  const types = await DiscoveryRecord.distinct('contentType');
  assert.deepEqual(types.sort(), ['playlist', 'video']);
});

test('records with the same title but different externalIds are never merged', async () => {
  const source = await makeSource();
  await dedup.upsertRecord(baseRecord(source, { externalId: 'a', title: 'Same title' }));
  await dedup.upsertRecord(baseRecord(source, {
    externalId: 'b',
    title: 'Same title',
    externalUrl: 'https://www.youtube.com/watch?v=b',
    canonicalUrl: 'https://www.youtube.com/watch?v=b'
  }));

  assert.equal(await DiscoveryRecord.countDocuments(), 2);
});

test('source-specific records for the same canonical video are both preserved for auditing', async () => {
  const sourceA = await makeSource({ sourceName: 'Source A' });
  const sourceB = await makeSource({ sourceName: 'Source B' });

  await dedup.upsertRecord(baseRecord(sourceA, { externalId: 'vid-shared' }));
  await dedup.upsertRecord(baseRecord(sourceB, { externalId: 'vid-shared' }));

  assert.equal(await DiscoveryRecord.countDocuments(), 2);
  const records = await DiscoveryRecord.find({ externalId: 'vid-shared' });
  assert.equal(new Set(records.map(r => r.source.toString())).size, 2);
});
