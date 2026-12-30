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
    id: `ashby-${id}`,
    title: `Ashby Role ${id}`,
    location: 'Austin, TX',
    secondaryLocations: [
      { location: 'Remote (US)' },
      { location: 'Austin, TX' }
    ],
    department: 'Engineering',
    team: 'Platform',
    isListed: true,
    isRemote: false,
    workplaceType: 'Hybrid',
    employmentType: 'Full-time',
    descriptionHtml: '<p>Build <strong>reliable</strong> systems.</p><script>alert(1)</script>',
    descriptionPlain: 'Build reliable systems.',
    publishedAt: '2026-01-02T03:04:05.000Z',
    jobUrl: `https://jobs.ashbyhq.com/acme/ashby-${id}`,
    applyUrl: `https://jobs.ashbyhq.com/acme/ashby-${id}/application`,
    ...overrides
  };
}

function makeBoardResponse(jobs) {
  return { apiVersion: '1', jobs };
}

async function adminHeaders() {
  return authHeader(await createAdmin());
}

async function createAshbySourceViaApi(headers, overrides = {}) {
  const response = await api()
    .post('/api/discovery/sources')
    .set(headers)
    .send({
      sourceName: 'Ashby',
      category: 'job',
      sourceType: 'job_board',
      apiConfig: { provider: 'ashby', jobBoardName: 'acme' },
      ...overrides
    });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.data;
}

test.afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

test('integration: Ashby source sync creates pending/inactive job records without creating Job documents', async () => {
  const admin = await adminHeaders();
  const calls = installFetch(() => jsonResponse(makeBoardResponse([
    makeJob(101),
    makeJob(102)
  ])));

  const source = await createAshbySourceViaApi(admin, {
    apiConfig: {
      provider: 'ashby',
      jobBoardName: 'acme',
      apiKey: 'must-not-be-stored'
    }
  });
  assert.equal(source.category, 'job');
  assert.equal(source.sourceType, 'job_board');
  assert.equal(source.apiConfig.provider, 'ashby');
  assert.equal(source.apiConfig.jobBoardName, 'acme');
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
  assert.equal(requested.origin, 'https://api.ashbyhq.com');
  assert.equal(requested.pathname, '/posting-api/job-board/acme');
  assert.equal(requested.search, '');
  assert.deepEqual([...requested.searchParams.keys()], []);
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
  assert.equal(records.every(record => record.provider === 'Ashby'), true);
  assert.equal(records[0].externalId, 'ashby-101');
  assert.equal(records[1].externalId, 'ashby-102');
  assert.equal(records[0].externalUrl, 'https://jobs.ashbyhq.com/acme/ashby-101');
  assert.equal(records[0].canonicalUrl, 'https://jobs.ashbyhq.com/acme/ashby-101');
  assert.equal(records[0].title, 'Ashby Role 101');
  assert.equal(records[0].description, 'Build reliable systems.');
  assert.ok(records[0].publishedDate instanceof Date);
  assert.equal(records[0].publishedDate.toISOString(), '2026-01-02T03:04:05.000Z');
  assert.deepEqual(Array.from(records[0].skills), []);
  assert.equal(records[0].metadata.get('provider'), 'ashby');
  assert.equal(records[0].metadata.get('providerId'), 'ashby');
  assert.equal(records[0].metadata.get('jobBoardName'), 'acme');
  assert.equal(records[0].metadata.get('companyName'), null);
  assert.equal(records[0].metadata.get('location'), 'Austin, TX');
  assert.deepEqual(records[0].metadata.get('secondaryLocations'), ['Remote (US)']);
  assert.equal(records[0].metadata.get('department'), 'Engineering');
  assert.equal(records[0].metadata.get('team'), 'Platform');
  assert.equal(records[0].metadata.get('isListed'), true);
  assert.equal(records[0].metadata.get('isRemote'), false);
  assert.equal(records[0].metadata.get('workplaceType'), 'Hybrid');
  assert.deepEqual(records[0].metadata.get('employmentType'), ['Full-time']);
  assert.equal(records[0].metadata.get('salaryRaw'), null);
  assert.equal(records[0].metadata.get('salaryMin'), null);
  assert.deepEqual(records[0].metadata.get('compensationComponents'), []);
  assert.equal(records[0].metadata.get('applicationUrl'), 'https://jobs.ashbyhq.com/acme/ashby-101/application');
  assert.ok(records[0].metadata.get('fetchedAt'));
  assert.equal(records[0].metadata.get('expiryDate'), undefined);
  assert.equal('skills' in records[0].metadata.toObject(), false);

  // Discovery does not create or publish Job catalogue entries in this phase.
  assert.equal(await Job.countDocuments(), 0);

  const pending = await api().get('/api/discovery/pending').set(admin);
  assert.equal(pending.status, 200);
  assert.equal(pending.body.total, 2);

  const review = await api().get('/api/admin/discovery/jobs?provider=ashby').set(admin);
  assert.equal(review.status, 200, JSON.stringify(review.body));
  assert.equal(review.body.total, 2);
  assert.equal(review.body.data.every(record => record.provider === 'Ashby'), true);
});

test('integration: Ashby includeCompensation configuration propagates to the request and normalization', async () => {
  const admin = await adminHeaders();
  const compensation = {
    compensationTierSummary: 'Tier 1: $100,000 - $150,000',
    scrapeableCompensationSalarySummary: '$100,000 - $150,000 USD/year',
    summaryComponents: [
      {
        compensationType: 'Salary',
        interval: 'YEAR',
        currencyCode: 'USD',
        minValue: 100000,
        maxValue: 150000,
        summary: 'Base salary'
      }
    ]
  };
  const calls = installFetch(() => jsonResponse(makeBoardResponse([
    makeJob(111, { compensation })
  ])));

  const source = await createAshbySourceViaApi(admin, {
    sourceName: 'Ashby Compensation',
    apiConfig: {
      provider: 'ashby',
      jobBoardName: 'acme',
      includeCompensation: true
    }
  });
  assert.equal(source.apiConfig.includeCompensation, 'true');

  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(sync.status, 200, JSON.stringify(sync.body));
  assert.equal(sync.body.data.imported, 1);
  assert.equal(calls.length, 1);
  const requested = new URL(calls[0].url);
  assert.equal(requested.origin, 'https://api.ashbyhq.com');
  assert.equal(requested.pathname, '/posting-api/job-board/acme');
  assert.equal(requested.search, '?includeCompensation=true');
  assert.deepEqual([...requested.searchParams.entries()], [['includeCompensation', 'true']]);

  const record = await DiscoveryRecord.findOne({ source: source._id, externalId: 'ashby-111' });
  assert.ok(record);
  assert.equal(record.metadata.get('compensationTierSummary'), 'Tier 1: $100,000 - $150,000');
  assert.equal(record.metadata.get('salaryRaw'), '$100,000 - $150,000 USD/year');
  assert.equal(record.metadata.get('salaryMin'), 100000);
  assert.equal(record.metadata.get('salaryMax'), 150000);
  assert.equal(record.metadata.get('salaryCurrency'), 'USD');
  assert.equal(record.metadata.get('salaryInterval'), 'year');
  assert.equal(record.metadata.get('compensationComponents').length, 1);
  assert.equal(await Job.countDocuments(), 0);

  // Default configuration omits compensation even if a provider payload includes it.
  const defaultCalls = installFetch(() => jsonResponse(makeBoardResponse([
    makeJob(112, { compensation })
  ])));
  const defaultSource = await createAshbySourceViaApi(admin, {
    sourceName: 'Ashby Compensation Default',
    apiConfig: { provider: 'ashby', jobBoardName: 'acme' }
  });
  const defaultSync = await api()
    .get(`/api/discovery/sources/${defaultSource._id}/sync`)
    .set(admin);
  assert.equal(defaultSync.status, 200, JSON.stringify(defaultSync.body));
  assert.equal(defaultCalls.length, 1);
  assert.equal(new URL(defaultCalls[0].url).search, '');
  const defaultRecord = await DiscoveryRecord.findOne({
    source: defaultSource._id,
    externalId: 'ashby-112'
  });
  assert.ok(defaultRecord);
  assert.equal(defaultRecord.metadata.get('salaryRaw'), null);
  assert.equal(defaultRecord.metadata.get('salaryMin'), null);
  assert.deepEqual(defaultRecord.metadata.get('compensationComponents'), []);
});

test('integration: empty Ashby job board sync imports nothing and creates no records', async () => {
  const admin = await adminHeaders();
  const calls = installFetch(() => jsonResponse(makeBoardResponse([])));

  const source = await createAshbySourceViaApi(admin);
  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);

  assert.equal(calls.length, 1);
  assert.equal(sync.status, 200, JSON.stringify(sync.body));
  assert.equal(sync.body.data.imported, 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 0);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: duplicate provider IDs produce one record and re-sync does not duplicate records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(makeBoardResponse([
    makeJob(201, { title: 'Original Title' }),
    makeJob(201, { title: 'Duplicate In Same Feed' }),
    makeJob(202, { isListed: false, title: 'Unlisted Role' })
  ])));

  const source = await createAshbySourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.data.imported, 1);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);

  const initial = await DiscoveryRecord.findOne({ source: source._id, externalId: 'ashby-201' });
  assert.equal(initial.title, 'Original Title');
  assert.equal(initial.metadata.get('auditHistory').length, 1);
  assert.equal(initial.metadata.get('auditHistory')[0].action, 'discovered');

  installFetch(() => jsonResponse(makeBoardResponse([
    makeJob(201, {
      title: 'Provider Updated Title',
      descriptionPlain: 'Updated description',
      descriptionHtml: '<p>Updated description</p><script>alert(1)</script>'
    })
  ])));
  const second = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.equal(second.body.data.imported, 0);
  assert.equal(second.body.data.skipped, 1);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);

  const record = await DiscoveryRecord.findOne({ source: source._id, externalId: 'ashby-201' });
  assert.equal(record.approvalStatus, 'pending');
  assert.equal(record.isActive, false);
  assert.equal(record.title, 'Provider Updated Title');
  assert.equal(record.description, 'Updated description');
  assert.equal(record.metadata.get('providerId'), 'ashby');
  assert.equal(record.metadata.get('jobBoardName'), 'acme');
  assert.equal(record.metadata.get('auditHistory').length, 1);
  assert.equal(record.metadata.get('auditHistory')[0].action, 'discovered');
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: re-sync preserves approved/rejected state, admin-curated content and audit history', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(makeBoardResponse([
    makeJob(301, { title: 'Original Approved Role' }),
    makeJob(302, { title: 'Original Rejected Role' })
  ])));

  const source = await createAshbySourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.data.imported, 2);

  const approvedRecord = await DiscoveryRecord.findOne({ source: source._id, externalId: 'ashby-301' });
  const rejectedRecord = await DiscoveryRecord.findOne({ source: source._id, externalId: 'ashby-302' });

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

  installFetch(() => jsonResponse(makeBoardResponse([
    makeJob(301, {
      title: 'Provider Changed Approved Title',
      descriptionPlain: 'Provider changed approved description'
    }),
    makeJob(302, {
      title: 'Provider Changed Rejected Title',
      descriptionPlain: 'Provider changed rejected description'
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
  assert.equal(afterApproved.description, 'Build reliable systems.');
  assert.equal(afterApproved.metadata.get('providerId'), 'ashby');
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
  assert.equal(afterRejected.metadata.get('providerId'), 'ashby');
  assert.equal(afterRejected.metadata.get('auditHistory').length >= 1, true);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: source limitPerSync is passed to the Ashby adapter', async () => {
  const admin = await adminHeaders();
  const calls = installFetch(() => jsonResponse(makeBoardResponse([
    makeJob(401),
    makeJob(402),
    makeJob(403),
    makeJob(404)
  ])));

  const source = await createAshbySourceViaApi(admin, {
    sourceName: 'Ashby Limited',
    limitPerSync: 2
  });

  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(sync.status, 200, JSON.stringify(sync.body));
  assert.equal(sync.body.data.imported, 2);
  assert.equal(calls.length, 1);
  const records = await DiscoveryRecord.find({ source: source._id }).sort({ externalId: 1 });
  assert.deepEqual(records.map(record => record.externalId), ['ashby-401', 'ashby-402']);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: syncSource limitPerSync override bounds Ashby records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(makeBoardResponse([
    makeJob(501),
    makeJob(502),
    makeJob(503)
  ])));

  const source = await createAshbySourceViaApi(admin, {
    sourceName: 'Ashby Override',
    limitPerSync: 4
  });
  const result = await discoveryService.syncSource(source._id, { limitPerSync: 2 });

  assert.equal(result.success, true);
  assert.equal(result.imported, 2);
  const records = await DiscoveryRecord.find({ source: source._id }).sort({ externalId: 1 });
  assert.deepEqual(records.map(record => record.externalId), ['ashby-501', 'ashby-502']);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: failed Ashby sync does not deactivate previously discovered records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(makeBoardResponse([makeJob(601)])));

  const source = await createAshbySourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.data.imported, 1);
  const before = await DiscoveryRecord.findOne({ source: source._id, externalId: 'ashby-601' });
  assert.ok(before);

  for (const [label, mockResponse, expectedStatus, pattern] of [
    ['429', jsonResponse({ error: 'slow down' }, 429, { 'Retry-After': '60' }), 502, /rate limited/i],
    ['500', jsonResponse('server error', 500), 502, /responded 500/i],
    ['404', jsonResponse({ error: 'not found' }, 404), 502, /not found/i],
    ['malformed', jsonResponse('not json', 200), 502, /malformed JSON/i]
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

  const afterNetwork = await DiscoveryRecord.findById(before._id);
  assert.equal(afterNetwork.approvalStatus, 'pending');
  assert.equal(afterNetwork.isActive, false);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: missing or invalid Ashby job board name fails safely without requests or deactivation', async () => {
  const admin = await adminHeaders();

  installFetch(() => jsonResponse(makeBoardResponse([makeJob(701)])));
  const validSource = await createAshbySourceViaApi(admin);
  const sync = await api().get(`/api/discovery/sources/${validSource._id}/sync`).set(admin);
  assert.equal(sync.status, 200, JSON.stringify(sync.body));
  const existing = await DiscoveryRecord.findOne({
    source: validSource._id,
    externalId: 'ashby-701'
  });
  assert.ok(existing);

  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  const missingBoardSource = await createAshbySourceViaApi(admin, {
    sourceName: 'Ashby Missing Board',
    apiConfig: { provider: 'ashby' }
  });
  const missingBoardSync = await api()
    .get(`/api/discovery/sources/${missingBoardSource._id}/sync`)
    .set(admin);
  assert.equal(missingBoardSync.status, 503);
  assert.equal(missingBoardSync.body.success, false);
  assert.match(missingBoardSync.body.message, /not configured/i);

  const invalidBoardSource = await createAshbySourceViaApi(admin, {
    sourceName: 'Ashby Invalid Board',
    apiConfig: { provider: 'ashby', jobBoardName: '../other' }
  });
  const invalidBoardSync = await api()
    .get(`/api/discovery/sources/${invalidBoardSource._id}/sync`)
    .set(admin);
  assert.equal(invalidBoardSync.status, 502);
  assert.equal(invalidBoardSync.body.success, false);
  assert.match(invalidBoardSync.body.message, /jobBoardName/i);

  assert.equal(calls.length, 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: missingBoardSource._id }), 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: invalidBoardSource._id }), 0);

  const after = await DiscoveryRecord.findById(existing._id);
  assert.equal(after.approvalStatus, 'pending');
  assert.equal(after.isActive, false);
  assert.equal(await DiscoveryRecord.countDocuments({ source: validSource._id }), 1);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: disabled Ashby source cannot sync and makes no provider request', async () => {
  const admin = await adminHeaders();

  const source = await createAshbySourceViaApi(admin);
  const toggled = await api()
    .put(`/api/discovery/sources/${source._id}`)
    .set(admin)
    .send({ isEnabled: false });
  assert.equal(toggled.status, 200, JSON.stringify(toggled.body));

  const calls = installFetch(() => jsonResponse(makeBoardResponse([makeJob(801)])));
  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(sync.status, 502);
  assert.equal(sync.body.success, false);
  assert.match(sync.body.message, /disabled/i);
  assert.equal(calls.length, 0);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 0);
  assert.equal(await Job.countDocuments(), 0);
});
