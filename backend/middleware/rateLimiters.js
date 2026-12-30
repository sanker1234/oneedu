const rateLimit = require('express-rate-limit');

// Rate limiter for auth routes (protect against brute force)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 20, // limit each IP to 20 requests per windowMs
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many requests from this IP, please try again later.'
    }
});

const createPurposeLimiter = ({ windowMs, max }) => rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many requests from this IP, please try again later.'
    }
});

// Sensitive authenticated write operations use separate purpose-based windows.
const passwordChangeLimiter = createPurposeLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10
});

const jobApplicationLimiter = createPurposeLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30
});

const studentProfileLimiter = createPurposeLimiter({
    windowMs: 15 * 60 * 1000,
    max: 60
});

const notificationWriteLimiter = createPurposeLimiter({
    windowMs: 15 * 60 * 1000,
    max: 60
});

module.exports = {
    authLimiter,
    passwordChangeLimiter,
    jobApplicationLimiter,
    studentProfileLimiter,
    notificationWriteLimiter
};
