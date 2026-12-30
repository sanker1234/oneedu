const { check, body, query } = require('express-validator');

// Shared helpers
const isMongoId = (field) => check(field).optional().isMongoId().withMessage(`${field} must be a valid id`);

module.exports = {
    auth: {
        register: [
            body('name').trim().notEmpty().withMessage('Name is required').isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters'),
            check('email').trim().isEmail().withMessage('A valid email is required'),
            body('role').not().exists().withMessage('Role cannot be assigned during registration'),
            check('password')
                .isLength({ min: 6, max: 72 })
                .withMessage('Password must be between 6 and 72 characters')
                .custom(value => Buffer.byteLength(value, 'utf8') <= 72)
                .withMessage('Password cannot exceed 72 bytes')
                .matches(/[A-Z]/)
                .withMessage('Password must contain at least one uppercase letter')
        ],
        login: [
            check('email').trim().isEmail().withMessage('A valid email is required'),
            check('password').notEmpty().withMessage('Password is required')
        ],
        updateDetails: [
            body('stream').optional({ values: 'null' }).isMongoId().withMessage('stream must be a valid id')
        ],
        updatePassword: [
            check('currentPassword').notEmpty().withMessage('Current password is required'),
            check('newPassword')
                .isLength({ min: 6, max: 72 })
                .withMessage('New password must be between 6 and 72 characters')
                .custom(value => Buffer.byteLength(value, 'utf8') <= 72)
                .withMessage('New password cannot exceed 72 bytes')
                .matches(/[A-Z]/)
                .withMessage('New password must contain at least one uppercase letter')
        ]
    },
    admin: {
        stream: [
            body('name').trim().notEmpty().isLength({ max: 100 }),
            body('description').trim().notEmpty().isLength({ max: 2000 }),
            body('isActive').optional().isBoolean()
        ],
        subDomain: [
            body('name').trim().notEmpty().isLength({ max: 100 }),
            body('description').optional().isString().isLength({ max: 4000 }),
            body('stream').isMongoId(),
            body('skills').optional().isArray(),
            body('recommendedCertifications').optional().isArray(),
            body('isActive').optional().isBoolean()
        ],
        role: [
            body('title').trim().notEmpty().isLength({ max: 120 }),
            body('description').optional().isString().isLength({ max: 4000 }),
            body('subDomain').isMongoId(),
            body('skills').optional().isArray(),
            body('requiredSkills').optional().isArray(),
            body('preferredSkills').optional().isArray(),
            body('careerInfo').optional().isObject(),
            body('isActive').optional().isBoolean()
        ],
        course: [
            body('title').trim().notEmpty().isLength({ max: 160 }),
            body('description').optional().isString().isLength({ max: 8000 }),
            body('skill').trim().notEmpty().isLength({ max: 100 }),
            body('skillsCovered').optional().isArray(),
            body('provider').trim().notEmpty().isLength({ max: 120 }),
            body('type').isIn(['Free', 'Paid']),
            body('amount').optional({ values: 'falsy' }).isFloat({ min: 0 }),
            body('currency').optional({ values: 'falsy' }).isLength({ min: 3, max: 3 }).isAlpha(),
            body('duration').optional().isString().isLength({ max: 120 }),
            body('level').optional().isIn(['Beginner', 'Intermediate', 'Advanced']),
            body('link').isURL({ protocols: ['http', 'https'], require_protocol: true }),
            body('stream').optional({ values: 'null' }).isMongoId(),
            body('subDomain').optional({ values: 'null' }).isMongoId(),
            body('role').optional({ values: 'null' }).isMongoId(),
            body('resourceLinks').optional().isArray(),
            body('certificateLinks').optional().isArray(),
            body('certifications').optional().isArray(),
            body('videoLinks').optional().isArray(),
            body('isActive').optional().isBoolean()
        ],
        certification: [
            body('name').trim().notEmpty().isLength({ max: 180 }),
            body('issuer').trim().notEmpty().isLength({ max: 180 }),
            body('subDomain').isMongoId(),
            body('examName').optional().isString().isLength({ max: 180 }),
            body('examCode').optional().isString().isLength({ max: 80 }),
            body('examUrl').optional({ values: 'falsy' }).isURL({ protocols: ['http', 'https'], require_protocol: true }),
            body('officialUrl').optional({ values: 'falsy' }).isURL({ protocols: ['http', 'https'], require_protocol: true }),
            body('amount').optional({ values: 'falsy' }).isFloat({ min: 0 }),
            body('currency').optional({ values: 'falsy' }).isLength({ min: 3, max: 3 }).isAlpha(),
            body('difficulty').optional().isIn(['Beginner', 'Intermediate', 'Advanced']),
            body('roles').optional().isArray(),
            body('verificationStatus').optional().isIn(['unverified', 'pending', 'verified', 'expired']),
            body('lastVerifiedAt').optional({ values: 'falsy' }).isISO8601(),
            body('isActive').optional().isBoolean()
        ],
        job: [
            body('title').trim().notEmpty().isLength({ max: 180 }),
            body('company').trim().notEmpty().isLength({ max: 180 }),
            body('role').isMongoId(),
            body('requirements').optional().isArray(),
            body('preferredSkills').optional().isArray(),
            body('salaryRange').optional().isString().isLength({ max: 120 }),
            body('currency').optional({ values: 'falsy' }).isLength({ min: 3, max: 3 }).isAlpha(),
            body('location').optional().isString().isLength({ max: 180 }),
            body('link').optional({ values: 'falsy' }).isURL({ protocols: ['http', 'https'], require_protocol: true }),
            body('applicationUrl').optional({ values: 'falsy' }).isURL({ protocols: ['http', 'https'], require_protocol: true }),
            body('description').optional().isString().isLength({ max: 8000 }),
            body('expiresAt').optional({ values: 'falsy' }).isISO8601(),
            body('source').optional().isString().isLength({ max: 120 }),
            body('externalId').optional().isString().isLength({ max: 200 }),
            body('lastVerifiedAt').optional({ values: 'falsy' }).isISO8601(),
            body('isActive').optional().isBoolean()
        ]
    },
    user: {
        skillProgress: [
            check('skill').trim().notEmpty().withMessage('Skill is required'),
            check('level')
                .trim()
                .notEmpty()
                .withMessage('Level is required')
                .bail()
                .isIn(['Beginner', 'Intermediate', 'Advanced'])
                .withMessage('Level must be one of Beginner, Intermediate, or Advanced')
        ],
        courseProgress: [
            check('courseId').trim().notEmpty().withMessage('Course ID is required').isMongoId().withMessage('Invalid course id'),
            check('completionPercentage')
                .notEmpty()
                .withMessage('Completion percentage is required')
                .isFloat({ min: 0, max: 100 })
                .withMessage('Completion percentage must be between 0 and 100'),
            check('isCompleted')
                .notEmpty()
                .withMessage('isCompleted is required')
                .isBoolean()
                .withMessage('isCompleted must be true or false')
        ],
        feedback: [
            check('comment').trim().notEmpty().withMessage('Comment is required'),
            check('rating')
                .notEmpty()
                .withMessage('Rating is required')
                .isInt({ min: 1, max: 5 })
                .withMessage('Rating must be between 1 and 5')
        ],
        applyJob: [
            check('jobId').trim().notEmpty().withMessage('Job ID is required').isMongoId().withMessage('Invalid job id'),
            check('notes').optional().isString().withMessage('Notes must be a string'),
            check('resume')
                .optional()
                .custom(value => typeof value === 'string')
                .withMessage('Resume must be a valid URL')
                .bail()
                .isURL({ protocols: ['http', 'https'], require_protocol: true })
                .withMessage('Resume must be a valid URL'),
            check('coverLetter').optional().isString().withMessage('Cover letter must be a string')
        ],
        updateApplication: [
            check('status')
                .optional()
                .isIn(['withdrawn'])
                .withMessage('Status must be "withdrawn"'),
            check('notes').optional().isString().withMessage('Notes must be a string')
        ],
        saveResume: [
            body().isObject().withMessage('Resume must be an object'),
            body('personalInfo').optional().isObject().withMessage('Personal information must be an object'),
            body('experience').optional().isArray().withMessage('Experience must be an array'),
            body('education').optional().isArray().withMessage('Education must be an array'),
            body('skills').optional().isArray().withMessage('Skills must be an array'),
            body('certifications').optional().isArray().withMessage('Certifications must be an array'),
            body('projects').optional().isArray().withMessage('Projects must be an array'),
            body('languages').optional().isArray().withMessage('Languages must be an array')
        ]
    },
    notifications: {
        createTest: [
            check('title').trim().notEmpty().withMessage('Title is required'),
            check('message').trim().notEmpty().withMessage('Message is required'),
            check('type').trim().notEmpty().withMessage('Type is required')
        ]
    },

    discovery: {
        // Discovery source registration schemas (for admin source management)
        discoverySourceRegister: [
            body('sourceName')
                .trim()
                .notEmpty()
                .withMessage('Source name is required')
                .isLength({ max: 120 })
                .withMessage('Source name must not exceed 120 characters'),
            body('category')
                .trim()
                .notEmpty()
                .withMessage('Category is required')
                .isIn(['course', 'video', 'certification', 'job', 'learning_path', 'playlist'])
                .withMessage('Category must be one of: course, video, certification, job, learning_path, playlist'),
            body('sourceType')
                .trim()
                .notEmpty()
                .withMessage('Source type is required')
                .isIn(['api', 'rss', 'job_board', 'manual', 'youtube-data'])
                .withMessage('Source type must be one of: api, rss, job_board, manual, youtube-data'),
            body('refreshInterval')
                .optional()
                .isInt({ min: 1 })
                .withMessage('Refresh interval must be at least 1 minute'),
            body('limitPerSync')
                .optional()
                .isInt({ min: 1, max: 500 })
                .withMessage('Limit per sync must be between 1 and 500'),
            body('apiConfig')
                .optional()
                .isObject()
                .withMessage('apiConfig must be an object')
        ],

        // Discovery source toggle schema
        discoverySourceToggle: [
            body('isEnabled')
                .notEmpty()
                .withMessage('isEnabled is required')
                .isBoolean()
                .withMessage('isEnabled must be a boolean')
        ],

        // Discovery record approve/reject schema
        discoveryRecordApproveReject: [
            body('approvalStatus')
                .optional()
                .isIn(['pending', 'approved', 'rejected'])
                .withMessage('approvalStatus must be one of: pending, approved, rejected')
        ],

        // Admin discovered-job review listing filters
        discoveryJobList: [
            query('approvalStatus')
                .optional()
                .isIn(['pending', 'approved', 'rejected'])
                .withMessage('approvalStatus must be one of: pending, approved, rejected'),
            query('source')
                .optional()
                .isMongoId()
                .withMessage('source must be a valid id'),
            query('provider')
                .optional()
                .isString()
                .trim()
                .isLength({ max: 120 })
                .withMessage('provider must not exceed 120 characters'),
            query('q')
                .optional()
                .isString()
                .trim()
                .isLength({ max: 200 })
                .withMessage('q must not exceed 200 characters'),
            query('page')
                .optional()
                .isInt({ min: 1 })
                .withMessage('page must be a positive integer'),
            query('limit')
                .optional()
                .isInt({ min: 1, max: 100 })
                .withMessage('limit must be between 1 and 100')
        ],

        discoveryJobReview: [
            body()
                .isObject()
                .withMessage('Review payload must be an object')
        ],

        discoveryJobPublish: [
            body('role')
                .exists({ checkFalsy: true })
                .withMessage('Role is required')
                .bail()
                .isMongoId()
                .withMessage('role must be a valid id')
        ]
    }
};
