const express = require('express');
const {
    getNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    createTestNotification
} = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');
const { notificationWriteLimiter } = require('../middleware/rateLimiters');
const validate = require('../middleware/validationMiddleware');
const validateObjectId = require('../middleware/validateObjectId');
const { notifications: notificationSchemas } = require('../middleware/validationSchemas');

const router = express.Router();

const requireTestEnvironment = (req, res, next) => {
    if (process.env.NODE_ENV !== 'test') {
        return res.status(404).json({ success: false, message: 'Route not found' });
    }
    return next();
};

// Test endpoint is only available in the explicit test environment.
router.post(
    '/test',
    requireTestEnvironment,
    protect,
    validate(notificationSchemas.createTest),
    createTestNotification
);

// All remaining notification routes require authentication
router.use(protect);

router.get('/', getNotifications);
router.get('/unread-count', getUnreadCount);
router.put('/:id/read', notificationWriteLimiter, validateObjectId('id'), markAsRead);
router.put('/mark-all-read', notificationWriteLimiter, markAllAsRead);
router.delete('/:id', notificationWriteLimiter, validateObjectId('id'), deleteNotification);

module.exports = router;