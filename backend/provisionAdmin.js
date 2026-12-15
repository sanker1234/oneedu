const dotenv = require('dotenv');
const mongoose = require('mongoose');
const User = require('./models/User');
const { assertAdminProvisioningAllowed } = require('./utils/seederSafety');

dotenv.config();

const provisionAdmin = async (env = process.env, args = process.argv.slice(2)) => {
    assertAdminProvisioningAllowed({
        enabled: env.ONEEDU_ALLOW_ADMIN_PROVISIONING,
        args,
        email: env.ONEEDU_ADMIN_EMAIL,
        password: env.ONEEDU_ADMIN_PASSWORD
    });

    if (!env.MONGODB_URI) {
        throw new Error('MONGODB_URI is required for admin provisioning.');
    }

    const email = env.ONEEDU_ADMIN_EMAIL.trim();
    await mongoose.connect(env.MONGODB_URI);

    try {
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            throw new Error('An account already exists for the requested admin email.');
        }

        return await User.create({
            name: env.ONEEDU_ADMIN_NAME?.trim() || 'OneEdu Admin',
            email,
            password: env.ONEEDU_ADMIN_PASSWORD,
            role: 'admin'
        });
    } finally {
        await mongoose.disconnect();
    }
};

if (require.main === module) {
    provisionAdmin().then(() => {
        console.log('Admin account provisioned.');
    }).catch(() => {
        console.error('Admin provisioning failed. Check the explicit safeguards, configuration, and account state.');
        process.exitCode = 1;
    });
}

module.exports = { provisionAdmin };
