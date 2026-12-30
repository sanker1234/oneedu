const assert = require('node:assert/strict');
const { test } = require('node:test');
const mongoose = require('mongoose');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const {
    createUser,
    createStream,
    createSubDomain,
    createRole,
    createJob
} = require('./factories');

const JobApplication = require('../../models/JobApplication');

setupTestHooks();

const genericAuthError = { success: false, message: 'Not authorized to access this route' };

const createRoleFixture = async () => {
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    return createRole(subDomain);
};

const createJobFixture = async (overrides = {}) => {
    const role = await createRoleFixture();
    return createJob(role, overrides);
};

const applyForJob = (user, body) => api()
    .post('/api/user/jobs/apply')
    .set(authHeader(user))
    .send(body);

const listApplications = user => api()
    .get('/api/user/jobs/applications')
    .set(authHeader(user));

const updateApplication = (user, id, body) => api()
    .put(`/api/user/jobs/applications/${id}`)
    .set(authHeader(user))
    .send(body);

test('rejects application requests without a valid token', async () => {
    const applicationId = new mongoose.Types.ObjectId().toString();
    const requests = [
        { method: 'post', path: '/api/user/jobs/apply', body: {} },
        { method: 'get', path: '/api/user/jobs/applications' },
        { method: 'put', path: `/api/user/jobs/applications/${applicationId}`, body: {} }
    ];

    for (const request of requests) {
        const missing = request.body === undefined
            ? await api()[request.method](request.path)
            : await api()[request.method](request.path).send(request.body);
        assert.equal(missing.status, 401);
        assert.deepEqual(missing.body, genericAuthError);

        const malformed = request.body === undefined
            ? await api()[request.method](request.path).set('Authorization', 'Bearer not-a-real-token')
            : await api()[request.method](request.path)
                .set('Authorization', 'Bearer not-a-real-token')
                .send(request.body);
        assert.equal(malformed.status, 401);
        assert.deepEqual(malformed.body, genericAuthError);
    }
});

test('rejects an application without a valid job id', async () => {
    const user = await createUser();

    const empty = await applyForJob(user, {});
    assert.equal(empty.status, 400);
    assert.equal(empty.body.success, false);
    assert.ok(empty.body.errors.some(message => /Job ID is required/.test(message)));

    const invalid = await applyForJob(user, { jobId: 'not-an-id' });
    assert.equal(invalid.status, 400);
    assert.ok(invalid.body.errors.some(message => /Invalid job id/.test(message)));

    assert.equal(await JobApplication.countDocuments(), 0);
});

test('rejects applications for unknown, inactive, and expired jobs', async () => {
    const user = await createUser();
    const unknownId = new mongoose.Types.ObjectId().toString();
    const inactiveJob = await createJobFixture({ isActive: false });
    const expiredJob = await createJobFixture({ expiresAt: new Date(Date.now() - 60_000) });

    const unknown = await applyForJob(user, { jobId: unknownId });
    assert.equal(unknown.status, 404);
    assert.deepEqual(unknown.body, { success: false, message: 'Job not found' });

    const inactive = await applyForJob(user, { jobId: inactiveJob._id.toString() });
    assert.equal(inactive.status, 404);
    assert.deepEqual(inactive.body, { success: false, message: 'Job is no longer available' });

    const expired = await applyForJob(user, { jobId: expiredJob._id.toString() });
    assert.equal(expired.status, 404);
    assert.deepEqual(expired.body, { success: false, message: 'Job is no longer available' });

    assert.equal(await JobApplication.countDocuments(), 0);
});

test('creates an application for the authenticated student', async () => {
    const user = await createUser();
    const job = await createJobFixture();

    const response = await applyForJob(user, {
        jobId: job._id.toString(),
        notes: 'Excited about this role',
        coverLetter: 'Dear hiring manager'
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.user, user._id.toString());
    assert.equal(response.body.data.job, job._id.toString());
    assert.equal(response.body.data.status, 'applied');
    assert.equal(response.body.data.notes, 'Excited about this role');
    assert.equal(response.body.data.coverLetter, 'Dear hiring manager');
    assert.ok(response.body.data.appliedDate);

    const stored = await JobApplication.findOne({ user: user._id, job: job._id });
    assert.ok(stored);
    assert.equal(stored.status, 'applied');
    assert.equal(stored.notes, 'Excited about this role');
    assert.equal(stored.coverLetter, 'Dear hiring manager');
});

test('prevents duplicate applications for the same job', async () => {
    const user = await createUser();
    const job = await createJobFixture();

    const first = await applyForJob(user, { jobId: job._id.toString() });
    assert.equal(first.status, 201);

    const duplicate = await applyForJob(user, { jobId: job._id.toString() });

    assert.equal(duplicate.status, 400);
    assert.deepEqual(duplicate.body, {
        success: false,
        message: 'You have already applied for this job'
    });
    assert.equal(await JobApplication.countDocuments({ user: user._id, job: job._id }), 1);
});

test('accepts a resume URL string for an application', async () => {
    const user = await createUser();
    const job = await createJobFixture();
    const resumeUrl = 'https://example.test/resume.pdf';

    const response = await applyForJob(user, {
        jobId: job._id.toString(),
        resume: resumeUrl
    });

    assert.equal(response.status, 201, 'expected a resume URL string to be accepted');
    assert.equal(response.body.data.resume, resumeUrl);

    const stored = await JobApplication.findOne({ user: user._id, job: job._id });
    assert.equal(stored.resume, resumeUrl);
});

test('allows an application without a resume', async () => {
    const user = await createUser();
    const job = await createJobFixture();

    const response = await applyForJob(user, { jobId: job._id.toString() });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.resume, undefined);

    const stored = await JobApplication.findOne({ user: user._id, job: job._id });
    assert.ok(stored);
    assert.equal(stored.resume, undefined);
});

test('rejects invalid resume URLs and types without creating an application', async () => {
    const user = await createUser();
    const job = await createJobFixture();
    const invalidValues = [
        'not-a-url',
        'example.test/resume.pdf',
        123,
        ['https://example.test/resume.pdf']
    ];

    for (const resume of invalidValues) {
        const response = await applyForJob(user, {
            jobId: job._id.toString(),
            resume
        });

        assert.equal(response.status, 400);
        assert.equal(response.body.success, false);
        assert.ok(response.body.errors.length > 0);
    }

    assert.equal(await JobApplication.countDocuments(), 0);
});

test('rejects a resume object that cannot be stored as a string', async () => {
    const user = await createUser();
    const job = await createJobFixture();

    const response = await applyForJob(user, {
        jobId: job._id.toString(),
        resume: { url: 'https://example.test/resume.pdf' }
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.equal(await JobApplication.countDocuments(), 0);
});

test('rejects application notes and cover letters that exceed the model limits', async () => {
    const user = await createUser();
    const job = await createJobFixture();

    const longNotes = await applyForJob(user, {
        jobId: job._id.toString(),
        notes: 'n'.repeat(501)
    });
    assert.equal(longNotes.status, 400);
    assert.equal(longNotes.body.success, false);
    assert.ok(/Notes cannot be more than 500 characters/.test(longNotes.body.message));

    const longCoverLetter = await applyForJob(user, {
        jobId: job._id.toString(),
        coverLetter: 'c'.repeat(1001)
    });
    assert.equal(longCoverLetter.status, 400);
    assert.equal(longCoverLetter.body.success, false);
    assert.ok(/Cover letter cannot be more than 1000 characters/.test(longCoverLetter.body.message));

    assert.equal(await JobApplication.countDocuments(), 0);
});

test("lists only the current student's applications with normalized statuses", async () => {
    const user = await createUser();
    const otherUser = await createUser();
    const role = await createRoleFixture();
    const statuses = ['pending', 'accepted', 'interview_scheduled', 'rejected', 'withdrawn'];

    const ownJobs = [];
    for (const status of statuses) {
        const job = await createJob(role);
        ownJobs.push(job);
        await JobApplication.create({ user: user._id, job: job._id, status });
    }

    const otherJob = await createJob(role);
    await JobApplication.create({ user: otherUser._id, job: otherJob._id, status: 'applied' });

    const response = await listApplications(user);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.length, 5);
    assert.deepEqual(
        response.body.data.map(application => application.status).sort(),
        ['applied', 'interviewing', 'offered', 'rejected', 'withdrawn']
    );
    assert.equal(
        response.body.data.some(application => application.job?._id === otherJob._id.toString()),
        false
    );
    for (const application of response.body.data) {
        assert.ok(application.job);
        assert.equal(typeof application.job.title, 'string');
    }
});

test('withdraws an application and persists the change', async () => {
    const user = await createUser();
    const job = await createJobFixture();
    const created = await applyForJob(user, { jobId: job._id.toString() });

    const response = await updateApplication(user, created.body.data._id, { status: 'withdrawn' });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.status, 'withdrawn');

    const stored = await JobApplication.findById(created.body.data._id);
    assert.equal(stored.status, 'withdrawn');
});

test('updates application notes without changing the status', async () => {
    const user = await createUser();
    const job = await createJobFixture();
    const created = await applyForJob(user, { jobId: job._id.toString(), notes: 'Original notes' });

    const response = await updateApplication(user, created.body.data._id, { notes: 'Updated notes' });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.status, 'applied');
    assert.equal(response.body.data.notes, 'Updated notes');

    const stored = await JobApplication.findById(created.body.data._id);
    assert.equal(stored.status, 'applied');
    assert.equal(stored.notes, 'Updated notes');
});

test('rejects any application status other than withdrawn', async () => {
    const user = await createUser();
    const job = await createJobFixture();
    const created = await applyForJob(user, { jobId: job._id.toString() });

    const response = await updateApplication(user, created.body.data._id, { status: 'accepted' });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /Status must be "withdrawn"/.test(message)));

    const stored = await JobApplication.findById(created.body.data._id);
    assert.equal(stored.status, 'applied');
});

test("does not let a student modify another student's application", async () => {
    const firstStudent = await createUser();
    const secondStudent = await createUser();
    const job = await createJobFixture();
    const created = await applyForJob(firstStudent, { jobId: job._id.toString() });

    const response = await updateApplication(secondStudent, created.body.data._id, { status: 'withdrawn' });

    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { success: false, message: 'Application not found' });

    const stored = await JobApplication.findById(created.body.data._id);
    assert.equal(stored.status, 'applied');
});

test('returns 404 for unknown application ids and 400 for malformed ids', async () => {
    const user = await createUser();
    const unknownId = new mongoose.Types.ObjectId().toString();

    const unknown = await updateApplication(user, unknownId, { status: 'withdrawn' });
    assert.equal(unknown.status, 404);
    assert.deepEqual(unknown.body, { success: false, message: 'Application not found' });

    const malformed = await updateApplication(user, 'not-an-id', { status: 'withdrawn' });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.success, false);
});
