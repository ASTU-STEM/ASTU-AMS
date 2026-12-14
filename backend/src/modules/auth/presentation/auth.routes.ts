import { Router } from 'express';
import { AuthController } from './auth.controller';
import { authenticateJWT } from '../../../core/middleware/auth.middleware';
import { requireRoles } from '../../../core/middleware/role.middleware';
import { createSecureUpload, validateUploadedFilesMagic } from '../../../core/middlewares/upload.middleware';
import { Role } from '@prisma/client';
import { asyncHandler } from '../../../core/utils/asyncHandler';

const router = Router();

const verificationUpload = createSecureUpload({
  subdir: 'VerificationDocument',
  categories: ['image', 'document'],
  maxFileSizeBytes: 5 * 1024 * 1024,
});

// Public Routes
router.post('/login', asyncHandler(AuthController.login));
router.post('/send-2fa-otp', asyncHandler(AuthController.send2FAOTP));
router.post('/verify-2fa-code', authenticateJWT, asyncHandler(AuthController.verify2FACode));
router.post('/activate-alumni', asyncHandler(AuthController.activateAlumni));
router.post('/refresh', asyncHandler(AuthController.refresh));

// Alumni Registration Flow
router.post('/register', asyncHandler(AuthController.registerAlumni));
router.post('/register/verify-email', asyncHandler(AuthController.verifyAlumniEmail));
router.post('/register/verify-national-id', asyncHandler(AuthController.verifyAlumniNationalId));

// Manual Verification (with strict validated file uploads)
router.post(
  '/register/verify-manual',
  verificationUpload.array('documents', 5),
  validateUploadedFilesMagic,
  asyncHandler(AuthController.submitManualVerification)
);

router.post(
  '/register/issue',
  verificationUpload.fields([{ name: 'identificationDocument', maxCount: 1 }]),
  validateUploadedFilesMagic,
  asyncHandler(AuthController.submitRegistrationIssue)
);

// Didit Verification Flow
router.post('/didit-session', asyncHandler(AuthController.startDiditSession));
router.get('/didit-status/:sessionId', asyncHandler(AuthController.getDiditStatus));
router.post('/didit-verify', asyncHandler(AuthController.verifyDiditSession));

// Employer Specific Flows
router.post('/employer/login', asyncHandler(AuthController.employerLogin));
router.post('/employer/register', asyncHandler(AuthController.registerEmployer));

// Forgot / Reset Password
router.post('/forgot-password', asyncHandler(AuthController.forgotPassword));
router.post('/reset-password', asyncHandler(AuthController.resetPassword));

// Protected Routes
router.post('/logout', authenticateJWT, asyncHandler(AuthController.logout));
router.put('/change-password', authenticateJWT, asyncHandler(AuthController.changePassword));
router.put('/toggle-2fa', authenticateJWT, asyncHandler(AuthController.toggle2FA));

// Admin Only Routes
router.post(
  '/admin/create-user',
  authenticateJWT,
  requireRoles([Role.ADMIN]),
  asyncHandler(AuthController.adminCreateUser)
);

export default router;
