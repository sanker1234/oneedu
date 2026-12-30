const assert = require('node:assert/strict');
const { test } = require('node:test');
const mongoose = require('mongoose');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const { createAdmin, createStream, createUser } = require('./factories');

const User = require('../../models/User');

setupTestHooks();

const genericAuthError = { success: false, message: 'Not authorized to access this route' };

const updateProfile = (user, body) => api()
    .put('/api/user/profile')
    .set(authHeader(user))
    .send(body);

test('rejects profile updates without a valid token', async () => {
    const missing = await api().put('/api/user/profile').send({ stream: null });
    assert.equal(missing.status, 401);
    assert.deepEqual(missing.body, genericAuthError);

    const malformed = await api()
        .put('/api/user/profile')
        .set('Authorization', 'Bearer not-a-real-token')
        .send({ stream: null });
    assert.equal(malformed.status, 401);
    assert.deepEqual(malformed.body, genericAuthError);
});

test('requires an explicit stream selection', async () => {
    const user = await createUser();

    const response = await updateProfile(user, {});

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { success: false, message: 'Stream selection is required' });

    const stored = await User.findById(user._id);
    assert.equal(stored.stream, null);
});

test('rejects a malformed stream id without changing the user', async () => {
    const user = await createUser();

    const response = await updateProfile(user, { stream: 'not-a-valid-id' });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /stream must be a valid id/.test(message)));

    const stored = await User.findById(user._id);
    assert.equal(stored.stream, null);
});

test('rejects an unknown or inactive stream', async () => {
    const user = await createUser();
    const unknownId = new mongoose.Types.ObjectId().toString();
    const inactiveStream = await createStream({ isActive: false });

    const unknown = await updateProfile(user, { stream: unknownId });
    assert.equal(unknown.status, 404);
    assert.deepEqual(unknown.body, { success: false, message: 'Active branch not found' });

    const inactive = await updateProfile(user, { stream: inactiveStream._id.toString() });
    assert.equal(inactive.status, 404);
    assert.deepEqual(inactive.body, { success: false, message: 'Active branch not found' });

    const stored = await User.findById(user._id);
    assert.equal(stored.stream, null);
});

test('assigns an active stream and preserves the rest of the profile', async () => {
    const user = await createUser({
        name: 'Profile Student',
        avatar: 'https://example.test/avatar.png'
    });
    const stream = await createStream();

    const response = await updateProfile(user, {
        stream: stream._id.toString(),
        name: 'Injected Name',
        role: 'admin',
        email: 'injected@example.test'
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.stream, stream._id.toString());
    assert.equal(response.body.data.name, 'Profile Student');
    assert.equal(response.body.data.role, 'user');
    assert.equal(response.body.data.email, user.email);
    assert.equal(response.body.data.avatar, 'https://example.test/avatar.png');
    assert.equal(Object.prototype.hasOwnProperty.call(response.body.data, 'password'), false);

    const stored = await User.findById(user._id);
    assert.equal(stored.stream.toString(), stream._id.toString());
    assert.equal(stored.name, 'Profile Student');
    assert.equal(stored.role, 'user');
    assert.equal(stored.email, user.email);
});

test('clears the selected stream with an explicit null', async () => {
    const stream = await createStream();
    const user = await createUser({ stream: stream._id });

    const response = await updateProfile(user, { stream: null });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.stream, null);

    const stored = await User.findById(user._id);
    assert.equal(stored.stream, null);
});

test("keeps each student's stream selection private", async () => {
    const firstStream = await createStream();
    const secondStream = await createStream();
    const firstStudent = await createUser();
    const secondStudent = await createUser();

    const first = await updateProfile(firstStudent, { stream: firstStream._id.toString() });
    const second = await updateProfile(secondStudent, { stream: secondStream._id.toString() });

    assert.equal(first.status, 200);
    assert.equal(second.status, 200);

    const storedFirst = await User.findById(firstStudent._id);
    const storedSecond = await User.findById(secondStudent._id);
    assert.equal(storedFirst.stream.toString(), firstStream._id.toString());
    assert.equal(storedSecond.stream.toString(), secondStream._id.toString());

    const cleared = await updateProfile(firstStudent, { stream: null });
    assert.equal(cleared.status, 200);
    assert.equal((await User.findById(secondStudent._id)).stream.toString(), secondStream._id.toString());
});

test('permits an admin to update their own stream (protect-only policy)', async () => {
    const admin = await createAdmin();
    const stream = await createStream();

    const response = await updateProfile(admin, { stream: stream._id.toString() });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.role, 'admin');
    assert.equal(response.body.data.stream, stream._id.toString());

    const stored = await User.findById(admin._id);
    assert.equal(stored.stream.toString(), stream._id.toString());
});
