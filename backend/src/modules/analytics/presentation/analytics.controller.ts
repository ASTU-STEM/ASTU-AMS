import { Request, Response, NextFunction } from 'express';
import { sendSuccess } from '../../../core/utils/response.utils';
import { PrismaAnalyticsRepository } from '../infrastructure/repositories/PrismaAnalyticsRepository';
import { GetAnalyticsReport } from '../application/use-cases/GetAnalyticsReport';
import { GetAlumniAnalytics } from '../application/use-cases/GetAlumniAnalytics';
import { GetEmployerAnalytics } from '../application/use-cases/GetEmployerAnalytics';
import { GetDepartmentAnalytics } from '../application/use-cases/GetDepartmentAnalytics';
import { GetCurriculumAnalytics } from '../application/use-cases/GetCurriculumAnalytics';
import { GetTracerAnalytics } from '../application/use-cases/GetTracerAnalytics';
import { GetAnalyticsInsights } from '../application/use-cases/GetAnalyticsInsights';
import { GetAnalyticsRecommendations } from '../application/use-cases/GetAnalyticsRecommendations';

import { Role } from '@prisma/client';
import prisma from '../../../core/config/db';

const repo = new PrismaAnalyticsRepository();

async function resolveScopedDepartment(req: any): Promise<string | undefined> {
  if (req.user?.role === Role.DEPARTMENT_HEAD) {
    const headProfile = await prisma.departmentHeadProfile
      .findUnique({
        where: { userId: req.user.userId },
        include: { department: true },
      })
      .catch(() => null);
    if (!headProfile?.department) {
      const err: any = new Error('Unauthorized: Department Head account has no assigned department.');
      err.statusCode = 403;
      throw err;
    }
    return headProfile.department.code || headProfile.department.name;
  }
  return req.query.department as string | undefined;
}

export class AnalyticsController {
  static async getDashboard(req: Request, res: Response, next: NextFunction) {
    try {
      const { academicYear, surveyId } = req.query;
      const cleanSurveyId =
        surveyId && String(surveyId) !== 'All' && String(surveyId) !== 'ALL'
          ? String(surveyId)
          : undefined;
      const scopedDept = await resolveScopedDepartment(req);
      const useCase = new GetAnalyticsReport(repo);
      const result = await useCase.execute({
        academicYear: academicYear as string,
        department: scopedDept,
        surveyId: cleanSurveyId,
      });
      return sendSuccess(res, 'Consolidated dashboard analytics retrieved successfully.', result);
    } catch (err) { next(err); }
  }

  static async getEmployment(req: Request, res: Response, next: NextFunction) {
    try {
      const useCase = new GetAlumniAnalytics(repo);
      const result = await useCase.execute();
      return sendSuccess(res, 'Employment analytics retrieved successfully.', result);
    } catch (err) { next(err); }
  }

  static async getEmployers(req: Request, res: Response, next: NextFunction) {
    try {
      const useCase = new GetEmployerAnalytics(repo);
      const result = await useCase.execute();
      return sendSuccess(res, 'Employer analytics retrieved successfully.', result);
    } catch (err) { next(err); }
  }

  static async getDepartments(req: Request, res: Response, next: NextFunction) {
    try {
      const useCase = new GetDepartmentAnalytics(repo);
      const result = await useCase.execute();
      return sendSuccess(res, 'Departmental analytics retrieved successfully.', result);
    } catch (err) { next(err); }
  }

  static async getSkills(req: Request, res: Response, next: NextFunction) {
    try {
      const useCase = new GetCurriculumAnalytics(repo);
      const result = await useCase.execute();
      return sendSuccess(res, 'Curriculum and skill gap analytics retrieved successfully.', result);
    } catch (err) { next(err); }
  }

  static async getTracer(req: Request, res: Response, next: NextFunction) {
    try {
      const useCase = new GetTracerAnalytics(repo);
      const result = await useCase.execute();
      return sendSuccess(res, 'Tracer survey analytics retrieved successfully.', result);
    } catch (err) { next(err); }
  }

  static async getInsights(req: Request, res: Response, next: NextFunction) {
    try {
      const useCase = new GetAnalyticsInsights(repo);
      const result = await useCase.execute();
      return sendSuccess(res, 'Key insights retrieved successfully.', result);
    } catch (err) { next(err); }
  }

  static async getRecommendations(req: Request, res: Response, next: NextFunction) {
    try {
      const useCase = new GetAnalyticsRecommendations(repo);
      const result = await useCase.execute();
      return sendSuccess(res, 'Curriculum recommendations retrieved successfully.', result);
    } catch (err) { next(err); }
  }
}
