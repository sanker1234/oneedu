const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

const validateObjectId = (...params) => (req, res, next) => {
    const errors = [];

    for (const param of params) {
        const value = req.params?.[param];
        if (typeof value !== 'string' || !OBJECT_ID_PATTERN.test(value)) {
            errors.push(`${param} must be a valid id`);
        }
    }

    if (errors.length > 0) {
        return res.status(400).json({
            success: false,
            message: errors[0],
            errors
        });
    }

    return next();
};

module.exports = validateObjectId;
