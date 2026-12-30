const assert = require('node:assert/strict');
const { test, beforeEach } = require('node:test');
const mongoose = require('mongoose');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const { createUser } = require('./factories');
const {
    authLimiter,
    passwordChangeLimiter,
    jobApplicationLimiter,
    studentProfileLimiter,
    notificationWriteLimiter
} = require('../../middleware/rateLimiters');

setupTestHooks();

const RATE_LIMIT_KEYS = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const rateLimitMessage = {
    success: false,
    message: 'Too many requests from this IP, please try again later.'
};

const allLimiters = {
    authLimiter,
    passwordChangeLimiter,
    jobApplicationLimiter,
    studentProfileLimiter,
    notificationWriteLimiter
};

beforeEach(async () => {
    await Promise.all(
        RATE_LIMIT_KEYS.flatMap(key => Object.values(allLimiters).map(limiter => limiter.resetKey(key)))
    );
});

const assertRateLimitHeaders = (response, max) => {
    assert.equal(response.headers['ratelimit-limit'], String(max));
    assert.equal(response.headers['ratelimit-policy'], `${max};w=900`);
};

test('keeps the existing auth limiter at 20 requests per 15 minutes', async () => {
    assert.equal(typeof authLimiter, 'function');

    const response = await api().post('/api/auth/login').send({});

    assert.equal(response.status, 400);
    assertRateLimitHeaders(response, 20);
    assert.equal(response.headers['ratelimit-remaining'], '19');
});

test('rate limits password change attempts after 10 requests per 15 minutes', async () => {
    assert.equal(typeof passwordChangeLimiter, 'function');
    const user = await createUser();
    const updatePassword = () => api()
        .put('/api/auth/updatepassword')
        .set(authHeader(user))
        .send({});

    const first = await updatePassword();
    assert.equal(first.status, 400);
    assertRateLimitHeaders(first, 10);
    assert.equal(first.headers['ratelimit-remaining'], '9');

    for (let requestNumber = 2; requestNumber <= 10; requestNumber += 1) {
        const response = await updatePassword();
        assert.equal(response.status, 400);
    }

    const blocked = await updatePassword();
    assert.equal(blocked.status, 429);
    assert.deepEqual(blocked.body, rateLimitMessage);
    assertRateLimitHeaders(blocked, 10);
    assert.equal(blocked.headers['retry-after'], '900');

    const profile = await api()
        .get('/api/auth/me')
        .set(authHeader(user));
    assert.equal(profile.status, 200);
});

test('rate limits job application submissions after 30 requests per 15 minutes', async () => {
    assert.equal(typeof jobApplicationLimiter, 'function');
    const user = await createUser();
    const apply = () => api()
        .post('/api/user/jobs/apply')
        .set(authHeader(user))
        .send({});

    const first = await apply();
    assert.equal(first.status, 400);
    assertRateLimitHeaders(first, 30);
    assert.equal(first.headers['ratelimit-remaining'], '29');

    for (let requestNumber = 2; requestNumber <= 30; requestNumber += 1) {
        const response = await apply();
        assert.equal(response.status, 400);
    }

    const blocked = await apply();
    assert.equal(blocked.status, 429);
    assert.deepEqual(blocked.body, rateLimitMessage);
    assertRateLimitHeaders(blocked, 30);
    assert.equal(blocked.headers['retry-after'], '900');

    const applications = await api()
        .get('/api/user/jobs/applications')
        .set(authHeader(user));
    assert.equal(applications.status, 200);
});

test('rate limits student profile and progress writes with a shared 60-request window', async () => {
    assert.equal(typeof studentProfileLimiter, 'function');
    const user = await createUser();
    const updateProfile = () => api()
        .put('/api/user/profile')
        .set(authHeader(user))
        .send({});
    const updateSkill = () => api()
        .post('/api/user/skill-progress')
        .set(authHeader(user))
        .send({});
    const trackCourse = () => api()
        .post('/api/user/course-progress')
        .set(authHeader(user))
        .send({});

    const first = await updateProfile();
    assert.equal(first.status, 400);
    assertRateLimitHeaders(first, 60);
    assert.equal(first.headers['ratelimit-remaining'], '59');

    const second = await updateSkill();
    assert.equal(second.status, 400);
    assert.equal(second.headers['ratelimit-remaining'], '58');

    const third = await trackCourse();
    assert.equal(third.status, 400);
    assert.equal(third.headers['ratelimit-remaining'], '57');

    for (let requestNumber = 4; requestNumber <= 60; requestNumber += 1) {
        const response = await updateProfile();
        assert.equal(response.status, 400);
    }

    const blockedProfile = await updateProfile();
    assert.equal(blockedProfile.status, 429);
    assert.deepEqual(blockedProfile.body, rateLimitMessage);
    assertRateLimitHeaders(blockedProfile, 60);
    assert.equal(blockedProfile.headers['retry-after'], '900');

    const blockedSkill = await updateSkill();
    assert.equal(blockedSkill.status, 429);
    assert.deepEqual(blockedSkill.body, rateLimitMessage);

    const blockedCourse = await trackCourse();
    assert.equal(blockedCourse.status, 429);
    assert.deepEqual(blockedCourse.body, rateLimitMessage);

    const applications = await api()
        .get('/api/user/jobs/applications')
        .set(authHeader(user));
    assert.equal(applications.status, 200);

    const notifications = await api()
        .get('/api/notifications')
        .set(authHeader(user));
    assert.equal(notifications.status, 200);
});

test('rate limits notification writes with a shared 60-request window', async () => {
    assert.equal(typeof notificationWriteLimiter, 'function');
    const user = await createUser();
    const unknownId = new mongoose.Types.ObjectId().toString();
    const markRead = () => api()
        .put(`/api/notifications/${unknownId}/read`)
        .set(authHeader(user));
    const markAllRead = () => api()
        .put('/api/notifications/mark-all-read')
        .set(authHeader(user));
    const remove = () => api()
        .delete(`/api/notifications/${unknownId}`)
        .set(authHeader(user));

    const first = await markRead();
    assert.equal(first.status, 404);
    assertRateLimitHeaders(first, 60);
    assert.equal(first.headers['ratelimit-remaining'], '59');

    const second = await markAllRead();
    assert.equal(second.status, 200);
    assert.equal(second.headers['ratelimit-remaining'], '58');

    const third = await remove();
    assert.equal(third.status, 404);
    assert.equal(third.headers['ratelimit-remaining'], '57');

    for (let requestNumber = 4; requestNumber <= 60; requestNumber += 1) {
        const response = await markRead();
        assert.equal(response.status, 404);
    }

    const blockedMarkRead = await markRead();
    assert.equal(blockedMarkRead.status, 429);
    assert.deepEqual(blockedMarkRead.body, rateLimitMessage);
    assertRateLimitHeaders(blockedMarkRead, 60);
    assert.equal(blockedMarkRead.headers['retry-after'], '900');

    const blockedMarkAll = await markAllRead();
    assert.equal(blockedMarkAll.status, 429);
    assert.deepEqual(blockedMarkAll.body, rateLimitMessage);

    const blockedDelete = await remove();
    assert.equal(blockedDelete.status, 429);
    assert.deepEqual(blockedDelete.body, rateLimitMessage);

    const list = await api()
        .get('/api/notifications')
        .set(authHeader(user));
    assert.equal(list.status, 200);
    assert.equal(list.body.success, true);

    const unread = await api()
        .get('/api/notifications/unread-count')
        .set(authHeader(user));
    assert.equal(unread.status, 200);
});
