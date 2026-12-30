const User = require('../models/User');
const LoginLog = require('../models/LoginLog');
const jwt = require('jsonwebtoken');
const userService = require('../services/userService');
const { safeLogError, sendError } = require('../utils/errorResponse');

const logAuthenticationEvent = async (entry) => {
    try {
        await LoginLog.create(entry);
    } catch (err) {
        safeLogError('Authentication event logging failed:', err);
    }
};

const getRequestMetadata = (req) => ({
    ipAddress: req.ip || req.socket?.remoteAddress || null,
    userAgent: typeof req.get === 'function' ? req.get('user-agent') : req.headers?.['user-agent'] || null
});

const safeLogEmail = (email) => (
    typeof email === 'string' && email.trim() ? email.trim().slice(0, 254) : 'Unknown'
);

const getStreamId = (stream) => {
    if (!stream) return null;
    const id = stream._id || stream;
    return id.toString();
};

// Register user
exports.register = async (req, res) => {
    try {
        const user = await userService.createUser({
            name: req.body.name,
            email: req.body.email,
            password: req.body.password
        });

        await logAuthenticationEvent({
            user: user._id,
            email: user.email,
            userName: user.name,
            status: 'registration',
            ...getRequestMetadata(req)
        });

        sendTokenResponse(user, 201, res);
    } catch (err) {
        sendError(res, err, {
            duplicateMessage: 'User already exists',
            logContext: 'Registration Error:'
        });
    }
};

// Login user
exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await userService.authenticateUser(email, password);

        await logAuthenticationEvent({
            user: user._id,
            email: user.email,
            userName: user.name,
            status: 'success',
            ...getRequestMetadata(req)
        });

        sendTokenResponse(user, 200, res);
    } catch (err) {
        const invalidCredentials = err.code === 'INVALID_CREDENTIALS';
        await logAuthenticationEvent({
            user: null,
            email: safeLogEmail(req.body.email),
            userName: 'Unknown',
            status: 'failed',
            failureReason: invalidCredentials ? 'Invalid credentials' : 'Authentication service failure',
            ...getRequestMetadata(req)
        });

        if (invalidCredentials) {
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }

        return sendError(res, err, {
            serverMessage: 'Unable to log in. Please try again.',
            logContext: 'Login failed due to an internal error:'
        });
    }
};

// Get current logged in user
exports.getMe = async (req, res) => {
    try {
        const user = await User.findById(req.user.id)
            .populate({
                path: 'courseProgress.course',
                select: 'title skill type provider duration link description role'
            });
        res.status(200).json({ success: true, data: user });
    } catch (err) {
        return sendError(res, err, { logContext: 'Error in getMe:' });
    }
};

// Update user details
exports.updateDetails = async (req, res) => {
    try {
        const fieldsToUpdate = {
            name: req.body.name,
            avatar: req.body.avatar
        };

        const user = await User.findByIdAndUpdate(req.user.id, fieldsToUpdate, {
            new: true,
            runValidators: true
        });

        res.status(200).json({
            success: true,
            data: user
        });
    } catch (err) {
        return sendError(res, err, { logContext: 'Error in updateDetails:' });
    }
};

// Update password
exports.updatePassword = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('+password');

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        // Check current password
        if (!(await user.matchPassword(req.body.currentPassword))) {
            return res.status(401).json({ success: false, message: 'Password is incorrect' });
        }

        user.password = req.body.newPassword;
        await user.save();

        sendTokenResponse(user, 200, res);
    } catch (err) {
        return sendError(res, err, { logContext: 'Error in updatePassword:' });
    }
};

// Helper function to get token from model, create cookie and send response
const sendTokenResponse = (user, statusCode, res) => {
    // Create token
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRE || '30d'
    });

    res.status(statusCode).json({
        success: true,
        token,
        user: {
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            avatar: user.avatar,
            stream: getStreamId(user.stream),
            skillProgress: user.skillProgress,
            courseProgress: user.courseProgress
        }
    });
};
