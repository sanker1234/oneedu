const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../../app');

const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '::1']);
const TEST_DATABASE_PREFIX = 'oneedu_test';
const TEST_DATABASE_NAME = 'oneedu_test';

let mongod = null;
let app = null;
let databaseUri = null;
let databaseCreatedByMemoryServer = false;

const assertTestEnvironment = () => {
    if (process.env.NODE_ENV !== 'test') {
        throw new Error('Refusing to connect: NODE_ENV must be "test".');
    }
};

const normalizeHostname = hostname => hostname
    .toLowerCase()
    .replace(/^\[/, '')
    .replace(/\]$/, '');

const assertSafeTestDatabaseUri = uri => {
    assertTestEnvironment();

    if (typeof uri !== 'string' || !uri.trim()) {
        throw new Error('Refusing to connect: a MongoDB URI is required.');
    }

    const trimmedUri = uri.trim();

    if (/^mongodb\+srv:\/\//i.test(trimmedUri)) {
        throw new Error('Refusing to connect: mongodb+srv:// URIs are not allowed in tests.');
    }

    let parsed;
    try {
        parsed = new URL(trimmedUri);
    } catch (error) {
        throw new Error(`Refusing to connect: invalid MongoDB URI (${error.message}).`);
    }

    if (parsed.protocol !== 'mongodb:') {
        throw new Error(`Refusing to connect: unsupported protocol "${parsed.protocol}".`);
    }

    const hostname = normalizeHostname(parsed.hostname);
    if (!LOOPBACK_HOSTNAMES.has(hostname)) {
        throw new Error(`Refusing to connect: hostname "${parsed.hostname}" is not loopback.`);
    }

    const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    if (!databaseName || databaseName.includes('/') || !databaseName.startsWith(TEST_DATABASE_PREFIX)) {
        throw new Error(`Refusing to connect: database name "${databaseName}" must start with "${TEST_DATABASE_PREFIX}".`);
    }

    return { uri: trimmedUri, hostname, databaseName };
};

const startTestEnvironment = async () => {
    try {
        assertTestEnvironment();

        const suppliedUri = process.env.MONGODB_TEST_URI;
        if (suppliedUri) {
            databaseUri = assertSafeTestDatabaseUri(suppliedUri).uri;
            databaseCreatedByMemoryServer = false;
        } else {
            mongod = await MongoMemoryServer.create({
                instance: { dbName: TEST_DATABASE_NAME }
            });
            databaseUri = mongod.getUri(TEST_DATABASE_NAME);
            assertSafeTestDatabaseUri(databaseUri);
            databaseCreatedByMemoryServer = true;
        }

        await mongoose.connect(databaseUri);
        app = createApp();
        await Promise.all(Object.values(mongoose.models).map(model => model.init()));

        return { app, uri: databaseUri };
    } catch (error) {
        await stopTestEnvironment();
        throw error;
    }
};

const resetTestDatabase = async () => {
    if (mongoose.connection.readyState !== 1) {
        throw new Error('Refusing to reset: the test database is not connected.');
    }

    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map(collection => collection.deleteMany({})));
};

const stopTestEnvironment = async () => {
    try {
        if (databaseCreatedByMemoryServer && mongoose.connection.readyState === 1) {
            await mongoose.connection.dropDatabase();
        }
    } finally {
        try {
            await mongoose.disconnect();
        } finally {
            try {
                if (mongod) {
                    await mongod.stop();
                }
            } finally {
                mongod = null;
                app = null;
                databaseUri = null;
                databaseCreatedByMemoryServer = false;
            }
        }
    }
};

const getTestApp = () => {
    if (!app) {
        throw new Error('The test app is not initialized. Call setupTestHooks() first.');
    }
    return app;
};

const getTestDatabaseUri = () => {
    if (!databaseUri) {
        throw new Error('The test database is not initialized. Call setupTestHooks() first.');
    }
    return databaseUri;
};

module.exports = {
    TEST_DATABASE_NAME,
    TEST_DATABASE_PREFIX,
    assertSafeTestDatabaseUri,
    getTestApp,
    getTestDatabaseUri,
    resetTestDatabase,
    startTestEnvironment,
    stopTestEnvironment
};
