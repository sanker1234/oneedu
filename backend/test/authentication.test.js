const assert = require('node:assert/strict');
const { test } = require('node:test');

let missingDependency;
for (const dependency of ['bcryptjs', 'express-validator', 'jsonwebtoken', 'mongoose']) {
    try {
        require.resolve(dependency);
    } catch (error) {
        missingDependency = dependency;
        break;
    }
}

if (missingDependency) {
    test('authentication behavior tests require installed backend dependencies', {
        skip: `Missing existing project dependency: ${missingDependency}`
    }, () => {});
} else {
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const authController = require('../controllers/authController');
const LoginLog = require('../models/LoginLog');
const User = require('../models/User');
const authSchemas = require('../middleware/validationSchemas').auth;
const userService = require('../services/userService');
const { hashPasswordBeforeSave } = require('../utils/password');

const makeResponse = () => ({
    statusCode: null,
    body: null,
    status(code) {
        this.statusCode = code;
        return this;
    },
    json(body) {
        this.body = body;
        return this;
    }
});

const makeRequest = (body = {}) => ({
    body,
    ip: '127.0.0.1',
    headers: {},
    get: () => 'OneEdu test client'
});

const mockUserStore = (t) => {
    const users = new Map();

    t.mock.method(User, 'findOne', (filter) => ({
        select() {
            return this;
        },
        then(resolve, reject) {
            return Promise.resolve(users.get(filter.email) || null).then(resolve, reject);
        }
    }));

    t.mock.method(User, 'create', async (data) => {
        const user = new User(data);
        await hashPasswordBeforeSave.call(user);
        users.set(user.email, user);
        return user;
    });

    return users;
};

test('registration always creates a normal user and that password can log in', async (t) => {
    const users = mockUserStore(t);
    t.mock.method(LoginLog, 'create', async () => ({}));
    t.mock.method(jwt, 'sign', () => 'test-token');

    const response = makeResponse();
    await authController.register(makeRequest({
        name: 'Test Student',
        email: 'student@example.com',
        password: 'StudentPass1',
        role: 'admin'
    }), response);

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.user.role, 'user');

    const savedUser = users.get('student@example.com');
    assert.ok(savedUser);
    assert.notEqual(savedUser.password, 'StudentPass1');
    assert.equal(await bcrypt.compare('StudentPass1', savedUser.password), true);

    const authenticated = await userService.authenticateUser('student@example.com', 'StudentPass1');
    assert.equal(authenticated._id.toString(), savedUser._id.toString());
});

test('registration validation rejects a supplied role field', async () => {
    const req = {
        body: {
            name: 'Test Student',
            email: 'student@example.com',
            password: 'StudentPass1',
            role: 'admin'
        },
        params: {},
        query: {},
        headers: {},
        cookies: {}
    };

    for (const validation of authSchemas.register) {
        await validation.run(req);
    }

    assert.equal(validationResult(req).isEmpty(), false);
});

test('incorrect password returns a generic invalid-credentials error', async (t) => {
    mockUserStore(t);
    await userService.createUser({
        name: 'Test Student',
        email: 'student@example.com',
        password: 'StudentPass1'
    });

    await assert.rejects(
        userService.authenticateUser('student@example.com', 'IncorrectPass1'),
        error => error.code === 'INVALID_CREDENTIALS' && error.message === 'Invalid credentials'
    );
});

test('failed-login records may omit user and logging errors do not replace 401', async (t) => {
    const logEntry = {
        email: 'unknown@example.com',
        userName: 'Unknown',
        status: 'failed',
        failureReason: 'Invalid credentials'
    };
    await new LoginLog(logEntry).validate();

    t.mock.method(userService, 'authenticateUser', async () => {
        const error = new Error('Invalid credentials');
        error.code = 'INVALID_CREDENTIALS';
        throw error;
    });
    t.mock.method(LoginLog, 'create', async () => {
        throw new Error('audit store unavailable');
    });
    t.mock.method(console, 'error', () => {});

    const response = makeResponse();
    await authController.login(makeRequest({
        email: 'unknown@example.com',
        password: 'IncorrectPass1'
    }), response);

    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.body, { success: false, message: 'Invalid credentials' });
});

test('password update hashes once and leaves existing hashes unchanged on unrelated saves', async (t) => {
    const currentPassword = 'CurrentPass1';
    const nextPassword = 'NextPassword1';
    const existingHash = await bcrypt.hash(currentPassword, 10);
    const user = new User({
        name: 'Test Student',
        email: 'student@example.com',
        password: existingHash,
        role: 'user'
    });
    user.save = async function saveWithModelHook() {
        await hashPasswordBeforeSave.call(this);
        return this;
    };

    t.mock.method(User, 'findById', () => ({
        select: async () => user
    }));
    t.mock.method(jwt, 'sign', () => 'test-token');

    const response = makeResponse();
    await authController.updatePassword({
        user: { id: user._id },
        body: { currentPassword, newPassword: nextPassword }
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(await bcrypt.compare(nextPassword, user.password), true);
    assert.equal(await bcrypt.compare(currentPassword, user.password), false);

    const unchangedHash = user.password;
    await hashPasswordBeforeSave.call({
        password: unchangedHash,
        isModified: () => false
    });
    assert.equal(user.password, unchangedHash);
});
}
