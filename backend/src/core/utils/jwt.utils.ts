import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from '../config/env';
import { Role } from '@prisma/client';

export interface TokenPayload {
  userId: string;
  email: string;
  role: Role;
  jti?: string;
  type?: 'access' | 'refresh' | '2fa_challenge';
  iat?: number;
  exp?: number;
}

const JWT_ALGORITHM: jwt.Algorithm = 'HS256';

export const generateAccessToken = (payload: TokenPayload): string => {
  return jwt.sign(
    { ...payload, jti: payload.jti || crypto.randomUUID(), type: 'access' },
    env.JWT_ACCESS_SECRET,
    {
      algorithm: JWT_ALGORITHM,
      expiresIn: env.JWT_ACCESS_EXPIRY as any,
    }
  );
};

export const generateRefreshToken = (payload: TokenPayload): string => {
  return jwt.sign(
    { ...payload, jti: payload.jti || crypto.randomUUID(), type: 'refresh' },
    env.JWT_REFRESH_SECRET,
    {
      algorithm: JWT_ALGORITHM,
      expiresIn: env.JWT_REFRESH_EXPIRY as any,
    }
  );
};

export const generateTwoFactorChallengeToken = (payload: Pick<TokenPayload, 'userId' | 'email' | 'role'>): string => {
  return jwt.sign(
    { ...payload, jti: crypto.randomUUID(), type: '2fa_challenge' },
    env.JWT_ACCESS_SECRET,
    {
      algorithm: JWT_ALGORITHM,
      expiresIn: '10m',
    }
  );
};

export const verifyAccessToken = (token: string): TokenPayload => {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: [JWT_ALGORITHM] }) as TokenPayload;
  if (decoded.type && decoded.type !== 'access') {
    throw new Error('Invalid token type');
  }
  return decoded;
};

export const verifyRefreshToken = (token: string): TokenPayload => {
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: [JWT_ALGORITHM] }) as TokenPayload;
  if (decoded.type && decoded.type !== 'refresh') {
    throw new Error('Invalid token type');
  }
  return decoded;
};

export const verifyTwoFactorChallengeToken = (token: string): TokenPayload => {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: [JWT_ALGORITHM] }) as TokenPayload;
  if (decoded.type !== '2fa_challenge') {
    throw new Error('Invalid challenge token');
  }
  return decoded;
};
