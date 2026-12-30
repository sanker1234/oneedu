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
    createCourse,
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

const getMatch = (user, jobId) => api()
    .get(`/api/user/jobs/match/${jobId}`)
    .set(authHeader(user));

const getRecommendations = user => api()
    .get('/api/user/jobs/recommendations')
    .set(authHeader(user));

const getAnalytics = user => api()
    .get('/api/user/analytics')
    .set(authHeader(user));

test('rejects career requests without a valid token', async () => {
    const jobId = new mongoose.Types.ObjectId().toString();
    const paths = [
        `/api/user/jobs/match/${jobId}`,
        '/api/user/jobs/recommendations',
        '/api/user/analytics'
    ];

    for (const path of paths) {
        const missing = await api().get(path);
        assert.equal(missing.status, 401);
        assert.deepEqual(missing.body, genericAuthError);

        const malformed = await api().get(path).set('Authorization', 'Bearer not-a-real-token');
        assert.equal(malformed.status, 401);
        assert.deepEqual(malformed.body, genericAuthError);
    }
});

test('computes a job match score from the student skills', async () => {
    const user = await createUser({
        skillProgress: [{ skill: 'JavaScript', level: 'Advanced' }]
    });
    const job = await createJobFixture({ requirements: ['JavaScript', 'React'] });

    const response = await getMatch(user, job._id.toString());

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.jobId, job._id.toString());
    assert.equal(response.body.data.jobTitle, job.title);
    assert.deepEqual(response.body.data.match, {
        score: 50,
        isScorable: true,
        matchingSkills: ['javascript'],
        missingSkills: ['react'],
        totalRequirements: 2,
        matchedCount: 1
    });
});

test('matches skill aliases when scoring a job', async () => {
    const user = await createUser({
        skillProgress: [{ skill: 'js', level: 'Advanced' }]
    });
    const job = await createJobFixture({ requirements: ['JavaScript'] });

    const response = await getMatch(user, job._id.toString());

    assert.equal(response.status, 200);
    assert.equal(response.body.data.match.score, 100);
    assert.deepEqual(response.body.data.match.matchingSkills, ['javascript']);
    assert.deepEqual(response.body.data.match.missingSkills, []);
});

test('reports an unscorable match when a job has no requirements', async () => {
    const user = await createUser({
        skillProgress: [{ skill: 'JavaScript', level: 'Advanced' }]
    });
    const job = await createJobFixture({ requirements: [] });

    const response = await getMatch(user, job._id.toString());

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data.match, {
        score: null,
        isScorable: false,
        matchingSkills: [],
        missingSkills: [],
        totalRequirements: 0,
        matchedCount: 0
    });
});

test('rejects match requests for unknown or unavailable jobs', async () => {
    const user = await createUser();
    const unknownId = new mongoose.Types.ObjectId().toString();
    const inactiveJob = await createJobFixture({ isActive: false });
    const expiredJob = await createJobFixture({ expiresAt: new Date(Date.now() - 60_000) });

    const unknown = await getMatch(user, unknownId);
    assert.equal(unknown.status, 404);
    assert.deepEqual(unknown.body, { success: false, message: 'Job not found' });

    const inactive = await getMatch(user, inactiveJob._id.toString());
    assert.equal(inactive.status, 404);
    assert.deepEqual(inactive.body, { success: false, message: 'Job not found' });

    const expired = await getMatch(user, expiredJob._id.toString());
    assert.equal(expired.status, 404);
    assert.deepEqual(expired.body, { success: false, message: 'Job not found' });
});

test('recommends only available jobs ordered by match score', async () => {
    const user = await createUser({
        skillProgress: [{ skill: 'JavaScript', level: 'Advanced' }]
    });
    const role = await createRoleFixture();
    const exactJob = await createJob(role, { requirements: ['JavaScript'] });
    const partialJob = await createJob(role, { requirements: ['JavaScript', 'React'] });
    const inactiveJob = await createJob(role, { requirements: ['JavaScript'], isActive: false });
    const expiredJob = await createJob(role, {
        requirements: ['JavaScript'],
        expiresAt: new Date(Date.now() - 60_000)
    });

    const response = await getRecommendations(user);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.length, 2);
    assert.equal(response.body.data[0]._id, exactJob._id.toString());
    assert.equal(response.body.data[0].match.score, 100);
    assert.equal(response.body.data[1]._id, partialJob._id.toString());
    assert.equal(response.body.data[1].match.score, 50);

    const returnedIds = response.body.data.map(job => job._id);
    assert.equal(returnedIds.includes(inactiveJob._id.toString()), false);
    assert.equal(returnedIds.includes(expiredJob._id.toString()), false);
});

test('reports zeroed analytics for a student with no activity', async () => {
    const user = await createUser();

    const response = await getAnalytics(user);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.overview.totalApplications, 0);
    assert.equal(response.body.data.overview.interviewRate, 0);
    assert.equal(response.body.data.overview.totalCourses, 0);
    assert.equal(response.body.data.overview.completedCourses, 0);
    assert.equal(response.body.data.overview.courseCompletionRate, 0);
    assert.equal(response.body.data.overview.skillsLearned, 0);
    assert.deepEqual(response.body.data.charts.monthlyApplications, []);
    assert.equal(response.body.data.charts.skillDevelopment.length, 6);
});

test('returns career analytics scoped to the current student', async () => {
    const firstCourse = await createCourse();
    const secondCourse = await createCourse();
    const user = await createUser({
        courseProgress: [
            { course: firstCourse._id, isCompleted: true, completionPercentage: 100 },
            { course: secondCourse._id, isCompleted: false, completionPercentage: 25 }
        ]
    });
    const otherUser = await createUser();
    const role = await createRoleFixture();
    const statuses = ['pending', 'accepted', 'interview_scheduled', 'rejected', 'withdrawn'];

    for (const status of statuses) {
        const job = await createJob(role);
        await JobApplication.create({ user: user._id, job: job._id, status });
    }

    const otherJob = await createJob(role);
    await JobApplication.create({ user: otherUser._id, job: otherJob._id, status: 'applied' });

    const response = await getAnalytics(user);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);

    const overview = response.body.data.overview;
    assert.equal(overview.totalApplications, 5);
    assert.equal(overview.pendingApplications, 1);
    assert.equal(overview.appliedApplications, 1);
    assert.equal(overview.interviewingApplications, 1);
    assert.equal(overview.offeredApplications, 1);
    assert.equal(overview.acceptedApplications, 1);
    assert.equal(overview.rejectedApplications, 1);
    assert.equal(overview.withdrawnApplications, 1);
    assert.equal(overview.interviewRate, 40);
    assert.equal(overview.totalCourses, 2);
    assert.equal(overview.completedCourses, 1);
    assert.equal(overview.courseCompletionRate, 50);
    assert.equal(overview.skillsLearned, 1);

    assert.ok(Array.isArray(response.body.data.charts.monthlyApplications));
    assert.ok(
        response.body.data.charts.monthlyApplications.some(item => item.applications === 5),
        'expected the current month to count only the current student applications'
    );
    assert.equal(response.body.data.charts.skillDevelopment.length, 6);
    assert.equal(response.body.data.charts.skillDevelopment.at(-1).skills, 1);
});
