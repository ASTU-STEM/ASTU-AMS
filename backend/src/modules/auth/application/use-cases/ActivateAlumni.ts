import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { IUserRepository } from '../ports/IUserRepository';
import { IAuditLogRepository } from '../ports/IAuditLogRepository';
import { UserNotFoundError, InvalidTokenError } from '../../domain/errors/AuthErrors';
import prisma from '../../../../core/config/db';
import { env } from '../../../../core/config/env';

export function signActivationToken(userId: string, expiresAtMs: number = Date.now() + 24 * 60 * 60 * 1000): string {
  const payload = `${userId}:${expiresAtMs}`;
  const sig = crypto
    .createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(payload)
    .digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64');
}

export class ActivateAlumni {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly auditLogRepository: IAuditLogRepository
  ) {}

  async execute(data: any, ipAddress: string) {
    let userId = '';
    let isVerifiedToken = false;

    try {
      const decodedToken = Buffer.from(String(data.token || ''), 'base64').toString('utf8');
      const parts = decodedToken.split(':');

      // Require signed HMAC-SHA256 activation token: userId:expiresAtMs:sig
      if (parts.length === 3) {
        const [id, expStr, providedSig] = parts;
        const expiresAtMs = Number(expStr);
        if (id && !Number.isNaN(expiresAtMs) && Date.now() <= expiresAtMs) {
          const expectedSig = crypto
            .createHmac('sha256', env.JWT_ACCESS_SECRET)
            .update(`${id}:${expStr}`)
            .digest('hex');
          const a = Buffer.from(providedSig, 'utf8');
          const b = Buffer.from(expectedSig, 'utf8');
          if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
            userId = id;
            isVerifiedToken = true;
          }
        }
      }
    } catch {
      throw new InvalidTokenError();
    }

    if (!isVerifiedToken || !userId) {
      // Fallback: check one-time token stored securely on AnalyticsCache (activation_token_<userId>)
      const cacheEntry = await prisma.analyticsCache.findFirst({
        where: {
          key: { startsWith: 'activation_token_' },
          expiresAt: { gte: new Date() },
        },
      }).catch(() => null);

      const cacheToken = (cacheEntry?.data as any)?.token;
      if (cacheEntry && cacheToken && cacheToken === data.token) {
        userId = cacheEntry.key.replace('activation_token_', '');
        isVerifiedToken = true;
        await prisma.analyticsCache.delete({ where: { key: cacheEntry.key } }).catch(() => {});
      }
    }

    if (!isVerifiedToken || !userId) {
      throw new InvalidTokenError();
    }

    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new UserNotFoundError();
    }

    if (user.role !== 'ALUMNI') {
      throw new InvalidTokenError();
    }

    const newHashedPassword = await bcrypt.hash(data.password, 10);
    await this.userRepository.update(userId, { password: newHashedPassword, isActive: true });

    await this.auditLogRepository.create({
      userId: user.id,
      action: 'ACTIVATE_ACCOUNT',
      details: 'Alumni account password set and activated',
      ipAddress,
    });

    return true;
  }
}
