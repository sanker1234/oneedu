const express = require('express');
const cors = require('cors');

const createApp = () => {
    const app = express();

    // Middleware
    app.use(cors());
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    // Routes
    app.use('/api/auth', require('./routes/authRoutes'));
    app.use('/api/admin', require('./routes/adminRoutes'));
    app.use('/api/user', require('./routes/userRoutes'));
    app.use('/api/notifications', require('./routes/notificationRoutes'));
    app.use('/api/discovery', require('./routes/discoveryRoutes'));

    // Basic health check
    app.get('/', (req, res) => {
        res.send('OneEdu API is running and connected.');
    });

    // 404 handler
    app.use((req, res) => {
        res.status(404).json({ success: false, message: 'Route not found' });
    });

    // Global error handler
    app.use(require('./middleware/errorHandler'));

    return app;
};

module.exports = { createApp };
