import { Router } from 'express';
import { SupportController } from './support.controller';
import { authenticateJWT } from '../../../core/middleware/auth.middleware';
import { requireRoles } from '../../../core/middleware/role.middleware';
import { createSecureUpload, validateUploadedFilesMagic } from '../../../core/middlewares/upload.middleware';
import { Role } from '@prisma/client';

const router = Router();

const supportUpload = createSecureUpload({
  subdir: 'Support',
  categories: ['image', 'document'],
  maxFileSizeBytes: 5 * 1024 * 1024,
});

// Public / User ticket creation with validated attachment types & magic bytes
router.post('/tickets', supportUpload.any(), validateUploadedFilesMagic, SupportController.submitTicket);

// Admin & Super Admin Ticket Management endpoints
router.get('/tickets', authenticateJWT, requireRoles([Role.ADMIN, Role.SUPER_ADMIN]), SupportController.getTickets);
router.get('/tickets/:id', authenticateJWT, requireRoles([Role.ADMIN, Role.SUPER_ADMIN]), SupportController.getTicketById);
router.put('/tickets/:id/status', authenticateJWT, requireRoles([Role.ADMIN, Role.SUPER_ADMIN]), SupportController.updateTicketStatus);
router.post('/tickets/:id/escalate', authenticateJWT, requireRoles([Role.ADMIN, Role.SUPER_ADMIN]), SupportController.escalateToIct);

export default router;
