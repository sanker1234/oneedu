const DEFAULT_MESSAGES = {
    cast: 'Invalid request data',
    duplicate: 'A resource with these details already exists',
    validation: 'Invalid request data',
    malformedBody: 'Invalid request body',
    server: 'Internal server error'
};

// Logging must never prevent a controlled error response from being sent.
const safeLogError = (context, error) => {
    try {
        console.error(context, error);
    } catch {
        // Ignore logging failures.
    }
};

const isDuplicateKeyError = error => Boolean(error) && (
    error.code === 11000 ||
    error.code === '11000' ||
    error.keyCode === 11000 ||
    error.keyCode === '11000'
);

const isCastError = error => Boolean(error) && error.name === 'CastError';

const isValidationError = error => Boolean(error) && error.name === 'ValidationError';

const isMalformedJsonError = error => Boolean(error) && (
    error.type === 'entity.parse.failed' ||
    (error instanceof SyntaxError && Number(error.status || error.statusCode) === 400)
);

// Preserve useful Mongoose validation messages while replacing nested
// CastError details (which include model names, paths, and values).
const getValidationMessage = error => {
    const innerErrors = error && error.errors && typeof error.errors === 'object'
        ? Object.values(error.errors)
        : [];
    const messages = [];

    for (const innerError of innerErrors) {
        if (!innerError) continue;
        if (
            innerError.name === 'CastError' ||
            innerError.kind === 'ObjectId' ||
            innerError.kind === 'cast'
        ) {
            messages.push(DEFAULT_MESSAGES.cast);
            continue;
        }
        if (typeof innerError.message === 'string' && innerError.message.trim()) {
            messages.push(innerError.message.trim());
            continue;
        }
        messages.push(DEFAULT_MESSAGES.validation);
    }

    if (messages.length === 0) return DEFAULT_MESSAGES.validation;
    return [...new Set(messages)].join('; ');
};

const getExplicitClientStatus = error => {
    if (!error) return null;
    const rawStatus = error.status ?? error.statusCode;
    const status = Number(rawStatus);
    if (!Number.isInteger(status) || status < 400 || status >= 500) return null;
    return status;
};

// Classify any error into a controlled HTTP status and safe client message.
const buildErrorResponse = (error, options = {}) => {
    if (isDuplicateKeyError(error)) {
        return {
            statusCode: 409,
            message: options.duplicateMessage || DEFAULT_MESSAGES.duplicate
        };
    }

    if (isCastError(error)) {
        return { statusCode: 400, message: DEFAULT_MESSAGES.cast };
    }

    if (isValidationError(error)) {
        return { statusCode: 400, message: getValidationMessage(error) };
    }

    if (isMalformedJsonError(error)) {
        return { statusCode: 400, message: DEFAULT_MESSAGES.malformedBody };
    }

    const explicitStatus = getExplicitClientStatus(error);
    if (explicitStatus) {
        const message = typeof error.message === 'string' && error.message.trim()
            ? error.message.trim()
            : 'Request could not be completed';
        return { statusCode: explicitStatus, message };
    }

    return {
        statusCode: 500,
        message: options.serverMessage || DEFAULT_MESSAGES.server
    };
};

// Send a controlled error response and safely log unexpected failures.
const sendError = (res, error, options = {}) => {
    const { statusCode, message } = buildErrorResponse(error, options);

    if (statusCode >= 500) {
        safeLogError(options.logContext || 'Unexpected request error:', error);
    }

    return res.status(statusCode).json({ success: false, message });
};

module.exports = {
    DEFAULT_MESSAGES,
    buildErrorResponse,
    safeLogError,
    sendError
};
