import { Router } from 'express';
import { DepartmentController } from './department.controller';
import { authenticateJWT } from '../../../core/middleware/auth.middleware';
import { requireRoles } from '../../../core/middleware/role.middleware';
import { Role } from '@prisma/client';
import { asyncHandler } from '../../../core/utils/asyncHandler';

const router = Router();

// Department catalog names are public; overview rosters require authentication
router.get('/', asyncHandler(DepartmentController.listDepartments));

router.use(authenticateJWT);
router.use(requireRoles([Role.DEPARTMENT_HEAD, Role.ADMIN, Role.SUPER_ADMIN, Role.REGISTRAR]));

router.get('/overview', asyncHandler(DepartmentController.getDashboardOverview));
router.get('/dashboard-overview', asyncHandler(DepartmentController.getDashboardOverview));

router.get('/my-stats', requireRoles([Role.DEPARTMENT_HEAD, Role.ADMIN, Role.SUPER_ADMIN]), asyncHandler(DepartmentController.getMyDepartmentStats));
router.get('/my-alumni', requireRoles([Role.DEPARTMENT_HEAD, Role.ADMIN, Role.SUPER_ADMIN]), asyncHandler(DepartmentController.getMyDepartmentAlumni));

export default router;
