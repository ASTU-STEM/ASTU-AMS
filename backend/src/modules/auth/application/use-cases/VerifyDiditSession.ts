import { Role } from '@prisma/client';
import prisma from '../../../../core/config/db';
import { isStrongNameMatch } from './GetDiditStatus';

export class VerifyDiditSession {
  async execute(sessionId: string, nationalIdName: string) {
    const cacheKey = `didit_${sessionId}`;
    const cacheEntry = await prisma.analyticsCache.findUnique({
      where: { key: cacheKey },
    });

    if (!cacheEntry) {
      return { status: 'expired' as const, message: 'Session not found or expired. Please start again.' };
    }

    const sessionData = cacheEntry.data as any;

    if (cacheEntry.expiresAt < new Date()) {
      await prisma.analyticsCache.delete({ where: { key: cacheKey } });
      return { status: 'expired' as const, message: 'Verification session has expired. Please start a new one.' };
    }

    const profile = await prisma.alumniProfile.findUnique({
      where: { studentId: sessionData.studentId },
      include: { user: true },
    });

    if (!profile) {
      await prisma.analyticsCache.delete({ where: { key: cacheKey } });
      return { status: 'failed' as const, message: 'Alumni profile not found in university records.' };
    }

    if (profile.status === 'ACTIVE') {
      await prisma.analyticsCache.delete({ where: { key: cacheKey } });
      return { status: 'success' as const, message: 'This account is already active. You can log in.' };
    }

    const passwordHash = profile.pendingPasswordHash;
    if (!passwordHash) {
      await prisma.analyticsCache.delete({ where: { key: cacheKey } });
      return { status: 'failed' as const, message: 'No pending registration found. Please register first.' };
    }

    if (!isStrongNameMatch(nationalIdName, profile.fullName)) {
      await prisma.analyticsCache.delete({ where: { key: cacheKey } });
      return {
        status: 'failed' as const,
        message: 'Name mismatch: the name on your National ID does not match your alumni record. Please try manual verification instead.',
      };
    }

    const targetEmail = (profile.email || `${profile.studentId.replace(/\//g, '-')}@alumni.astu.edu.et`).toLowerCase();
    let user: any = profile.user || (await prisma.user.findUnique({ where: { email: targetEmail } }));

    if (user && user.role !== Role.ALUMNI) {
      await prisma.analyticsCache.delete({ where: { key: cacheKey } });
      return {
        status: 'failed' as const,
        message: 'Account email conflict detected. Please contact the Registrar Office.',
      };
    }

    if (!user) {
      user = await prisma.user.create({
        data: {
          email: targetEmail,
          password: passwordHash,
          role: Role.ALUMNI,
          isActive: true,
        },
      });
    } else {
      await prisma.user.update({
        where: { id: user.id },
        data: { isActive: true, password: passwordHash },
      });
    }

    await prisma.alumniProfile.update({
      where: { id: profile.id },
      data: {
        userId: user.id,
        isVerified: true,
        status: 'ACTIVE',
        pendingVerificationCode: null,
        verificationCodeExpiresAt: null,
        pendingPasswordHash: null,
        verificationChannel: 'NATIONAL_ID',
      },
    });

    await prisma.analyticsCache.delete({ where: { key: cacheKey } });

    return {
      status: 'success' as const,
      message: 'National ID verified successfully! Your account is now active. You can log in.',
    };
  }
}
