const dotenv = require('dotenv');
const mongoose = require('mongoose');

// Load environment variables
dotenv.config();

const { createApp } = require('./app');

const PORT = process.env.PORT || 5000;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5175';
const MODE = process.env.NODE_ENV || 'development';

const startServer = async () => {
    // Database connection
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        console.log('MongoDB connected successfully');
    } catch (err) {
        console.error('MongoDB connection error:', err);
        process.exit(1);
    }

    const app = createApp();

    return app.listen(PORT, '0.0.0.0', () => {
        console.log(`🚀 OneEdu API (${MODE}) running at http://localhost:${PORT}`);
        console.log(`🌐 Frontend available at ${FRONTEND_URL}`);
    });
};

if (require.main === module) {
    startServer();
}

module.exports = { startServer };
