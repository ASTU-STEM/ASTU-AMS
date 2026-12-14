import { Router } from 'express';
import { ToolsController } from './tools.controller';
import { authenticateJWT } from '../../../core/middleware/auth.middleware';
import { requireRoles } from '../../../core/middleware/role.middleware';
import { Role } from '@prisma/client';
import { asyncHandler } from '../../../core/utils/asyncHandler';

const router = Router();

router.use(authenticateJWT);

router.get('/categories', asyncHandler(ToolsController.getCategories));
router.get('/summary', asyncHandler(ToolsController.getSummary));
router.post(
  '/execute-ai',
  requireRoles([Role.ALUMNI, Role.EMPLOYER, Role.ADMIN, Role.REGISTRAR, Role.DEPARTMENT_HEAD, Role.ALUMNI_OFFICE]),
  asyncHandler(ToolsController.executeAI)
);

export default router;
