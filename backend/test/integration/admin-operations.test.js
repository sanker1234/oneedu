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
    createRole
} = require('./factories');

const LoginLog = require('../../models/LoginLog');
const Feedback = require('../../models/Feedback');
const Stream = require('../../models/Stream');
const SubDomain = require('../../models/SubDomain');

setupTestHooks();

const adminAuth = async () => authHeader(await createAdmin());

const createLoginLog = (user, overrides = {}) => LoginLog.create({
    user: user?._id ?? null,
    email: user?.email ?? 'unknown@example.test',
    userName: user?.name ?? 'Unknown',
    loginTime: new Date(),
    status: 'success',
    ...overrides
});

const streamPayload = (overrides = {}) => ({
    name: `Stream ${randomUUID()}`,
    description: 'Admin operations test stream',
    ...overrides
});

const readEndpoints = [
    '/api/admin/streams',
    '/api/admin/substreams',
    '/api/admin/roles',
    '/api/admin/courses',
    '/api/admin/certifications',
    '/api/admin/jobs',
    '/api/admin/catalog-audit-logs',
    '/api/admin/feedback',
    '/api/admin/login-logs',
    '/api/admin/login-logs-stats',
    '/api/admin/users',
    '/api/admin/user-stats'
];

const deleteEndpoints = () => [
    { method: 'delete', path: `/api/admin/login-logs/${new mongoose.Types.ObjectId()}` },
    { method: 'delete', path: `/api/admin/login-logs-user/${new mongoose.Types.ObjectId()}` }
];

// Authorization

test('rejects unauthenticated access to every admin endpoint', async () => {
    const endpoints = [
        ...readEndpoints.map(path => ({ method: 'get', path })),
        ...deleteEndpoints()
    ];

    for (const { method, path } of endpoints) {
        const response = await api()[method](path);
        assert.equal(response.status, 401, `${method.toUpperCase()} ${path}`);
        assert.deepEqual(response.body, {
            success: false,
            message: 'Not authorized to access this route'
        });
    }
});

test('rejects a student from every admin endpoint', async () => {
    const student = await createUser();
    const auth = authHeader(student);
    const endpoints = [
        ...readEndpoints.map(path => ({ method: 'get', path })),
        ...deleteEndpoints()
    ];

    for (const { method, path } of endpoints) {
        const response = await api()[method](path).set(auth);
        assert.equal(response.status, 403, `${method.toUpperCase()} ${path}`);
        assert.deepEqual(response.body, {
            success: false,
            message: 'User role user is not authorized to access this route'
        });
    }
});

test('permits an admin to reach every admin endpoint', async () => {
    const auth = await adminAuth();

    for (const path of readEndpoints) {
        const response = await api().get(path).set(auth);
        assert.equal(response.status, 200, `GET ${path}`);
        assert.equal(response.body.success, true, `GET ${path}`);
    }

    const missingLog = await api()
        .delete(`/api/admin/login-logs/${new mongoose.Types.ObjectId()}`)
        .set(auth);
    assert.equal(missingLog.status, 404);
    assert.deepEqual(missingLog.body, { success: false, message: 'Login log not found' });

    const unknownUser = await api()
        .delete(`/api/admin/login-logs-user/${new mongoose.Types.ObjectId()}`)
        .set(auth);
    assert.equal(unknownUser.status, 200);
    assert.deepEqual(unknownUser.body, {
        success: true,
        message: '0 login logs deleted',
        deletedCount: 0
    });
});

// Empty database behavior

test('returns empty operational data with only the authenticated admin present', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);

    const users = await api().get('/api/admin/users').set(auth);
    assert.equal(users.status, 200);
    assert.equal(users.body.total, 1);
    assert.equal(users.body.data.length, 1);
    assert.equal(users.body.data[0]._id.toString(), admin._id.toString());

    const userStats = await api().get('/api/admin/user-stats').set(auth);
    assert.equal(userStats.status, 200);
    assert.deepEqual(userStats.body, {
        success: true,
        data: {
            totalUsers: 1,
            adminUsers: 1,
            regularUsers: 0,
            usersToday: 1,
            usersThisWeek: 1
        }
    });

    const loginLogs = await api().get('/api/admin/login-logs').set(auth);
    assert.equal(loginLogs.status, 200);
    assert.deepEqual(loginLogs.body, { success: true, data: [] });

    const loginStats = await api().get('/api/admin/login-logs-stats').set(auth);
    assert.equal(loginStats.status, 200);
    assert.deepEqual(loginStats.body, {
        success: true,
        data: {
            totalLogins: 0,
            successfulLogins: 0,
            failedLogins: 0,
            uniqueUsers: 0,
            loginsLastWeek: 0
        }
    });

    const feedback = await api().get('/api/admin/feedback').set(auth);
    assert.equal(feedback.status, 200);
    assert.deepEqual(feedback.body, { success: true, data: [] });

    const auditLogs = await api().get('/api/admin/catalog-audit-logs').set(auth);
    assert.equal(auditLogs.status, 200);
    assert.deepEqual(auditLogs.body, {
        success: true,
        data: [],
        total: 0,
        pagination: { page: 1, limit: 50, total: 0, pages: 0 }
    });
});

// User management

test('lists users newest first with their stream and without passwords', async () => {
    const now = Date.now();
    const admin = await createAdmin({ createdAt: new Date(now - 120000) });
    const auth = authHeader(admin);
    const stream = await createStream({ name: `User Stream ${randomUUID()}` });
    const older = await createUser({
        name: 'Older User',
        createdAt: new Date(now - 60000),
        stream: stream._id
    });
    const newer = await createUser({
        name: 'Newer User',
        createdAt: new Date(now - 30000)
    });

    const response = await api().get('/api/admin/users').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.total, 3);
    assert.equal(response.body.data.length, 3);
    assert.deepEqual(
        response.body.data.map(user => user._id),
        [newer._id.toString(), older._id.toString(), admin._id.toString()]
    );

    const olderEntry = response.body.data.find(user => user._id === older._id.toString());
    assert.equal(olderEntry.stream.name, stream.name);

    for (const user of response.body.data) {
        assert.equal(Object.hasOwn(user, 'password'), false);
    }
});

test('does not expose admin user detail or user mutation routes', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const userId = admin._id.toString();

    for (const method of ['get', 'put', 'delete']) {
        const response = await api()[method](`/api/admin/users/${userId}`).set(auth);
        assert.equal(response.status, 404, `${method.toUpperCase()} /api/admin/users/:id`);
        assert.deepEqual(response.body, { success: false, message: 'Route not found' });
    }
});

test('reports user totals, roles, and registration periods', async () => {
    const now = Date.now();
    const tenDaysAgo = new Date(now - 10 * 24 * 60 * 60 * 1000);
    const admin = await createAdmin({ createdAt: new Date(now) });
    const auth = authHeader(admin);
    await createAdmin({ createdAt: new Date(now) });
    await createUser({ createdAt: new Date(now) });
    await createUser({ createdAt: tenDaysAgo });
    await createUser({ createdAt: tenDaysAgo });

    const response = await api().get('/api/admin/user-stats').set(auth);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data, {
        totalUsers: 5,
        adminUsers: 2,
        regularUsers: 3,
        usersToday: 3,
        usersThisWeek: 3
    });
});

// Login logs

test('associates a successful login with the authenticated user', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const user = await createUser({
        name: 'Login Subject',
        email: `login-${randomUUID()}@example.test`
    });

    const login = await api()
        .post('/api/auth/login')
        .send({ email: user.email, password: 'TestPass1' });
    assert.equal(login.status, 200);

    const response = await api().get('/api/admin/login-logs').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.length, 1);

    const entry = response.body.data[0];
    assert.equal(entry.status, 'success');
    assert.equal(entry.email, user.email);
    assert.equal(entry.userName, 'Login Subject');
    assert.equal(entry.user._id.toString(), user._id.toString());
    assert.equal(entry.user.name, 'Login Subject');
    assert.equal(entry.user.email, user.email);
    assert.equal(entry.user.role, 'user');
    assert.equal(Object.hasOwn(entry.user, 'password'), false);
});

test('records a failed login without a user association', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const user = await createUser({ email: `failed-${randomUUID()}@example.test` });

    const login = await api()
        .post('/api/auth/login')
        .send({ email: user.email, password: 'WrongPass1' });
    assert.equal(login.status, 401);

    const response = await api().get('/api/admin/login-logs').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.length, 1);

    const entry = response.body.data[0];
    assert.equal(entry.status, 'failed');
    assert.equal(entry.user, null);
    assert.equal(entry.email, user.email);
    assert.equal(entry.userName, 'Unknown');
    assert.equal(entry.failureReason, 'Invalid credentials');
});

test('returns the newest 100 login logs in descending order', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const user = await createUser();
    const base = Date.now() - 200000;

    await LoginLog.insertMany(Array.from({ length: 105 }, (_, index) => ({
        user: user._id,
        email: user.email,
        userName: user.name,
        status: 'success',
        loginTime: new Date(base + index * 1000)
    })));

    const response = await api().get('/api/admin/login-logs').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.length, 100);
    assert.equal(new Date(response.body.data[0].loginTime).getTime(), base + 104000);
    assert.equal(new Date(response.body.data[99].loginTime).getTime(), base + 5000);
    assert.equal(response.body.data[0].user._id.toString(), user._id.toString());
});

test('deletes a single login log by id', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const user = await createUser();
    const target = await createLoginLog(user);
    const survivor = await createLoginLog(user);

    const response = await api().delete(`/api/admin/login-logs/${target._id}`).set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.message, 'Login log deleted successfully');
    assert.equal(response.body.data._id.toString(), target._id.toString());
    assert.equal(await LoginLog.findById(target._id), null);
    assert.ok(await LoginLog.findById(survivor._id));
});

test('rejects malformed and unknown login log ids without deleting records', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const user = await createUser();
    await createLoginLog(user);

    const malformed = await api().delete('/api/admin/login-logs/not-an-object-id').set(auth);
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.success, false);
    assert.equal(typeof malformed.body.message, 'string');

    const missing = await api()
        .delete(`/api/admin/login-logs/${new mongoose.Types.ObjectId()}`)
        .set(auth);
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.body, { success: false, message: 'Login log not found' });

    assert.equal(await LoginLog.countDocuments(), 1);
});

test('deletes every login log for one user only', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const firstUser = await createUser();
    const secondUser = await createUser();
    await createLoginLog(firstUser);
    await createLoginLog(firstUser);
    await createLoginLog(secondUser);

    const response = await api()
        .delete(`/api/admin/login-logs-user/${firstUser._id}`)
        .set(auth);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
        success: true,
        message: '2 login logs deleted',
        deletedCount: 2
    });
    assert.equal(await LoginLog.countDocuments({ user: firstUser._id }), 0);
    assert.equal(await LoginLog.countDocuments({ user: secondUser._id }), 1);
});

test('rejects malformed user ids and reports zero deletions for unknown users', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const user = await createUser();
    await createLoginLog(user);

    const malformed = await api()
        .delete('/api/admin/login-logs-user/not-an-object-id')
        .set(auth);
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.success, false);
    assert.equal(typeof malformed.body.message, 'string');

    const unknown = await api()
        .delete(`/api/admin/login-logs-user/${new mongoose.Types.ObjectId()}`)
        .set(auth);
    assert.equal(unknown.status, 200);
    assert.deepEqual(unknown.body, {
        success: true,
        message: '0 login logs deleted',
        deletedCount: 0
    });

    assert.equal(await LoginLog.countDocuments(), 1);
});

test('reports login totals by status and recent successful activity', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const firstUser = await createUser();
    const secondUser = await createUser();
    const now = Date.now();
    const tenDaysAgo = new Date(now - 10 * 24 * 60 * 60 * 1000);

    await createLoginLog(firstUser, { loginTime: new Date(now) });
    await createLoginLog(firstUser, { loginTime: tenDaysAgo });
    await createLoginLog(secondUser, { loginTime: new Date(now) });
    await createLoginLog(null, {
        status: 'failed',
        loginTime: new Date(now),
        failureReason: 'Invalid credentials'
    });

    const response = await api().get('/api/admin/login-logs-stats').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.totalLogins, 4);
    assert.equal(response.body.data.successfulLogins, 3);
    assert.equal(response.body.data.failedLogins, 1);
    assert.equal(response.body.data.loginsLastWeek, 2);
});

test('counts only distinct real users in login statistics', async () => {
    // Defect: LoginLog.distinct('user') includes the null user stored on failed
    // attempts, so login stats report one extra "unique user".
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const firstUser = await createUser();
    const secondUser = await createUser();

    await createLoginLog(firstUser);
    await createLoginLog(secondUser);
    await createLoginLog(null, { status: 'failed', failureReason: 'Invalid credentials' });

    const response = await api().get('/api/admin/login-logs-stats').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.uniqueUsers, 2);
});

// Catalogue audit logs

test('records a catalogue creation with its actor and changed fields', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const payload = streamPayload({ name: `Audit Stream ${randomUUID()}` });

    const created = await api().post('/api/admin/streams').set(auth).send(payload);
    assert.equal(created.status, 201);

    const response = await api().get('/api/admin/catalog-audit-logs').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.data.length, 1);

    const entry = response.body.data[0];
    assert.equal(entry.action, 'created');
    assert.equal(entry.entityType, 'stream');
    assert.equal(entry.entityId.toString(), created.body.data._id.toString());
    assert.equal(entry.entityName, payload.name);
    assert.deepEqual(entry.changedFields, ['name', 'description']);
    assert.equal(entry.actor._id.toString(), admin._id.toString());
    assert.equal(entry.actor.name, admin.name);
    assert.equal(entry.actor.email, admin.email);
    assert.equal(Object.hasOwn(entry.actor, 'password'), false);
});

test('records updates and a single deactivation for catalogue changes', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const payload = streamPayload();
    const created = await api().post('/api/admin/streams').set(auth).send(payload);
    const id = created.body.data._id;

    const updatedName = `Updated Audit Stream ${randomUUID()}`;
    const updated = await api()
        .put(`/api/admin/streams/${id}`)
        .set(auth)
        .send({ name: updatedName, description: 'Updated description' });
    assert.equal(updated.status, 200);

    const firstDelete = await api().delete(`/api/admin/streams/${id}`).set(auth);
    assert.equal(firstDelete.status, 200);
    const secondDelete = await api().delete(`/api/admin/streams/${id}`).set(auth);
    assert.equal(secondDelete.status, 200);

    const response = await api().get('/api/admin/catalog-audit-logs').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 3);
    assert.equal(response.body.data.length, 3);

    const createdEntry = response.body.data.find(entry => entry.action === 'created');
    const updatedEntry = response.body.data.find(entry => entry.action === 'updated');
    const deactivatedEntry = response.body.data.find(entry => entry.action === 'deactivated');

    assert.equal(createdEntry.entityName, payload.name);
    assert.deepEqual(createdEntry.changedFields, ['name', 'description']);
    assert.equal(updatedEntry.entityName, updatedName);
    assert.deepEqual(updatedEntry.changedFields, ['name', 'description']);
    assert.equal(deactivatedEntry.entityName, updatedName);
    assert.deepEqual(deactivatedEntry.changedFields, ['isActive']);
});

test('does not record audit entries for failed catalogue operations', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const payload = streamPayload();

    const created = await api().post('/api/admin/streams').set(auth).send(payload);
    assert.equal(created.status, 201);

    const duplicate = await api().post('/api/admin/streams').set(auth).send({
        ...payload,
        name: payload.name.toLowerCase()
    });
    assert.equal(duplicate.status, 409);

    const orphanSubDomain = await api().post('/api/admin/substreams').set(auth).send({
        name: `Orphan ${randomUUID()}`,
        stream: new mongoose.Types.ObjectId().toString()
    });
    assert.equal(orphanSubDomain.status, 400);

    const response = await api().get('/api/admin/catalog-audit-logs').set(auth);

    assert.equal(response.body.total, 1);
    assert.equal(await Stream.countDocuments(), 1);
    assert.equal(await SubDomain.countDocuments(), 0);
});

test('paginates catalogue audit logs with the shared list contract', async () => {
    const auth = await adminAuth();
    await api().post('/api/admin/streams').set(auth).send(streamPayload());
    await api().post('/api/admin/streams').set(auth).send(streamPayload());
    await api().post('/api/admin/streams').set(auth).send(streamPayload());

    const firstPage = await api()
        .get('/api/admin/catalog-audit-logs?page=1&limit=2')
        .set(auth);
    assert.equal(firstPage.status, 200);
    assert.equal(firstPage.body.data.length, 2);
    assert.equal(firstPage.body.total, 3);
    assert.deepEqual(firstPage.body.pagination, { page: 1, limit: 2, total: 3, pages: 2 });

    const secondPage = await api()
        .get('/api/admin/catalog-audit-logs?page=2&limit=2')
        .set(auth);
    assert.equal(secondPage.status, 200);
    assert.equal(secondPage.body.data.length, 1);
    assert.deepEqual(secondPage.body.pagination, { page: 2, limit: 2, total: 3, pages: 2 });
});

test('records audit entries for every catalogue entity type', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const streamName = `Audit Stream ${randomUUID()}`;
    const subDomainName = `Audit SubDomain ${randomUUID()}`;
    const roleTitle = `Audit Role ${randomUUID()}`;

    const stream = await api().post('/api/admin/streams').set(auth).send({
        name: streamName,
        description: 'Audit hierarchy stream'
    });
    assert.equal(stream.status, 201);

    const subDomain = await api().post('/api/admin/substreams').set(auth).send({
        name: subDomainName,
        stream: stream.body.data._id
    });
    assert.equal(subDomain.status, 201);

    const role = await api().post('/api/admin/roles').set(auth).send({
        title: roleTitle,
        subDomain: subDomain.body.data._id
    });
    assert.equal(role.status, 201);

    const response = await api().get('/api/admin/catalog-audit-logs').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 3);

    const byType = Object.fromEntries(
        response.body.data.map(entry => [entry.entityType, entry])
    );

    assert.equal(byType.stream.entityName, streamName);
    assert.equal(byType.subDomain.entityName, subDomainName);
    assert.equal(byType.role.entityName, roleTitle);
    assert.equal(byType.stream.actor._id.toString(), admin._id.toString());
});

// Feedback listing

test('lists feedback with its user and without passwords', async () => {
    const admin = await createAdmin();
    const auth = authHeader(admin);
    const firstUser = await createUser({ name: 'Feedback One', email: `feedback1-${randomUUID()}@example.test` });
    const secondUser = await createUser({ name: 'Feedback Two', email: `feedback2-${randomUUID()}@example.test` });

    await Feedback.create({ user: firstUser._id, comment: 'Great platform', rating: 5 });
    await Feedback.create({ user: secondUser._id, comment: 'Needs more courses', rating: 3 });

    const response = await api().get('/api/admin/feedback').set(auth);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.length, 2);

    const firstEntry = response.body.data.find(entry => entry.comment === 'Great platform');
    assert.equal(firstEntry.rating, 5);
    assert.equal(firstEntry.user._id.toString(), firstUser._id.toString());
    assert.equal(firstEntry.user.name, 'Feedback One');
    assert.equal(firstEntry.user.email, firstUser.email);
    assert.equal(Object.hasOwn(firstEntry.user, 'password'), false);
});
