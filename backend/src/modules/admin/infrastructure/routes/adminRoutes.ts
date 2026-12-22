import { Router } from 'express';
import { AdminController } from '../controllers/AdminController';
import { TechnicalOpsController } from '../controllers/TechnicalOpsController';
import { authenticateJWT } from '../../../../core/middleware/auth.middleware';
import { requireRoles, requirePermission, requireSuperAdmin } from '../../../../core/middleware/role.middleware';
import { Role } from '@prisma/client';

const router = Router();
const adminController = new AdminController();
const techOpsController = new TechnicalOpsController();

// All /api/admin routes require valid JWT; individual domains enforce adminOnly, adminOrAlumniOffice, or requireSuperAdmin
const adminOnly = requireRoles([Role.SUPER_ADMIN, Role.ADMIN, 'SUPER_ADMIN', 'ADMIN']);
const adminOrAlumniOffice = requireRoles([
  Role.SUPER_ADMIN,
  Role.ADMIN,
  Role.ALUMNI_OFFICE,
  'SUPER_ADMIN',
  'ADMIN',
  'ALUMNI_OFFICE',
  'CMS_MANAGER',
]);

router.use(authenticateJWT);

router.get('/profile', adminOnly, adminController.getProfile);
router.put('/profile', adminOnly, adminController.updateProfile);
router.put('/profile/security', adminOnly, adminController.updateSecurity);

router.get('/dashboard/metrics', adminOnly, requirePermission('view_dashboard'), adminController.getDashboardMetrics);
router.get('/sidebar-stats', adminOrAlumniOffice, adminController.getSidebarStats);
router.get('/roles/stats', adminOnly, adminController.getRoleStats);
router.get('/roles/permissions', adminOrAlumniOffice, adminController.getRolePermissions);
router.put('/roles/permissions', requireSuperAdmin, adminController.updateRolePermissions);

router.get('/users', adminOnly, requirePermission('view_users'), adminController.getUsers);
router.post('/users', adminOnly, requirePermission('create_users'), adminController.createUser);
router.put('/users/:id', adminOnly, requirePermission('edit_users'), adminController.updateUser);
router.put('/users/bulk/status', adminOnly, requirePermission('suspend_users'), adminController.bulkUpdateStatus);
router.put('/users/:id/status', adminOnly, requirePermission('suspend_users'), adminController.updateUserStatus);
router.put('/users/:id/notes', adminOnly, requirePermission('edit_users'), adminController.updateUserNotes);
router.post('/users/:id/reset-password', adminOnly, requirePermission('edit_users'), adminController.resetPassword);
router.delete('/users/:id', adminOnly, requirePermission('suspend_users'), adminController.deleteUser);

// Technical Operations & System Controls (ICT Admin Portal)
router.get('/technical-ops/telemetry', adminOnly, techOpsController.getTelemetry);
router.get('/technical-ops/telemetry/live', adminOnly, techOpsController.getLiveTelemetry);
router.get('/technical-ops/security-governance', adminOnly, techOpsController.getSecurityGovernance);
router.put('/technical-ops/security-governance', requireSuperAdmin, techOpsController.updateSecurityGovernance);
router.get('/technical-ops/security', adminOnly, techOpsController.getSecurityStatus);
router.get('/technical-ops/load-balancer', adminOnly, techOpsController.getLoadBalancer);
router.get('/technical-ops/api-gateway', adminOnly, techOpsController.getApiGateway);
router.get('/technical-ops/db-diagnostics', adminOnly, techOpsController.getDatabaseDiagnostics);
router.post('/technical-ops/action', adminOnly, requirePermission('trigger_incidents'), techOpsController.executeAction);

// Department Routes (read access shared with Alumni Office for analytics/reports; mutations restricted to admins)
router.get('/departments', adminOrAlumniOffice, adminController.getDepartments);
router.get('/departments/analysis', adminOrAlumniOffice, adminController.getDepartmentAnalysis);
router.get('/departments/:id', adminOrAlumniOffice, adminController.getDepartmentDetails);
router.post('/departments', adminOnly, adminController.createDepartment);
router.put('/departments/:id', adminOnly, adminController.updateDepartment);
router.delete('/departments/:id', adminOnly, adminController.deleteDepartment);

router.get('/jobs', adminOrAlumniOffice, requirePermission('view_jobs'), adminController.getJobs);
router.get('/jobs/applications', adminOrAlumniOffice, requirePermission('view_jobs'), adminController.getJobApplications);
router.put('/jobs/applications/bulk-status', adminOrAlumniOffice, requirePermission('approve_jobs'), adminController.bulkUpdateJobApplicationStatus);
router.put('/jobs/applications/:id/status', adminOrAlumniOffice, requirePermission('approve_jobs'), adminController.updateJobApplicationStatus);
router.get('/jobs/analytics', adminOrAlumniOffice, requirePermission('view_jobs'), adminController.getJobAnalytics);
router.post('/jobs', adminOrAlumniOffice, requirePermission('approve_jobs'), adminController.createJob);
router.put('/jobs/:id', adminOrAlumniOffice, requirePermission('approve_jobs'), adminController.updateJobDetails);
router.put('/jobs/:id/status', adminOrAlumniOffice, requirePermission('approve_jobs'), adminController.updateJobStatus);
router.delete('/jobs/:id', adminOrAlumniOffice, requirePermission('approve_jobs'), adminController.deleteJob);

// System Logs
router.get('/logs', adminOnly, requirePermission('view_universal_logs'), adminController.getLogs);
router.get('/logs/stats', adminOnly, adminController.getLogStats);

// Notifications
router.get('/notifications', adminOnly, adminController.getNotifications);
router.get('/notifications/stats', adminOnly, adminController.getNotificationStats);
router.post('/notifications/send', adminOnly, adminController.sendNotification);

// Sync Logs & Data Import
router.get('/sync-logs', adminOnly, adminController.getSyncLogs);
router.post('/data-import', requireSuperAdmin, adminController.importData);

// System Settings (Sensitive secret config restricted to SUPER_ADMIN)
router.get('/settings/public', adminOrAlumniOffice, adminController.getPublicSettings);
router.get('/settings', requireSuperAdmin, adminController.getSettings);
router.put('/settings', requireSuperAdmin, adminController.updateSettings);
router.post('/settings/test-integration', requireSuperAdmin, adminController.testIntegration);

// Backup & Security Routes (Strictly SUPER_ADMIN)
router.get('/backup-security', requireSuperAdmin, adminController.getBackupSecurity);
router.post('/backup-security/run-backup', requireSuperAdmin, adminController.runDatabaseBackup);
router.post('/backup-security/session/revoke', requireSuperAdmin, adminController.revokeSession);
router.post('/backup-security/session/revoke-all', requireSuperAdmin, adminController.revokeAllSessions);
router.post('/backup-security/restore', requireSuperAdmin, adminController.restoreDatabaseBackup);
router.get('/backup-security/download', requireSuperAdmin, adminController.downloadDatabaseBackupFile);
router.post('/backup-security/api-key', requireSuperAdmin, adminController.createApiKey);
router.put('/backup-security/api-key/revoke', requireSuperAdmin, adminController.revokeApiKey);
router.put('/backup-security/whitelist', requireSuperAdmin, adminController.updateWhitelist);
router.put('/backup-security/config', requireSuperAdmin, adminController.updateBackupSecurityConfig);

// Donations & Campaign Management (shared with Alumni Office portal)
router.get('/donations/campaigns', adminOrAlumniOffice, adminController.getDonationCampaigns);
router.post('/donations/campaigns', adminOrAlumniOffice, adminController.createDonationCampaign);
router.put('/donations/campaigns/:id', adminOrAlumniOffice, adminController.updateDonationCampaign);
router.delete('/donations/campaigns/:id', adminOrAlumniOffice, adminController.deleteDonationCampaign);
router.get('/donations/donors', adminOrAlumniOffice, adminController.getDonorsList);

// Module Governance Settings (Strictly SUPER_ADMIN)
router.get('/modules/governance', requireSuperAdmin, adminController.getModuleGovernance);
router.put('/modules/governance', requireSuperAdmin, adminController.updateModuleGovernance);

// Institutional Reports Center (shared with Alumni Office portal)
router.get('/reports/metrics', adminOrAlumniOffice, adminController.getReportsMetrics);
router.get('/reports/data', adminOrAlumniOffice, adminController.getReportData);
router.post('/reports/export', adminOrAlumniOffice, adminController.recordReportExport);

export default router;
