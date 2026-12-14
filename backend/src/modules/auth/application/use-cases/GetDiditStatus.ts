import { Role } from '@prisma/client';
import prisma from '../../../../core/config/db';
import { diditService } from '../../infrastructure/services/DiditService';

export function isStrongNameMatch(scannedName: string, recordName: string): boolean {
  const normalize = (n: string) =>
    (n || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const a = normalize(scannedName);
  const b = normalize(recordName);
  if (!a || !b) return false;
  if (a === b) return true;

  const scannedTokens = a.split(/\s+/).filter((t) => t.length > 1);
  const recordTokens = b.split(/\s+/).filter((t) => t.length > 1);
  if (recordTokens.length <= 1) return false;

  const overlapCount = recordTokens.filter((t) => scannedTokens.includes(t)).length;
  return overlapCount >= 2;
}

export class GetDiditStatus {
  async execute(sessionId: string, scannedName?: string) {
    const cacheKey = `didit_${sessionId}`;
    const cacheEntry = await prisma.analyticsCache.findUnique({
      where: { key: cacheKey },
    });

    if (!cacheEntry) {
      return { status: 'expired' as const, message: 'Session not found or expired.' };
    }

    const sessionData = cacheEntry.data as any;

    if (cacheEntry.expiresAt < new Date()) {
      await prisma.analyticsCache.delete({ where: { key: cacheKey } });
      return { status: 'expired' as const, message: 'Session has expired.' };
    }

    let resolvedScannedName = scannedName;

    // First poll returns processing; subsequent polls without explicit OCR name MUST verify with Didit cloud
    if (!resolvedScannedName) {
      if (sessionData.status === 'processing') {
        await prisma.analyticsCache.update({
          where: { key: cacheKey },
          data: {
            data: { ...sessionData, status: 'verifying' },
          },
        });
        return { status: 'processing' as const, message: 'Verification in progress...' };
      }

      const decision = await diditService.getSessionDecision(sessionId).catch(() => null);
      if (!decision || decision.status !== 'Approved' || !decision.fullName) {
        return {
          status: 'processing' as const,
          message: 'Awaiting completed identity verification...',
        };
      }
      resolvedScannedName = decision.fullName;
    }

    const profile = await prisma.alumniProfile.findUnique({
      where: { studentId: sessionData.studentId },
      include: { user: true },
    });

    if (!profile) {
      await prisma.analyticsCache.delete({ where: { key: cacheKey } });
      return { status: 'failed' as const, message: 'Alumni profile not found.' };
    }

    if (profile.status === 'ACTIVE') {
      await prisma.analyticsCache.delete({ where: { key: cacheKey } });
      return { status: 'success' as const, message: 'Account is already active.' };
    }

    if (!isStrongNameMatch(resolvedScannedName, profile.fullName)) {
      return {
        status: 'failed' as const,
        message: 'Name on scanned National ID does not match alumni record.',
      };
    }

    const passwordHash = profile.pendingPasswordHash;
    if (!passwordHash) {
      await prisma.analyticsCache.delete({ where: { key: cacheKey } });
      return { status: 'failed' as const, message: 'No pending registration found.' };
    }

    const targetEmail = (profile.email || `${profile.studentId.replace(/\//g, '-')}@alumni.astu.edu.et`).toLowerCase();
    let user: any = null;
    const candidateUserId = profile.userId || profile.user?.id;

    if (candidateUserId) {
      user = await prisma.user.findUnique({ where: { id: candidateUserId } });
    }
    if (!user) {
      user = await prisma.user.findUnique({ where: { email: targetEmail } });
    }

    if (user && user.role !== Role.ALUMNI) {
      return { status: 'failed' as const, message: 'Account email conflict detected. Contact Registrar.' };
    }

    if (user) {
      await prisma.user.update({
        where: { id: user.id },
        data: { isActive: true, password: passwordHash },
      });
    } else {
      user = await prisma.user.create({
        data: {
          email: targetEmail,
          password: passwordHash,
          role: Role.ALUMNI,
          isActive: true,
        },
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
