const express = require('express');
const {
    getAllFeedback, getLoginLogs, getLoginLogsStats, getAllUsers, getUserStats, deleteLoginLog, deleteUserLoginLogs
} = require('../controllers/adminController');
const catalogue = require('../controllers/catalogAdminController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validationMiddleware');
const { admin: adminSchemas } = require('../middleware/validationSchemas');

const router = express.Router();

// All routes here require admin privileges
router.use(protect);
router.use(authorize('admin'));

router.get('/streams', catalogue.getStreams);
router.post('/streams', validate(adminSchemas.stream), catalogue.createStream);
router.put('/streams/:id', validate(adminSchemas.stream), catalogue.updateStream);
router.delete('/streams/:id', catalogue.deactivateStream);

router.get('/substreams', catalogue.getSubDomains);
router.post('/substreams', validate(adminSchemas.subDomain), catalogue.createSubDomain);
router.put('/substreams/:id', validate(adminSchemas.subDomain), catalogue.updateSubDomain);
router.delete('/substreams/:id', catalogue.deactivateSubDomain);

router.get('/roles', catalogue.getRoles);
router.post('/roles', validate(adminSchemas.role), catalogue.createRole);
router.put('/roles/:id', validate(adminSchemas.role), catalogue.updateRole);
router.delete('/roles/:id', catalogue.deactivateRole);

router.get('/courses', catalogue.getCourses);
router.post('/courses', validate(adminSchemas.course), catalogue.createCourse);
router.put('/courses/:id', validate(adminSchemas.course), catalogue.updateCourse);
router.delete('/courses/:id', catalogue.deactivateCourse);

router.get('/certifications', catalogue.getCertifications);
router.post('/certifications', validate(adminSchemas.certification), catalogue.createCertification);
router.put('/certifications/:id', validate(adminSchemas.certification), catalogue.updateCertification);
router.delete('/certifications/:id', catalogue.deactivateCertification);

router.get('/jobs', catalogue.getJobs);
router.post('/jobs', validate(adminSchemas.job), catalogue.createJob);
router.put('/jobs/:id', validate(adminSchemas.job), catalogue.updateJob);
router.delete('/jobs/:id', catalogue.deactivateJob);
router.get('/catalog-audit-logs', catalogue.getAuditLogs);

router.get('/feedback', getAllFeedback);

router.get('/login-logs', getLoginLogs);
router.get('/login-logs-stats', getLoginLogsStats);
router.delete('/login-logs/:id', deleteLoginLog);
router.delete('/login-logs-user/:userId', deleteUserLoginLogs);

router.get('/users', getAllUsers);
router.get('/user-stats', getUserStats);

module.exports = router;
