const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const {
  createAdmin,
  createUser,
  createStream,
  createSubDomain,
  createRole,
  createJob
} = require('./factories');
const DiscoverySource = require('../../models/DiscoverySource');
const DiscoveryRecord = require('../../models/DiscoveryRecord');
const Job = require('../../models/Job');
const JobApplication = require('../../models/JobApplication');
const AdminAuditLog = require('../../models/AdminAuditLog');
const dedup = require('../../services/deduplicationService');

setupTestHooks();

const adminAuth = async () => authHeader(await createAdmin());

const createSource = (overrides = {}) => DiscoverySource.create({
  sourceName: `Jobicy ${randomUUID()}`,
  category: 'job',
  sourceType: 'job_board',
  apiConfig: { provider: 'jobicy' },
  ...overrides
});

function makeRecord(source, overrides = {}) {
  const externalId = overrides.externalId || `ext-${randomUUID()}`;
  const baseMetadata = {
    provider: 'jobicy',
    providerId: 'jobicy',
    companyName: 'Acme Corp',
    companyLogo: 'https://cdn.example.test/logo.png',
    location: 'Anywhere',
    geo: 'Anywhere',
    employmentType: ['full-time'],
    employmentTypeRaw: ['Full-Time'],
    level: 'Senior',
    industry: ['Engineering'],
    tags: ['react'],
    salaryRaw: '1000-2000 USD monthly',
    salaryMin: 1000,
    salaryMax: 2000,
    salaryCurrency: 'USD',
    salaryInterval: 'monthly',
    applicationUrl: null,
    expiryDate: '2099-02-01T00:00:00.000Z',
    fetchedAt: '2026-01-03T00:00:00.000Z'
  };
  const metadata = { ...baseMetadata, ...(overrides.metadata || {}) };
  const externalUrl = overrides.externalUrl || `https://jobicy.com/jobs/${externalId}`;
  return DiscoveryRecord.create({
    source: source._id,
    externalId,
    externalUrl,
    canonicalUrl: externalUrl,
    contentType: 'job',
    title: 'Frontend Developer',
    description: 'Build accessible web applications.',
    skills: ['JavaScript', 'React'],
    provider: 'Jobicy',
    publishedDate: new Date('2026-01-02T03:04:05Z'),
    discoveredDate: new Date(),
    lastCheckedDate: new Date(),
    approvalStatus: 'pending',
    isActive: false,
    ...overrides,
    metadata
  });
}

async function approve(admin, record) {
  const response = await api()
    .patch(`/api/admin/discovery/jobs/${record._id}/approve`)
    .set(admin);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response;
}

async function makeRoleFixture(overrides = {}) {
  const stream = await createStream();
  const subDomain = await createSubDomain(stream);
  const role = await createRole(subDomain, overrides);
  return { stream, subDomain, role };
}

// ---------------------------------------------------------------------------
// Authorization
// ---------------------------------------------------------------------------

test('authorization: discovery review and publish endpoints reject unauthenticated and student requests', async () => {
  const admin = await adminAuth();
  const student = authHeader(await createUser());
  const source = await createSource();
  const record = await makeRecord(source);
  const id = record._id.toString();

  const endpoints = [
    { method: 'get', path: '/api/admin/discovery/jobs' },
    { method: 'get', path: `/api/admin/discovery/jobs/${id}` },
    { method: 'patch', path: `/api/admin/discovery/jobs/${id}/approve` },
    { method: 'patch', path: `/api/admin/discovery/jobs/${id}/reject` },
    { method: 'patch', path: `/api/admin/discovery/jobs/${id}/reconsider` },
    { method: 'patch', path: `/api/admin/discovery/jobs/${id}/review`, body: { title: 'X' } },
    { method: 'post', path: `/api/admin/discovery/jobs/${id}/publish`, body: { role: new mongoose.Types.ObjectId().toString() } }
  ];

  for (const endpoint of endpoints) {
    const missing = endpoint.body
      ? await api()[endpoint.method](endpoint.path).send(endpoint.body)
      : await api()[endpoint.method](endpoint.path);
    assert.equal(missing.status, 401, `${endpoint.method} ${endpoint.path}`);

    const denied = endpoint.body
      ? await api()[endpoint.method](endpoint.path).set(student).send(endpoint.body)
      : await api()[endpoint.method](endpoint.path).set(student);
    assert.equal(denied.status, 403, `${endpoint.method} ${endpoint.path}`);
  }

  const allowedList = await api().get('/api/admin/discovery/jobs').set(admin);
  assert.equal(allowedList.status, 200);
  const allowedDetail = await api().get(`/api/admin/discovery/jobs/${id}`).set(admin);
  assert.equal(allowedDetail.status, 200);
  assert.equal(await Job.countDocuments(), 0);
});

// ---------------------------------------------------------------------------
// Review listing / detail
// ---------------------------------------------------------------------------

test('review listing supports bounded pagination and approval/source/provider/search filters', async () => {
  const admin = await adminAuth();
  const sourceA = await createSource({ sourceName: 'Jobicy A' });
  const sourceB = await createSource({ sourceName: 'Jobicy B', apiConfig: { provider: 'jobicy' } });
  const pending = await makeRecord(sourceA, {
    title: 'React Engineer',
    metadata: { companyName: 'Alpha Labs' }
  });
  const approved = await makeRecord(sourceA, {
    title: 'Data Analyst',
    metadata: { companyName: 'Beta Analytics' }
  });
  const rejected = await makeRecord(sourceB, {
    title: 'Backend Developer',
    metadata: { companyName: 'Gamma Systems' }
  });
  approved.approvalStatus = 'approved';
  approved.isActive = true;
  await approved.save();
  rejected.approvalStatus = 'rejected';
  rejected.isActive = false;
  await rejected.save();

  const all = await api().get('/api/admin/discovery/jobs').set(admin);
  assert.equal(all.status, 200);
  assert.equal(all.body.total, 3);
  assert.equal(all.body.data.every(item => item.contentType === 'job'), true);

  const pendingOnly = await api().get('/api/admin/discovery/jobs?approvalStatus=pending').set(admin);
  assert.equal(pendingOnly.status, 200);
  assert.deepEqual(pendingOnly.body.data.map(item => item._id), [pending._id.toString()]);

  const bySource = await api().get(`/api/admin/discovery/jobs?source=${sourceB._id}`).set(admin);
  assert.equal(bySource.status, 200);
  assert.deepEqual(bySource.body.data.map(item => item._id), [rejected._id.toString()]);

  const byProvider = await api().get('/api/admin/discovery/jobs?provider=jobicy').set(admin);
  assert.equal(byProvider.status, 200);
  assert.equal(byProvider.body.total, 3);

  const byTitle = await api().get('/api/admin/discovery/jobs?q=react').set(admin);
  assert.deepEqual(byTitle.body.data.map(item => item._id), [pending._id.toString()]);

  const byCompany = await api().get('/api/admin/discovery/jobs?q=beta').set(admin);
  assert.deepEqual(byCompany.body.data.map(item => item._id), [approved._id.toString()]);

  const paged = await api().get('/api/admin/discovery/jobs?page=1&limit=2').set(admin);
  assert.equal(paged.status, 200);
  assert.equal(paged.body.data.length, 2);
  assert.equal(paged.body.pagination.page, 1);
  assert.equal(paged.body.pagination.limit, 2);
  assert.equal(paged.body.pagination.total, 3);
  assert.equal(paged.body.pagination.pages, 2);

  assert.equal((await api().get('/api/admin/discovery/jobs?approvalStatus=invalid').set(admin)).status, 400);
  assert.equal((await api().get('/api/admin/discovery/jobs?source=not-an-id').set(admin)).status, 400);
  assert.equal((await api().get('/api/admin/discovery/jobs?limit=101').set(admin)).status, 400);
});

test('review detail exposes provider metadata, provenance, edits, expiry and duplicate warnings', async () => {
  const admin = await adminAuth();
  const source = await createSource();
  const record = await makeRecord(source);
  const role = (await makeRoleFixture()).role;
  await createJob(role, {
    title: record.title,
    company: 'Acme Corp',
    source: 'manual',
    externalId: 'manual-1'
  });

  const detail = await api().get(`/api/admin/discovery/jobs/${record._id}`).set(admin);
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  const data = detail.body.data;
  assert.equal(data.externalUrl, record.externalUrl);
  assert.equal(data.provenance.originalListingUrl, record.externalUrl);
  assert.equal(data.provenance.provider, 'Jobicy');
  assert.equal(data.provenance.providerId, 'jobicy');
  assert.equal(data.provenance.source.sourceName, source.sourceName);
  assert.equal(data.metadata.companyName, 'Acme Corp');
  assert.equal(data.providerValues.company, 'Acme Corp');
  assert.equal(data.effectiveValues.expiresAt, '2099-02-01T00:00:00.000Z');
  assert.deepEqual(data.adminEdits, {});
  assert.equal(data.publish, null);
  assert.equal(data.publishedJobId, null);
  assert.ok(data.duplicateWarnings.some(warning => warning.type === 'possible-manual-duplicate'));

  const invalid = await api().get('/api/admin/discovery/jobs/not-an-id').set(admin);
  assert.equal(invalid.status, 400);

  const missing = await api().get(`/api/admin/discovery/jobs/${new mongoose.Types.ObjectId()}`).set(admin);
  assert.equal(missing.status, 404);

  const video = await DiscoveryRecord.create({
    source: source._id,
    externalId: `video-${randomUUID()}`,
    externalUrl: 'https://jobicy.com/jobs/video',
    contentType: 'video',
    title: 'Not a job'
  });
  const wrongType = await api().get(`/api/admin/discovery/jobs/${video._id}`).set(admin);
  assert.equal(wrongType.status, 404);
});

// ---------------------------------------------------------------------------
// Approval / rejection / reconsideration
// ---------------------------------------------------------------------------

test('approval and rejection change review state only and never publish a Job', async () => {
  const admin = await adminAuth();
  const source = await createSource();
  const toApprove = await makeRecord(source);
  const toReject = await makeRecord(source);

  const approved = await api().patch(`/api/admin/discovery/jobs/${toApprove._id}/approve`).set(admin);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.data.approvalStatus, 'approved');
  assert.equal(approved.body.data.isActive, true);
  assert.equal(await Job.countDocuments(), 0);
  assert.equal(approved.body.data.auditHistory.some(entry => entry.action === 'approved'), true);

  const approvedAgain = await api().patch(`/api/admin/discovery/jobs/${toApprove._id}/approve`).set(admin);
  assert.equal(approvedAgain.status, 200);
  assert.equal(approvedAgain.body.data.auditHistory.filter(entry => entry.action === 'approved').length, 1);

  const rejected = await api().patch(`/api/admin/discovery/jobs/${toReject._id}/reject`).set(admin);
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.data.approvalStatus, 'rejected');
  assert.equal(rejected.body.data.isActive, false);
  assert.equal(rejected.body.data.auditHistory.some(entry => entry.action === 'rejected'), true);

  const approveRejected = await api().patch(`/api/admin/discovery/jobs/${toReject._id}/approve`).set(admin);
  assert.equal(approveRejected.status, 409);
  assert.match(approveRejected.body.message, /reconsidered/i);

  const reconsider = await api().patch(`/api/admin/discovery/jobs/${toReject._id}/reconsider`).set(admin);
  assert.equal(reconsider.status, 200);
  assert.equal(reconsider.body.data.approvalStatus, 'pending');
  assert.equal(reconsider.body.data.isActive, false);
  assert.equal(reconsider.body.data.auditHistory.some(entry => entry.action === 'reconsidered'), true);

  const reconsiderPending = await api().patch(`/api/admin/discovery/jobs/${toReject._id}/reconsider`).set(admin);
  assert.equal(reconsiderPending.status, 409);

  const missing = await api().patch(`/api/admin/discovery/jobs/${new mongoose.Types.ObjectId()}/approve`).set(admin);
  assert.equal(missing.status, 404);
  assert.equal(await Job.countDocuments(), 0);
});

test('student discovery feed never exposes pending or rejected records', async () => {
  const admin = await adminAuth();
  const student = authHeader(await createUser());
  const source = await createSource();
  const pending = await makeRecord(source, { externalId: 'pending-1' });
  const rejected = await makeRecord(source, { externalId: 'rejected-1' });
  const approved = await makeRecord(source, { externalId: 'approved-1' });
  rejected.approvalStatus = 'rejected';
  rejected.isActive = false;
  await rejected.save();
  await approve(admin, approved);

  const feed = await api().get('/api/discovery/approved').set(student);
  assert.equal(feed.status, 200);
  const ids = feed.body.data.map(record => record.externalId);
  assert.equal(ids.includes('approved-1'), true);
  assert.equal(ids.includes('pending-1'), false);
  assert.equal(ids.includes('rejected-1'), false);

  const jobsSearch = await api().get('/api/user/search?q=Frontend').set(student);
  assert.equal(jobsSearch.status, 200);
  assert.equal(jobsSearch.body.data.jobs.length, 0);
  assert.equal(await Job.countDocuments(), 0);
  assert.ok(pending && rejected);
});

// ---------------------------------------------------------------------------
// Review edits
// ---------------------------------------------------------------------------

test('admin review edits are stored separately, sanitized, validated and preserve provider data', async () => {
  const admin = await adminAuth();
  const source = await createSource();
  const record = await makeRecord(source, {
    metadata: { companyName: 'Provider Company' }
  });

  const review = await api()
    .patch(`/api/admin/discovery/jobs/${record._id}/review`)
    .set(admin)
    .send({
      title: 'Admin Curated Title',
      company: 'Admin Company',
      description: '<p>Reviewed <strong>description</strong></p><script>alert(1)</script>',
      location: 'Remote',
      salaryRange: '50000-60000 USD yearly',
      currency: 'usd',
      requirements: ['JavaScript', 'React'],
      preferredSkills: ['TypeScript'],
      applicationUrl: 'https://careers.example.test/apply/1',
      expiresAt: '2099-06-01T00:00:00Z',
      note: 'Checked provider page'
    });
  assert.equal(review.status, 200, JSON.stringify(review.body));
  const data = review.body.data;
  assert.equal(data.title, 'Frontend Developer');
  assert.equal(data.metadata.companyName, 'Provider Company');
  assert.equal(data.description, 'Build accessible web applications.');
  assert.deepEqual(data.adminEdits.title, 'Admin Curated Title');
  assert.deepEqual(data.adminEdits.company, 'Admin Company');
  assert.equal(data.providerValues.title, 'Frontend Developer');
  assert.equal(data.providerValues.company, 'Provider Company');
  assert.equal(data.effectiveValues.title, 'Admin Curated Title');
  assert.equal(data.effectiveValues.company, 'Admin Company');
  assert.equal(data.effectiveValues.description, 'Reviewed description');
  assert.equal(data.effectiveValues.currency, 'USD');
  assert.deepEqual(data.effectiveValues.requirements, ['JavaScript', 'React']);
  assert.deepEqual(data.effectiveValues.preferredSkills, ['TypeScript']);
  assert.equal(data.effectiveValues.expiresAt, '2099-06-01T00:00:00.000Z');
  const reviewedEntry = data.auditHistory.find(entry => entry.action === 'reviewed');
  assert.ok(reviewedEntry);
  assert.equal(reviewedEntry.note, 'Checked provider page');
  assert.ok(reviewedEntry.actor);

  for (const body of [
    { isActive: true },
    { provider: 'Evil' },
    { source: new mongoose.Types.ObjectId().toString() },
    { externalId: 'override' },
    { approvalStatus: 'approved' },
    { metadata: { providerId: 'evil' } },
    { applicationUrl: 'javascript:alert(1)' },
    { applicationUrl: 'https://user:pass@example.test/apply' },
    { title: '' },
    { currency: 'US' }
  ]) {
    const response = await api()
      .patch(`/api/admin/discovery/jobs/${record._id}/review`)
      .set(admin)
      .send(body);
    assert.equal(response.status, 400, JSON.stringify(body));
  }

  // Clearing an edit reverts to the provider value.
  const cleared = await api()
    .patch(`/api/admin/discovery/jobs/${record._id}/review`)
    .set(admin)
    .send({ title: null });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.data.effectiveValues.title, 'Frontend Developer');
  assert.equal(Object.hasOwn(cleared.body.data.adminEdits, 'title'), false);

  const missing = await api()
    .patch(`/api/admin/discovery/jobs/${new mongoose.Types.ObjectId()}/review`)
    .set(admin)
    .send({ title: 'X' });
  assert.equal(missing.status, 404);
});

test('approved records and admin-curated data are not overwritten by a discovery re-sync', async () => {
  const admin = await adminAuth();
  const source = await createSource();
  const record = await makeRecord(source, { externalId: 'resync-1' });

  const reviewed = await api()
    .patch(`/api/admin/discovery/jobs/${record._id}/review`)
    .set(admin)
    .send({ title: 'Admin Curated Title', company: 'Admin Company' });
  assert.equal(reviewed.status, 200);
  await approve(admin, record);

  const before = await DiscoveryRecord.findById(record._id);
  const synced = await dedup.upsertRecord({
    source: source._id,
    externalId: 'resync-1',
    contentType: 'job',
    title: 'Provider Overwrite Attempt',
    description: 'Provider overwrite description',
    externalUrl: 'https://jobicy.com/jobs/resync-1-updated',
    canonicalUrl: 'https://jobicy.com/jobs/resync-1-updated',
    provider: 'Jobicy',
    metadata: { providerId: 'jobicy', companyName: 'Provider Overwrite Company' }
  });

  assert.equal(synced.approvalStatus, 'approved');
  assert.equal(synced.isActive, true);
  assert.equal(synced.title, 'Frontend Developer');
  assert.equal(synced.description, before.description);
  assert.equal(synced.externalUrl, before.externalUrl);
  assert.equal(synced.metadata.get('companyName'), 'Acme Corp');
  assert.deepEqual(synced.metadata.get('review').editedFields, before.metadata.get('review').editedFields);
  assert.equal(await Job.countDocuments(), 0);
});

// ---------------------------------------------------------------------------
// Publishing validation
// ---------------------------------------------------------------------------

test('publishing rejects unapproved records, invalid/inactive roles, expired listings and missing essentials', async () => {
  const admin = await adminAuth();
  const { role } = await makeRoleFixture();
  const source = await createSource();
  const pending = await makeRecord(source);
  const rejected = await makeRecord(source);
  rejected.approvalStatus = 'rejected';
  rejected.isActive = false;
  await rejected.save();

  const pendingPublish = await api()
    .post(`/api/admin/discovery/jobs/${pending._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(pendingPublish.status, 409);

  const rejectedPublish = await api()
    .post(`/api/admin/discovery/jobs/${rejected._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(rejectedPublish.status, 409);

  const approved = await makeRecord(source);
  await approve(admin, approved);

  assert.equal((await api().post(`/api/admin/discovery/jobs/${approved._id}/publish`).set(admin).send({})).status, 400);
  assert.equal((await api().post(`/api/admin/discovery/jobs/${approved._id}/publish`).set(admin).send({ role: 'bad-id' })).status, 400);
  assert.equal((await api().post(`/api/admin/discovery/jobs/${approved._id}/publish`).set(admin).send({ role: new mongoose.Types.ObjectId().toString() })).status, 400);

  const inactiveRole = await createRole((await makeRoleFixture()).subDomain, { isActive: false });
  const inactiveResponse = await api()
    .post(`/api/admin/discovery/jobs/${approved._id}/publish`)
    .set(admin)
    .send({ role: inactiveRole._id.toString() });
  assert.equal(inactiveResponse.status, 400);
  assert.match(inactiveResponse.body.message, /active role/i);

  const expired = await makeRecord(source, {
    metadata: { expiryDate: '2020-01-01T00:00:00Z' }
  });
  await approve(admin, expired);
  const expiredResponse = await api()
    .post(`/api/admin/discovery/jobs/${expired._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(expiredResponse.status, 400);
  assert.match(expiredResponse.body.message, /Expired/i);

  const missingCompany = await makeRecord(source, {
    metadata: { companyName: null }
  });
  await approve(admin, missingCompany);
  const missingCompanyResponse = await api()
    .post(`/api/admin/discovery/jobs/${missingCompany._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(missingCompanyResponse.status, 400);
  assert.match(missingCompanyResponse.body.message, /Company is required/i);

  const badUrl = await makeRecord(source, {
    externalUrl: 'https://user:pass@jobicy.com/jobs/bad-url'
  });
  await approve(admin, badUrl);
  const badUrlResponse = await api()
    .post(`/api/admin/discovery/jobs/${badUrl._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(badUrlResponse.status, 400);
  assert.match(badUrlResponse.body.message, /source listing URL/i);

  assert.equal(await Job.countDocuments(), 0);
  for (const record of [approved, expired, missingCompany, badUrl]) {
    const stored = await DiscoveryRecord.findById(record._id);
    assert.equal(stored.metadata.get('publishJobId'), undefined);
    assert.equal(stored.metadata.get('publish'), undefined);
    assert.equal(stored.metadata.get('publishClaimToken'), undefined);
    assert.equal(stored.metadata.get('publishClaimAt'), undefined);
  }
});

// ---------------------------------------------------------------------------
// Publishing success / mapping / provenance / audit
// ---------------------------------------------------------------------------

test('approved record publishes through explicit admin action with mapped fields, provenance and audit', async () => {
  const admin = await adminAuth();
  const { role, subDomain, stream } = await makeRoleFixture();
  const source = await createSource();
  const record = await makeRecord(source, {
    externalId: 'publish-1',
    metadata: {
      companyName: 'Provider Company',
      expiryDate: '2099-04-01T00:00:00.000Z'
    }
  });
  await approve(admin, record);

  const response = await api()
    .post(`/api/admin/discovery/jobs/${record._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.alreadyPublished, false);
  assert.equal(response.body.data.provider.id, 'jobicy');
  assert.equal(response.body.data.provider.name, 'Jobicy');

  const job = response.body.data.job;
  assert.equal(job.title, 'Frontend Developer');
  assert.equal(job.company, 'Provider Company');
  assert.equal(job.role, role._id.toString());
  assert.equal(job.salaryRange, '1000-2000 USD monthly');
  assert.equal(job.salary, '1000-2000 USD monthly');
  assert.equal(job.currency, 'USD');
  assert.deepEqual(job.requirements, []);
  assert.deepEqual(job.preferredSkills, ['JavaScript', 'React']);
  assert.equal(job.location, 'Anywhere');
  assert.equal(job.link, record.externalUrl);
  assert.equal(job.applicationUrl, record.externalUrl);
  assert.equal(job.source, 'jobicy');
  assert.equal(job.externalId, 'publish-1');
  assert.equal(job.description, 'Build accessible web applications.');
  assert.equal(job.isActive, true);
  assert.ok(job.lastVerifiedAt);
  assert.equal(new Date(job.expiresAt).toISOString(), '2099-04-01T00:00:00.000Z');

  assert.equal(await Job.countDocuments(), 1);
  const storedRecord = await DiscoveryRecord.findById(record._id);
  assert.equal(storedRecord.metadata.get('publishJobId'), job._id.toString());
  const publishMeta = storedRecord.metadata.get('publish');
  assert.equal(publishMeta.status, 'published');
  assert.equal(publishMeta.jobId, job._id.toString());
  assert.equal(publishMeta.provider, 'Jobicy');
  assert.equal(publishMeta.providerId, 'jobicy');
  assert.equal(publishMeta.externalId, 'publish-1');
  assert.equal(publishMeta.sourceUrl, record.externalUrl);
  assert.equal(storedRecord.metadata.get('publishClaimToken'), undefined);
  assert.equal(storedRecord.metadata.get('publishClaimAt'), undefined);
  assert.ok(storedRecord.metadata.get('auditHistory').some(entry => entry.action === 'published'));

  const auditLogs = await AdminAuditLog.find({ entityType: 'job', entityId: job._id });
  assert.equal(auditLogs.length, 1);
  assert.equal(auditLogs[0].action, 'created');
  assert.ok(auditLogs[0].actor);
  assert.ok(auditLogs[0].changedFields.includes('publishedFromDiscovery'));

  // Student APIs expose the published Job through the existing Job collection.
  const student = authHeader(await createUser());
  const search = await api().get('/api/user/search?q=Frontend').set(student);
  assert.equal(search.status, 200);
  assert.equal(search.body.data.jobs.some(item => item._id === job._id.toString()), true);
  const roleDetails = await api().get(`/api/user/role-details/${role._id}`).set(student);
  assert.equal(roleDetails.status, 200);
  assert.equal(roleDetails.body.data.jobs.some(item => item._id === job._id.toString()), true);
  assert.equal(roleDetails.body.data.jobs.find(item => item._id === job._id.toString()).source, 'jobicy');

  const apply = await api()
    .post('/api/user/jobs/apply')
    .set(student)
    .send({ jobId: job._id.toString(), notes: 'Interested' });
  assert.equal(apply.status, 201);
  assert.equal(await JobApplication.countDocuments({ job: job._id }), 1);
  assert.ok(subDomain && stream);
});

test('admin-reviewed edits are used when publishing without mutating provider values', async () => {
  const admin = await adminAuth();
  const { role } = await makeRoleFixture();
  const source = await createSource();
  const record = await makeRecord(source, {
    externalId: 'reviewed-publish-1',
    metadata: { companyName: null, location: null, salaryRaw: null, salaryCurrency: null }
  });
  await approve(admin, record);

  const review = await api()
    .patch(`/api/admin/discovery/jobs/${record._id}/review`)
    .set(admin)
    .send({
      title: 'Admin Title',
      company: 'Admin Company',
      description: '<p>Admin <strong>reviewed</strong> description</p><script>bad()</script>',
      location: 'Remote',
      salaryRange: '70000-80000 USD yearly',
      currency: 'usd',
      requirements: ['JavaScript'],
      preferredSkills: ['React'],
      applicationUrl: 'https://careers.example.test/apply/2',
      expiresAt: '2099-07-01T00:00:00Z'
    });
  assert.equal(review.status, 200, JSON.stringify(review.body));

  const response = await api()
    .post(`/api/admin/discovery/jobs/${record._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const job = response.body.data.job;
  assert.equal(job.title, 'Admin Title');
  assert.equal(job.company, 'Admin Company');
  assert.equal(job.description, 'Admin reviewed description');
  assert.equal(job.location, 'Remote');
  assert.equal(job.salaryRange, '70000-80000 USD yearly');
  assert.equal(job.salary, '70000-80000 USD yearly');
  assert.equal(job.currency, 'USD');
  assert.deepEqual(job.requirements, ['JavaScript']);
  assert.deepEqual(job.preferredSkills, ['React']);
  assert.equal(job.applicationUrl, 'https://careers.example.test/apply/2');
  assert.equal(job.link, record.externalUrl);
  assert.equal(new Date(job.expiresAt).toISOString(), '2099-07-01T00:00:00.000Z');

  const storedRecord = await DiscoveryRecord.findById(record._id);
  assert.equal(storedRecord.title, 'Frontend Developer');
  assert.equal(storedRecord.description, 'Build accessible web applications.');
  assert.equal(storedRecord.metadata.get('companyName'), null);
  assert.equal(storedRecord.metadata.get('review').editedFields.title, 'Admin Title');

  // Editing a published record is rejected; the published Job stays untouched.
  const editAfterPublish = await api()
    .patch(`/api/admin/discovery/jobs/${record._id}/review`)
    .set(admin)
    .send({ title: 'Late Edit' });
  assert.equal(editAfterPublish.status, 409);
});

test('client-supplied protected fields cannot override provider metadata during publish', async () => {
  const admin = await adminAuth();
  const { role } = await makeRoleFixture();
  const source = await createSource();
  const record = await makeRecord(source, { externalId: 'protected-1' });
  await approve(admin, record);

  const response = await api()
    .post(`/api/admin/discovery/jobs/${record._id}/publish`)
    .set(admin)
    .send({
      role: role._id.toString(),
      isActive: false,
      provider: 'Evil',
      source: 'evil',
      externalId: 'override',
      link: 'javascript:alert(1)',
      applicationUrl: 'javascript:alert(1)',
      title: 'Client Override'
    });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const job = response.body.data.job;
  assert.equal(job.title, 'Frontend Developer');
  assert.equal(job.source, 'jobicy');
  assert.equal(job.externalId, 'protected-1');
  assert.equal(job.link, record.externalUrl);
  assert.equal(job.applicationUrl, record.externalUrl);
  assert.equal(job.isActive, true);
});

// ---------------------------------------------------------------------------
// Idempotency, concurrency, manual job and application safety
// ---------------------------------------------------------------------------

test('repeated publish returns the existing Job and preserves applications', async () => {
  const admin = await adminAuth();
  const student = await createUser();
  const { role } = await makeRoleFixture();
  const source = await createSource();
  const record = await makeRecord(source, { externalId: 'repeat-1' });
  await approve(admin, record);

  const first = await api()
    .post(`/api/admin/discovery/jobs/${record._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(first.status, 201);
  const jobId = first.body.data.job._id;

  const application = await api()
    .post('/api/user/jobs/apply')
    .set(authHeader(student))
    .send({ jobId });
  assert.equal(application.status, 201);

  const second = await api()
    .post(`/api/admin/discovery/jobs/${record._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.equal(second.body.data.alreadyPublished, true);
  assert.equal(second.body.data.job._id, jobId);
  assert.equal(await Job.countDocuments(), 1);

  const third = await api()
    .post(`/api/admin/discovery/jobs/${record._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(third.status, 200);
  assert.equal(third.body.data.job._id, jobId);
  assert.equal(await Job.countDocuments(), 1);

  const storedApplication = await JobApplication.findOne({ user: student._id, job: jobId });
  assert.ok(storedApplication);
  assert.equal(storedApplication.status, 'applied');

  const storedRecord = await DiscoveryRecord.findById(record._id);
  assert.equal(storedRecord.metadata.get('auditHistory').filter(entry => entry.action === 'published').length, 1);
});

test('concurrent publish attempts cannot create duplicate Jobs', async () => {
  const admin = await adminAuth();
  const { role } = await makeRoleFixture();
  const source = await createSource();
  const record = await makeRecord(source, { externalId: 'concurrent-1' });
  await approve(admin, record);

  const responses = await Promise.all([1, 2, 3].map(() => api()
    .post(`/api/admin/discovery/jobs/${record._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() })));

  const statuses = responses.map(response => response.status);
  assert.equal(statuses.includes(201), true, JSON.stringify(statuses));
  assert.equal(statuses.every(status => status === 200 || status === 201), true, JSON.stringify(statuses));
  const createdCount = statuses.filter(status => status === 201).length;
  assert.equal(createdCount, 1);

  const jobs = await Job.find({ source: 'jobicy', externalId: 'concurrent-1' });
  assert.equal(jobs.length, 1);
  assert.equal(await Job.countDocuments(), 1);

  for (const response of responses) {
    assert.equal(response.body.data.job._id, jobs[0]._id.toString());
  }

  const storedRecord = await DiscoveryRecord.findById(record._id);
  assert.equal(storedRecord.metadata.get('publishJobId'), jobs[0]._id.toString());
  assert.equal(storedRecord.metadata.get('publishClaimToken'), undefined);
  assert.equal(storedRecord.metadata.get('publishClaimAt'), undefined);
});

test('publishing does not overwrite or delete a manual Job with matching title/company', async () => {
  const admin = await adminAuth();
  const { role } = await makeRoleFixture();
  const manualJob = await createJob(role, {
    title: 'Frontend Developer',
    company: 'Acme Corp',
    source: 'manual',
    externalId: 'manual-1',
    requirements: ['Manual Requirement']
  });
  const source = await createSource();
  const record = await makeRecord(source, { externalId: 'manual-safe-1' });
  await approve(admin, record);

  const detail = await api().get(`/api/admin/discovery/jobs/${record._id}`).set(admin);
  assert.equal(detail.status, 200);
  assert.ok(detail.body.data.duplicateWarnings.some(warning =>
    warning.type === 'possible-manual-duplicate' && warning.jobId === manualJob._id.toString()
  ));

  const published = await api()
    .post(`/api/admin/discovery/jobs/${record._id}/publish`)
    .set(admin)
    .send({ role: role._id.toString() });
  assert.equal(published.status, 201);
  assert.notEqual(published.body.data.job._id, manualJob._id.toString());
  assert.equal(await Job.countDocuments(), 2);

  const storedManual = await Job.findById(manualJob._id);
  assert.equal(storedManual.title, 'Frontend Developer');
  assert.equal(storedManual.company, 'Acme Corp');
  assert.equal(storedManual.source, 'manual');
  assert.equal(storedManual.externalId, 'manual-1');
  assert.deepEqual(storedManual.requirements, ['Manual Requirement']);
  assert.equal(storedManual.isActive, true);
});

test('existing admin job CRUD continues to work alongside the discovery bridge', async () => {
  const admin = await adminAuth();
  const { role } = await makeRoleFixture();

  const created = await api()
    .post('/api/admin/jobs')
    .set(admin)
    .send({
      title: 'Manual Admin Job',
      company: 'Manual Admin Co',
      role: role._id.toString(),
      location: 'Onsite'
    });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const updated = await api()
    .put(`/api/admin/jobs/${created.body.data._id}`)
    .set(admin)
    .send({
      title: 'Updated Admin Job',
      company: 'Manual Admin Co',
      role: role._id.toString(),
      location: 'Hybrid'
    });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  assert.equal(updated.body.data.title, 'Updated Admin Job');

  const deactivated = await api()
    .delete(`/api/admin/jobs/${created.body.data._id}`)
    .set(admin);
  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.body.data.isActive, false);
});
