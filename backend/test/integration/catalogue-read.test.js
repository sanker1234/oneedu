const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const {
    createAdmin,
    createUser,
    createStream,
    createSubDomain,
    createRole,
    createCourse,
    createCertification,
    createJob
} = require('./factories');

const Stream = require('../../models/Stream');
const SubDomain = require('../../models/SubDomain');
const Role = require('../../models/Role');
const Course = require('../../models/Course');
const Job = require('../../models/Job');

setupTestHooks();

const adminAuth = async () => authHeader(await createAdmin());
const studentAuth = async () => authHeader(await createUser());

const ids = documents => documents.map(document => document._id.toString()).sort();

// Soft deactivation

test('deactivating a stream keeps its children (no cascade delete)', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);
    const course = await createCourse({
        stream: stream._id,
        subDomain: subDomain._id,
        role: role._id
    });
    const job = await createJob(role);

    const response = await api().delete(`/api/admin/streams/${stream._id}`).set(auth);
    assert.equal(response.status, 200);
    assert.equal(response.body.data.isActive, false);

    assert.ok(await SubDomain.findById(subDomain._id));
    assert.ok(await Role.findById(role._id));
    assert.ok(await Course.findById(course._id));
    assert.ok(await Job.findById(job._id));
});

test('deactivating a subdomain keeps roles, courses, and jobs', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);
    const course = await createCourse({ subDomain: subDomain._id, role: role._id });
    const job = await createJob(role);

    const response = await api().delete(`/api/admin/substreams/${subDomain._id}`).set(auth);
    assert.equal(response.status, 200);

    assert.ok(await Role.findById(role._id));
    assert.ok(await Course.findById(course._id));
    assert.ok(await Job.findById(job._id));
});

test('deactivating a role keeps its courses and jobs', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);
    const course = await createCourse({ role: role._id });
    const job = await createJob(role);

    const response = await api().delete(`/api/admin/roles/${role._id}`).set(auth);
    assert.equal(response.status, 200);

    assert.ok(await Course.findById(course._id));
    assert.ok(await Job.findById(job._id));
});

// Public and student reads

test('serves only active streams and subdomains publicly', async () => {
    const activeStream = await createStream();
    const activeSubDomain = await createSubDomain(activeStream);
    await createSubDomain(activeStream, { isActive: false });

    const inactiveStream = await createStream({ isActive: false });
    await createSubDomain(inactiveStream);

    const response = await api().get('/api/user/streams');

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.length, 1);
    assert.equal(response.body.data[0]._id.toString(), activeStream._id.toString());
    assert.equal(response.body.data[0].subDomains.length, 1);
    assert.equal(response.body.data[0].subDomains[0]._id.toString(), activeSubDomain._id.toString());
});

test('hides inactive specializations from the student career path', async () => {
    const auth = await studentAuth();
    const stream = await createStream();
    const activeSubDomain = await createSubDomain(stream);
    await createSubDomain(stream, { isActive: false });

    const response = await api().get(`/api/user/career-path/${stream._id}`).set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.subDomains.length, 1);
    assert.equal(response.body.data.subDomains[0]._id.toString(), activeSubDomain._id.toString());
});

test('returns an inactive branch by id on the career path (current behavior)', async () => {
    const auth = await studentAuth();
    const inactiveStream = await createStream({ isActive: false });
    await createSubDomain(inactiveStream);

    const response = await api().get(`/api/user/career-path/${inactiveStream._id}`).set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data._id.toString(), inactiveStream._id.toString());
});

test('returns only active roles and rejects an inactive specialization', async () => {
    const auth = await studentAuth();
    const stream = await createStream();
    const activeSubDomain = await createSubDomain(stream);
    const activeRole = await createRole(activeSubDomain);
    await createRole(activeSubDomain, { isActive: false });

    const active = await api().get(`/api/user/roles/${activeSubDomain._id}`).set(auth);
    assert.equal(active.status, 200);
    assert.equal(active.body.data.length, 1);
    assert.equal(active.body.data[0]._id.toString(), activeRole._id.toString());

    const inactiveSubDomain = await createSubDomain(stream, { isActive: false });
    await createRole(inactiveSubDomain);
    const inactive = await api().get(`/api/user/roles/${inactiveSubDomain._id}`).set(auth);
    assert.equal(inactive.status, 404);
    assert.deepEqual(inactive.body, { success: false, message: 'Specialization not found' });
});

test('role details expose only active courses, available jobs, and active certifications', async () => {
    const auth = await studentAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);

    const activeCourse = await createCourse({ role: role._id });
    const inactiveCourse = await createCourse({ role: role._id, isActive: false });

    const activeJob = await createJob(role);
    await createJob(role, { isActive: false });
    await createJob(role, { expiresAt: new Date(Date.now() - 86400000) });

    const activeCertification = await createCertification(subDomain, { roles: [role._id] });
    await createCertification(subDomain, { roles: [role._id], isActive: false });

    const response = await api().get(`/api/user/role-details/${role._id}`).set(auth);

    assert.equal(response.status, 200);
    assert.deepEqual(ids(response.body.data.courses), [activeCourse._id.toString()]);
    assert.deepEqual(ids(response.body.data.jobs), [activeJob._id.toString()]);
    assert.deepEqual(ids(response.body.data.certifications), [activeCertification._id.toString()]);
    assert.equal(response.body.data.courses.some(course => course._id === inactiveCourse._id.toString()), false);
});

test('rejects role details for an inactive role', async () => {
    const auth = await studentAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain, { isActive: false });

    const response = await api().get(`/api/user/role-details/${role._id}`).set(auth);

    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { success: false, message: 'Role not found' });
});

test('courses by substream returns only active courses and available jobs', async () => {
    const auth = await studentAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);
    await createRole(subDomain, { isActive: false });

    const activeCourse = await createCourse({ stream: stream._id, subDomain: subDomain._id });
    await createCourse({ stream: stream._id, subDomain: subDomain._id, isActive: false });

    const activeJob = await createJob(role);
    await createJob(role, { isActive: false });
    await createJob(role, { expiresAt: new Date(Date.now() - 86400000) });

    const activeCertification = await createCertification(subDomain);
    await createCertification(subDomain, { isActive: false });

    const response = await api()
        .get(`/api/user/streams/${stream.slug}/substreams/${subDomain.slug}/courses`)
        .set(auth);

    assert.equal(response.status, 200);
    assert.deepEqual(ids(response.body.data.courses), [activeCourse._id.toString()]);
    assert.deepEqual(ids(response.body.data.jobs), [activeJob._id.toString()]);
    assert.deepEqual(ids(response.body.data.certifications), [activeCertification._id.toString()]);
    assert.equal(response.body.data.roles.length, 1);
});

test('courses by substream rejects inactive streams and substreams', async () => {
    const auth = await studentAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const inactiveSubDomain = await createSubDomain(stream, { isActive: false });
    const inactiveStream = await createStream({ isActive: false });
    const subDomainUnderInactiveStream = await createSubDomain(inactiveStream);

    const inactiveSub = await api()
        .get(`/api/user/streams/${stream.slug}/substreams/${inactiveSubDomain.slug}/courses`)
        .set(auth);
    assert.equal(inactiveSub.status, 404);
    assert.deepEqual(inactiveSub.body, { success: false, message: 'Sub-stream not found' });

    const inactiveBranch = await api()
        .get(`/api/user/streams/${inactiveStream.slug}/substreams/${subDomainUnderInactiveStream.slug}/courses`)
        .set(auth);
    assert.equal(inactiveBranch.status, 404);
    assert.deepEqual(inactiveBranch.body, { success: false, message: 'Stream not found' });

    assert.ok(subDomain);
});

test('student search only returns active catalogue records', async () => {
    const auth = await studentAuth();
    const term = `quantum${randomUUID().slice(0, 8)}`;

    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);

    const activeCourse = await createCourse({ title: `${term} Active Course` });
    await createCourse({ title: `${term} Inactive Course`, isActive: false });

    const activeJob = await createJob(role, { title: `${term} Active Job` });
    await createJob(role, { title: `${term} Inactive Job`, isActive: false });
    await createJob(role, {
        title: `${term} Expired Job`,
        expiresAt: new Date(Date.now() - 86400000)
    });

    const activeRole = await createRole(subDomain, { title: `${term} Active Role` });
    await createRole(subDomain, { title: `${term} Inactive Role`, isActive: false });

    const activeStream = await createStream({ name: `${term} Active Stream` });
    await createStream({ name: `${term} Inactive Stream`, isActive: false });

    const response = await api().get(`/api/user/search?q=${term}`).set(auth);

    assert.equal(response.status, 200);
    assert.deepEqual(ids(response.body.data.courses), [activeCourse._id.toString()]);
    assert.deepEqual(ids(response.body.data.jobs), [activeJob._id.toString()]);
    assert.deepEqual(ids(response.body.data.roles), [activeRole._id.toString()]);
    assert.deepEqual(ids(response.body.data.streams), [activeStream._id.toString()]);
});

test('student search returns empty collections for a short query and rejects an overlong query', async () => {
    const auth = await studentAuth();

    const short = await api().get('/api/user/search?q=a').set(auth);
    assert.equal(short.status, 200);
    assert.deepEqual(short.body.data, {
        courses: [],
        jobs: [],
        roles: [],
        streams: []
    });

    const overlong = await api().get(`/api/user/search?q=${'x'.repeat(101)}`).set(auth);
    assert.equal(overlong.status, 400);
    assert.deepEqual(overlong.body, { success: false, message: 'Search query is too long' });
});

// Admin list pagination, filtering, search, and sorting

test('paginates admin catalogue lists', async () => {
    const auth = await adminAuth();
    await createStream();
    await createStream();
    await createStream();

    const firstPage = await api().get('/api/admin/streams?page=1&limit=2').set(auth);
    assert.equal(firstPage.status, 200);
    assert.equal(firstPage.body.data.length, 2);
    assert.equal(firstPage.body.total, 3);
    assert.deepEqual(firstPage.body.pagination, { page: 1, limit: 2, total: 3, pages: 2 });

    const secondPage = await api().get('/api/admin/streams?page=2&limit=2').set(auth);
    assert.equal(secondPage.status, 200);
    assert.equal(secondPage.body.data.length, 1);
    assert.deepEqual(secondPage.body.pagination, { page: 2, limit: 2, total: 3, pages: 2 });
});

test('filters admin catalogue lists by active status', async () => {
    const auth = await adminAuth();
    const activeStream = await createStream();
    const inactiveStream = await createStream({ isActive: false });

    const active = await api().get('/api/admin/streams?status=active').set(auth);
    assert.equal(active.status, 200);
    assert.deepEqual(ids(active.body.data), [activeStream._id.toString()]);

    const inactive = await api().get('/api/admin/streams?status=inactive').set(auth);
    assert.equal(inactive.status, 200);
    assert.deepEqual(ids(inactive.body.data), [inactiveStream._id.toString()]);
});

test('searches admin catalogue lists case-insensitively', async () => {
    const auth = await adminAuth();
    const needle = `findable${randomUUID().slice(0, 8)}`;
    const match = await createStream({ name: `${needle} Stream` });
    await createStream({ name: `Other ${randomUUID()} Stream` });

    const response = await api().get(`/api/admin/streams?q=${needle.toUpperCase()}`).set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.deepEqual(ids(response.body.data), [match._id.toString()]);
});

test('sorts admin catalogue lists by most recently updated', async () => {
    const auth = await adminAuth();
    const first = await createStream({ name: `First ${randomUUID()}` });
    await createStream({ name: `Second ${randomUUID()}` });

    await new Promise(resolve => setTimeout(resolve, 5));

    const update = await api()
        .put(`/api/admin/streams/${first._id}`)
        .set(auth)
        .send({ name: `First Updated ${randomUUID()}`, description: 'Updated for sorting' });
    assert.equal(update.status, 200);

    const response = await api().get('/api/admin/streams').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data[0]._id.toString(), first._id.toString());
    assert.ok(await Stream.findById(first._id));
});
