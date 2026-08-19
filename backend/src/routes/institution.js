const express = require('express');

const StudentService = require('../services/StudentService');
const AcademicRecordService = require('../services/AcademicRecordService');
const TemplateService = require('../services/TemplateService');
const CertificateService = require('../services/CertificateService');
const CertificateTypeService = require('../services/CertificateTypeService');
const RevocationService = require('../services/RevocationService');
const BulkIssuanceService = require('../services/BulkIssuanceService');
const BackgroundJobService = require('../services/BackgroundJobService');
const PreviewService = require('../services/PreviewService');
const StatsService = require('../services/StatsService');
const authenticate = require('../middleware/authenticate');
const { requireRole } = require('../middleware/rbac');
const { sendSuccess } = require('../utils/response');
const AppError = require('../utils/AppError');

const router = express.Router();

router.use(authenticate);

// SRS §77.8: institution identity is always the authenticated user's own institution —
// every handler below uses req.auth.institutionId, never a client-supplied value.

// Additive endpoint (not in SRS §87) backing real dashboard counts (students/
// certificates issued/active templates/verifications) instead of "no data source"
// placeholders.
router.get(
  '/stats',
  requireRole('INSTITUTION_ADMIN', 'ACADEMIC_MANAGER', 'PLACEMENT_OFFICER'),
  async (req, res, next) => {
    try {
      sendSuccess(res, await StatsService.getInstitutionStats(req.auth.institutionId));
    } catch (err) {
      next(err);
    }
  },
);

router.post('/students', requireRole('ACADEMIC_MANAGER'), async (req, res, next) => {
  try {
    const result = await StudentService.registerStudent(req.auth.institutionId, req.body, req.auth.userId, req);
    sendSuccess(res, result, 201);
  } catch (err) {
    next(err);
  }
});

router.get(
  '/students',
  requireRole('INSTITUTION_ADMIN', 'ACADEMIC_MANAGER', 'PLACEMENT_OFFICER'),
  async (req, res, next) => {
    try {
      sendSuccess(res, { items: await StudentService.listStudents(req.auth.institutionId) });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/students/:id',
  requireRole('INSTITUTION_ADMIN', 'ACADEMIC_MANAGER', 'PLACEMENT_OFFICER'),
  async (req, res, next) => {
    try {
      sendSuccess(res, await StudentService.getStudent(req.auth.institutionId, req.params.id));
    } catch (err) {
      next(err);
    }
  },
);

// Additive (not in SRS §87's frozen list) — see StudentService.resetStudentPassword.
router.post('/students/:id/reset-password', requireRole('ACADEMIC_MANAGER'), async (req, res, next) => {
  try {
    sendSuccess(res, await StudentService.resetStudentPassword(req.auth.institutionId, req.params.id, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — see StudentService.setStudentStatus.
router.post('/students/:id/status', requireRole('ACADEMIC_MANAGER'), async (req, res, next) => {
  try {
    sendSuccess(res, await StudentService.setStudentStatus(req.auth.institutionId, req.params.id, req.body?.status, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — see StudentService.removeStudent.
router.post('/students/:id/remove', requireRole('ACADEMIC_MANAGER'), async (req, res, next) => {
  try {
    sendSuccess(res, await StudentService.removeStudent(req.auth.institutionId, req.params.id, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — StudentService.updateStudentContactInfo/
// updateStudentName already existed with no route ever wired to either.
router.patch('/students/:id/contact', requireRole('ACADEMIC_MANAGER'), async (req, res, next) => {
  try {
    const { email, phone } = req.body || {};
    sendSuccess(
      res,
      await StudentService.updateStudentContactInfo(req.auth.institutionId, req.params.id, { email, phone }, req.auth.userId, req),
    );
  } catch (err) {
    next(err);
  }
});

router.patch('/students/:id/name', requireRole('ACADEMIC_MANAGER'), async (req, res, next) => {
  try {
    const { firstName, middleName, lastName } = req.body || {};
    sendSuccess(
      res,
      await StudentService.updateStudentName(
        req.auth.institutionId,
        req.params.id,
        { firstName, middleName, lastName },
        req.auth.userId,
        req,
      ),
    );
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — see AcademicRecordService.getAcademicRecord.
router.get(
  '/students/:id/academic-record',
  requireRole('INSTITUTION_ADMIN', 'ACADEMIC_MANAGER', 'PLACEMENT_OFFICER'),
  async (req, res, next) => {
    try {
      sendSuccess(res, await AcademicRecordService.getAcademicRecord(req.auth.institutionId, req.params.id));
    } catch (err) {
      next(err);
    }
  },
);

router.put('/students/:id/academic-record', requireRole('ACADEMIC_MANAGER'), async (req, res, next) => {
  try {
    const result = await AcademicRecordService.upsertAcademicRecord(
      req.auth.institutionId,
      req.params.id,
      req.body || {},
      req.auth.userId,
      req,
    );
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

router.put(
  '/students/:id/academic-record/semesters/:semester',
  requireRole('ACADEMIC_MANAGER'),
  async (req, res, next) => {
    try {
      const result = await AcademicRecordService.upsertSemesterRecord(
        req.auth.institutionId,
        req.params.id,
        req.params.semester,
        req.body || {},
        req.auth.userId,
        req,
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  },
);

// Additive (not in SRS §87's frozen list) — CertificateTypeService already existed fully
// built (create + list) but had no route anywhere. Same INSTITUTION_ADMIN scope as
// template/certificate management below.
router.post('/certificate-types', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const result = await CertificateTypeService.createCertificateType(req.auth.institutionId, req.body || {}, req.auth.userId, req);
    sendSuccess(res, result, 201);
  } catch (err) {
    next(err);
  }
});

router.get('/certificate-types', requireRole('INSTITUTION_ADMIN', 'ACADEMIC_MANAGER', 'PLACEMENT_OFFICER'), async (req, res, next) => {
  try {
    sendSuccess(res, { items: await CertificateTypeService.listCertificateTypes(req.auth.institutionId) });
  } catch (err) {
    next(err);
  }
});

router.post('/certificate-types/:id/status', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const result = await CertificateTypeService.setCertificateTypeStatus(
      req.auth.institutionId,
      req.params.id,
      req.body?.status,
      req.auth.userId,
      req,
    );
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

// SRS §87.5 exact paths. INSTITUTION_ADMIN only — Academic Manager/Placement Officer
// cannot issue or revoke, and template/certificate operations are treated the same way.

router.post('/templates', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const template = await TemplateService.createTemplate(req.auth.institutionId, req.body, req.auth.userId, req);
    sendSuccess(res, template, 201);
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — see TemplateService.listTemplates/
// getOwnedTemplateWithFields for why (no way to browse or resume a DRAFT before this).
router.get('/templates', requireRole('INSTITUTION_ADMIN', 'ACADEMIC_MANAGER', 'PLACEMENT_OFFICER'), async (req, res, next) => {
  try {
    sendSuccess(res, { items: await TemplateService.listTemplates(req.auth.institutionId) });
  } catch (err) {
    next(err);
  }
});

router.get('/templates/:id', requireRole('INSTITUTION_ADMIN', 'ACADEMIC_MANAGER', 'PLACEMENT_OFFICER'), async (req, res, next) => {
  try {
    sendSuccess(res, await TemplateService.getOwnedTemplateWithFields(req.auth.institutionId, req.params.id));
  } catch (err) {
    next(err);
  }
});

router.get('/templates/:id/background-url', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await TemplateService.getBackgroundUrl(req.auth.institutionId, req.params.id));
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — see TemplateService.deleteTemplate.
router.delete('/templates/:id', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await TemplateService.deleteTemplate(req.auth.institutionId, req.params.id, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — see TemplateService.setTemplateArchived.
router.post('/templates/:id/archive', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await TemplateService.setTemplateArchived(req.auth.institutionId, req.params.id, true, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

router.post('/templates/:id/reactivate', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await TemplateService.setTemplateArchived(req.auth.institutionId, req.params.id, false, req.auth.userId, req));
  } catch (err) {
    next(err);
  }
});

router.patch('/templates/:id', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const template = await TemplateService.patchTemplate(
      req.auth.institutionId,
      req.params.id,
      req.body || {},
      req.auth.userId,
      req,
    );
    sendSuccess(res, template);
  } catch (err) {
    next(err);
  }
});

// SRS §71.1 (Locked): PNG upload for a template's certificate background — added to
// resolve a contradiction where §87.5's frozen endpoint list never included it despite
// §71.1 mandating it. Raw binary body
// (Content-Type: image/png), not JSON — express.raw's own `limit` enforces the SRS's
// exact 2 MB cap at the body-parser level, before TemplateService.uploadBackground's own
// checks even run. Scoped to this one route only; the global express.json() limit
// (app.js) is untouched for every other endpoint since body-parsers are content-type-gated
// and simply skip a request whose Content-Type they don't own.
router.post(
  '/templates/:id/background',
  requireRole('INSTITUTION_ADMIN'),
  express.raw({ type: 'image/png', limit: '2mb' }),
  async (req, res, next) => {
    try {
      if (!Buffer.isBuffer(req.body)) {
        throw new AppError('VALIDATION_ERROR', 'Request body must be raw PNG bytes with Content-Type: image/png.', 400);
      }
      const template = await TemplateService.uploadBackground(
        req.auth.institutionId,
        req.params.id,
        req.body,
        req.auth.userId,
        req,
      );
      sendSuccess(res, template);
    } catch (err) {
      next(err);
    }
  },
);

// Additive (not in SRS §87's frozen list) — see TemplateService.replaceFields for why a
// DRAFT template's field layout needed a real update path.
router.put('/templates/:id/fields', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const template = await TemplateService.replaceFields(
      req.auth.institutionId,
      req.params.id,
      req.body?.fields,
      req.auth.userId,
      req,
    );
    sendSuccess(res, template);
  } catch (err) {
    next(err);
  }
});

router.post('/templates/:id/activate', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const template = await TemplateService.activateTemplate(req.auth.institutionId, req.params.id, req.auth.userId, req);
    sendSuccess(res, template);
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — a full A4 preview during template design,
// before any student/issuance exists. See PreviewService.previewTemplateSample.
router.post('/templates/:id/preview', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const result = await PreviewService.previewTemplateSample(req.auth.institutionId, req.params.id);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — see CertificateService.listCertificates.
router.get('/certificates', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const { studentId, q } = req.query || {};
    sendSuccess(res, { items: await CertificateService.listCertificates(req.auth.institutionId, { studentId, q }) });
  } catch (err) {
    next(err);
  }
});

// SRS §71.9/§78.6/§87.5 (FROZEN): mandatory preview before real issuance. Creates
// nothing (no certificate ID, no DB record, no storage upload, no blockchain write) —
// found missing from the implementation during a release audit; PDFService/WebPService
// already existed, so this was implementable, not an SRS gap.
router.post('/certificates/preview', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const result = await PreviewService.previewCertificate(req.auth.institutionId, req.body || {});
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

// SRS §87.11: optional Idempotency-Key header on issuance.
router.post('/certificates/issue', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const idempotencyKey = req.headers['idempotency-key'];
    const result = await CertificateService.issueCertificate(
      req.auth.institutionId,
      { ...req.body, idempotencyKey },
      req.auth.userId,
      req,
    );
    sendSuccess(res, result, result.idempotent ? 200 : 201);
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — see CertificateService.getIssuedCertificateView.
router.post('/certificates/:id/view-image', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    sendSuccess(res, await CertificateService.getIssuedCertificateView(req.auth.institutionId, req.params.id));
  } catch (err) {
    next(err);
  }
});

// Additive (not in SRS §87's frozen list) — see CertificateService.downloadIssuedCertificatePdf.
// Not a JSON response: sends the raw PDF bytes directly so the browser downloads a real
// file instead of the client having to base64-decode a JSON payload.
router.get('/certificates/:id/pdf', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const { buffer, certificateId } = await CertificateService.downloadIssuedCertificatePdf(req.auth.institutionId, req.params.id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${certificateId}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

// SRS §73.6: revocation is permanent — no un-revoke endpoint exists.
router.post('/certificates/:id/revoke', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const result = await RevocationService.revokeCertificate(
      req.auth.institutionId,
      req.params.id,
      req.body || {},
      req.auth.userId,
      req,
    );
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

// SRS §87.5/§72.7: bulk issuance preview + create + progress + retry-failed.
// INSTITUTION_ADMIN only, matching single-certificate issue/revoke.
router.post('/bulk-issuance/preview', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const result = await BulkIssuanceService.previewBulkIssuance(req.auth.institutionId, req.body || {});
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

// SRS §87.11: optional Idempotency-Key header, matching single-certificate issuance.
router.post('/bulk-issuance', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const idempotencyKey = req.headers['idempotency-key'];
    const result = await BulkIssuanceService.createBulkIssuance(
      req.auth.institutionId,
      { ...req.body, idempotencyKey },
      req.auth.userId,
      req,
    );
    sendSuccess(res, result, result.idempotent ? 200 : 201);
  } catch (err) {
    next(err);
  }
});

router.get(
  '/jobs/:id',
  requireRole('INSTITUTION_ADMIN', 'ACADEMIC_MANAGER'),
  async (req, res, next) => {
    try {
      sendSuccess(res, await BackgroundJobService.getInstitutionJob(req.auth.institutionId, req.params.id));
    } catch (err) {
      next(err);
    }
  },
);

router.post('/bulk-issuance/:id/retry-failed', requireRole('INSTITUTION_ADMIN'), async (req, res, next) => {
  try {
    const result = await BulkIssuanceService.retryFailedBulkIssuance(req.auth.institutionId, req.params.id);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
