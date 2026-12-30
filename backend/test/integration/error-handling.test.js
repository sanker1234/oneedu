const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const {
    createAdmin,
    createUser
} = require('./factories');

const Feedback = require('../../models/Feedback');
const Notification = require('../../models/Notification');
const errorHandler = require('../../middleware/errorHandler');

setupTestHooks();

const genericAuthError = { success: false, message: 'Not authorized to access this route' };

const assertNoRawErrorLeak = body => {
    const serialized = JSON.stringify(body);
    assert.doesNotMatch(serialized, /CastError|Cast to ObjectId|MongoServerError|ValidationError|E11000|duplicate key/i);
    assert.doesNotMatch(serialized, /\bat\s+\S+:\d+:\d+|\bstack\b/i);
};

const catalogCollections = ['streams', 'substreams', 'roles', 'courses', 'certifications', 'jobs'];

test('rejects malformed ObjectId route params with controlled 400 responses', async () => {
    const studentAuth = authHeader(await createUser());
    const adminAuth = authHeader(await createAdmin());

    const requests = [
        { auth: studentAuth, method: 'get', path: '/api/user/career-path/not-an-id', param: 'streamId' },
        { auth: studentAuth, method: 'get', path: '/api/user/roles/not-an-id', param: 'substreamId' },
        { auth: studentAuth, method: 'get', path: '/api/user/role-details/not-an-id', param: 'roleId' },
        { auth: studentAuth, method: 'get', path: '/api/user/jobs/match/not-an-id', param: 'jobId' },
        {
            auth: studentAuth,
            method: 'put',
            path: '/api/user/jobs/applications/not-an-id',
            body: { status: 'withdrawn' },
            param: 'id'
        },
        { auth: studentAuth, method: 'put', path: '/api/notifications/not-an-id/read', param: 'id' },
        { auth: studentAuth, method: 'delete', path: '/api/notifications/not-an-id', param: 'id' },
        ...catalogCollections.flatMap(collection => [
            {
                auth: adminAuth,
                method: 'put',
                path: `/api/admin/${collection}/not-an-id`,
                body: {},
                param: 'id'
            },
            {
                auth: adminAuth,
                method: 'delete',
                path: `/api/admin/${collection}/not-an-id`,
                param: 'id'
            }
        ]),
        { auth: adminAuth, method: 'delete', path: '/api/admin/login-logs/not-an-id', param: 'id' },
        { auth: adminAuth, method: 'delete', path: '/api/admin/login-logs-user/not-an-id', param: 'userId' }
    ];

    for (const entry of requests) {
        let pending = api()[entry.method](entry.path).set(entry.auth);
        if (entry.body !== undefined) pending = pending.send(entry.body);
        const response = await pending;
        const label = `${entry.method.toUpperCase()} ${entry.path}`;
        const expectedMessage = `${entry.param} must be a valid id`;

        assert.equal(response.status, 400, label);
        assert.deepEqual(response.body, {
            success: false,
            message: expectedMessage,
            errors: [expectedMessage]
        }, label);
        assertNoRawErrorLeak(response.body);
    }
});

test('keeps authentication and authorization ahead of ObjectId validation', async () => {
    const student = await createUser();
    const studentAuth = authHeader(student);
    const adminAuth = authHeader(await createAdmin());
    const malformedId = 'not-an-id';

    const missingAdmin = await api().delete(`/api/admin/streams/${malformedId}`);
    assert.equal(missingAdmin.status, 401);
    assert.deepEqual(missingAdmin.body, genericAuthError);

    const malformedTokenAdmin = await api()
        .delete(`/api/admin/streams/${malformedId}`)
        .set('Authorization', 'Bearer not-a-real-token');
    assert.equal(malformedTokenAdmin.status, 401);
    assert.deepEqual(malformedTokenAdmin.body, genericAuthError);

    const forbiddenAdmin = await api()
        .delete(`/api/admin/streams/${malformedId}`)
        .set(studentAuth);
    assert.equal(forbiddenAdmin.status, 403);
    assert.deepEqual(forbiddenAdmin.body, {
        success: false,
        message: 'User role user is not authorized to access this route'
    });

    const allowedAdmin = await api()
        .delete(`/api/admin/streams/${malformedId}`)
        .set(adminAuth);
    assert.equal(allowedAdmin.status, 400);
    assert.equal(allowedAdmin.body.message, 'id must be a valid id');

    const missingStudent = await api().get(`/api/user/career-path/${malformedId}`);
    assert.equal(missingStudent.status, 401);
    assert.deepEqual(missingStudent.body, genericAuthError);

    const allowedStudent = await api()
        .get(`/api/user/career-path/${malformedId}`)
        .set(studentAuth);
    assert.equal(allowedStudent.status, 400);
    assert.equal(allowedStudent.body.message, 'streamId must be a valid id');

    const missingNotification = await api().put(`/api/notifications/${malformedId}/read`);
    assert.equal(missingNotification.status, 401);
    assert.deepEqual(missingNotification.body, genericAuthError);

    const allowedNotification = await api()
        .put(`/api/notifications/${malformedId}/read`)
        .set(studentAuth);
    assert.equal(allowedNotification.status, 400);
    assert.equal(allowedNotification.body.message, 'id must be a valid id');
});

test('keeps existing behavior for valid but unknown ObjectId params', async () => {
    const studentAuth = authHeader(await createUser());
    const adminAuth = authHeader(await createAdmin());
    const unknownId = new mongoose.Types.ObjectId().toString();

    const userExpectations = [
        { method: 'get', path: `/api/user/career-path/${unknownId}`, message: 'Stream not found' },
        { method: 'get', path: `/api/user/roles/${unknownId}`, message: 'Specialization not found' },
        { method: 'get', path: `/api/user/role-details/${unknownId}`, message: 'Role not found' },
        { method: 'get', path: `/api/user/jobs/match/${unknownId}`, message: 'Job not found' },
        {
            method: 'put',
            path: `/api/user/jobs/applications/${unknownId}`,
            body: { status: 'withdrawn' },
            message: 'Application not found'
        },
        { method: 'put', path: `/api/notifications/${unknownId}/read`, message: 'Notification not found' },
        { method: 'delete', path: `/api/notifications/${unknownId}`, message: 'Notification not found' }
    ];

    for (const entry of userExpectations) {
        let pending = api()[entry.method](entry.path).set(studentAuth);
        if (entry.body !== undefined) pending = pending.send(entry.body);
        const response = await pending;
        assert.equal(response.status, 404, `${entry.method.toUpperCase()} ${entry.path}`);
        assert.deepEqual(response.body, { success: false, message: entry.message });
    }

    for (const collection of catalogCollections) {
        const response = await api()
            .delete(`/api/admin/${collection}/${unknownId}`)
            .set(adminAuth);
        assert.equal(response.status, 404, `DELETE /api/admin/${collection}/:id`);
        assert.deepEqual(response.body, { success: false, message: 'Catalogue record not found' });
    }

    const catalogueUpdate = await api()
        .put(`/api/admin/streams/${unknownId}`)
        .set(adminAuth)
        .send({
            name: 'Unknown Stream Update',
            description: 'Valid payload for an unknown stream id'
        });
    assert.equal(catalogueUpdate.status, 404);
    assert.deepEqual(catalogueUpdate.body, { success: false, message: 'Catalogue record not found' });

    const missingLog = await api()
        .delete(`/api/admin/login-logs/${unknownId}`)
        .set(adminAuth);
    assert.equal(missingLog.status, 404);
    assert.deepEqual(missingLog.body, { success: false, message: 'Login log not found' });

    const unknownUserLogs = await api()
        .delete(`/api/admin/login-logs-user/${unknownId}`)
        .set(adminAuth);
    assert.equal(unknownUserLogs.status, 200);
    assert.deepEqual(unknownUserLogs.body, {
        success: true,
        message: '0 login logs deleted',
        deletedCount: 0
    });
});

test('maps a real duplicate-key write to a controlled 409 without index details', async () => {
    const adminAuth = authHeader(await createAdmin());
    const uniqueSuffix = randomUUID();
    const singleSpaceName = `Duplicate Key ${uniqueSuffix}`;
    const doubleSpaceName = singleSpaceName.replace(' ', '  ');
    const description = 'Duplicate key error handling test stream';

    const first = await api()
        .post('/api/admin/streams')
        .set(adminAuth)
        .send({ name: doubleSpaceName, description });
    assert.equal(first.status, 201);
    assert.equal(first.body.data.slug, `duplicate-key-${uniqueSuffix}`);

    const duplicate = await api()
        .post('/api/admin/streams')
        .set(adminAuth)
        .send({ name: singleSpaceName, description });

    assert.equal(duplicate.status, 409);
    assert.deepEqual(duplicate.body, {
        success: false,
        message: 'A matching catalogue record already exists'
    });
    assertNoRawErrorLeak(duplicate.body);
    assert.doesNotMatch(JSON.stringify(duplicate.body), /slug|keyPattern|keyValue|collection/i);
});

test('preserves the controlled duplicate registration response', async () => {
    const payload = {
        name: 'Duplicate Student',
        email: `duplicate-${randomUUID()}@example.test`,
        password: 'StudentPass1'
    };

    const first = await api().post('/api/auth/register').send(payload);
    assert.equal(first.status, 201);

    const duplicate = await api().post('/api/auth/register').send({
        ...payload,
        name: 'Another Student'
    });

    assert.equal(duplicate.status, 400);
    assert.deepEqual(duplicate.body, { success: false, message: 'User already exists' });
    assertNoRawErrorLeak(duplicate.body);
});

test('preserves useful model validation messages without stacks or model internals', async () => {
    const studentAuth = authHeader(await createUser());

    const response = await api()
        .post('/api/notifications/test')
        .set(studentAuth)
        .send({
            title: 'Validation message check',
            message: 'Validation message check',
            type: 'not_a_real_type',
            priority: 'extreme'
        });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.match(response.body.message, /type/);
    assert.match(response.body.message, /priority/);
    assert.doesNotMatch(JSON.stringify(response.body), /Notification validation failed/);
    assertNoRawErrorLeak(response.body);
});

test('returns a generic 500 for unexpected controller failures and logs safely', async (t) => {
    const studentAuth = authHeader(await createUser());
    const logCalls = [];
    t.mock.method(console, 'error', (...args) => {
        logCalls.push(args);
    });
    t.mock.method(Feedback, 'create', async () => {
        throw new Error('MongoNetworkError: connect ECONNREFUSED 10.0.0.5:27017 at /srv/app/db.js:42');
    });

    const response = await api()
        .post('/api/user/feedback')
        .set(studentAuth)
        .send({ comment: 'Unexpected failure test', rating: 5 });

    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { success: false, message: 'Internal server error' });
    assertNoRawErrorLeak(response.body);
    assert.equal(logCalls.length, 1);
    assert.match(String(logCalls[0][0]), /Unexpected request error:/);
});

test('still returns a controlled unexpected-error response when logging throws', async (t) => {
    const studentAuth = authHeader(await createUser());
    t.mock.method(console, 'error', () => {
        throw new Error('logger unavailable');
    });
    t.mock.method(Feedback, 'create', async () => {
        throw new Error('storage offline');
    });

    const response = await api()
        .post('/api/user/feedback')
        .set(studentAuth)
        .send({ comment: 'Logging failure test', rating: 4 });

    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { success: false, message: 'Internal server error' });
    assertNoRawErrorLeak(response.body);
});

test('maps malformed JSON request bodies to a controlled 400', async () => {
    const studentAuth = authHeader(await createUser());

    const response = await api()
        .post('/api/user/feedback')
        .set(studentAuth)
        .set('Content-Type', 'application/json')
        .send('{"comment":');

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { success: false, message: 'Invalid request body' });
    assert.doesNotMatch(JSON.stringify(response.body), /SyntaxError|Unexpected|JSON|position|stack/i);
});

test('global error handler returns controlled shapes for uncaught errors', async (t) => {
    t.mock.method(console, 'error', () => {});

    const invalidNotification = new Notification({
        user: new mongoose.Types.ObjectId(),
        title: 'Invalid',
        message: 'Invalid',
        type: 'not_a_real_type',
        priority: 'extreme'
    });
    let validationError;
    try {
        await invalidNotification.validate();
    } catch (error) {
        validationError = error;
    }
    assert.ok(validationError);

    const nestedCastError = new mongoose.Error.ValidationError();
    nestedCastError.addError(
        'stream',
        new mongoose.Error.CastError('ObjectId', 'bad-stream-id', 'stream', 'Stream')
    );

    const castError = new mongoose.Error.CastError('ObjectId', 'bad-id', '_id', 'Stream');
    const duplicateError = Object.assign(
        new Error('E11000 duplicate key error collection: oneedu_test.users index: email_1'),
        {
            code: 11000,
            keyPattern: { email: 1 },
            keyValue: { email: 'duplicate@example.test' }
        }
    );
    const unexpectedError = new Error('internal database credentials leaked');

    const app = express();
    app.get('/cast', (req, res, next) => next(castError));
    app.get('/duplicate', (req, res, next) => next(duplicateError));
    app.get('/validation', (req, res, next) => next(validationError));
    app.get('/validation-cast', (req, res, next) => next(nestedCastError));
    app.get('/unexpected', (req, res, next) => next(unexpectedError));
    app.use(errorHandler);

    const cast = await request(app).get('/cast');
    assert.equal(cast.status, 400);
    assert.deepEqual(cast.body, { success: false, message: 'Invalid request data' });
    assertNoRawErrorLeak(cast.body);
    assert.doesNotMatch(JSON.stringify(cast.body), /_id|Stream|bad-id/);

    const duplicate = await request(app).get('/duplicate');
    assert.equal(duplicate.status, 409);
    assert.deepEqual(duplicate.body, {
        success: false,
        message: 'A resource with these details already exists'
    });
    assertNoRawErrorLeak(duplicate.body);
    assert.doesNotMatch(JSON.stringify(duplicate.body), /email|index|keyPattern|keyValue/);

    const validation = await request(app).get('/validation');
    assert.equal(validation.status, 400);
    assert.equal(validation.body.success, false);
    assert.match(validation.body.message, /type/);
    assert.match(validation.body.message, /priority/);
    assert.doesNotMatch(JSON.stringify(validation.body), /Notification validation failed/);
    assertNoRawErrorLeak(validation.body);

    const nestedCast = await request(app).get('/validation-cast');
    assert.equal(nestedCast.status, 400);
    assert.deepEqual(nestedCast.body, { success: false, message: 'Invalid request data' });
    assertNoRawErrorLeak(nestedCast.body);
    assert.doesNotMatch(JSON.stringify(nestedCast.body), /stream|Stream|bad-stream-id/);

    const unexpected = await request(app).get('/unexpected');
    assert.equal(unexpected.status, 500);
    assert.deepEqual(unexpected.body, { success: false, message: 'Internal server error' });
    assertNoRawErrorLeak(unexpected.body);
    assert.doesNotMatch(JSON.stringify(unexpected.body), /credentials|internal database/);
});
