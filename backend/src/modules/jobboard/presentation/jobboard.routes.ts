import { Router } from 'express';
import { JobBoardController } from './jobboard.controller';
import { authenticateJWT, optionalAuthenticateJWT } from '../../../core/middleware/auth.middleware';
import { requireRoles } from '../../../core/middleware/role.middleware';
import { createSecureUpload, validateUploadedFilesMagic } from '../../../core/middlewares/upload.middleware';
import { Role } from '@prisma/client';
import { asyncHandler } from '../../../core/utils/asyncHandler';

const resumeUpload = createSecureUpload({
  subdir: 'resumes',
  categories: ['document', 'image'],
  maxFileSizeBytes: 5 * 1024 * 1024,
});
const router = Router();

// ─── PUBLIC ROUTES (Published/Active Jobs Only) ─────────────────────────────
router.get('/', asyncHandler(JobBoardController.listJobs));
router.get('/detail/:id', optionalAuthenticateJWT, asyncHandler(JobBoardController.getJobDetail));

// ─── AUTHENTICATED ROUTES ───────────────────────────────────────────────────
router.use(authenticateJWT);

router.get('/my-applications',
  requireRoles([Role.ALUMNI]),
  asyncHandler(JobBoardController.getMyApplications)
);

router.get('/saved',
  requireRoles([Role.ALUMNI]),
  asyncHandler(JobBoardController.getSavedJobs)
);

router.get('/recommended',
  requireRoles([Role.ALUMNI]),
  asyncHandler(JobBoardController.getRecommendedJobs)
);

router.post('/:id/apply',
  requireRoles([Role.ALUMNI]),
  resumeUpload.single('resume'),
  validateUploadedFilesMagic,
  asyncHandler(JobBoardController.applyToJob)
);

router.delete('/:id/application',
  requireRoles([Role.ALUMNI]),
  asyncHandler(JobBoardController.withdrawApplication)
);

router.post('/:id/save',
  requireRoles([Role.ALUMNI]),
  asyncHandler(JobBoardController.saveJob)
);

router.delete('/:id/save',
  requireRoles([Role.ALUMNI]),
  asyncHandler(JobBoardController.unsaveJob)
);

export default router;
