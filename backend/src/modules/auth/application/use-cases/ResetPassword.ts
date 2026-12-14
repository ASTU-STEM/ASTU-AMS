import bcrypt from 'bcryptjs';
import prisma from '../../../../core/config/db';
import { revokeUserSessionsBefore } from '../../../../core/utils/security.utils';

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export class ResetPassword {
  async execute(req: ResetPasswordRequest) {
    const token = String(req.token || '').trim();
    if (!token) {
      throw new Error('Invalid or expired reset token.');
    }

    // 1. Match exact AlumniProfile OTP token (never match unrelated alumni profiles)
    const alumniProfile = await prisma.alumniProfile.findFirst({
      where: {
        verificationChannel: { in: ['PASSWORD_RESET', 'PASSWORD_RESET_PHONE'] },
        verificationCodeExpiresAt: { gte: new Date() },
        pendingVerificationCode: token,
      },
      include: { user: true },
    });

    if (alumniProfile && alumniProfile.user) {
      const hashedPassword = await bcrypt.hash(req.newPassword, 10);

      await prisma.user.update({
        where: { id: alumniProfile.user.id },
        data: { password: hashedPassword },
      });

      await prisma.alumniProfile.update({
        where: { id: alumniProfile.id },
        data: {
          pendingVerificationCode: null,
          verificationCodeExpiresAt: null,
          verificationChannel: null,
        },
      });

      // Clean up matching AnalyticsCache entry as well
      await prisma.analyticsCache
        .delete({ where: { key: `password_reset_${alumniProfile.user.id}` } })
        .catch(() => {});

      const nowSec = Math.floor(Date.now() / 1000);
      revokeUserSessionsBefore(alumniProfile.user.id, nowSec);
      revokeUserSessionsBefore(alumniProfile.user.email, nowSec);

      return {
        success: true,
        message: 'Your password has been reset successfully.',
      };
    }

    // 2. Match token/code in AnalyticsCache for all users
    const cacheEntries = await prisma.analyticsCache.findMany({
      where: {
        key: { startsWith: 'password_reset_' },
        expiresAt: { gte: new Date() },
      },
    });

    for (const entry of cacheEntries) {
      const cacheData = entry.data as any;
      if (cacheData?.resetToken === token || cacheData?.resetCode === token) {
        const userId = entry.key.replace('password_reset_', '');
        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
          await prisma.analyticsCache.delete({ where: { key: entry.key } }).catch(() => {});
          break;
        }

        const hashedPassword = await bcrypt.hash(req.newPassword, 10);
        await prisma.user.update({
          where: { id: userId },
          data: { password: hashedPassword },
        });

        await prisma.analyticsCache.delete({ where: { key: entry.key } }).catch(() => {});

        // Clear any pending reset code specifically on THIS user's alumni profile (if present)
        await prisma.alumniProfile.updateMany({
          where: { userId },
          data: {
            pendingVerificationCode: null,
            verificationCodeExpiresAt: null,
            verificationChannel: null,
          },
        }).catch(() => {});

        const nowSec = Math.floor(Date.now() / 1000);
        revokeUserSessionsBefore(user.id, nowSec);
        revokeUserSessionsBefore(user.email, nowSec);

        return {
          success: true,
          message: 'Your password has been reset successfully.',
        };
      }
    }

    throw new Error('Invalid or expired reset token. Please request a new password reset.');
  }
}
