const express = require('express');

const StudentPortalService = require('../services/StudentPortalService');
const ConsentService = require('../services/ConsentService');
const JobService = require('../services/JobService');
const authenticate = require('../middleware/authenticate');
const { requireRole } = require('../middleware/rbac');
const { sendSuccess } = require('../utils/response');

const router = express.Router();

router.use(authenticate);
router.use(requireRole('STUDENT'));

// SRS §87.6 exact paths. req.auth.studentId is always the authenticated student's own
// identity (never a client-supplied value — SRS §77.8).
router.get('/certificates', async (req, res, next) => {
  try {
    sendSuccess(res, { items: await StudentPortalService.listMyCertificates(req.auth.studentId) });
  } catch (err) {
    next(err);
  }
});

router.get('/certificates/:id', async (req, res, next) => {
  try {
    sendSuccess(res, await StudentPortalService.getMyCertificate(req.auth.studentId, req.params.id));
  } catch (err) {
    next(err);
  }
});

router.post('/certificates/:id/view-image', async (req, res, next) => {
  try {
    sendSuccess(res, await StudentPortalService.getViewImage(req.auth.studentId, req.params.id));
  } catch (err) {
    next(err);
  }
});

router.get('/credential-requests', async (req, res, next) => {
  try {
    sendSuccess(res, { items: await ConsentService.listStudentCredentialRequests(req.auth.studentId) });
  } catch (err) {
    next(err);
  }
});

router.post('/credential-requests/:id/approve', async (req, res, next) => {
  try {
    const { approvedClaims, approvedProofs, proveOnlyClaims, skillsText } = req.body || {};
    sendSuccess(
      res,
      await ConsentService.approveCredentialRequest(
        req.auth.studentId,
        req.params.id,
        { approvedClaims, approvedProofs, proveOnlyClaims, skillsText },
        req,
      ),
    );
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — read-only "My Profile" tab.
router.get('/profile', async (req, res, next) => {
  try {
    sendSuccess(res, await StudentPortalService.getMyProfile(req.auth.studentId));
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — see JobService.listPublishedJobsForStudent.
router.get('/jobs', async (req, res, next) => {
  try {
    sendSuccess(res, { items: await JobService.listPublishedJobsForStudent(req.auth.studentId) });
  } catch (err) {
    next(err);
  }
});

router.post('/credential-requests/:id/reject', async (req, res, next) => {
  try {
    const { reason } = req.body || {};
    sendSuccess(res, await ConsentService.rejectCredentialRequest(req.auth.studentId, req.params.id, { reason }, req));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
