import { Request, Response, NextFunction } from 'express';
import { sendError } from '../utils/response.utils';
import { ZodError } from 'zod';
import { ApiError } from '../errors/ApiError';

export const globalErrorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const isDev = process.env.NODE_ENV === 'development';
  console.error('💥 Global Error Caught:', err?.message || err);

  if (err instanceof ZodError) {
    const formattedErrors = err.errors.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }));
    return sendError(res, 'Validation failed', formattedErrors, 400);
  }

  // Multer upload validation errors
  if (err?.name === 'MulterError' || err?.statusCode === 400 || err?.message?.includes('Only ')) {
    return sendError(res, err.message || 'Invalid file upload request', null, 400);
  }

  // Handle Prisma unique constraint or other database errors without exposing internal metadata
  if (err?.code && typeof err.code === 'string' && err.code.startsWith('P')) {
    if (err.code === 'P2002') {
      return sendError(res, 'A record with this value already exists.', null, 409);
    }
    if (err.code === 'P2025') {
      return sendError(res, 'Requested record was not found.', null, 404);
    }
    return sendError(res, 'Database operation failed', isDev ? { code: err.code } : null, 500);
  }

  if (err instanceof ApiError) {
    return sendError(res, err.message, isDev ? err.details || null : null, err.statusCode);
  }

  const statusCode = err?.status || err?.statusCode || 500;
  const message =
    statusCode >= 500 && !isDev
      ? 'Internal Server Error'
      : err?.message || 'Internal Server Error';

  return sendError(res, message, isDev ? err?.stack : null, statusCode);
};
