// Centralized error handler middleware
// Should be placed after all routes in index.js

const { sendError } = require('../utils/errorResponse');

const errorHandler = (err, req, res, next) => {
    return sendError(res, err, { logContext: 'Unhandled request error:' });
};

module.exports = errorHandler;
