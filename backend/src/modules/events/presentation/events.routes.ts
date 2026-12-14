import { Router } from 'express';
import { authenticateJWT, optionalAuthenticateJWT } from '../../../core/middleware/auth.middleware';
import { requireRoles } from '../../../core/middleware/role.middleware';
import { Role } from '@prisma/client';
import {
  createEventController,
  updateEventController,
  deleteEventController,
  getEventsController,
  rsvpController,
  getAttendeesController,
} from './events.controller';

const router = Router();

const eventManagerRoles: (Role | string)[] = [
  Role.ADMIN,
  Role.SUPER_ADMIN,
  Role.ALUMNI_OFFICE,
  Role.DEPARTMENT_HEAD,
  Role.REGISTRAR,
  'CMS_MANAGER',
];

// Publicly available for landing page (optional auth for RSVP status)
router.get('/', optionalAuthenticateJWT, getEventsController);

// Only authorized event managers may list attendees
router.get('/:eventId/attendees', authenticateJWT, requireRoles(eventManagerRoles), getAttendeesController);

// Strict authentication & role authorization required for managing events
router.post('/', authenticateJWT, requireRoles(eventManagerRoles), createEventController);
router.put('/:eventId', authenticateJWT, requireRoles(eventManagerRoles), updateEventController);
router.delete('/:eventId', authenticateJWT, requireRoles(eventManagerRoles), deleteEventController);

// Restricted to Alumni for RSVP
router.post('/:eventId/rsvp', authenticateJWT, requireRoles([Role.ALUMNI]), rsvpController);

export default router;
