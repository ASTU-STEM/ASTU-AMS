import { EmailService } from '../../../../core/services/EmailService';
import { generateSecureOTPCode } from '../../../../core/utils/totp.utils';
import crypto from 'crypto';
import prisma from '../../../../core/config/db';

export interface ForgotPasswordRequest {
  emailOrPhone: string;
  method: 'email' | 'phone';
}

const GENERIC_RECOVERY_MESSAGE =
  'If an account matching those details exists, password recovery instructions have been dispatched.';

export class ForgotPassword {
  constructor(private emailService: EmailService) {}

  async execute(req: ForgotPasswordRequest) {
    const identifier = String(req.emailOrPhone || '').trim();
    if (!identifier) {
      return { success: true, message: GENERIC_RECOVERY_MESSAGE };
    }

    if (req.method === 'email') {
      const user = await prisma.user.findUnique({
        where: { email: identifier.toLowerCase() },
      });

      if (!user) {
        // Prevent account enumeration
        return { success: true, message: GENERIC_RECOVERY_MESSAGE };
      }

      const resetCode = generateSecureOTPCode();
      const resetToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

      const alumniProfile = await prisma.alumniProfile.findFirst({
        where: { userId: user.id },
      });

      await prisma.analyticsCache.upsert({
        where: { key: `password_reset_${user.id}` },
        update: {
          data: { resetCode, resetToken } as any,
          expiresAt,
        },
        create: {
          key: `password_reset_${user.id}`,
          data: { resetCode, resetToken } as any,
          expiresAt,
        },
      });

      if (alumniProfile) {
        await prisma.alumniProfile.update({
          where: { id: alumniProfile.id },
          data: {
            pendingVerificationCode: resetCode,
            verificationCodeExpiresAt: expiresAt,
            verificationChannel: 'PASSWORD_RESET',
          },
        });
      }

      const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${resetToken}`;
      try {
        await this.emailService.sendMail({
          to: user.email,
          subject: 'ASTU Alumni - Password Reset Request',
          text: `Your password reset code is: ${resetCode}. Or use this link: ${resetUrl}. This expires in 15 minutes.`,
          html: `<p>Hello,</p>
            <p>You requested a password reset for your ASTU account.</p>
            <p>Your reset code is: <strong>${resetCode}</strong></p>
            <p>Or click this link to reset: <a href="${resetUrl}">${resetUrl}</a></p>
            <p>This link/code expires in 15 minutes.</p>
            <p>If you did not request this, please ignore this email.</p>`,
        });
      } catch (error) {
        console.error('Failed to send password reset email:', (error as any)?.message || error);
      }

      return {
        success: true,
        message: GENERIC_RECOVERY_MESSAGE,
      };
    } else {
      const alumniProfile = await prisma.alumniProfile.findFirst({
        where: { phone: identifier },
        include: { user: true },
      });

      if (!alumniProfile || !alumniProfile.user) {
        return { success: true, message: GENERIC_RECOVERY_MESSAGE };
      }

      const resetCode = generateSecureOTPCode();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

      await prisma.alumniProfile.update({
        where: { id: alumniProfile.id },
        data: {
          pendingVerificationCode: resetCode,
          verificationCodeExpiresAt: expiresAt,
          verificationChannel: 'PASSWORD_RESET_PHONE',
        },
      });

      return {
        success: true,
        message: GENERIC_RECOVERY_MESSAGE,
      };
    }
  }
}
