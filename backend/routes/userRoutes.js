const express = require('express');
const {
    getStreams,
    updateProfile,
    getCareerPath,
    getRoles,
    getRoleDetails,
    updateSkillProgress,
    submitFeedback,
    trackCourseProgress,
    getCoursesBySubStream,
    search,
    applyForJob,
    getMyApplications,
    updateApplication,
    getResume,
    saveResume,
    getJobMatchScore,
    getJobRecommendations,
    getCareerAnalytics
} = require('../controllers/userController');
const { protect } = require('../middleware/authMiddleware');
const {
    jobApplicationLimiter,
    studentProfileLimiter
} = require('../middleware/rateLimiters');
const validate = require('../middleware/validationMiddleware');
const validateObjectId = require('../middleware/validateObjectId');
const { auth: authSchemas, user: userSchemas } = require('../middleware/validationSchemas');

const router = express.Router();

// Public routes
router.get('/streams', getStreams);

// Protected routes
router.use(protect);
router.get('/search', search);
router.put('/profile', studentProfileLimiter, validate(authSchemas.updateDetails), updateProfile);
router.get('/career-path/:streamId', validateObjectId('streamId'), getCareerPath);
router.get('/roles/:substreamId', validateObjectId('substreamId'), getRoles);
router.get('/role-details/:roleId', validateObjectId('roleId'), getRoleDetails);
router.post('/skill-progress', studentProfileLimiter, validate(userSchemas.skillProgress), updateSkillProgress);
router.post('/course-progress', studentProfileLimiter, validate(userSchemas.courseProgress), trackCourseProgress);
router.post('/feedback', validate(userSchemas.feedback), submitFeedback);
router.get('/streams/:streamSlug/substreams/:subStreamSlug/courses', getCoursesBySubStream);
router.get('/jobs/match/:jobId', validateObjectId('jobId'), getJobMatchScore);
router.get('/jobs/recommendations', getJobRecommendations);
router.get('/analytics', getCareerAnalytics);
router.post('/jobs/apply', jobApplicationLimiter, validate(userSchemas.applyJob), applyForJob);
router.get('/jobs/applications', getMyApplications);
router.put('/jobs/applications/:id', validateObjectId('id'), validate(userSchemas.updateApplication), updateApplication);
router.get('/resume', getResume);
router.post('/resume', validate(userSchemas.saveResume), saveResume);

module.exports = router;
