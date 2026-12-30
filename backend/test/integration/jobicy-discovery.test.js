const test = require('node:test');
const assert = require('node:assert/strict');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const {
  createAdmin,
  createJob,
  createRole,
  createStream,
  createSubDomain
} = require('./factories');
const DiscoverySource = require('../../models/DiscoverySource');
const DiscoveryRecord = require('../../models/DiscoveryRecord');
const Job = require('../../models/Job');

setupTestHooks();

const ORIGINAL_FETCH = globalThis.fetch;

function jsonResponse(body, status = 200, headers = {}) {
  const normalizedHeaders = {};
  for (const [key, value] of Object.entries(headers)) normalizedHeaders[key.toLowerCase()] = String(value);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: name => normalizedHeaders[String(name).toLowerCase()] ?? null
    },
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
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
    url: `https://jobicy.com/jobs/${id}-role`,
    jobSlug: `${id}-role`,
    jobTitle: `Remote Role ${id}`,
    companyName: `Company ${id}`,
    companyLogo: false,
    jobIndustry: ['Engineering'],
    jobType: ['Full-Time'],
    jobTypeSlugs: ['full-time'],
    jobGeo: 'Anywhere',
    jobLevel: 'Senior',
    jobLevelSlugs: ['senior'],
    jobExcerpt: 'Summary',
    jobDescription: '<p>Job <strong>description</strong></p><script>alert(1)</script>',
    pubDate: '2026-01-02T03:04:05Z',
    companySlug: `company-${id}`,
    expiryDate: '2026-02-01T00:00:00Z',
    salaryMin: 1000,
    salaryMax: 2000,
    salaryCurrency: 'USD',
    salaryPeriod: 'monthly',
    ...overrides
  };
}

function jobsPage(jobs, nextCursor = null, hasMore = false) {
  return {
    apiVersion: '2.4.1',
    jobCount: jobs.length,
    lastUpdate: jobs.length ? jobs[0].pubDate : '',
    nextCursor,
    hasMore,
    appliedFilters: { count: jobs.length || 100 },
    jobs,
    statusCode: 200,
    success: true
  };
}

async function adminHeaders() {
  return authHeader(await createAdmin());
}

async function createJobicySourceViaApi(headers, overrides = {}) {
  const response = await api()
    .post('/api/discovery/sources')
    .set(headers)
    .send({
      sourceName: 'Jobicy',
      category: 'job',
      sourceType: 'job_board',
      apiConfig: { provider: 'jobicy', tag: 'react', count: '2' },
      ...overrides
    });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.data;
}

test.afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

test('integration: Jobicy source sync creates pending/inactive job records without creating Job documents', async () => {
  const admin = await adminHeaders();
  const calls = installFetch(() => jsonResponse(jobsPage([
    makeJob(101),
    makeJob(102)
  ])));

  const source = await createJobicySourceViaApi(admin);
  assert.equal(source.category, 'job');
  assert.equal(source.sourceType, 'job_board');
  assert.equal(source.apiConfig.provider, 'jobicy');

  const sync = await api()
    .get(`/api/discovery/sources/${source._id}/sync`)
    .set(admin);

  assert.equal(sync.status, 200, JSON.stringify(sync.body));
  assert.equal(sync.body.success, true);
  assert.equal(sync.body.data.imported, 2);
  assert.equal(sync.body.data.errors, 0);
  assert.equal(calls.length, 1);
  const requested = new URL(calls[0].url);
  assert.equal(requested.origin, 'https://jobicy.com');
  assert.equal(requested.pathname, '/api/jobs');
  assert.equal(requested.searchParams.get('provider'), null);
  assert.equal(requested.searchParams.get('tag'), 'react');
  assert.equal(requested.searchParams.get('count'), '2');

  const records = await DiscoveryRecord.find({ source: source._id }).sort({ externalId: 1 });
  assert.equal(records.length, 2);
  assert.equal(records.every(r => r.contentType === 'job'), true);
  assert.equal(records.every(r => r.approvalStatus === 'pending'), true);
  assert.equal(records.every(r => r.isActive === false), true);
  assert.equal(records[0].externalId, '101');
  assert.equal(records[0].provider, 'Jobicy');
  assert.equal(records[0].externalUrl, 'https://jobicy.com/jobs/101-role');
  assert.equal(records[0].description, 'Job description');
  assert.equal(records[0].metadata.get('providerId'), 'jobicy');
  assert.equal(records[0].metadata.get('companyName'), 'Company 101');
  assert.equal(records[0].metadata.get('location'), 'Anywhere');
  assert.deepEqual(records[0].metadata.get('employmentType'), ['full-time']);
  assert.equal(records[0].metadata.get('salaryRaw'), '1000-2000 USD monthly');
  assert.ok(records[0].metadata.get('fetchedAt'));

  // Discovery does not create or publish Job catalogue entries in this phase.
  assert.equal(await Job.countDocuments(), 0);

  const pending = await api().get('/api/discovery/pending').set(admin);
  assert.equal(pending.status, 200);
  assert.equal(pending.body.total, 2);
});

test('integration: re-sync does not duplicate records and preserves pending review state', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(jobsPage([makeJob(201, { jobTitle: 'Original Title' })])));

  const source = await createJobicySourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200);
  assert.equal(first.body.data.imported, 1);

  installFetch(() => jsonResponse(jobsPage([makeJob(201, {
    jobTitle: 'Provider Updated Title',
    jobDescription: '<p>Updated description</p>'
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
  assert.equal(record.externalUrl, 'https://jobicy.com/jobs/201-role');
  assert.equal(record.metadata.get('providerId'), 'jobicy');
});

test('integration: re-sync preserves approved records and admin-curated fields', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(jobsPage([makeJob(301, { jobTitle: 'Original Title' })])));

  const source = await createJobicySourceViaApi(admin);
  await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);

  const created = await DiscoveryRecord.findOne({ source: source._id, externalId: '301' });
  const approved = await api()
    .post(`/api/discovery/pending/${created._id}/approve`)
    .set(admin);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.data.approvalStatus, 'approved');
  assert.equal(approved.body.data.isActive, true);

  created.approvalStatus = 'approved';
  created.isActive = true;
  created.title = 'Admin Curated Title';
  await created.save();
  const checkedBefore = created.lastCheckedDate;

  installFetch(() => jsonResponse(jobsPage([makeJob(301, {
    jobTitle: 'Provider Changed Title',
    jobDescription: '<p>Provider changed description</p>'
  })])));
  const resync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(resync.status, 200);
  assert.equal(resync.body.data.imported, 0);
  assert.equal(resync.body.data.skipped, 1);
  assert.equal(resync.body.data.alreadyApproved, 1);

  const after = await DiscoveryRecord.findById(created._id);
  assert.equal(after.approvalStatus, 'approved');
  assert.equal(after.isActive, true);
  assert.equal(after.title, 'Admin Curated Title');
  assert.equal(after.description, 'Job description');
  assert.equal(after.metadata.get('providerId'), 'jobicy');
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);
  if (checkedBefore) {
    assert.ok(after.lastCheckedDate.getTime() >= checkedBefore.getTime());
  }
});

test('integration: re-sync preserves rejected review state and never silently approves', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(jobsPage([makeJob(401, { jobTitle: 'Rejected Role' })])));

  const source = await createJobicySourceViaApi(admin);
  await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);

  const created = await DiscoveryRecord.findOne({ source: source._id, externalId: '401' });
  const rejected = await api()
    .post(`/api/discovery/pending/${created._id}/reject`)
    .set(admin);
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.data.approvalStatus, 'rejected');
  assert.equal(rejected.body.data.isActive, false);

  installFetch(() => jsonResponse(jobsPage([makeJob(401, {
    jobTitle: 'Provider Re-submitted Role',
    jobDescription: '<p>New provider description</p>'
  })])));
  const resync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(resync.status, 200);
  assert.equal(resync.body.data.imported, 0);
  assert.equal(resync.body.data.skipped, 1);

  const after = await DiscoveryRecord.findById(created._id);
  assert.equal(after.approvalStatus, 'rejected');
  assert.equal(after.isActive, false);
  assert.equal(after.title, 'Provider Re-submitted Role');
  assert.equal(after.metadata.get('providerId'), 'jobicy');
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);
  assert.equal(await Job.countDocuments(), 0);
});

test('integration: existing manually curated Job documents remain untouched', async () => {
  const admin = await adminHeaders();
  const stream = await createStream();
  const subDomain = await createSubDomain(stream);
  const role = await createRole(subDomain);
  const manualJob = await createJob(role, { title: 'Manual Job', company: 'Manual Co' });

  installFetch(() => jsonResponse(jobsPage([makeJob(501)])));
  const source = await createJobicySourceViaApi(admin);
  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(sync.status, 200);
  assert.equal(sync.body.data.imported, 1);

  assert.equal(await Job.countDocuments(), 1);
  const after = await Job.findById(manualJob._id);
  assert.equal(after.title, 'Manual Job');
  assert.equal(after.company, 'Manual Co');
  assert.equal(after.isActive, true);
});

test('integration: source limitPerSync is passed to the Jobicy adapter', async () => {
  const admin = await adminHeaders();
  const calls = installFetch(() => jsonResponse(jobsPage([
    makeJob(601),
    makeJob(602),
    makeJob(603)
  ], null, false)));

  const source = await createJobicySourceViaApi(admin, {
    limitPerSync: 1,
    apiConfig: { provider: 'jobicy', count: '1' }
  });

  const sync = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(sync.status, 200);
  assert.equal(sync.body.data.imported, 1);
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).searchParams.get('count'), '1');
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);
});

test('integration: provider failure records lastError and does not create or deactivate records', async () => {
  const admin = await adminHeaders();
  installFetch(() => jsonResponse(jobsPage([makeJob(701)])));

  const source = await createJobicySourceViaApi(admin);
  const first = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(first.status, 200);
  const before = await DiscoveryRecord.findOne({ source: source._id, externalId: '701' });

  installFetch(() => jsonResponse({ success: false }, 429, { 'Retry-After': '60' }));
  const failed = await api().get(`/api/discovery/sources/${source._id}/sync`).set(admin);
  assert.equal(failed.status, 502);
  assert.equal(failed.body.success, false);
  assert.match(failed.body.message, /rate limited/i);

  const after = await DiscoveryRecord.findById(before._id);
  assert.equal(after.approvalStatus, 'pending');
  assert.equal(after.isActive, false);
  assert.equal(await DiscoveryRecord.countDocuments({ source: source._id }), 1);

  const refreshedSource = await DiscoverySource.findById(source._id);
  assert.match(refreshedSource.lastError, /rate limited/i);
});
