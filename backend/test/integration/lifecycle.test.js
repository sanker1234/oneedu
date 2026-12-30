const assert = require('node:assert/strict');
const { test } = require('node:test');
const mongoose = require('mongoose');
const User = require('../../models/User');
const { setupTestHooks } = require('./setup');
const {
    assertSafeTestDatabaseUri,
    getTestApp,
    getTestDatabaseUri,
    resetTestDatabase
} = require('./testDatabase');
const {
    createAdmin,
    createCertification,
    createCourse,
    createJob,
    createRole,
    createStream,
    createSubDomain,
    createUser
} = require('./factories');

setupTestHooks();

test('boots the app against the isolated test database and registers models', () => {
    assert.equal(process.env.NODE_ENV, 'test');

    const uri = getTestDatabaseUri();
    assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:\d+\//);
    assert.ok(new URL(uri).pathname.startsWith('/oneedu_test'));
    assert.ok(getTestApp());
    assert.ok(Object.keys(mongoose.models).length >= 12);
});

test('rejects unsafe database URIs', () => {
    const previousNodeEnv = process.env.NODE_ENV;

    try {
        process.env.NODE_ENV = 'production';
        assert.throws(
            () => assertSafeTestDatabaseUri('mongodb://127.0.0.1:27017/oneedu_test'),
            /NODE_ENV must be "test"/
        );

        process.env.NODE_ENV = 'test';
        assert.throws(
            () => assertSafeTestDatabaseUri('mongodb://db.example.com:27017/oneedu_test'),
            /not loopback/
        );
        assert.throws(
            () => assertSafeTestDatabaseUri('mongodb://10.0.0.5:27017/oneedu_test'),
            /not loopback/
        );
        assert.throws(
            () => assertSafeTestDatabaseUri('mongodb://127.0.0.1:27017/production'),
            /must start with "oneedu_test"/
        );
        assert.throws(
            () => assertSafeTestDatabaseUri('mongodb+srv://cluster.example.com/oneedu_test'),
            /mongodb\+srv:\/\/ URIs are not allowed/
        );
    } finally {
        process.env.NODE_ENV = previousNodeEnv;
    }
});

test('creates valid user, admin, and catalogue fixtures', async () => {
    const student = await createUser();
    const admin = await createAdmin();
    const stream = await createStream();
    const subDomain = await createSubDomain(stream);
    const role = await createRole(subDomain);
    const course = await createCourse({
        stream: stream._id,
        subDomain: subDomain._id,
        role: role._id
    });
    const certification = await createCertification(subDomain);
    const job = await createJob(role);

    assert.equal(student.role, 'user');
    assert.equal(admin.role, 'admin');
    assert.equal(await student.matchPassword('TestPass1'), true);

    assert.equal(subDomain.stream.toString(), stream._id.toString());
    assert.equal(role.subDomain.toString(), subDomain._id.toString());
    assert.equal(course.stream.toString(), stream._id.toString());
    assert.equal(course.subDomain.toString(), subDomain._id.toString());
    assert.equal(course.role.toString(), role._id.toString());
    assert.equal(certification.subDomain.toString(), subDomain._id.toString());
    assert.equal(job.role.toString(), role._id.toString());
});

test('cleans collections with deleteMany without dropping the database', async () => {
    await createUser();
    assert.equal(await User.countDocuments(), 1);

    await resetTestDatabase();

    assert.equal(await User.countDocuments(), 0);
    assert.equal(mongoose.connection.readyState, 1);
});
