import { Router } from 'express';
import {
  getContentController,
  getContentByIdOrSlugController,
  createContentController,
  updateContentController,
  deleteContentController,
  getHomepageConfigController,
  saveHomepageConfigController,
  getMediaAssetsController,
  uploadMediaController,
  deleteMediaAssetController,
  getPublicMetricsController,
} from './content.controller';
import {
  getMenuControlsController,
  saveMenuControlsController,
  resetMenuControlsController,
} from './menuControls.controller';
import { authenticateJWT, optionalAuthenticateJWT } from '../../../core/middleware/auth.middleware';
import { requireRoles } from '../../../core/middleware/role.middleware';
import { createSecureUpload, validateUploadedFilesMagic } from '../../../core/middlewares/upload.middleware';
import { Role } from '@prisma/client';

const router = Router();

const cmsRoles: (Role | string)[] = [
  Role.ADMIN,
  Role.SUPER_ADMIN,
  Role.ALUMNI_OFFICE,
  'CMS_MANAGER',
  Role.REGISTRAR,
];

const upload = createSecureUpload({
  subdir: 'cms',
  categories: ['image', 'document'],
  maxFileSizeBytes: 15 * 1024 * 1024,
});

// ─── Public Read Endpoints (Landing Page, Portal Menu Controls & Directory) ───
router.get('/menu-controls', optionalAuthenticateJWT, getMenuControlsController);
router.get('/public-metrics', optionalAuthenticateJWT, getPublicMetricsController);
router.get('/homepage/config', optionalAuthenticateJWT, getHomepageConfigController);
router.get('/media', optionalAuthenticateJWT, getMediaAssetsController);
router.get('/', optionalAuthenticateJWT, getContentController);
router.get('/:id', optionalAuthenticateJWT, getContentByIdOrSlugController);

// ─── Administrative CMS & Portal Control Endpoints (Authenticated Staff Only) ───
router.put('/menu-controls', authenticateJWT, requireRoles(cmsRoles), saveMenuControlsController);
router.post('/menu-controls/reset', authenticateJWT, requireRoles(cmsRoles), resetMenuControlsController);

router.put('/homepage/config', authenticateJWT, requireRoles(cmsRoles), saveHomepageConfigController);
router.post(
  '/media/upload',
  authenticateJWT,
  requireRoles(cmsRoles),
  upload.single('file'),
  validateUploadedFilesMagic,
  uploadMediaController
);
router.delete('/media/:id', authenticateJWT, requireRoles(cmsRoles), deleteMediaAssetController);

router.post('/', authenticateJWT, requireRoles(cmsRoles), createContentController);
router.put('/:id', authenticateJWT, requireRoles(cmsRoles), updateContentController);
router.delete('/:id', authenticateJWT, requireRoles(cmsRoles), deleteContentController);

export default router;
