const assert = require('node:assert/strict');
const { test } = require('node:test');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const { createAdmin, createUser } = require('./factories');

const Feedback = require('../../models/Feedback');

setupTestHooks();

const genericAuthError = { success: false, message: 'Not authorized to access this route' };

const submitFeedback = (user, body) => api()
    .post('/api/user/feedback')
    .set(authHeader(user))
    .send(body);

test('rejects feedback submission without a valid token', async () => {
    const missing = await api().post('/api/user/feedback').send({});
    assert.equal(missing.status, 401);
    assert.deepEqual(missing.body, genericAuthError);

    const malformed = await api()
        .post('/api/user/feedback')
        .set('Authorization', 'Bearer not-a-real-token')
        .send({});
    assert.equal(malformed.status, 401);
    assert.deepEqual(malformed.body, genericAuthError);

    assert.equal(await Feedback.countDocuments(), 0);
});

test('rejects feedback without a comment or a valid rating', async () => {
    const user = await createUser();

    const empty = await submitFeedback(user, {});
    assert.equal(empty.status, 400);
    assert.equal(empty.body.success, false);
    assert.ok(empty.body.errors.some(message => /Comment is required/.test(message)));
    assert.ok(empty.body.errors.some(message => /Rating is required/.test(message)));

    const blankComment = await submitFeedback(user, { comment: '   ', rating: 4 });
    assert.equal(blankComment.status, 400);
    assert.ok(blankComment.body.errors.some(message => /Comment is required/.test(message)));

    for (const rating of [0, 6, 3.5, 'five']) {
        const invalidRating = await submitFeedback(user, { comment: 'Great platform', rating });
        assert.equal(invalidRating.status, 400);
        assert.ok(invalidRating.body.errors.some(message => /Rating must be between 1 and 5/.test(message)));
    }

    assert.equal(await Feedback.countDocuments(), 0);
});

test('stores feedback against the authenticated student', async () => {
    const user = await createUser();

    const response = await submitFeedback(user, {
        comment: 'The career paths are helpful',
        rating: 4
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.user, user._id.toString());
    assert.equal(response.body.data.comment, 'The career paths are helpful');
    assert.equal(response.body.data.rating, 4);
    assert.ok(response.body.data.createdAt);

    const stored = await Feedback.findById(response.body.data._id);
    assert.ok(stored);
    assert.equal(stored.user.toString(), user._id.toString());
    assert.equal(stored.comment, 'The career paths are helpful');
    assert.equal(stored.rating, 4);
});

test("keeps feedback isolated between students", async () => {
    const firstStudent = await createUser();
    const secondStudent = await createUser();

    await submitFeedback(firstStudent, { comment: 'First feedback', rating: 5 });
    await submitFeedback(secondStudent, { comment: 'Second feedback', rating: 2 });

    assert.equal(await Feedback.countDocuments(), 2);
    const first = await Feedback.findOne({ user: firstStudent._id });
    const second = await Feedback.findOne({ user: secondStudent._id });
    assert.equal(first.comment, 'First feedback');
    assert.equal(first.rating, 5);
    assert.equal(second.comment, 'Second feedback');
    assert.equal(second.rating, 2);
});

test('permits an admin to submit feedback (protect-only policy)', async () => {
    const admin = await createAdmin();

    const response = await submitFeedback(admin, {
        comment: 'Admin feedback',
        rating: 3
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.user, admin._id.toString());

    const stored = await Feedback.findById(response.body.data._id);
    assert.equal(stored.user.toString(), admin._id.toString());
});
