const express = require('express');
const {
    getAllFeedback, getLoginLogs, getLoginLogsStats, getAllUsers, getUserStats, deleteLoginLog, deleteUserLoginLogs
} = require('../controllers/adminController');
const catalogue = require('../controllers/catalogAdminController');
const {
    listDiscoveredJobs,
    getDiscoveredJob,
    approveDiscoveredJob,
    rejectDiscoveredJob,
    reconsiderDiscoveredJob,
    reviewDiscoveredJob,
    publishDiscoveredJob
} = require('../controllers/discoveryAdminController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validationMiddleware');
const validateObjectId = require('../middleware/validateObjectId');
const { admin: adminSchemas, discovery: discoverySchemas } = require('../middleware/validationSchemas');

const router = express.Router();

// All routes here require admin privileges
router.use(protect);
router.use(authorize('admin'));

router.get('/streams', catalogue.getStreams);
router.post('/streams', validate(adminSchemas.stream), catalogue.createStream);
router.put('/streams/:id', validateObjectId('id'), validate(adminSchemas.stream), catalogue.updateStream);
router.delete('/streams/:id', validateObjectId('id'), catalogue.deactivateStream);

router.get('/substreams', catalogue.getSubDomains);
router.post('/substreams', validate(adminSchemas.subDomain), catalogue.createSubDomain);
router.put('/substreams/:id', validateObjectId('id'), validate(adminSchemas.subDomain), catalogue.updateSubDomain);
router.delete('/substreams/:id', validateObjectId('id'), catalogue.deactivateSubDomain);

router.get('/roles', catalogue.getRoles);
router.post('/roles', validate(adminSchemas.role), catalogue.createRole);
router.put('/roles/:id', validateObjectId('id'), validate(adminSchemas.role), catalogue.updateRole);
router.delete('/roles/:id', validateObjectId('id'), catalogue.deactivateRole);

router.get('/courses', catalogue.getCourses);
router.post('/courses', validate(adminSchemas.course), catalogue.createCourse);
router.put('/courses/:id', validateObjectId('id'), validate(adminSchemas.course), catalogue.updateCourse);
router.delete('/courses/:id', validateObjectId('id'), catalogue.deactivateCourse);

router.get('/certifications', catalogue.getCertifications);
router.post('/certifications', validate(adminSchemas.certification), catalogue.createCertification);
router.put('/certifications/:id', validateObjectId('id'), validate(adminSchemas.certification), catalogue.updateCertification);
router.delete('/certifications/:id', validateObjectId('id'), catalogue.deactivateCertification);

router.get('/jobs', catalogue.getJobs);
router.post('/jobs', validate(adminSchemas.job), catalogue.createJob);
router.put('/jobs/:id', validateObjectId('id'), validate(adminSchemas.job), catalogue.updateJob);
router.delete('/jobs/:id', validateObjectId('id'), catalogue.deactivateJob);
router.get('/catalog-audit-logs', catalogue.getAuditLogs);

// Admin discovery job review & explicit publishing bridge
router.get(
    '/discovery/jobs',
    validate(discoverySchemas.discoveryJobList),
    listDiscoveredJobs
);
router.get(
    '/discovery/jobs/:id',
    validateObjectId('id'),
    getDiscoveredJob
);
router.patch(
    '/discovery/jobs/:id/approve',
    validateObjectId('id'),
    approveDiscoveredJob
);
router.patch(
    '/discovery/jobs/:id/reject',
    validateObjectId('id'),
    rejectDiscoveredJob
);
router.patch(
    '/discovery/jobs/:id/reconsider',
    validateObjectId('id'),
    reconsiderDiscoveredJob
);
router.patch(
    '/discovery/jobs/:id/review',
    validateObjectId('id'),
    validate(discoverySchemas.discoveryJobReview),
    reviewDiscoveredJob
);
router.post(
    '/discovery/jobs/:id/publish',
    validateObjectId('id'),
    validate(discoverySchemas.discoveryJobPublish),
    publishDiscoveredJob
);

router.get('/feedback', getAllFeedback);

router.get('/login-logs', getLoginLogs);
router.get('/login-logs-stats', getLoginLogsStats);
router.delete('/login-logs/:id', validateObjectId('id'), deleteLoginLog);
router.delete('/login-logs-user/:userId', validateObjectId('userId'), deleteUserLoginLogs);

router.get('/users', getAllUsers);
router.get('/user-stats', getUserStats);

module.exports = router;
