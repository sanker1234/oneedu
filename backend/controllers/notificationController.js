const notificationService = require('../services/notificationService');
const { sendError } = require('../utils/errorResponse');

const DEFAULT_NOTIFICATION_LIMIT = 20;
const MAX_NOTIFICATION_LIMIT = 100;

const parseIntegerQuery = (rawValue, { min, max }) => {
    if (typeof rawValue !== 'string' || !/^\d+$/.test(rawValue)) {
        return null;
    }

    const value = Number(rawValue);
    if (!Number.isSafeInteger(value) || value < min || (max !== undefined && value > max)) {
        return null;
    }

    return value;
};

// Get user's notifications
exports.getNotifications = async (req, res) => {
    try {
        const { limit: rawLimit, offset: rawOffset } = req.query;

        let limit = DEFAULT_NOTIFICATION_LIMIT;
        if (rawLimit !== undefined) {
            limit = parseIntegerQuery(rawLimit, { min: 1, max: MAX_NOTIFICATION_LIMIT });
            if (limit === null) {
                return res.status(400).json({
                    success: false,
                    message: `limit must be an integer between 1 and ${MAX_NOTIFICATION_LIMIT}`
                });
            }
        }

        let offset = 0;
        if (rawOffset !== undefined) {
            offset = parseIntegerQuery(rawOffset, { min: 0 });
            if (offset === null) {
                return res.status(400).json({
                    success: false,
                    message: 'offset must be a non-negative integer'
                });
            }
        }

        const notifications = await notificationService.getUserNotifications(
            req.user.id,
            limit,
            offset
        );

        res.status(200).json({
            success: true,
            data: notifications
        });
    } catch (err) {
        return sendError(res, err, { logContext: 'Error in getNotifications:' });
    }
};

// Get unread notification count
exports.getUnreadCount = async (req, res) => {
    try {
        const count = await notificationService.getUnreadCount(req.user.id);

        res.status(200).json({
            success: true,
            data: { unreadCount: count }
        });
    } catch (err) {
        return sendError(res, err, { logContext: 'Error in getUnreadCount:' });
    }
};

// Mark notification as read
exports.markAsRead = async (req, res) => {
    try {
        const { id } = req.params;
        const notification = await notificationService.markAsRead(id, req.user.id);

        if (!notification) {
            return res.status(404).json({ success: false, message: 'Notification not found' });
        }

        res.status(200).json({
            success: true,
            data: notification
        });
    } catch (err) {
        return sendError(res, err, { logContext: 'Error in markAsRead:' });
    }
};

// Mark all notifications as read
exports.markAllAsRead = async (req, res) => {
    try {
        await notificationService.markAllAsRead(req.user.id);

        res.status(200).json({
            success: true,
            message: 'All notifications marked as read'
        });
    } catch (err) {
        return sendError(res, err, { logContext: 'Error in markAllAsRead:' });
    }
};

// Delete notification
exports.deleteNotification = async (req, res) => {
    try {
        const { id } = req.params;
        const notification = await notificationService.deleteNotification(id, req.user.id);

        if (!notification) {
            return res.status(404).json({ success: false, message: 'Notification not found' });
        }

        res.status(200).json({
            success: true,
            message: 'Notification deleted successfully'
        });
    } catch (err) {
        return sendError(res, err, { logContext: 'Error in deleteNotification:' });
    }
};

// Test endpoint to create sample notifications (for development)
exports.createTestNotification = async (req, res) => {
    try {
        const { title, message, type, priority = 'medium' } = req.body;

        const notification = await notificationService.createNotification({
            user: req.user.id,
            title,
            message,
            type,
            priority
        });

        res.status(201).json({
            success: true,
            data: notification
        });
    } catch (err) {
        return sendError(res, err, { logContext: 'Error in createTestNotification:' });
    }
};