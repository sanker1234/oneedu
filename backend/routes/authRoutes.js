const express = require('express');
const { register, login, getMe, updateDetails, updatePassword } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { authLimiter, passwordChangeLimiter } = require('../middleware/rateLimiters');
const validate = require('../middleware/validationMiddleware');
const { auth: authSchemas } = require('../middleware/validationSchemas');

const router = express.Router();

// Register route validation
router.post('/register', authLimiter, validate(authSchemas.register), register);

// Login route validation
router.post('/login', authLimiter, validate(authSchemas.login), login);

router.get('/me', protect, getMe);
router.put('/updatedetails', protect, validate(authSchemas.updateDetails), updateDetails);
router.put('/updatepassword', protect, passwordChangeLimiter, validate(authSchemas.updatePassword), updatePassword);

module.exports = router;
