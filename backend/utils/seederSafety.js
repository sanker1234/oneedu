const hasFlag = (args, flag) => args.includes(flag);

function assertDevelopmentSeed({ nodeEnv = process.env.NODE_ENV, args = process.argv.slice(2) } = {}) {
    if (nodeEnv !== 'development') {
        throw new Error('Catalog seeding is allowed only when NODE_ENV is development.');
    }
    if (!hasFlag(args, '--confirm-seed')) {
        throw new Error('Catalog seeding requires the explicit --confirm-seed flag.');
    }
}

function assertEmptyCatalogue(collectionCounts) {
    const populatedCollections = Object.entries(collectionCounts)
        .filter(([, count]) => count > 0)
        .map(([name]) => name);

    if (populatedCollections.length > 0) {
        throw new Error(`Refusing to seed a non-empty catalog: ${populatedCollections.join(', ')}.`);
    }
}

function assertAdminProvisioningAllowed({
    enabled = process.env.ONEEDU_ALLOW_ADMIN_PROVISIONING,
    args = process.argv.slice(2),
    email = process.env.ONEEDU_ADMIN_EMAIL,
    password = process.env.ONEEDU_ADMIN_PASSWORD
} = {}) {
    if (enabled !== 'true' || !hasFlag(args, '--confirm-admin')) {
        throw new Error('Admin provisioning requires the explicit environment opt-in and --confirm-admin flag.');
    }
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || password.length < 12) {
        throw new Error('Admin provisioning requires an email and a password of at least 12 characters.');
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
        throw new Error('Admin password cannot exceed 72 bytes.');
    }
}

module.exports = {
    assertDevelopmentSeed,
    assertEmptyCatalogue,
    assertAdminProvisioningAllowed
};
