import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/jwt.utils';
import { sendError } from '../utils/response.utils';
import {
  isTokenJtiRevoked,
  getUserRevokedBefore,
} from '../utils/security.utils';

export const authenticateJWT = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return sendError(res, 'Authentication token required', null, 401);
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      return sendError(res, 'Authentication token required', null, 401);
    }

    const decoded = verifyAccessToken(token);

    // Check explicit token JTI revocation (logout) and per-user session revocation timestamp
    if (isTokenJtiRevoked(decoded.jti)) {
      return sendError(res, 'Session has been logged out or revoked', null, 401);
    }

    const memRevokedBefore = getUserRevokedBefore(decoded.userId, decoded.email);
    if (memRevokedBefore > 0 && (decoded.iat || 0) <= memRevokedBefore) {
      return sendError(res, 'Session has been revoked. Please sign in again.', null, 401);
    }

    // Verify user status and persistent revocation timestamps in DB
    try {
      const prisma = require('../config/db').default;
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true, role: true, isActive: true, email: true },
      });

      if (user) {
        if (!user.isActive) {
          return sendError(res, 'Account is inactive or suspended', null, 401);
        }
        // Always trust canonical role from database
        decoded.role = user.role;
        decoded.email = user.email;
      } else if (process.env.NODE_ENV !== 'test') {
        return sendError(res, 'Account no longer exists', null, 401);
      }

      const revokedSetting = await prisma.systemSetting.findUnique({
        where: { key: 'REVOKED_USER_TIMESTAMPS' },
      });
      if (revokedSetting?.value && typeof revokedSetting.value === 'object') {
        const map = revokedSetting.value as Record<string, number>;
        const byId = decoded.userId ? Number(map[decoded.userId] || 0) : 0;
        const byEmail = decoded.email ? Number(map[decoded.email.toLowerCase()] || 0) : 0;
        const revokedAt = Math.max(byId, byEmail);
        if (revokedAt > 0 && (decoded.iat || 0) <= revokedAt) {
          return sendError(res, 'Session has been revoked. Please sign in again.', null, 401);
        }
      }
    } catch (dbErr) {
      if (process.env.NODE_ENV !== 'test') {
        return sendError(res, 'Authentication verification unavailable', null, 503);
      }
    }

    (req as any).user = decoded;
    (req as any).rawAccessToken = token;
    return next();
  } catch {
    return sendError(res, 'Invalid or expired token', null, 401);
  }
};

export const optionalAuthenticateJWT = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      if (token) {
        const decoded = verifyAccessToken(token);
        if (!isTokenJtiRevoked(decoded.jti)) {
          const memRevokedBefore = getUserRevokedBefore(decoded.userId, decoded.email);
          if (!(memRevokedBefore > 0 && (decoded.iat || 0) <= memRevokedBefore)) {
            (req as any).user = decoded;
          }
        }
      }
    }
  } catch {
    // Ignore invalid tokens for optional auth
  }
  next();
};
