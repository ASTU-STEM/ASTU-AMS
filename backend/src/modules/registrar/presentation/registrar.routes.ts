import { Router } from 'express';
import { RegistrarController } from './registrar.controller';
import { authenticateJWT } from '../../../core/middleware/auth.middleware';
import { requireRoles } from '../../../core/middleware/role.middleware';
import { createSecureUpload, validateUploadedFilesMagic } from '../../../core/middlewares/upload.middleware';
import { Role } from '@prisma/client';
import { asyncHandler } from '../../../core/utils/asyncHandler';

const importUpload = createSecureUpload({
  subdir: '',
  categories: ['spreadsheet'],
  maxFileSizeBytes: 10 * 1024 * 1024,
});
const docUpload = createSecureUpload({
  subdir: '',
  categories: ['document', 'image'],
  maxFileSizeBytes: 10 * 1024 * 1024,
});
const router = Router();

// Public verification route for registration
router.get('/verify/:studentId', asyncHandler(RegistrarController.verifyStudentId));

// Protected registrar routes
router.use(authenticateJWT);
router.use(requireRoles([Role.ADMIN, Role.REGISTRAR]));

router.post('/import', importUpload.single('file'), validateUploadedFilesMagic, asyncHandler(RegistrarController.importFile));
router.get('/logs', asyncHandler(RegistrarController.getLogs));
router.get('/sis-status', asyncHandler(RegistrarController.getSisStatus));
router.post('/fetch-graduates/:year', asyncHandler(RegistrarController.fetchGraduatesByYear));
router.post('/fetch-graduates/current-and-previous', asyncHandler(RegistrarController.fetchCurrentAndPreviousGraduates));

router.get('/students/:studentId', asyncHandler(RegistrarController.getStudentRecord));

// Document Requests (Manual verification)
router.get('/document-requests', asyncHandler(RegistrarController.getDocumentRequests));

// Alumni Management from Registrar view
router.get('/alumni', asyncHandler(RegistrarController.getAllAlumni));
router.get('/alumni/:alumniId', asyncHandler(RegistrarController.getAlumniDetails));
router.put('/alumni/:alumniId/status', asyncHandler(RegistrarController.updateAlumniStatus));
router.post('/alumni/:alumniId/approve', asyncHandler(RegistrarController.approveAlumni));
router.post('/alumni/:alumniId/suspend', asyncHandler(RegistrarController.suspendAlumni));

// Registration Issues (Data Correction Requests)
router.get('/registration-issues', asyncHandler(RegistrarController.getRegistrationIssues));
router.put('/registration-issues/:id/resolve', asyncHandler(RegistrarController.resolveRegistrationIssue));
router.post('/registration-issues/:id/create-account', asyncHandler(RegistrarController.createAccountFromIssue));

// SIS Records & Batch Import
router.get('/sis-records', asyncHandler(RegistrarController.getSisRecords));
router.post('/sis-records', asyncHandler(RegistrarController.createSisRecord));
router.post('/batch-import', asyncHandler(RegistrarController.batchImport));

// Dashboard Stats
router.get('/dashboard-stats', asyncHandler(RegistrarController.getDashboardStats));

// Verifications
router.get('/verifications', asyncHandler(RegistrarController.getVerifications));
router.post('/verifications/bulk-status', asyncHandler(RegistrarController.bulkUpdateVerificationStatus));
router.patch('/verifications/:id/status', asyncHandler(RegistrarController.updateVerificationStatus));

// Document Status Update
router.post('/document-requests/bulk-status', asyncHandler(RegistrarController.bulkUpdateDocumentStatus));
router.post('/document-requests/bulk-approve', docUpload.any(), validateUploadedFilesMagic, asyncHandler(RegistrarController.bulkApproveDocumentRequests));
router.post('/document-requests/:id/upload-draft', docUpload.single('document'), validateUploadedFilesMagic, asyncHandler(RegistrarController.uploadDraftDocumentRequest));
router.delete('/document-requests/:id/remove-draft', asyncHandler(RegistrarController.removeDraftDocumentRequest));
router.patch('/document-requests/:id/status', asyncHandler(RegistrarController.updateDocumentStatus));
router.post('/document-requests/:id/approve', docUpload.single('document'), validateUploadedFilesMagic, asyncHandler(RegistrarController.approveDocumentRequest));

// Trigger Pending Task Reminder
router.post('/trigger-pending-reminder', asyncHandler(RegistrarController.triggerPendingTaskReminder));

// Export Logs & Scheduled Reports
router.get('/export-logs', asyncHandler(RegistrarController.getExportLogs));
router.post('/export-logs', asyncHandler(RegistrarController.createExportLog));
router.get('/scheduled-reports', asyncHandler(RegistrarController.getScheduledReports));
router.post('/scheduled-reports', asyncHandler(RegistrarController.createScheduledReport));
router.patch('/scheduled-reports/:id/status', asyncHandler(RegistrarController.toggleScheduledReportStatus));
router.delete('/scheduled-reports/:id', asyncHandler(RegistrarController.deleteScheduledReport));

export default router;
