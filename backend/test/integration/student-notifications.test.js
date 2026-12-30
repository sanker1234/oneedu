const assert = require('node:assert/strict');
const { test } = require('node:test');
const mongoose = require('mongoose');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const { createAdmin, createUser } = require('./factories');

const Notification = require('../../models/Notification');
const notificationService = require('../../services/notificationService');

setupTestHooks();

const genericAuthError = { success: false, message: 'Not authorized to access this route' };

const createNotification = (user, overrides = {}) => {
    const { createdAt, ...fields } = overrides;
    const notification = new Notification({
        user: user._id,
        title: 'Test notification',
        message: 'Test message',
        type: 'career_tip',
        ...fields
    });

    if (createdAt) {
        notification.createdAt = createdAt;
        return notification.save({ timestamps: false });
    }

    return notification.save();
};

const listNotifications = user => api()
    .get('/api/notifications')
    .set(authHeader(user));

const unreadCount = user => api()
    .get('/api/notifications/unread-count')
    .set(authHeader(user));

const markRead = (user, id) => api()
    .put(`/api/notifications/${id}/read`)
    .set(authHeader(user));

const markAllRead = user => api()
    .put('/api/notifications/mark-all-read')
    .set(authHeader(user));

const deleteNotification = (user, id) => api()
    .delete(`/api/notifications/${id}`)
    .set(authHeader(user));

const createTestNotification = (user, body) => api()
    .post('/api/notifications/test')
    .set(authHeader(user))
    .send(body);

test('rejects notification requests without a valid token', async () => {
    const notificationId = new mongoose.Types.ObjectId().toString();
    const requests = [
        { method: 'get', path: '/api/notifications' },
        { method: 'get', path: '/api/notifications/unread-count' },
        { method: 'put', path: `/api/notifications/${notificationId}/read` },
        { method: 'put', path: '/api/notifications/mark-all-read' },
        { method: 'delete', path: `/api/notifications/${notificationId}` },
        { method: 'post', path: '/api/notifications/test', body: {} }
    ];

    for (const request of requests) {
        const missing = request.body === undefined
            ? await api()[request.method](request.path)
            : await api()[request.method](request.path).send(request.body);
        assert.equal(missing.status, 401);
        assert.deepEqual(missing.body, genericAuthError);

        const malformed = request.body === undefined
            ? await api()[request.method](request.path).set('Authorization', 'Bearer not-a-real-token')
            : await api()[request.method](request.path)
                .set('Authorization', 'Bearer not-a-real-token')
                .send(request.body);
        assert.equal(malformed.status, 401);
        assert.deepEqual(malformed.body, genericAuthError);
    }
});

test('creates a test notification for the current user', async () => {
    const user = await createUser();

    const response = await createTestNotification(user, {
        title: 'Interview soon',
        message: 'Prepare for your interview',
        type: 'interview_reminder',
        priority: 'high'
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.user, user._id.toString());
    assert.equal(response.body.data.title, 'Interview soon');
    assert.equal(response.body.data.message, 'Prepare for your interview');
    assert.equal(response.body.data.type, 'interview_reminder');
    assert.equal(response.body.data.priority, 'high');
    assert.equal(response.body.data.isRead, false);

    const stored = await Notification.findById(response.body.data._id);
    assert.ok(stored);
    assert.equal(stored.user.toString(), user._id.toString());
});

test('rejects test notifications without required fields or with an invalid type', async () => {
    const user = await createUser();

    const empty = await createTestNotification(user, {});
    assert.equal(empty.status, 400);
    assert.equal(empty.body.success, false);
    assert.ok(empty.body.errors.some(message => /Title is required/.test(message)));
    assert.ok(empty.body.errors.some(message => /Message is required/.test(message)));
    assert.ok(empty.body.errors.some(message => /Type is required/.test(message)));

    const invalidType = await createTestNotification(user, {
        title: 'Invalid type',
        message: 'Invalid type message',
        type: 'not_a_real_type'
    });
    assert.equal(invalidType.status, 400);
    assert.equal(invalidType.body.success, false);
    assert.ok(/type/.test(invalidType.body.message));

    const invalidPriority = await createTestNotification(user, {
        title: 'Invalid priority',
        message: 'Invalid priority message',
        type: 'career_tip',
        priority: 'extreme'
    });
    assert.equal(invalidPriority.status, 400);
    assert.equal(invalidPriority.body.success, false);
    assert.ok(/priority/.test(invalidPriority.body.message));

    assert.equal(await Notification.countDocuments(), 0);
});

test("lists only the current user's notifications newest first", async () => {
    const user = await createUser();
    const otherUser = await createUser();

    await createNotification(user, { title: 'First', createdAt: new Date('2024-01-01T00:00:00Z') });
    await createNotification(user, { title: 'Second', createdAt: new Date('2024-02-01T00:00:00Z') });
    await createNotification(user, { title: 'Third', createdAt: new Date('2024-03-01T00:00:00Z') });
    const other = await createNotification(otherUser, {
        title: 'Other',
        createdAt: new Date('2024-04-01T00:00:00Z')
    });

    const response = await listNotifications(user);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.deepEqual(response.body.data.map(item => item.title), ['Third', 'Second', 'First']);
    assert.equal(response.body.data.some(item => item._id === other._id.toString()), false);
});

test('paginates notifications with limit and offset', async () => {
    const user = await createUser();

    await createNotification(user, { title: 'First', createdAt: new Date('2024-01-01T00:00:00Z') });
    await createNotification(user, { title: 'Second', createdAt: new Date('2024-02-01T00:00:00Z') });
    await createNotification(user, { title: 'Third', createdAt: new Date('2024-03-01T00:00:00Z') });

    const firstPage = await api()
        .get('/api/notifications?limit=2')
        .set(authHeader(user));
    assert.equal(firstPage.status, 200);
    assert.deepEqual(firstPage.body.data.map(item => item.title), ['Third', 'Second']);

    const secondPage = await api()
        .get('/api/notifications?limit=2&offset=2')
        .set(authHeader(user));
    assert.equal(secondPage.status, 200);
    assert.deepEqual(secondPage.body.data.map(item => item.title), ['First']);
});

test('defaults notification limit to 20 and preserves the response shape', async () => {
    const user = await createUser();
    const notifications = Array.from({ length: 25 }, (_, index) => ({
        title: `Default ${index}`,
        createdAt: new Date(Date.UTC(2024, 0, 1, 0, index))
    }));

    for (const notification of notifications) {
        await createNotification(user, notification);
    }

    const response = await listNotifications(user);

    assert.equal(response.status, 200);
    assert.deepEqual(Object.keys(response.body).sort(), ['data', 'success']);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.length, 20);
    assert.equal(response.body.data[0].title, 'Default 24');
    assert.equal(response.body.data[19].title, 'Default 5');
});

test('caps notification limit at 100', async () => {
    const user = await createUser();
    const notifications = Array.from({ length: 105 }, (_, index) => ({
        title: `Maximum ${index}`,
        createdAt: new Date(Date.UTC(2024, 0, 1, 0, index))
    }));

    await Promise.all(notifications.map(notification => createNotification(user, notification)));

    const response = await api()
        .get('/api/notifications?limit=100')
        .set(authHeader(user));

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.length, 100);
    assert.equal(response.body.data[0].title, 'Maximum 104');
    assert.equal(response.body.data[99].title, 'Maximum 5');
});

test('rejects invalid notification limits with controlled 400 responses', async () => {
    const user = await createUser();
    const invalidLimits = [
        '0',
        '-1',
        'abc',
        '1.5',
        '20abc',
        '',
        '101',
        '1000',
        '999999999999999999999'
    ];

    for (const limit of invalidLimits) {
        const response = await api()
            .get(`/api/notifications?limit=${encodeURIComponent(limit)}`)
            .set(authHeader(user));

        assert.equal(response.status, 400, `expected 400 for limit=${limit}`);
        assert.equal(response.body.success, false);
        assert.equal(response.body.message, 'limit must be an integer between 1 and 100');
        assert.equal(response.body.data, undefined);
    }

    const repeated = await api()
        .get('/api/notifications?limit=1&limit=2')
        .set(authHeader(user));
    assert.equal(repeated.status, 400);
    assert.equal(repeated.body.success, false);
    assert.equal(repeated.body.message, 'limit must be an integer between 1 and 100');
});

test('rejects invalid notification offsets with controlled 400 responses', async () => {
    const user = await createUser();
    const invalidOffsets = [
        '-1',
        'abc',
        '1.5',
        '10abc',
        '',
        '999999999999999999999'
    ];

    for (const offset of invalidOffsets) {
        const response = await api()
            .get(`/api/notifications?offset=${encodeURIComponent(offset)}`)
            .set(authHeader(user));

        assert.equal(response.status, 400, `expected 400 for offset=${offset}`);
        assert.equal(response.body.success, false);
        assert.equal(response.body.message, 'offset must be a non-negative integer');
        assert.equal(response.body.data, undefined);
    }

    const repeated = await api()
        .get('/api/notifications?offset=0&offset=1')
        .set(authHeader(user));
    assert.equal(repeated.status, 400);
    assert.equal(repeated.body.success, false);
    assert.equal(repeated.body.message, 'offset must be a non-negative integer');
});

test('keeps a defensive default when the notification service receives limit zero', async () => {
    const user = await createUser();
    const notifications = Array.from({ length: 25 }, (_, index) => ({
        title: `Service ${index}`,
        createdAt: new Date(Date.UTC(2024, 0, 1, 0, index))
    }));

    for (const notification of notifications) {
        await createNotification(user, notification);
    }

    const result = await notificationService.getUserNotifications(user._id, 0, 0);
    assert.equal(result.length, 20);
    assert.equal(result[0].title, 'Service 24');

    const capped = await notificationService.getUserNotifications(user._id, 500, 0);
    assert.equal(capped.length, 25);
});

test('preserves ownership filtering when pagination is supplied', async () => {
    const user = await createUser();
    const otherUser = await createUser();

    await createNotification(user, { title: 'Own oldest', createdAt: new Date('2024-01-01T00:00:00Z') });
    await createNotification(otherUser, { title: 'Other newest', createdAt: new Date('2024-02-01T00:00:00Z') });
    await createNotification(user, { title: 'Own middle', createdAt: new Date('2024-03-01T00:00:00Z') });
    await createNotification(otherUser, { title: 'Other older', createdAt: new Date('2024-04-01T00:00:00Z') });
    await createNotification(user, { title: 'Own newest', createdAt: new Date('2024-05-01T00:00:00Z') });

    const response = await api()
        .get('/api/notifications?limit=2&offset=0')
        .set(authHeader(user));

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.deepEqual(response.body.data.map(item => item.title), ['Own newest', 'Own middle']);

    const nextPage = await api()
        .get('/api/notifications?limit=2&offset=2')
        .set(authHeader(user));

    assert.equal(nextPage.status, 200);
    assert.deepEqual(nextPage.body.data.map(item => item.title), ['Own oldest']);
});

test("counts only the current user's unread notifications", async () => {
    const user = await createUser();
    const otherUser = await createUser();

    await createNotification(user, { isRead: false });
    await createNotification(user, { isRead: false });
    await createNotification(user, { isRead: true });
    await createNotification(otherUser, { isRead: false });

    const response = await unreadCount(user);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data, { unreadCount: 2 });
});

test('marks a single notification as read', async () => {
    const user = await createUser();
    const notification = await createNotification(user, { isRead: false });
    const otherNotification = await createNotification(await createUser(), { isRead: false });

    const response = await markRead(user, notification._id.toString());

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.isRead, true);

    assert.equal((await Notification.findById(notification._id)).isRead, true);
    assert.equal((await Notification.findById(otherNotification._id)).isRead, false);
});

test("does not mark another user's notification as read", async () => {
    const user = await createUser();
    const otherUser = await createUser();
    const notification = await createNotification(otherUser, { isRead: false });

    const response = await markRead(user, notification._id.toString());

    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { success: false, message: 'Notification not found' });
    assert.equal((await Notification.findById(notification._id)).isRead, false);
});

test("marks all of the current user's notifications as read", async () => {
    const user = await createUser();
    const otherUser = await createUser();
    const first = await createNotification(user, { isRead: false });
    const second = await createNotification(user, { isRead: false });
    const other = await createNotification(otherUser, { isRead: false });

    const response = await markAllRead(user);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.message, 'All notifications marked as read');

    assert.equal((await Notification.findById(first._id)).isRead, true);
    assert.equal((await Notification.findById(second._id)).isRead, true);
    assert.equal((await Notification.findById(other._id)).isRead, false);
});

test("deletes only the current user's notification", async () => {
    const user = await createUser();
    const otherUser = await createUser();
    const notification = await createNotification(user);
    const otherNotification = await createNotification(otherUser);

    const response = await deleteNotification(user, notification._id.toString());
    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.message, 'Notification deleted successfully');
    assert.equal(await Notification.findById(notification._id), null);

    const forbidden = await deleteNotification(user, otherNotification._id.toString());
    assert.equal(forbidden.status, 404);
    assert.deepEqual(forbidden.body, { success: false, message: 'Notification not found' });
    assert.ok(await Notification.findById(otherNotification._id));
});

test('returns 404 for unknown notification ids and 400 for malformed ids', async () => {
    const user = await createUser();
    const unknownId = new mongoose.Types.ObjectId().toString();

    const unknownRead = await markRead(user, unknownId);
    assert.equal(unknownRead.status, 404);
    assert.deepEqual(unknownRead.body, { success: false, message: 'Notification not found' });

    const unknownDelete = await deleteNotification(user, unknownId);
    assert.equal(unknownDelete.status, 404);
    assert.deepEqual(unknownDelete.body, { success: false, message: 'Notification not found' });

    const malformedRead = await markRead(user, 'not-an-id');
    assert.equal(malformedRead.status, 400);
    assert.equal(malformedRead.body.success, false);

    const malformedDelete = await deleteNotification(user, 'not-an-id');
    assert.equal(malformedDelete.status, 400);
    assert.equal(malformedDelete.body.success, false);
});

test('permits an admin to use the notification routes (protect-only policy)', async () => {
    const admin = await createAdmin();

    const list = await listNotifications(admin);
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.data, []);

    const created = await createTestNotification(admin, {
        title: 'Admin notification',
        message: 'Admin message',
        type: 'career_tip'
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.user, admin._id.toString());
});

test('blocks the test notification endpoint outside the test environment', async () => {
    const user = await createUser();
    const originalNodeEnv = process.env.NODE_ENV;
    const payload = {
        title: 'Production attempt',
        message: 'Should not be created',
        type: 'career_tip'
    };

    try {
        process.env.NODE_ENV = 'production';

        const authenticated = await createTestNotification(user, payload);
        assert.equal(authenticated.status, 404);
        assert.deepEqual(authenticated.body, { success: false, message: 'Route not found' });

        const unauthenticated = await api()
            .post('/api/notifications/test')
            .send(payload);
        assert.equal(unauthenticated.status, 404);
        assert.deepEqual(unauthenticated.body, { success: false, message: 'Route not found' });

        assert.equal(await Notification.countDocuments(), 0);

        const list = await listNotifications(user);
        assert.equal(list.status, 200);
        assert.equal(list.body.success, true);
        assert.deepEqual(list.body.data, []);
    } finally {
        process.env.NODE_ENV = originalNodeEnv;
    }
});
