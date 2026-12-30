const { before, after, beforeEach } = require('node:test');
const {
    resetTestDatabase,
    startTestEnvironment,
    stopTestEnvironment
} = require('./testDatabase');

process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_SECRET = 'oneedu-test-only-secret-not-for-production';
process.env.JWT_EXPIRE = '1h';

const setupTestHooks = () => {
    before(async () => {
        await startTestEnvironment();
    });

    beforeEach(async () => {
        await resetTestDatabase();
    });

    after(async () => {
        await stopTestEnvironment();
    });
};

module.exports = { setupTestHooks };
