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

function makePost(id, overrides = {}) {
  return {
    id: `lever-${id}`,
    text: `Lever Role ${id}`,
    categories: {
      location: 'New York, NY',
      team: 'Engineering',
      department: 'Product',
      commitment: 'Full-time',
      allLocations: ['New York, NY', 'Remote']
    },
    country: 'US',
    descriptionPlain: 'Build accessible products.',
    description: '<p>Build <strong>accessible</strong> products.</p><script>alert(1)</script>',
    hostedUrl: `https://jobs.lever.co/acme/lever-${id}`,
    applyUrl: `https://jobs.lever.co/acme/lever-${id}/apply`,
    workplaceType: 'remote',
    salaryRange: {
      currency: 'USD',
      interval: 'per-year-salary',
      min: 100000,
      max: 150000
    },
    salaryDescriptionPlain: 'Competitive salary',
    createdAt: '2026-01-02T03:04:05Z',
    additionalPlain: 'Benefits info',
    lists: [
      { text: 'Requirements', content: '<ul><li>JavaScript</li><li>React</li></ul>' }
    ],
    ...overrides
  };
}

async function adminHeaders() {
  return authHeader(await createAdmin());
}

async function createLeverSourceViaApi(headers, overrides = {}) {
  const response = await api()
    .post('/api/discovery/sources')
    .set(headers)
    .send({
      sourceName: 'Lever',
      category: 'job',
      sourceType: 'job_board',
      apiConfig: { provider: 'lever', site: 'acme' },
      ...overrides
    });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.data;
}

test.afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

test('integration: Lever source sync creates pending/inactive job records without creating Job documents', async () => {
  const admin = await adminHeaders();
  const calls = installFetch(() => jsonResponse([
    makePost(101),
    makePost(102)
  ]));

  const source = await createLeverSourceViaApi(admin, {
    apiConfig: {
      provider: 'lever',
      site: 'acme',
      apiKey: 'must-not-be-stored'
    }
  });
  assert.equal(source.category, 'job');
  assert.equal(source.sourceType, 'job_board');
  assert.equal(source.apiConfig.provider, 'lever');
  assert.equal(source.apiConfig.site, 'acme');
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
  assert.equal(requested.origin, 'https://api.lever.co');
  assert.equal(requested.pathname, '/v0/postings/acme');
  assert.equal(requested.searchParams.get('mode'), 'json');
  assert.deepEqual([...requested.searchParams.keys()], ['mode']);
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.headers.Accept, 'application/json');
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.headers.authorization, undefined);

  const records = await DiscoveryRecord.find({ source: source._id }).sort({ externalId: 1 });
  assert.equal(records.length, 2);
  assert.equal(records.every(record => record.contentType === 'job'), true);
  assert.equal(records.every(record => record.approvalStatus === 'pending'), true);
  assert.equal(records.every(record => record.isActive === false), true);
  assert.equal(records.every(record => record.provider === 'Lever'), true);
  assert.equal(records[0].externalId, 'lever-101');
  assert.equal(records[1].externalId, 'lever-102');
  assert.equal(records[0].externalUrl, 'https://jobs.lever.co/acme/lever-101');
  assert.equal(records[0].canonicalUrl, 'https://jobs.lever.co/acme/lever-101');
  assert.equal(records[0].title, 'Lever Role 101');
  assert.equal(records[0].description, 'Build accessible products.');
  assert.ok(records[0].publishedDate instanceof Date);
  assert.equal(records[0].publishedDate.toISOString(), '2026-01-02T03:04:05.000Z');
  assert.deepEqual(Array.from(records[0].skills), []);
  assert.equal(records[0].metadata.get('provider'), 'lever');
  assert.equal(records[0].metadata.get('providerId'), 'lever');
  assert.equal(records[0].metadata.get('site'), 'acme');
  assert.equal(records[0].metadata.get('companyName'), null);
  assert.equal(records[0].metadata.get('location'), 'New York, NY');
  assert.deepEqual(records[0].metadata.get('locations'), ['New York, NY', 'Remote']);
  assert.equal(records[0].metadata.get('department'), 'Product');
  assert.equal(records[0].metadata.get('team'), 'Engineering');
  assert.equal(records[0].metadata.get('commitment'), 'Full-time');
  assert.deepEqual(records[0].metadata.get('employmentType'), ['Full-time']);
  assert.equal(records[0].metadata.get('salaryRaw'), '100000-150000 USD per-year-salary');
  assert.equal(records[0].metadata.get('salaryMin'), 100000);
  assert.equal(records[0].metadata.get('salaryMax'), 150000);
  assert.equal(records[0].metadata.get('salaryCurrency'), 'USD');
  assert.equal(records[0].metadata.get('applicationUrl'), 'https://jobs.lever.co/acme/lever-101/apply');
  assert.equal(records[0].metadata.get('createdAt'), '2026-01-02T03:04:05.000Z');
  assert.ok(records[0].metadata.get('fetchedAt'));
  assert.equal(records[0].metadata.get('expiryDate'), undefined);
  assert.equal('skills' in records[0].metadata.toObject(), false);

  // Discovery does not create or publish Job catalogue entries in this phase.
  assert.equal(await Job.countDocuments(), 0);

  const pending = await api().get('/api/discovery/pending').set(admin);
  assert.equal(pending.status, 200);
  assert.equal(pending.body.total, 2);

  const review = await api().get('/api/admin/discovery/jobs?provider=lever').set(admin);
  assert.equal(review.status, 200, JSON.stringify(review.body));
  assert.equal(review.body.total, 2);
  assert.equal(review.body.data.every(record => record.provider === 'Lever'), true);
});

test('integration: empty Lever site sync imports nothing and creates no records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse([]));

  const source = await createLeverSourceViaApi(admin);
  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);

  assert.equal(sync.status, 200);
  assert.equal(sync.body.data.imported, 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 0);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: duplicate provider IDs produce one record and re-sync does not duplicate records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse([
    makePost(201, { text: 'Original Title' }),
    makePost(201, { text: 'Duplicate In Same Feed' })
  ]));

  const source = await createLeverSourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.data.imported, 1);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);

  const initial = await DiscoveryRecord.findOne({ source: source._id, externalId: 'lever-201' });
  assert.equal(initial.title, 'Original Title');
  assert.equal(initial.metadata.get('auditHistory').length, 1);
  assert.equal(initial.metadata.get('auditHistory')[0].action, 'discovered');

  installFetch(() => jsonResponse([
    makePost(201, {
      text: 'Provider Updated Title',
      descriptionPlain: 'Updated description',
      description: '<p>Updated description</p><script>alert(1)</script>'
    })
  ]));
  const second = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.equal(second.body.data.imported, 0);
  assert.equal(second.body.data.skipped, 1);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);

  const record = await DiscoveryRecord.findOne({ source: source._id, externalId: 'lever-201' });
  assert.equal(record.approvalStatus, 'pending');
  assert.equal(record.isActive, false);
  assert.equal(record.title, 'Provider Updated Title');
  assert.equal(record.description, 'Updated description');
  assert.equal(record.metadata.get('providerId'), 'lever');
  assert.equal(record.metadata.get('site'), 'acme');
  assert.equal(record.metadata.get('auditHistory').length, 1);
  assert.equal(record.metadata.get('auditHistory')[0].action, 'discovered');
});

test('integration: re-sync preserves approved/rejected state and admin-curated content', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse([
    makePost(301, { text: 'Original Approved Role' }),
    makePost(302, { text: 'Original Rejected Role' })
  ]));

  const source = await createLeverSourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.data.imported, 2);

  const approvedRecord = await DiscoveryRecord.findOne({ source: source._id, externalId: 'lever-301' });
  const rejectedRecord = await DiscoveryRecord.findOne({ source: source._id, externalId: 'lever-302' });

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

  installFetch(() => jsonResponse([
    makePost(301, {
      text: 'Provider Changed Approved Title',
      descriptionPlain: 'Provider changed approved description'
    }),
    makePost(302, {
      text: 'Provider Changed Rejected Title',
      descriptionPlain: 'Provider changed rejected description'
    })
  ]));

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
  assert.equal(afterApproved.metadata.get('providerId'), 'lever');
  assert.equal(afterApproved.metadata.get('review').editedFields.title, 'Admin Curated Title');
  assert.equal(afterApproved.metadata.get('review').editedFields.company, 'Admin Chosen Co');
  assert.equal(afterApproved.metadata.get('auditHistory').length >= 1, true);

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
  assert.equal(afterRejected.metadata.get('providerId'), 'lever');
  assert.equal(afterRejected.metadata.get('auditHistory').length >= 1, true);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: source limitPerSync is passed to the Lever adapter', async () => {
  const admin = await adminHeaders();
  const calls = installFetch(() => jsonResponse([
    makePost(401),
    makePost(402),
    makePost(403),
    makePost(404)
  ]));

  const source = await createLeverSourceViaApi(admin, {
    limitPerSync: 2
  });

  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(sync.status, 200, JSON.stringify(sync.body));
  assert.equal(sync.body.data.imported, 2);
  assert.equal(calls.length, 1);
  const records = await DiscoveryRecord.find({ source: source._id }).sort({ externalId: 1 });
  assert.deepEqual(records.map(record => record.externalId), ['lever-401', 'lever-402']);
});

test('integration: syncSource limitPerSync override bounds Lever records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse([
    makePost(501),
    makePost(502),
    makePost(503)
  ]));

  const source = await createLeverSourceViaApi(admin, { limitPerSync: 4 });
  const result = await discoveryService.syncSource(source._id, { limitPerSync: 2 });

  assert.equal(result.success, true);
  assert.equal(result.imported, 2);
  const records = await DiscoveryRecord.find({ source: source._id }).sort({ externalId: 1 });
  assert.deepEqual(records.map(record => record.externalId), ['lever-501', 'lever-502']);
});

test('integration: failed Lever sync does not deactivate previously discovered records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse([makePost(601)]));

  const source = await createLeverSourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200);
  assert.equal(first.body.data.imported, 1);
  const before = await DiscoveryRecord.findOne({ source: source._id, externalId: 'lever-601' });
  assert.ok(before);

  for (const [label, status, mockResponse, expectedStatus, pattern] of [
    ['429', 429, jsonResponse({ error: 'slow down' }, 429, { 'Retry-After': '60' }), 502, /rate limited/i],
    ['500', 500, jsonResponse('server error', 500), 502, /responded 500/i],
    ['404', 404, jsonResponse({ error: 'not found' }, 404), 502, /not found/i],
    ['malformed', 500, jsonResponse('not json', 200), 502, /malformed JSON/i]
  ]) {
    installFetch(() => mockResponse);
    const failed = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
    assert.equal(failed.status, expectedStatus, `status for ${label}`);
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

  installFetch(() => {
    throw new Error('socket hang up');
  });
  const networkFailed = await api()
    .get(`/api/discovery/sources/${source._id}/sync`)
    .set(admin);
  assert.equal(networkFailed.status, 502);
  assert.equal(networkFailed.body.success, false);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);

  assert.equal(await Job.countDocuments(), 0);
});

test('integration: missing or invalid site fails safely without requests or deactivation', async () => {
  const admin = await adminHeaders();

  installFetch(() => jsonResponse([makePost(701)]));
  const validSource = await createLeverSourceViaApi(admin);
  const sync = await api().get(`/api/discovery/sources/${validSource._id}/sync`).set(admin);
  assert.equal(sync.status, 200);
  const existing = await DiscoveryRecord.findOne({ source: validSource._id, externalId: 'lever-701' });
  assert.ok(existing);

  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  const missingSiteSource = await createLeverSourceViaApi(admin, {
    sourceName: 'Lever Missing Site',
    apiConfig: { provider: 'lever' }
  });
  const missingSiteSync = await api()
    .get(`/api/discovery/sources/${missingSiteSource._id}/sync`)
    .set(admin);
  assert.equal(missingSiteSync.status, 503);
  assert.equal(missingSiteSync.body.success, false);
  assert.match(missingSiteSync.body.message, /not configured/i);

  const invalidSiteSource = await createLeverSourceViaApi(admin, {
    sourceName: 'Lever Invalid Site',
    apiConfig: { provider: 'lever', site: '../other' }
  });
  const invalidSiteSync = await api()
    .get(`/api/discovery/sources/${invalidSiteSource._id}/sync`)
    .set(admin);
  assert.equal(invalidSiteSync.status, 502);
  assert.equal(invalidSiteSync.body.success, false);
  assert.match(invalidSiteSync.body.message, /site/i);

  assert.equal(calls.length, 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: missingSiteSource._id }), 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: invalidSiteSource._id }), 0);

  const after = await DiscoveryRecord.findById(existing._id);
  assert.equal(after.approvalStatus, 'pending');
  assert.equal(after.isActive, false);
  assert.equal(await DiscoveryRecord.countDocuments({ source: validSource._id }), 1);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: disabled Lever source cannot sync and makes no provider request', async () => {
  const admin = await adminHeaders();

  const source = await createLeverSourceViaApi(admin);
  const toggled = await api()
    .put(`/api/discovery/sources/${source._id}`)
    .set(admin)
    .send({ isEnabled: false });
  assert.equal(toggled.status, 200, JSON.stringify(toggled.body));

  const calls = installFetch(() => jsonResponse([makePost(801)]));
  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(sync.status, 502);
  assert.equal(sync.body.success, false);
  assert.match(sync.body.message, /disabled/i);
  assert.equal(calls.length, 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 0);
  assert.equal(await Job.countDocuments(), 0);
});
