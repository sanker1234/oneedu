const test = require('node:test');
const assert = require('node:assert/strict');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const { createAdmin } = require('./factories');
const DiscoverySource = require('../../models/DiscoverySource');
const DiscoveryRecord = require('../../models/DiscoveryRecord');
const Job = require('../../models/Job');
const discoveryService = require('../../services/discoveryService');

setupTestHooks();

const ORIGINAL_FETCH = globalThis.fetch;

function jsonResponse(body, status = 200, headers = {}) {
  const normalizedHeaders = {};
  for (const [key, value] of Object.entries(headers)) normalizedHeaders[key.toLowerCase()] = String(value);
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: name => normalizedHeaders[String(name).toLowerCase()] ?? null
    },
    json: async () => body,
    text: async () => text
  };
}

function installFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const record = { url: String(url), options: options || {} };
    calls.push(record);
    return handler(record.url, record.options, calls.length);
  };
  return calls;
}

function makeJob(id, overrides = {}) {
  return {
    id,
    internal_job_id: id + 1000,
    title: `Greenhouse Role ${id}`,
    updated_at: '2026-01-03T04:05:06Z',
    requisition_id: `REQ-${id}`,
    location: { name: 'Remote' },
    absolute_url: `https://boards.greenhouse.io/acme/jobs/${id}`,
    language: 'en',
    metadata: null,
    content: '<p>Build <strong>accessible</strong> products.</p><script>alert(1)</script>',
    departments: [{ id: 1, name: 'Engineering', parent_id: null, child_ids: [] }],
    offices: [{ id: 2, name: 'New York', location: 'New York, NY, United States' }],
    ...overrides
  };
}

function jobsPage(jobs) {
  return { jobs, meta: { total: jobs.length } };
}

async function adminHeaders() {
  return authHeader(await createAdmin());
}

async function createGreenhouseSourceViaApi(headers, overrides = {}) {
  const response = await api()
    .post('/api/discovery/sources')
    .set(headers)
    .send({
      sourceName: 'Greenhouse',
      category: 'job',
      sourceType: 'job_board',
      apiConfig: { provider: 'greenhouse', boardToken: 'acme' },
      ...overrides
    });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.data;
}

test.afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

test('integration: Greenhouse source sync creates pending/inactive job records without creating Job documents', async () => {
  const admin = await adminHeaders();
  const calls = installFetch(() => jsonResponse(jobsPage([
    makeJob(101),
    makeJob(102)
  ])));

  const source = await createGreenhouseSourceViaApi(admin, {
    apiConfig: {
      provider: 'greenhouse',
      boardToken: 'acme',
      apiKey: 'must-not-be-stored'
    }
  });
  assert.equal(source.category, 'job');
  assert.equal(source.sourceType, 'job_board');
  assert.equal(source.apiConfig.provider, 'greenhouse');
  assert.equal(source.apiConfig.boardToken, 'acme');
  assert.equal(source.apiConfig.apiKey, undefined, 'secret-like keys must still be stripped');

  const sync = await api()
    .get(`/api/discovery/sources/${source._id}/sync`)
    .set(admin);

  assert.equal(sync.status, 200, JSON.stringify(sync.body));
  assert.equal(sync.body.success, true);
  assert.equal(sync.body.data.imported, 2);
  assert.equal(sync.body.data.errors, 0);
  assert.equal(calls.length, 1);

  const requested = new URL(calls[0].url);
  assert.equal(requested.origin, 'https://boards-api.greenhouse.io');
  assert.equal(requested.pathname, '/v1/boards/acme/jobs');
  assert.equal(requested.searchParams.get('content'), 'true');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.headers.authorization, undefined);

  const records = await DiscoveryRecord.find({ source: source._id }).sort({ externalId: 1 });
  assert.equal(records.length, 2);
  assert.equal(records.every(record => record.contentType === 'job'), true);
  assert.equal(records.every(record => record.approvalStatus === 'pending'), true);
  assert.equal(records.every(record => record.isActive === false), true);
  assert.equal(records.every(record => record.provider === 'Greenhouse'), true);
  assert.equal(records[0].externalId, '101');
  assert.equal(records[0].externalUrl, 'https://boards.greenhouse.io/acme/jobs/101');
  assert.equal(records[0].canonicalUrl, 'https://boards.greenhouse.io/acme/jobs/101');
  assert.equal(records[0].description, 'Build accessible products.');
  // Greenhouse listing does not supply first_published, so no date is stored.
  assert.equal(records[0].publishedDate, null);
  assert.deepEqual(Array.from(records[0].skills), []);
  assert.equal(records[0].metadata.get('provider'), 'greenhouse');
  assert.equal(records[0].metadata.get('providerId'), 'greenhouse');
  assert.equal(records[0].metadata.get('boardToken'), 'acme');
  assert.equal(records[0].metadata.get('companyName'), null);
  assert.equal(records[0].metadata.get('location'), 'Remote');
  assert.deepEqual(records[0].metadata.get('departments'), ['Engineering']);
  assert.deepEqual(records[0].metadata.get('offices'), ['New York']);
  assert.deepEqual(records[0].metadata.get('officeLocations'), ['New York, NY, United States']);
  assert.equal(records[0].metadata.get('updatedAt'), '2026-01-03T04:05:06.000Z');
  assert.equal(records[0].metadata.get('salaryRaw'), undefined);
  assert.equal(records[0].metadata.get('expiryDate'), undefined);
  assert.equal(records[0].metadata.get('applicationUrl'), undefined);
  assert.ok(records[0].metadata.get('fetchedAt'));

  // Discovery does not create or publish Job catalogue entries in this phase.
  assert.equal(await Job.countDocuments(), 0);

  const pending = await api().get('/api/discovery/pending').set(admin);
  assert.equal(pending.status, 200);
  assert.equal(pending.body.total, 2);

  const review = await api().get('/api/admin/discovery/jobs?provider=greenhouse').set(admin);
  assert.equal(review.status, 200, JSON.stringify(review.body));
  assert.equal(review.body.total, 2);
  assert.equal(review.body.data.every(record => record.provider === 'Greenhouse'), true);
});

test('integration: empty Greenhouse board sync imports nothing and creates no records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(jobsPage([])));

  const source = await createGreenhouseSourceViaApi(admin);
  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);

  assert.equal(sync.status, 200);
  assert.equal(sync.body.data.imported, 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 0);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: re-sync does not duplicate records and preserves pending review state', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(jobsPage([makeJob(201, { title: 'Original Title' })])));

  const source = await createGreenhouseSourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200);
  assert.equal(first.body.data.imported, 1);

  installFetch(() => jsonResponse(jobsPage([makeJob(201, {
    title: 'Provider Updated Title',
    content: '<p>Updated description</p><script>alert(1)</script>'
  })])));
  const second = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(second.status, 200);
  assert.equal(second.body.data.imported, 0);
  assert.equal(second.body.data.skipped, 1);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);

  const record = await DiscoveryRecord.findOne({ source: source._id, externalId: '201' });
  assert.equal(record.approvalStatus, 'pending');
  assert.equal(record.isActive, false);
  assert.equal(record.title, 'Provider Updated Title');
  assert.equal(record.description, 'Updated description');
  assert.equal(record.externalUrl, 'https://boards.greenhouse.io/acme/jobs/201');
  assert.equal(record.metadata.get('providerId'), 'greenhouse');
  assert.equal(record.metadata.get('boardToken'), 'acme');
  assert.equal(record.metadata.get('auditHistory').length, 1);
  assert.equal(record.metadata.get('auditHistory')[0].action, 'discovered');
});

test('integration: re-sync preserves approved/rejected state and admin-curated content', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(jobsPage([
    makeJob(301, { title: 'Original Approved Role' }),
    makeJob(302, { title: 'Original Rejected Role' })
  ])));

  const source = await createGreenhouseSourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200);
  assert.equal(first.body.data.imported, 2);

  const approvedRecord = await DiscoveryRecord.findOne({ source: source._id, externalId: '301' });
  const rejectedRecord = await DiscoveryRecord.findOne({ source: source._id, externalId: '302' });

  const approved = await api()
    .patch(`/api/admin/discovery/jobs/${approvedRecord._id}/approve`)
    .set(admin);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.data.approvalStatus, 'approved');
  assert.equal(approved.body.data.isActive, true);

  const reviewed = await api()
    .patch(`/api/admin/discovery/jobs/${approvedRecord._id}/review`)
    .set(admin)
    .send({ title: 'Admin Curated Title', company: 'Admin Chosen Co' });
  assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body));
  assert.equal(reviewed.body.data.effectiveValues.title, 'Admin Curated Title');
  assert.equal(reviewed.body.data.effectiveValues.company, 'Admin Chosen Co');

  const rejected = await api()
    .patch(`/api/admin/discovery/jobs/${rejectedRecord._id}/reject`)
    .set(admin);
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal(rejected.body.data.approvalStatus, 'rejected');
  assert.equal(rejected.body.data.isActive, false);

  installFetch(() => jsonResponse(jobsPage([
    makeJob(301, {
      title: 'Provider Changed Approved Title',
      content: '<p>Provider changed approved description</p>'
    }),
    makeJob(302, {
      title: 'Provider Changed Rejected Title',
      content: '<p>Provider changed rejected description</p>'
    })
  ])));

  const resync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(resync.status, 200, JSON.stringify(resync.body));
  assert.equal(resync.body.data.imported, 0);
  assert.equal(resync.body.data.skipped, 2);
  assert.equal(resync.body.data.alreadyApproved, 1);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 2);

  const afterApproved = await DiscoveryRecord.findById(approvedRecord._id);
  assert.equal(afterApproved.approvalStatus, 'approved');
  assert.equal(afterApproved.isActive, true);
  assert.equal(afterApproved.title, 'Original Approved Role');
  assert.equal(afterApproved.description, 'Build accessible products.');
  assert.equal(afterApproved.metadata.get('providerId'), 'greenhouse');
  assert.equal(afterApproved.metadata.get('review').editedFields.title, 'Admin Curated Title');
  assert.equal(afterApproved.metadata.get('review').editedFields.company, 'Admin Chosen Co');

  const approvedDetail = await api()
    .get(`/api/admin/discovery/jobs/${approvedRecord._id}`)
    .set(admin);
  assert.equal(approvedDetail.status, 200);
  assert.equal(approvedDetail.body.data.effectiveValues.title, 'Admin Curated Title');
  assert.equal(approvedDetail.body.data.effectiveValues.company, 'Admin Chosen Co');
  assert.equal(approvedDetail.body.data.providerValues.title, 'Original Approved Role');

  const afterRejected = await DiscoveryRecord.findById(rejectedRecord._id);
  assert.equal(afterRejected.approvalStatus, 'rejected');
  assert.equal(afterRejected.isActive, false);
  assert.equal(afterRejected.title, 'Provider Changed Rejected Title');
  assert.equal(afterRejected.description, 'Provider changed rejected description');
  assert.equal(afterRejected.metadata.get('providerId'), 'greenhouse');
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: source limitPerSync is passed to the Greenhouse adapter', async () => {
  const admin = await adminHeaders();
  const calls = installFetch(() => jsonResponse(jobsPage([
    makeJob(401),
    makeJob(402),
    makeJob(403),
    makeJob(404)
  ])));

  const source = await createGreenhouseSourceViaApi(admin, {
    limitPerSync: 2
  });

  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(sync.status, 200, JSON.stringify(sync.body));
  assert.equal(sync.body.data.imported, 2);
  assert.equal(calls.length, 1);
  const records = await DiscoveryRecord.find({ source: source._id }).sort({ externalId: 1 });
  assert.deepEqual(records.map(record => record.externalId), ['401', '402']);
});

test('integration: syncSource limitPerSync override bounds Greenhouse records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(jobsPage([
    makeJob(501),
    makeJob(502),
    makeJob(503)
  ])));

  const source = await createGreenhouseSourceViaApi(admin, { limitPerSync: 4 });
  const result = await discoveryService.syncSource(source._id, { limitPerSync: 2 });

  assert.equal(result.success, true);
  assert.equal(result.imported, 2);
  const records = await DiscoveryRecord.find({ source: source._id }).sort({ externalId: 1 });
  assert.deepEqual(records.map(record => record.externalId), ['501', '502']);
});

test('integration: failed Greenhouse sync does not deactivate previously discovered records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(jobsPage([makeJob(601)])));

  const source = await createGreenhouseSourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200);
  assert.equal(first.body.data.imported, 1);
  const before = await DiscoveryRecord.findOne({ source: source._id, externalId: '601' });
  assert.ok(before);

  for (const [status, mockResponse, expectedStatus, pattern] of [
    [429, jsonResponse({ error: 'slow down' }, 429, { 'Retry-After': '60' }), 502, /rate limited/i],
    [500, jsonResponse('server error', 500), 502, /responded 500/i],
    [404, jsonResponse({ error: 'not found' }, 404), 502, /not found/i]
  ]) {
    installFetch(() => mockResponse);
    const failed = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
    assert.equal(failed.status, expectedStatus, `status for HTTP ${status}`);
    assert.equal(failed.body.success, false);
    assert.match(failed.body.message, pattern);

    const after = await DiscoveryRecord.findById(before._id);
    assert.ok(after);
    assert.equal(after.approvalStatus, 'pending');
    assert.equal(after.isActive, false);
    assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);

    const refreshedSource = await DiscoverySource.findById(source._id);
    assert.match(refreshedSource.lastError, pattern);
  }

  assert.equal(await Job.countDocuments(), 0);
});

test('integration: missing or invalid board token fails safely without requests or deactivation', async () => {
  const admin = await adminHeaders();

  installFetch(() => jsonResponse(jobsPage([makeJob(701)])));
  const validSource = await createGreenhouseSourceViaApi(admin);
  const sync = await api().get(`/api/discovery/sources/${validSource._id}/sync`).set(admin);
  assert.equal(sync.status, 200);
  const existing = await DiscoveryRecord.findOne({ source: validSource._id, externalId: '701' });
  assert.ok(existing);

  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  const missingTokenSource = await createGreenhouseSourceViaApi(admin, {
    sourceName: 'Greenhouse Missing Token',
    apiConfig: { provider: 'greenhouse' }
  });
  const missingTokenSync = await api()
    .get(`/api/discovery/sources/${missingTokenSource._id}/sync`)
    .set(admin);
  assert.equal(missingTokenSync.status, 503);
  assert.equal(missingTokenSync.body.success, false);
  assert.match(missingTokenSync.body.message, /not configured/i);

  const invalidTokenSource = await createGreenhouseSourceViaApi(admin, {
    sourceName: 'Greenhouse Invalid Token',
    apiConfig: { provider: 'greenhouse', boardToken: '../other' }
  });
  const invalidTokenSync = await api()
    .get(`/api/discovery/sources/${invalidTokenSource._id}/sync`)
    .set(admin);
  assert.equal(invalidTokenSync.status, 502);
  assert.equal(invalidTokenSync.body.success, false);
  assert.match(invalidTokenSync.body.message, /boardToken/i);

  assert.equal(calls.length, 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: missingTokenSource._id }), 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: invalidTokenSource._id }), 0);

  const after = await DiscoveryRecord.findById(existing._id);
  assert.equal(after.approvalStatus, 'pending');
  assert.equal(after.isActive, false);
  assert.equal(await DiscoveryRecord.countDocuments({ source: validSource._id }), 1);
  assert.equal(await Job.countDocuments(), 0);
});
