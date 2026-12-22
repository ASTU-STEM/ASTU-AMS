import { Router } from 'express';
import { SurveysController } from './surveys.controller';
import { authenticateJWT } from '../../../core/middleware/auth.middleware';
import { requireRoles } from '../../../core/middleware/role.middleware';
import { Role } from '@prisma/client';
import { asyncHandler } from '../../../core/utils/asyncHandler';

const router = Router();
router.use(authenticateJWT);

// Alumni & Employer survey experience
router.get('/active', requireRoles([Role.ALUMNI, Role.EMPLOYER]), asyncHandler(SurveysController.listActiveSurveys));
router.get('/my-surveys', requireRoles([Role.ALUMNI, Role.EMPLOYER]), asyncHandler(SurveysController.getMySurveys));
router.get('/my-surveys/:assignmentId', requireRoles([Role.ALUMNI, Role.EMPLOYER]), asyncHandler(SurveysController.getMySurveyAssignment));
router.post('/save-draft', requireRoles([Role.ALUMNI, Role.EMPLOYER]), asyncHandler(SurveysController.saveDraft));
router.post('/submit', requireRoles([Role.ALUMNI, Role.EMPLOYER]), asyncHandler(SurveysController.submitAssignedSurvey));
router.get('/my-history', requireRoles([Role.ALUMNI, Role.EMPLOYER]), asyncHandler(SurveysController.getMyHistory));
const surveyStaffRoles = [Role.ADMIN, Role.REGISTRAR, Role.DEPARTMENT_HEAD, Role.ALUMNI_OFFICE, 'CMS_MANAGER'];

// Admin/Registrar/DepartmentHead/AlumniOffice survey templates and reports
router.post('/templates', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.createSurveyTemplate));
router.get('/templates', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.listSurveyTemplates));
router.get('/templates/:templateId', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.getSurveyTemplate));
router.put('/templates/:templateId', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.updateSurveyTemplate));
router.delete('/templates/:templateId', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.archiveSurveyTemplate));
router.post('/templates/:templateId/clone', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.cloneSurveyTemplate));
router.post('/templates/:templateId/activate', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.activateSurveyTemplate));
router.post('/templates/:templateId/send-instantly', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.sendSurveyInstantly));
router.post('/templates/:templateId/deactivate', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.deactivateSurveyTemplate));
router.get('/templates/:templateId/analysis', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.getSurveyAnalysis));
router.get('/templates/:templateId/responses', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.getResponsesBySurvey));
router.get('/assignments', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.listAssignments));
router.get('/assignments/:assignmentId', requireRoles([...surveyStaffRoles, Role.ALUMNI]), asyncHandler(SurveysController.getAssignmentById));

router.get('/responses', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.listResponses));
router.get('/responses/:responseId', requireRoles([...surveyStaffRoles, Role.ALUMNI]), asyncHandler(SurveysController.getResponseById));

router.get('/statistics', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.getStatistics));
router.get('/completion-report', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.getCompletionReport));
router.get('/company-hiring-stats', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.getCompanyHiringStats));
router.post('/test-engine', requireRoles([Role.ADMIN, Role.REGISTRAR, Role.ALUMNI_OFFICE, 'CMS_MANAGER']), asyncHandler(SurveysController.testEngineExecution));

// Legacy survey submission / backward compatibility
router.post('/:surveyId/responses', requireRoles([Role.ALUMNI, Role.EMPLOYER]), asyncHandler(SurveysController.submitResponse));
router.post('/', requireRoles([Role.ADMIN, Role.REGISTRAR, Role.ALUMNI_OFFICE, 'CMS_MANAGER']), asyncHandler(SurveysController.createSurvey));
router.get('/', requireRoles(surveyStaffRoles), asyncHandler(SurveysController.listAllSurveys));

export default router;
