const express = require('express');
const {
    listSources,
    createSource,
    toggleSource,
    manualSync,
    listPending,
    approveRecord,
    rejectRecord,
    listApproved,
    listApprovedByType
} = require('../controllers/discoveryController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validationMiddleware');
const { discovery: discoverySchemas } = require('../middleware/validationSchemas');
const validateObjectId = require('../middleware/validateObjectId');

const router = express.Router();

const adminOnly = [protect, authorize('admin')];

// ============================================================
// STUDENT-FACING ROUTES — JWT-protected, NOT admin-only
// ============================================================
router.get('/approved', protect, listApproved);
router.get('/approved/typed/:contentType', protect, listApprovedByType);
router.get('/approved/:contentType', protect, listApprovedByType);

// ============================================================
// ADMIN ROUTES — All require admin privileges
// ============================================================
router.get('/sources', adminOnly, listSources);
router.post(
    '/sources',
    adminOnly,
    validate(discoverySchemas.discoverySourceRegister),
    createSource
);
router.put(
    '/sources/:id',
    adminOnly,
    validateObjectId('id'),
    validate(discoverySchemas.discoverySourceToggle),
    toggleSource
);
router.get('/sources/:id/sync', adminOnly, validateObjectId('id'), manualSync);

router.get('/pending', adminOnly, listPending);
router.post('/pending/:id/approve', adminOnly, validateObjectId('id'), approveRecord);
router.post('/pending/:id/reject', adminOnly, validateObjectId('id'), rejectRecord);

module.exports = router;
