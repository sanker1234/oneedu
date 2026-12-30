const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const mongoose = require('mongoose');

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
const Certification = require('../../models/Certification');
const Job = require('../../models/Job');

setupTestHooks();

const adminAuth = async () => authHeader(await createAdmin());

const streamPayload = (overrides = {}) => ({
    name: `Stream ${randomUUID()}`,
    description: 'Test engineering stream description',
    ...overrides
});

const subDomainPayload = (stream, overrides = {}) => ({
    name: `Specialization ${randomUUID()}`,
    stream: String(stream._id || stream),
    ...overrides
});

const rolePayload = (subDomain, overrides = {}) => ({
    title: `Role ${randomUUID()}`,
    subDomain: String(subDomain._id || subDomain),
    requiredSkills: [{ name: 'JavaScript', weight: 1, importance: 'high' }],
    ...overrides
});

const coursePayload = (overrides = {}) => ({
    title: `Course ${randomUUID()}`,
    skill: 'JavaScript',
    provider: `Provider ${randomUUID()}`,
    type: 'Free',
    link: 'https://example.test/course',
    ...overrides
});

const certificationPayload = (subDomain, overrides = {}) => ({
    name: `Certification ${randomUUID()}`,
    issuer: 'Test Issuer',
    subDomain: String(subDomain._id || subDomain),
    ...overrides
});

const jobPayload = (role, overrides = {}) => ({
    title: `Job ${randomUUID()}`,
    company: 'Test Company',
    role: String(role._id || role),
    ...overrides
});

// Authorization

test('rejects unauthenticated catalogue administration', async () => {
    const list = await api().get('/api/admin/streams');
    assert.equal(list.status, 401);
    assert.deepEqual(list.body, { success: false, message: 'Not authorized to access this route' });

    const create = await api().post('/api/admin/streams').send(streamPayload());
    assert.equal(create.status, 401);
    assert.deepEqual(create.body, { success: false, message: 'Not authorized to access this route' });
});

test('rejects a student from catalogue administration', async () => {
    const student = await createUser();
    const auth = authHeader(student);

    const list = await api().get('/api/admin/streams').set(auth);
    assert.equal(list.status, 403);
    assert.deepEqual(list.body, {
        success: false,
        message: 'User role user is not authorized to access this route'
    });

    const create = await api().post('/api/admin/streams').set(auth).send(streamPayload());
    assert.equal(create.status, 403);
});

test('allows an admin to list and create catalogue records', async () => {
    const auth = await adminAuth();

    const empty = await api().get('/api/admin/streams').set(auth);
    assert.equal(empty.status, 200);
    assert.equal(empty.body.success, true);
    assert.deepEqual(empty.body.data, []);
    assert.equal(empty.body.total, 0);

    const payload = streamPayload();
    const created = await api().post('/api/admin/streams').set(auth).send(payload);
    assert.equal(created.status, 201);
    assert.equal(created.body.success, true);
    assert.equal(created.body.data.name, payload.name);

    const listed = await api().get('/api/admin/streams').set(auth);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.total, 1);
    assert.equal(listed.body.data[0].name, payload.name);
});

// Streams

test('creates a stream with a generated slug', async () => {
    const auth = await adminAuth();
    const payload = streamPayload({ name: 'Cloud Engineering' });

    const response = await api().post('/api/admin/streams').set(auth).send(payload);

    assert.equal(response.status, 201);
    assert.equal(response.body.data.name, 'Cloud Engineering');
    assert.equal(response.body.data.slug, 'cloud-engineering');
    assert.equal(response.body.data.description, payload.description);
    assert.equal(response.body.data.isActive, true);
});

test('rejects a stream without required fields', async () => {
    const auth = await adminAuth();

    const response = await api().post('/api/admin/streams').set(auth).send({});

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(Array.isArray(response.body.errors));
    assert.ok(response.body.errors.length > 0);
    assert.equal(await Stream.countDocuments(), 0);
});

test('rejects a duplicate stream name case-insensitively', async () => {
    const auth = await adminAuth();
    await createStream({ name: 'Data Science' });

    const response = await api().post('/api/admin/streams').set(auth).send(streamPayload({
        name: 'data science'
    }));

    assert.equal(response.status, 409);
    assert.deepEqual(response.body, {
        success: false,
        message: 'A matching catalogue record already exists'
    });
    assert.equal(await Stream.countDocuments(), 1);
});

test('updates a stream and regenerates its slug', async () => {
    const auth = await adminAuth();
    const stream = await createStream({ name: 'Old Stream Name' });

    const response = await api()
        .put(`/api/admin/streams/${stream._id}`)
        .set(auth)
        .send({ name: 'New Stream Name', description: 'Updated description' });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.name, 'New Stream Name');
    assert.equal(response.body.data.slug, 'new-stream-name');

    const stored = await Stream.findById(stream._id);
    assert.equal(stored.description, 'Updated description');
});

test('deactivates a stream idempotently without deleting it', async () => {
    const auth = await adminAuth();
    const stream = await createStream();

    const first = await api().delete(`/api/admin/streams/${stream._id}`).set(auth);
    assert.equal(first.status, 200);
    assert.equal(first.body.data.isActive, false);

    const second = await api().delete(`/api/admin/streams/${stream._id}`).set(auth);
    assert.equal(second.status, 200);
    assert.equal(second.body.data.isActive, false);

    const stored = await Stream.findById(stream._id);
    assert.ok(stored);
    assert.equal(stored.isActive, false);
});

test('rejects invalid and unknown stream ids', async () => {
    const auth = await adminAuth();

    const invalid = await api().delete('/api/admin/streams/not-an-object-id').set(auth);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.success, false);

    const missing = await api()
        .delete(`/api/admin/streams/${new mongoose.Types.ObjectId()}`)
        .set(auth);
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.body, { success: false, message: 'Catalogue record not found' });
});

// Subdomains

test('creates a subdomain under an active stream', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const payload = subDomainPayload(stream, { name: 'Backend Engineering' });

    const response = await api().post('/api/admin/substreams').set(auth).send(payload);

    assert.equal(response.status, 201);
    assert.equal(response.body.data.name, 'Backend Engineering');
    assert.equal(response.body.data.slug, 'backend-engineering');
    assert.equal(String(response.body.data.stream), stream._id.toString());
});

test('rejects a subdomain without required fields or a valid stream id', async () => {
    const auth = await adminAuth();

    const empty = await api().post('/api/admin/substreams').set(auth).send({});
    assert.equal(empty.status, 400);
    assert.equal(empty.body.success, false);
    assert.ok(empty.body.errors.length > 0);

    const badId = await api().post('/api/admin/substreams').set(auth).send({
        name: 'Invalid Parent',
        stream: 'not-an-object-id'
    });
    assert.equal(badId.status, 400);
    assert.equal(badId.body.success, false);
    assert.ok(badId.body.errors.length > 0);
});

test('rejects a subdomain with a nonexistent stream', async () => {
    const auth = await adminAuth();

    const response = await api().post('/api/admin/substreams').set(auth).send({
        name: 'Orphan Specialization',
        stream: new mongoose.Types.ObjectId().toString()
    });

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {
        success: false,
        message: 'Choose an active engineering branch'
    });
});

test('rejects a subdomain under an inactive stream', async () => {
    const auth = await adminAuth();
    const stream = await createStream({ isActive: false });

    const response = await api().post('/api/admin/substreams').set(auth).send(subDomainPayload(stream));

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {
        success: false,
        message: 'Choose an active engineering branch'
    });
});

test('rejects duplicate subdomain names within a stream but allows another stream', async () => {
    const auth = await adminAuth();
    const firstStream = await createStream();
    const secondStream = await createStream();
    await createSubDomain(firstStream, { name: 'Artificial Intelligence' });

    const duplicate = await api().post('/api/admin/substreams').set(auth).send({
        name: 'Artificial Intelligence',
        stream: firstStream._id.toString()
    });
    assert.equal(duplicate.status, 409);

    const otherStream = await api().post('/api/admin/substreams').set(auth).send({
        name: 'Artificial Intelligence',
        stream: secondStream._id.toString()
    });
    assert.equal(otherStream.status, 201);
});

test('updates a subdomain', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);

    const response = await api()
        .put(`/api/admin/substreams/${subDomain._id}`)
        .set(auth)
        .send({ name: 'Updated Specialization', stream: stream._id.toString() });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.name, 'Updated Specialization');
    assert.equal(response.body.data.slug, 'updated-specialization');
});

test('deactivates a subdomain', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);

    const response = await api().delete(`/api/admin/substreams/${subDomain._id}`).set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.isActive, false);

    const stored = await SubDomain.findById(subDomain._id);
    assert.ok(stored);
    assert.equal(stored.isActive, false);
});

// Roles

test('creates a role and derives skills from required skills', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);

    const response = await api().post('/api/admin/roles').set(auth).send({
        title: 'Platform Engineer',
        subDomain: subDomain._id.toString(),
        requiredSkills: [{ name: 'Kubernetes', weight: 1, importance: 'critical' }]
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.data.title, 'Platform Engineer');
    assert.deepEqual(response.body.data.skills, ['Kubernetes']);
    assert.equal(String(response.body.data.subDomain), subDomain._id.toString());
});

test('rejects a role without required fields', async () => {
    const auth = await adminAuth();

    const response = await api().post('/api/admin/roles').set(auth).send({});

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.length > 0);
});

test('rejects a role with a nonexistent subdomain', async () => {
    const auth = await adminAuth();

    const response = await api().post('/api/admin/roles').set(auth).send({
        title: 'Orphan Role',
        subDomain: new mongoose.Types.ObjectId().toString()
    });

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {
        success: false,
        message: 'Choose an active specialization'
    });
});

test('rejects a role under an inactive subdomain', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream, { isActive: false });

    const response = await api().post('/api/admin/roles').set(auth).send(rolePayload(subDomain));

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {
        success: false,
        message: 'Choose an active specialization'
    });
});

test('rejects duplicate role titles within a subdomain', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    await createRole(subDomain, { title: 'Backend Developer' });

    const response = await api().post('/api/admin/roles').set(auth).send({
        title: 'backend developer',
        subDomain: subDomain._id.toString()
    });

    assert.equal(response.status, 409);
    assert.deepEqual(response.body, {
        success: false,
        message: 'A matching catalogue record already exists'
    });
});

test('updates a role', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);

    const response = await api()
        .put(`/api/admin/roles/${role._id}`)
        .set(auth)
        .send({ title: 'Updated Role', subDomain: subDomain._id.toString() });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.title, 'Updated Role');
    assert.equal(String(response.body.data.subDomain), subDomain._id.toString());
});

test('deactivates a role', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);

    const response = await api().delete(`/api/admin/roles/${role._id}`).set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.isActive, false);

    const stored = await Role.findById(role._id);
    assert.ok(stored);
    assert.equal(stored.isActive, false);
});

// Courses

test('creates a course linked to the full hierarchy', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);
    const payload = coursePayload({
        stream: stream._id.toString(),
        subDomain: subDomain._id.toString(),
        role: role._id.toString()
    });

    const response = await api().post('/api/admin/courses').set(auth).send(payload);

    assert.equal(response.status, 201);
    assert.equal(String(response.body.data.stream), stream._id.toString());
    assert.equal(String(response.body.data.subDomain), subDomain._id.toString());
    assert.equal(String(response.body.data.role), role._id.toString());
    assert.equal(response.body.data.slug, payload.title.toLowerCase().replace(/\s+/g, '-'));
});

test('inherits stream and specialization from a role', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);

    const response = await api().post('/api/admin/courses').set(auth).send(coursePayload({
        role: role._id.toString()
    }));

    assert.equal(response.status, 201);
    assert.equal(String(response.body.data.role), role._id.toString());
    assert.equal(String(response.body.data.subDomain), subDomain._id.toString());
    assert.equal(String(response.body.data.stream), stream._id.toString());
});

test('rejects a course without required fields', async () => {
    const auth = await adminAuth();

    const response = await api().post('/api/admin/courses').set(auth).send({});

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.length > 0);
});

test('rejects a course with nonexistent references', async () => {
    const auth = await adminAuth();
    const missingId = new mongoose.Types.ObjectId().toString();

    const stream = await api().post('/api/admin/courses').set(auth).send(coursePayload({
        stream: missingId
    }));
    assert.equal(stream.status, 400);
    assert.deepEqual(stream.body, { success: false, message: 'Active engineering branch not found' });

    const subDomain = await api().post('/api/admin/courses').set(auth).send(coursePayload({
        subDomain: missingId
    }));
    assert.equal(subDomain.status, 400);
    assert.deepEqual(subDomain.body, { success: false, message: 'Active specialization not found' });

    const role = await api().post('/api/admin/courses').set(auth).send(coursePayload({
        role: missingId
    }));
    assert.equal(role.status, 400);
    assert.deepEqual(role.body, { success: false, message: 'Active role not found' });
});

test('rejects a course linked to inactive references', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const activeSubDomain = await createSubDomain(stream);
    const activeRole = await createRole(activeSubDomain);

    const inactiveStream = await createStream({ isActive: false });
    const inactiveSubDomain = await createSubDomain(stream, { isActive: false });
    const inactiveRole = await createRole(activeSubDomain, { isActive: false });

    const streamResponse = await api().post('/api/admin/courses').set(auth).send(coursePayload({
        stream: inactiveStream._id.toString()
    }));
    assert.equal(streamResponse.status, 400);
    assert.deepEqual(streamResponse.body, { success: false, message: 'Active engineering branch not found' });

    const subDomainResponse = await api().post('/api/admin/courses').set(auth).send(coursePayload({
        subDomain: inactiveSubDomain._id.toString()
    }));
    assert.equal(subDomainResponse.status, 400);
    assert.deepEqual(subDomainResponse.body, { success: false, message: 'Active specialization not found' });

    const roleResponse = await api().post('/api/admin/courses').set(auth).send(coursePayload({
        role: inactiveRole._id.toString()
    }));
    assert.equal(roleResponse.status, 400);
    assert.deepEqual(roleResponse.body, { success: false, message: 'Active role not found' });
});

test('rejects a specialization that does not belong to the selected stream', async () => {
    const auth = await adminAuth();
    const streamA = await createStream();
    const streamB = await createStream();
    const subDomainUnderB = await createSubDomain(streamB);

    const response = await api().post('/api/admin/courses').set(auth).send(coursePayload({
        stream: streamA._id.toString(),
        subDomain: subDomainUnderB._id.toString()
    }));

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {
        success: false,
        message: 'Specialization does not belong to the selected branch'
    });
});

test('rejects a role that does not belong to the selected specialization', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomainA = await createSubDomain(stream);
    const subDomainB = await createSubDomain(stream);
    const roleUnderB = await createRole(subDomainB);

    const response = await api().post('/api/admin/courses').set(auth).send(coursePayload({
        subDomain: subDomainA._id.toString(),
        role: roleUnderB._id.toString()
    }));

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {
        success: false,
        message: 'Role does not belong to the selected specialization'
    });
});

test('rejects a duplicate course provider and title', async () => {
    const auth = await adminAuth();
    await createCourse({ title: 'Intro to Testing', provider: 'Test Academy' });

    const response = await api().post('/api/admin/courses').set(auth).send(coursePayload({
        title: 'intro to testing',
        provider: 'test academy'
    }));

    assert.equal(response.status, 409);
    assert.deepEqual(response.body, {
        success: false,
        message: 'A matching catalogue record already exists'
    });
});

test('updates a course', async () => {
    const auth = await adminAuth();
    const course = await createCourse({ title: 'Original Course' });

    const response = await api()
        .put(`/api/admin/courses/${course._id}`)
        .set(auth)
        .send({
            title: 'Updated Course',
            skill: 'Node.js',
            provider: 'Updated Provider',
            type: 'Paid',
            link: 'https://example.test/updated-course'
        });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.title, 'Updated Course');
    assert.equal(response.body.data.skill, 'Node.js');
    assert.equal(response.body.data.provider, 'Updated Provider');
    assert.equal(response.body.data.type, 'Paid');
});

test('deactivates a course', async () => {
    const auth = await adminAuth();
    const course = await createCourse();

    const response = await api().delete(`/api/admin/courses/${course._id}`).set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.isActive, false);

    const stored = await Course.findById(course._id);
    assert.ok(stored);
    assert.equal(stored.isActive, false);
});

// Certifications

test('creates a certification under an active specialization', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);

    const response = await api().post('/api/admin/certifications').set(auth).send(
        certificationPayload(subDomain)
    );

    assert.equal(response.status, 201);
    assert.equal(String(response.body.data.subDomain), subDomain._id.toString());
    assert.equal(response.body.data.isActive, true);
});

test('rejects a certification without required fields', async () => {
    const auth = await adminAuth();

    const response = await api().post('/api/admin/certifications').set(auth).send({});

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.length > 0);
});

test('rejects a certification with a nonexistent or inactive specialization', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const inactiveSubDomain = await createSubDomain(stream, { isActive: false });
    const missingId = new mongoose.Types.ObjectId().toString();

    const missing = await api().post('/api/admin/certifications').set(auth).send({
        name: 'Orphan Certification',
        issuer: 'Issuer',
        subDomain: missingId
    });
    assert.equal(missing.status, 400);
    assert.deepEqual(missing.body, { success: false, message: 'Choose an active specialization' });

    const inactive = await api().post('/api/admin/certifications').set(auth).send(
        certificationPayload(inactiveSubDomain)
    );
    assert.equal(inactive.status, 400);
    assert.deepEqual(inactive.body, { success: false, message: 'Choose an active specialization' });
});

test('rejects a duplicate certification within a specialization', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    await createCertification(subDomain, { name: 'Cloud Architect', issuer: 'Cloud Org' });

    const response = await api().post('/api/admin/certifications').set(auth).send({
        name: 'cloud architect',
        issuer: 'cloud org',
        subDomain: subDomain._id.toString()
    });

    assert.equal(response.status, 409);
    assert.deepEqual(response.body, {
        success: false,
        message: 'A matching catalogue record already exists'
    });
});

test('requires an official URL and verification date for verified certifications', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);

    const missing = await api().post('/api/admin/certifications').set(auth).send(
        certificationPayload(subDomain, { verificationStatus: 'verified' })
    );
    assert.equal(missing.status, 400);
    assert.deepEqual(missing.body, {
        success: false,
        message: 'Verified certifications require an official URL and verification date'
    });

    const complete = await api().post('/api/admin/certifications').set(auth).send(
        certificationPayload(subDomain, {
            verificationStatus: 'verified',
            officialUrl: 'https://example.test/certification',
            lastVerifiedAt: new Date().toISOString()
        })
    );
    assert.equal(complete.status, 201);
    assert.equal(complete.body.data.verificationStatus, 'verified');
});

test('requires associated roles to belong to the selected specialization', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomainA = await createSubDomain(stream);
    const subDomainB = await createSubDomain(stream);
    const roleUnderB = await createRole(subDomainB);

    const response = await api().post('/api/admin/certifications').set(auth).send(
        certificationPayload(subDomainA, { roles: [roleUnderB._id.toString()] })
    );

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {
        success: false,
        message: 'Every associated role must belong to the selected specialization'
    });
});

test('updates a certification', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const certification = await createCertification(subDomain, { name: 'Old Certification' });

    const response = await api()
        .put(`/api/admin/certifications/${certification._id}`)
        .set(auth)
        .send({
            name: 'Updated Certification',
            issuer: 'Updated Issuer',
            subDomain: subDomain._id.toString()
        });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.name, 'Updated Certification');
    assert.equal(response.body.data.issuer, 'Updated Issuer');
});

test('deactivates a certification', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const certification = await createCertification(subDomain);

    const response = await api().delete(`/api/admin/certifications/${certification._id}`).set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.isActive, false);

    const stored = await Certification.findById(certification._id);
    assert.ok(stored);
    assert.equal(stored.isActive, false);
});

// Jobs

test('creates a job under an active role', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);

    const response = await api().post('/api/admin/jobs').set(auth).send(jobPayload(role));

    assert.equal(response.status, 201);
    assert.equal(String(response.body.data.role), role._id.toString());
    assert.equal(response.body.data.isActive, true);
});

test('rejects a job without required fields', async () => {
    const auth = await adminAuth();

    const response = await api().post('/api/admin/jobs').set(auth).send({});

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.length > 0);
});

test('rejects a job with a nonexistent or inactive role', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const inactiveRole = await createRole(subDomain, { isActive: false });
    const missingId = new mongoose.Types.ObjectId().toString();

    const missing = await api().post('/api/admin/jobs').set(auth).send(jobPayload(missingId));
    assert.equal(missing.status, 400);
    assert.deepEqual(missing.body, { success: false, message: 'Choose an active role' });

    const inactive = await api().post('/api/admin/jobs').set(auth).send(jobPayload(inactiveRole));
    assert.equal(inactive.status, 400);
    assert.deepEqual(inactive.body, { success: false, message: 'Choose an active role' });
});

test('rejects a duplicate company and title for the same role', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);
    await createJob(role, { company: 'Acme Corp', title: 'Platform Engineer' });

    const response = await api().post('/api/admin/jobs').set(auth).send(jobPayload(role, {
        company: 'acme corp',
        title: 'platform engineer'
    }));

    assert.equal(response.status, 409);
    assert.deepEqual(response.body, {
        success: false,
        message: 'A matching catalogue record already exists'
    });
});

test('rejects an active job that has already expired but allows an inactive one', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);
    const pastDate = new Date(Date.now() - 86400000).toISOString();

    const activeExpired = await api().post('/api/admin/jobs').set(auth).send(jobPayload(role, {
        expiresAt: pastDate
    }));
    assert.equal(activeExpired.status, 400);
    assert.deepEqual(activeExpired.body, {
        success: false,
        message: 'An already expired job must be inactive'
    });

    const inactiveExpired = await api().post('/api/admin/jobs').set(auth).send(jobPayload(role, {
        expiresAt: pastDate,
        isActive: false
    }));
    assert.equal(inactiveExpired.status, 201);
    assert.equal(inactiveExpired.body.data.isActive, false);
});

test('updates a job', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);
    const job = await createJob(role, { title: 'Old Job Title' });

    const response = await api()
        .put(`/api/admin/jobs/${job._id}`)
        .set(auth)
        .send({
            title: 'Updated Job Title',
            company: 'Updated Company',
            role: role._id.toString()
        });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.title, 'Updated Job Title');
    assert.equal(response.body.data.company, 'Updated Company');
});

test('deactivates a job', async () => {
    const auth = await adminAuth();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);
    const job = await createJob(role);

    const response = await api().delete(`/api/admin/jobs/${job._id}`).set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.isActive, false);

    const stored = await Job.findById(job._id);
    assert.ok(stored);
    assert.equal(stored.isActive, false);
});
