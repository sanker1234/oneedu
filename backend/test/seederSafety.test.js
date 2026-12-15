const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
    assertAdminProvisioningAllowed,
    assertDevelopmentSeed,
    assertEmptyCatalogue
} = require('../utils/seederSafety');

test('catalog seeding requires development mode and an explicit flag', () => {
    assert.throws(() => assertDevelopmentSeed({ nodeEnv: 'production', args: ['--confirm-seed'] }));
    assert.throws(() => assertDevelopmentSeed({ nodeEnv: 'development', args: [] }));
    assert.doesNotThrow(() => assertDevelopmentSeed({ nodeEnv: 'development', args: ['--confirm-seed'] }));
});

test('catalog seeding refuses to replace any existing catalog data', () => {
    assert.doesNotThrow(() => assertEmptyCatalogue({ streams: 0, courses: 0 }));
    assert.throws(() => assertEmptyCatalogue({ streams: 1, courses: 0 }), /non-empty catalog/);
});

test('admin provisioning requires independent opt-in, confirmation, and credentials', () => {
    assert.throws(() => assertAdminProvisioningAllowed({
        enabled: 'false',
        args: ['--confirm-admin'],
        email: 'admin@example.com',
        password: 'a-long-test-password'
    }));
    assert.throws(() => assertAdminProvisioningAllowed({
        enabled: 'true',
        args: [],
        email: 'admin@example.com',
        password: 'a-long-test-password'
    }));
    assert.throws(() => assertAdminProvisioningAllowed({
        enabled: 'true',
        args: ['--confirm-admin'],
        email: 'admin@example.com',
        password: 'short'
    }));
    assert.doesNotThrow(() => assertAdminProvisioningAllowed({
        enabled: 'true',
        args: ['--confirm-admin'],
        email: 'admin@example.com',
        password: 'a-long-test-password'
    }));
});
