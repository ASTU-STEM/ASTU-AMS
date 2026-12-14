import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { Role } from '@prisma/client';
import { globalErrorHandler } from './core/middleware/error.middleware';
import { authenticateJWT } from './core/middleware/auth.middleware';
import { sendSuccess } from './core/utils/response.utils';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// 1. Security Headers (Helmet)
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false, // API server serves JSON; frontend enforces CSP
  hsts: process.env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));

// 2. Strict CORS Policy Configuration
const isProduction = process.env.NODE_ENV === 'production';
const allowedOrigins = new Set([
  ...(process.env.FRONTEND_URL || '')
    .split(',')
    .map((url) => url.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  ...(process.env.CORS_ORIGIN || '')
    .split(',')
    .map((url) => url.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  'https://astualumni.getastuye.com',
  'https://astu-ams.vercel.app',
  ...(isProduction ? [] : ['http://localhost:5173', 'http://localhost:5174']),
]);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const normalizedOrigin = origin.replace(/\/+$/, '');
    if (
      allowedOrigins.has(normalizedOrigin) ||
      /^https:\/\/astu-ams(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(normalizedOrigin)
    ) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
}));

// 3. API Rate Limiting (Active in dev & production; bypassed only in automated test runner unless explicitly tested)
const isTestEnv = () => process.env.NODE_ENV === 'test' && process.env.ENABLE_TEST_RATE_LIMIT !== 'true';

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: { success: false, message: 'Too many requests from this IP, please try again after 15 minutes' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTestEnv(),
});
app.use('/api', limiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { success: false, message: 'Too many authentication attempts. Please wait 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTestEnv(),
});

const sensitivePublicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, message: 'Too many requests to this sensitive endpoint. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTestEnv(),
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/employer/login', authLimiter);
app.use('/api/auth/forgot-password', sensitivePublicLimiter);
app.use('/api/auth/reset-password', sensitivePublicLimiter);
app.use('/api/auth/send-2fa-otp', sensitivePublicLimiter);
app.use('/api/auth/verify-2fa-code', sensitivePublicLimiter);
app.use('/api/auth/activate-alumni', sensitivePublicLimiter);
app.use('/api/ai/public-chat', sensitivePublicLimiter);
app.use('/api/ai/public-chat-stream', sensitivePublicLimiter);

// 4. Request Body Parsers
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ limit: '25mb', extended: true }));

// 5. Segregated Static & Authenticated Uploads Serving
const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
const PUBLIC_UPLOAD_FOLDERS = ['profiles', 'cms', 'logos', 'certifications'];

for (const pubDir of PUBLIC_UPLOAD_FOLDERS) {
  app.use(
    `/uploads/${pubDir}`,
    express.static(path.join(UPLOADS_ROOT, pubDir), {
      dotfiles: 'deny',
      index: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    })
  );
}

// Private document folders & root uploads require authenticated role/ownership authorization
app.get('/uploads/*', authenticateJWT, (req, res) => {
  const relPath = String((req.params as any)[0] || '').replace(/^\/+/, '');
  const resolved = path.resolve(UPLOADS_ROOT, relPath);

  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) {
    return res.status(403).json({ success: false, message: 'Forbidden path' });
  }

  const normalizedRel = relPath.replace(/\\/g, '/');
  const firstSegment = normalizedRel.split('/')[0];
  const userRole = String((req as any).user?.role || '');

  const staffAll = new Set<string>([Role.SUPER_ADMIN, Role.ADMIN, Role.REGISTRAR]);
  const adminRoles = new Set<string>([Role.SUPER_ADMIN, Role.ADMIN]);
  const alumniOrEmployer = new Set<string>([Role.ALUMNI, Role.EMPLOYER]);
  if (firstSegment === 'Support' && !adminRoles.has(userRole)) {
    return res.status(403).json({ success: false, message: 'Access denied to support attachments' });
  }
  if (firstSegment === 'VerificationDocument' && !staffAll.has(userRole)) {
    return res.status(403).json({ success: false, message: 'Access denied to verification documents' });
  }
  if (firstSegment === 'verification' && !staffAll.has(userRole) && userRole !== Role.EMPLOYER) {
    return res.status(403).json({ success: false, message: 'Access denied to employer verification documents' });
  }
  if (
    ['resumes', 'cvs', 'documents'].includes(firstSegment) &&
    !staffAll.has(userRole) &&
    !alumniOrEmployer.has(userRole)
  ) {
    return res.status(403).json({ success: false, message: 'Access denied to private documents' });
  }

  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return res.status(404).json({ success: false, message: 'File not found' });
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'attachment');
  return res.sendFile(resolved);
});

// 6. Mount Module Routes
import authRouter from './modules/auth/presentation/auth.routes';
import alumniRouter from './modules/alumni/presentation/alumni.routes';
import registrarRouter from './modules/registrar/presentation/registrar.routes';
import employerRouter from './modules/employer/presentation/employer.routes';
import departmentRouter from './modules/department/presentation/department.routes';
import surveyRouter from './modules/surveys/presentation/surveys.routes';
import analyticsRouter from './modules/analytics/presentation/analytics.routes';
import documentsRouter from './modules/documents/presentation/documents.routes';
import notificationsRouter from './modules/notifications/presentation/notifications.routes';
import aiRouter from './modules/ai/presentation/ai.routes';
import eventsRouter from './modules/events/presentation/events.routes';
import mentorshipRouter from './modules/mentorship/presentation/mentorship.routes';
import jobboardRouter from './modules/jobboard/presentation/jobboard.routes';
import supportRouter from './modules/support/presentation/support.routes';
import adminRouter from './modules/admin/infrastructure/routes/adminRoutes';
import contentRouter from './modules/content/presentation/content.routes';
import chatRouter from './modules/chat/presentation/chat.routes';
import toolsRouter from './modules/tools/presentation/tools.routes';

app.use('/api/auth', authRouter);
app.use('/api/alumni', alumniRouter);
app.use('/api/registrar', registrarRouter);
app.use('/api/employer', employerRouter);
app.use('/api/departments', departmentRouter);
app.use('/api/department', departmentRouter);
app.use('/api/surveys', surveyRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/documents', documentsRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/ai', aiRouter);
app.use('/api/v1/ai', aiRouter);
app.use('/api/events', eventsRouter);
app.use('/api/content', contentRouter);
app.use('/api/mentorship', mentorshipRouter);
app.use('/api/jobs', jobboardRouter);
app.use('/api/support', supportRouter);
app.use('/api/admin', adminRouter);
app.use('/api/chat', chatRouter);
app.use('/api/tools', toolsRouter);

// 7. Base API Health Check
app.get('/health', (req, res) => {
  return sendSuccess(res, 'API is healthy', { timestamp: new Date().toISOString() });
});

// 8. 404 Fallback Route
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.url}` });
});

// 9. Global Error Handler Middleware
app.use(globalErrorHandler);

export default app;
export { app };
