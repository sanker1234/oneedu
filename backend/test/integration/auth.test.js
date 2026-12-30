const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test, beforeEach } = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const User = require('../../models/User');
const { authLimiter } = require('../../middleware/rateLimiters');
const { setupTestHooks } = require('./setup');
const { api, authHeader, createToken } = require('./helpers');
const { createUser } = require('./factories');

setupTestHooks();

const STUDENT_PASSWORD = 'StudentPass1';
const RATE_LIMIT_KEYS = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const genericAuthError = { success: false, message: 'Not authorized to access this route' };

// Functional auth tests legitimately exceed the 20-request auth window, so the
// in-memory limiter is cleared between tests. The configured limit itself is
// unchanged and is verified by the dedicated rate-limit test below.
beforeEach(async () => {
    await Promise.all(RATE_LIMIT_KEYS.map(key => authLimiter.resetKey(key)));
});

const uniqueEmail = () => `student-${randomUUID()}@example.test`;

const createStudent = (overrides = {}) => createUser({
    password: STUDENT_PASSWORD,
    ...overrides
});

const registration = (overrides = {}) => ({
    name: 'Test Student',
    email: uniqueEmail(),
    password: STUDENT_PASSWORD,
    ...overrides
});

const assertGenericAuthError = response => {
    assert.equal(response.status, 401);
    assert.deepEqual(response.body, genericAuthError);
};

// Registration

test('registers a student and persists a hashed password', async () => {
    const payload = registration();
    const response = await api().post('/api/auth/register').send(payload);

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(typeof response.body.token, 'string');
    assert.ok(response.body.token.length > 0);
    assert.equal(response.body.user.email, payload.email);
    assert.equal(response.body.user.role, 'user');
    assert.equal(Object.prototype.hasOwnProperty.call(response.body.user, 'password'), false);

    const stored = await User.findOne({ email: payload.email }).select('+password');
    assert.ok(stored);
    assert.equal(stored.role, 'user');
    assert.notEqual(stored.password, payload.password);
    assert.equal(await stored.matchPassword(payload.password), true);

    const decoded = jwt.verify(response.body.token, process.env.JWT_SECRET);
    assert.equal(String(decoded.id), response.body.user._id.toString());
});

test('rejects registration when required fields are missing', async () => {
    const response = await api().post('/api/auth/register').send({});

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(Array.isArray(response.body.errors));
    assert.ok(response.body.errors.some(message => /Name is required/.test(message)));
    assert.ok(response.body.errors.some(message => /valid email/.test(message)));
    assert.ok(response.body.errors.some(message => /Password/.test(message)));
    assert.equal(await User.countDocuments(), 0);
});

test('rejects registration with an invalid email', async () => {
    const response = await api().post('/api/auth/register').send(registration({
        email: 'not-an-email'
    }));

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /valid email/.test(message)));
    assert.equal(await User.countDocuments(), 0);
});

test('rejects registration without a password', async () => {
    const payload = registration();
    delete payload.password;

    const response = await api().post('/api/auth/register').send(payload);

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /Password must be between 6 and 72 characters/.test(message)));
    assert.equal(await User.countDocuments(), 0);
});

test('rejects registration with a password missing an uppercase letter', async () => {
    const response = await api().post('/api/auth/register').send(registration({
        password: 'lowercase1'
    }));

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /at least one uppercase letter/.test(message)));
    assert.equal(await User.countDocuments(), 0);
});

test('rejects a duplicate email address', async () => {
    const payload = registration();

    const first = await api().post('/api/auth/register').send(payload);
    assert.equal(first.status, 201);

    const second = await api().post('/api/auth/register').send({
        ...payload,
        name: 'Another Student'
    });

    assert.equal(second.status, 400);
    assert.deepEqual(second.body, { success: false, message: 'User already exists' });
    assert.equal(await User.countDocuments({ email: payload.email }), 1);
});

test('refuses a role supplied during public registration', async () => {
    const response = await api().post('/api/auth/register').send(registration({
        role: 'admin'
    }));

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /Role cannot be assigned during registration/.test(message)));
    assert.equal(await User.countDocuments(), 0);
});

test('ignores additional privileged fields during registration', async () => {
    const payload = registration({
        isAdmin: true,
        isVerified: true,
        permissions: ['admin'],
        credits: 9999
    });

    const response = await api().post('/api/auth/register').send(payload);

    assert.equal(response.status, 201);
    assert.equal(response.body.user.role, 'user');

    const stored = await User.findOne({ email: payload.email }).lean();
    assert.ok(stored);
    assert.equal(stored.role, 'user');
    assert.equal(stored.isAdmin, undefined);
    assert.equal(stored.isVerified, undefined);
    assert.equal(stored.permissions, undefined);
    assert.equal(stored.credits, undefined);
});

// Login

test('logs in with correct credentials and returns a valid JWT without the password', async () => {
    const user = await createStudent();

    const response = await api().post('/api/auth/login').send({
        email: user.email,
        password: STUDENT_PASSWORD
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(typeof response.body.token, 'string');
    assert.equal(response.body.user.email, user.email);
    assert.equal(response.body.user.role, 'user');
    assert.equal(Object.prototype.hasOwnProperty.call(response.body.user, 'password'), false);

    const decoded = jwt.verify(response.body.token, process.env.JWT_SECRET);
    assert.equal(String(decoded.id), user._id.toString());
});

test('rejects an incorrect password with a generic message', async () => {
    const user = await createStudent();

    const response = await api().post('/api/auth/login').send({
        email: user.email,
        password: 'WrongPass1'
    });

    assert.equal(response.status, 401);
    assert.deepEqual(response.body, { success: false, message: 'Invalid credentials' });
});

test('rejects an unknown email with the same generic message', async () => {
    const response = await api().post('/api/auth/login').send({
        email: uniqueEmail(),
        password: STUDENT_PASSWORD
    });

    assert.equal(response.status, 401);
    assert.deepEqual(response.body, { success: false, message: 'Invalid credentials' });
});

test('rejects login when credentials are missing', async () => {
    const response = await api().post('/api/auth/login').send({});

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /valid email/.test(message)));
    assert.ok(response.body.errors.some(message => /Password is required/.test(message)));
});

// Authentication middleware

test('allows access with a valid JWT', async () => {
    const user = await createStudent();

    const response = await api().get('/api/auth/me').set(authHeader(user));

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.email, user.email);
    assert.equal(String(response.body.data._id), user._id.toString());
});

test('rejects access without an authorization header', async () => {
    const response = await api().get('/api/auth/me');

    assertGenericAuthError(response);
});

test('rejects a malformed token', async () => {
    const response = await api()
        .get('/api/auth/me')
        .set('Authorization', 'Bearer this-is-not-a-jwt');

    assertGenericAuthError(response);
});

test('rejects a token signed with the wrong secret', async () => {
    const user = await createStudent();
    const token = jwt.sign({ id: user._id }, 'wrong-test-secret', { expiresIn: '1h' });

    const response = await api()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);

    assertGenericAuthError(response);
});

test('rejects an expired token', async () => {
    const user = await createStudent();
    const token = createToken(user, { expiresIn: -10 });

    const response = await api()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);

    assertGenericAuthError(response);
});

test('rejects a valid token whose user was deleted or never existed', async () => {
    const user = await createStudent();
    const deletedHeader = authHeader(user);
    await User.deleteOne({ _id: user._id });

    const deleted = await api().get('/api/auth/me').set(deletedHeader);
    assert.equal(deleted.status, 401);
    assert.deepEqual(deleted.body, { success: false, message: 'User no longer exists' });

    const neverExistedToken = jwt.sign(
        { id: new mongoose.Types.ObjectId() },
        process.env.JWT_SECRET,
        { expiresIn: '1h' }
    );
    const neverExisted = await api()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${neverExistedToken}`);
    assert.equal(neverExisted.status, 401);
    assert.deepEqual(neverExisted.body, { success: false, message: 'User no longer exists' });
});

// Profile

test('returns the current authenticated profile without the password', async () => {
    const user = await createStudent({ name: 'Profile User' });

    const response = await api().get('/api/auth/me').set(authHeader(user));

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.name, 'Profile User');
    assert.equal(response.body.data.email, user.email);
    assert.equal(Object.prototype.hasOwnProperty.call(response.body.data, 'password'), false);
});

test('rejects unauthenticated profile access', async () => {
    const response = await api().get('/api/auth/me');

    assertGenericAuthError(response);
});

test('updates the allowed profile fields', async () => {
    const user = await createStudent();

    const response = await api()
        .put('/api/auth/updatedetails')
        .set(authHeader(user))
        .send({
            name: 'Updated Name',
            avatar: 'https://example.test/avatar.png'
        });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.name, 'Updated Name');
    assert.equal(response.body.data.avatar, 'https://example.test/avatar.png');

    const stored = await User.findById(user._id);
    assert.equal(stored.name, 'Updated Name');
    assert.equal(stored.avatar, 'https://example.test/avatar.png');
});

test('does not apply privileged fields during a profile update', async () => {
    const user = await createStudent();

    const response = await api()
        .put('/api/auth/updatedetails')
        .set(authHeader(user))
        .send({
            name: 'Still A Student',
            role: 'admin',
            email: 'attacker@example.test',
            password: 'HackedPass1',
            isAdmin: true
        });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.role, 'user');
    assert.equal(response.body.data.email, user.email);
    assert.equal(response.body.data.isAdmin, undefined);

    const stored = await User.findById(user._id).select('+password');
    assert.equal(stored.role, 'user');
    assert.equal(stored.email, user.email);
    assert.equal(await stored.matchPassword(STUDENT_PASSWORD), true);
    assert.equal(await stored.matchPassword('HackedPass1'), false);
    assert.equal(stored.isAdmin, undefined);
});

test('rejects invalid profile update input', async () => {
    const user = await createStudent();

    const response = await api()
        .put('/api/auth/updatedetails')
        .set(authHeader(user))
        .send({ stream: 'not-a-valid-id' });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /stream must be a valid id/.test(message)));
});

// Password update

test('updates the password and makes the new password usable', async () => {
    const user = await createStudent();

    const response = await api()
        .put('/api/auth/updatepassword')
        .set(authHeader(user))
        .send({
            currentPassword: STUDENT_PASSWORD,
            newPassword: 'NextPass1'
        });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(typeof response.body.token, 'string');
    assert.equal(response.body.user.email, user.email);
    assert.equal(Object.prototype.hasOwnProperty.call(response.body.user, 'password'), false);

    const newLogin = await api().post('/api/auth/login').send({
        email: user.email,
        password: 'NextPass1'
    });
    assert.equal(newLogin.status, 200);

    const oldLogin = await api().post('/api/auth/login').send({
        email: user.email,
        password: STUDENT_PASSWORD
    });
    assert.equal(oldLogin.status, 401);
    assert.deepEqual(oldLogin.body, { success: false, message: 'Invalid credentials' });
});

test('rejects a password update with an incorrect current password', async () => {
    const user = await createStudent();

    const response = await api()
        .put('/api/auth/updatepassword')
        .set(authHeader(user))
        .send({
            currentPassword: 'WrongPass1',
            newPassword: 'NextPass1'
        });

    assert.equal(response.status, 401);
    assert.deepEqual(response.body, { success: false, message: 'Password is incorrect' });

    const stored = await User.findById(user._id).select('+password');
    assert.equal(await stored.matchPassword(STUDENT_PASSWORD), true);
});

test('rejects a password update when fields are missing', async () => {
    const user = await createStudent();

    const response = await api()
        .put('/api/auth/updatepassword')
        .set(authHeader(user))
        .send({});

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /Current password is required/.test(message)));
});

test('rejects an invalid new password', async () => {
    const user = await createStudent();

    const response = await api()
        .put('/api/auth/updatepassword')
        .set(authHeader(user))
        .send({
            currentPassword: STUDENT_PASSWORD,
            newPassword: 'short'
        });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /New password must be between 6 and 72 characters/.test(message)));
    assert.ok(response.body.errors.some(message => /at least one uppercase letter/.test(message)));
});

test('keeps previously issued JWTs valid after a password change (current behavior)', async () => {
    const user = await createStudent();
    const previousToken = createToken(user);

    const update = await api()
        .put('/api/auth/updatepassword')
        .set('Authorization', `Bearer ${previousToken}`)
        .send({
            currentPassword: STUDENT_PASSWORD,
            newPassword: 'NextPass1'
        });
    assert.equal(update.status, 200);

    const profile = await api()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${previousToken}`);

    // Existing behavior: JWTs are stateless and are not revoked on password change.
    assert.equal(profile.status, 200);
    assert.equal(profile.body.success, true);
});

// Rate limiting

test('enforces the existing 20 requests per 15 minutes auth limit', async () => {
    const first = await api().post('/api/auth/login').send({});

    assert.equal(first.status, 400);
    assert.equal(first.headers['ratelimit-limit'], '20');
    assert.equal(first.headers['ratelimit-remaining'], '19');
    assert.equal(first.headers['ratelimit-policy'], '20;w=900');

    for (let requestNumber = 2; requestNumber <= 20; requestNumber += 1) {
        const response = await api().post('/api/auth/login').send({});
        assert.equal(response.status, 400);
    }

    const blocked = await api().post('/api/auth/login').send({});

    assert.equal(blocked.status, 429);
    assert.deepEqual(blocked.body, {
        success: false,
        message: 'Too many requests from this IP, please try again later.'
    });
    assert.equal(blocked.headers['ratelimit-policy'], '20;w=900');
    assert.equal(blocked.headers['retry-after'], '900');
});
