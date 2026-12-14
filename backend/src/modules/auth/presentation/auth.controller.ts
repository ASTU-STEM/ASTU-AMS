import { Request, Response, NextFunction } from 'express';
import { sendSuccess } from '../../../core/utils/response.utils';
import { PrismaUserRepository } from '../infrastructure/repositories/PrismaUserRepository';
import { PrismaAuditLogRepository } from '../infrastructure/repositories/PrismaAuditLogRepository';
import { LoginUser } from '../application/use-cases/LoginUser';
import { RegisterEmployer } from '../application/use-cases/RegisterEmployer';
import { ActivateAlumni } from '../application/use-cases/ActivateAlumni';
import { RefreshToken } from '../application/use-cases/RefreshToken';
import { LogoutUser } from '../application/use-cases/LogoutUser';
import { RegisterAlumni } from '../application/use-cases/RegisterAlumni';
import { VerifyAlumniEmail } from '../application/use-cases/VerifyAlumniEmail';
import { VerifyAlumniNationalId } from '../application/use-cases/VerifyAlumniNationalId';
import { CreateAdminUser } from '../application/use-cases/CreateAdminUser';
import { ForgotPassword } from '../application/use-cases/ForgotPassword';
import { ResetPassword } from '../application/use-cases/ResetPassword';
import { StartDiditSession } from '../application/use-cases/StartDiditSession';
import { GetDiditStatus } from '../application/use-cases/GetDiditStatus';
import { SubmitManualVerification } from '../application/use-cases/SubmitManualVerification';
import { VerifyDiditSession } from '../application/use-cases/VerifyDiditSession';
import { SubmitRegistrationIssue } from '../application/use-cases/SubmitRegistrationIssue';
import { DiditService } from '../infrastructure/services/DiditService';
import { EmailService } from '../../../core/services/EmailService';
import {
  storeEmail2FAOTP,
  verifyTOTP,
  verifyEmail2FAOTP,
  generateSecureOTPCode,
  hasPending2FAChallenge,
  markRecent2FAReauth,
  consumeRecent2FAReauth,
} from '../../../core/utils/totp.utils';
import { verifyAccessToken } from '../../../core/utils/jwt.utils';
import { revokeUserSessionsBefore } from '../../../core/utils/security.utils';
import {
  loginSchema,
  activateAlumniSchema,
  refreshTokenSchema,
  registerEmployerSchema,
  registerAlumniSchema,
  verifyAlumniEmailSchema,
  verifyNationalIdSchema,
  createAdminUserSchema,
  submitManualVerificationSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from './auth.validation';

const userRepository = new PrismaUserRepository();
const auditLogRepository = new PrismaAuditLogRepository();
const emailService = new EmailService();

export class AuthController {
  static async login(req: Request, res: Response, next: NextFunction) {
    try {
      const parsedData = loginSchema.parse(req.body);
      const useCase = new LoginUser(userRepository, auditLogRepository);
      const result = await useCase.execute(parsedData, req.ip || 'unknown');
      return sendSuccess(res, 'Login successful', result);
    } catch (err) {
      next(err);
    }
  }

  static async employerLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const parsedData = loginSchema.parse({ ...req.body, isEmployerLoginFlow: true });
      const useCase = new LoginUser(userRepository, auditLogRepository);
      const result = await useCase.execute(parsedData, req.ip || 'unknown');
      return sendSuccess(res, 'Employer login successful', result);
    } catch (err) {
      next(err);
    }
  }

  static async registerEmployer(req: Request, res: Response, next: NextFunction) {
    try {
      const parsedData = registerEmployerSchema.parse(req.body);
      const useCase = new RegisterEmployer(userRepository, auditLogRepository, emailService);
      const result = await useCase.execute(parsedData, req.ip || 'unknown');
      return sendSuccess(res, 'Employer registration submitted successfully! Please wait for admin approval.', result, 201);
    } catch (err) {
      next(err);
    }
  }

  static async activateAlumni(req: Request, res: Response, next: NextFunction) {
    try {
      const parsedData = activateAlumniSchema.parse(req.body);
      const useCase = new ActivateAlumni(userRepository, auditLogRepository);
      await useCase.execute(parsedData, req.ip || 'unknown');
      return sendSuccess(res, 'Account activated successfully! You can now login.', null);
    } catch (err) {
      next(err);
    }
  }

  static async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const { refreshToken } = refreshTokenSchema.parse(req.body);
      const useCase = new RefreshToken(userRepository);
      const result = await useCase.execute(refreshToken);
      return sendSuccess(res, 'Token refreshed successfully', result);
    } catch (err) {
      next(err);
    }
  }

  static async logout(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = (req as any).user?.userId;
      const rawToken = (req as any).rawAccessToken;
      const useCase = new LogoutUser(auditLogRepository);
      await useCase.execute(userId, req.ip || 'unknown', rawToken);
      return sendSuccess(res, 'Logout successful', null);
    } catch (err) {
      next(err);
    }
  }

  // Alumni Registration Flow
  static async registerAlumni(req: Request, res: Response, next: NextFunction) {
    try {
      const parsedData = registerAlumniSchema.parse(req.body);
      const useCase = new RegisterAlumni(userRepository, emailService);
      const result = await useCase.execute(parsedData);
      return sendSuccess(res, result.message, result, 201);
    } catch (err) {
      next(err);
    }
  }

  static async verifyAlumniEmail(req: Request, res: Response, next: NextFunction) {
    try {
      const parsedData = verifyAlumniEmailSchema.parse(req.body);
      const useCase = new VerifyAlumniEmail(userRepository);
      const result = await useCase.execute(parsedData);
      return sendSuccess(res, 'Alumni email verified and account activated.', result);
    } catch (err) {
      next(err);
    }
  }

  static async verifyAlumniNationalId(req: Request, res: Response, next: NextFunction) {
    try {
      const parsedData = verifyNationalIdSchema.parse(req.body);
      const diditSvc = new DiditService();
      const useCase = new VerifyAlumniNationalId(userRepository);
      const result = await useCase.execute(parsedData, diditSvc);
      return sendSuccess(res, 'National ID verified and account activated.', result);
    } catch (err) {
      next(err);
    }
  }

  // Submit Registration Issue
  static async submitRegistrationIssue(req: Request, res: Response, next: NextFunction) {
    try {
      const fileObj = req.files && (req.files as any)['identificationDocument']
        ? (req.files as any)['identificationDocument'][0]
        : null;

      let identificationUrl: string | null = null;
      if (fileObj) {
        const normPath = fileObj.path.replace(/\\/g, '/');
        const match = normPath.match(/uploads\/.*/i);
        identificationUrl = match ? match[0] : `uploads/VerificationDocument/${fileObj.filename}`;
      }

      if (!identificationUrl) {
        throw new Error('Identification document is required.');
      }

      const useCase = new SubmitRegistrationIssue(emailService);
      const result = await useCase.execute({
        ...req.body,
        identificationUrl
      });
      return sendSuccess(res, 'Registration issue submitted successfully. We will notify you once verified.', result, 201);
    } catch (err) {
      next(err);
    }
  }

  // Admin: Create Registrar/Department Head Account
  static async adminCreateUser(req: Request, res: Response, next: NextFunction) {
    try {
      const adminId = (req as any).user?.userId;
      const parsedData = createAdminUserSchema.parse(req.body);
      const useCase = new CreateAdminUser(userRepository, emailService);
      const result = await useCase.execute(parsedData, adminId);
      return sendSuccess(res, 'User account created successfully.', result, 201);
    } catch (err) {
      next(err);
    }
  }

  // Forgot Password / Reset Password
  static async forgotPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = forgotPasswordSchema.parse(req.body);
      const useCase = new ForgotPassword(emailService);
      const result = await useCase.execute({ emailOrPhone: parsed.identifier, method: parsed.method });
      return sendSuccess(res, result.message, result);
    } catch (err) {
      next(err);
    }
  }

  static async resetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = resetPasswordSchema.parse(req.body);
      const useCase = new ResetPassword();
      const result = await useCase.execute({ token: parsed.token, newPassword: parsed.newPassword });
      return sendSuccess(res, result.message, result);
    } catch (err) {
      next(err);
    }
  }

  // Didit Verification Flow
  static async startDiditSession(req: Request, res: Response, next: NextFunction) {
    try {
      const { studentId } = req.body;
      if (!studentId) throw new Error('Student ID is required');
      const useCase = new StartDiditSession();
      const result = await useCase.execute(studentId);
      return sendSuccess(res, result.message, result);
    } catch (err) {
      next(err);
    }
  }

  static async getDiditStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const { sessionId } = req.params;
      if (!sessionId) throw new Error('Session ID is required');
      const useCase = new GetDiditStatus();
      const result = await useCase.execute(sessionId);
      return sendSuccess(res, result.message, result);
    } catch (err) {
      next(err);
    }
  }

  // Manual Verification Upload
  static async submitManualVerification(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = submitManualVerificationSchema.parse(req.body);
      const files = req.files as Express.Multer.File[];
      const fileUrls = files?.map(f => f.filename) || [];

      const useCase = new SubmitManualVerification(emailService);
      const result = await useCase.execute({
        studentId: parsed.studentId,
        fullName: parsed.fullName,
        graduationYear: parsed.graduationYear,
        country: parsed.country,
        contactEmail: parsed.contactEmail,
        phone: parsed.phone,
        documentType: parsed.documentType,
        notes: parsed.notes,
        fileUrls,
      });
      return sendSuccess(res, result.message, result);
    } catch (err) {
      next(err);
    }
  }

  // Didit Verification — compare National ID name against AlumniProfile
  static async verifyDiditSession(req: Request, res: Response, next: NextFunction) {
    try {
      const { sessionId, nationalIdName } = req.body;
      if (!sessionId || !nationalIdName) {
        throw new Error('Session ID and National ID name are required.');
      }
      const useCase = new VerifyDiditSession();
      const result = await useCase.execute(sessionId, nationalIdName);
      return sendSuccess(res, result.message, result);
    } catch (err) {
      next(err);
    }
  }

  // Send 2FA Verification Code via Email
  static async send2FAOTP(req: Request, res: Response, next: NextFunction) {
    try {
      const { email } = req.body;
      if (!email || typeof email !== 'string') {
        return res.status(400).json({ success: false, message: 'Email address is required' });
      }
      const normalizedEmail = email.toLowerCase().trim();

      // Require either a valid logged-in session or an active pending-2FA login challenge for this email
      let authorized = hasPending2FAChallenge(normalizedEmail);
      const authHeader = req.headers.authorization;
      if (!authorized && authHeader && authHeader.startsWith('Bearer ')) {
        try {
          const decoded = verifyAccessToken(authHeader.split(' ')[1]);
          if (decoded.userId) {
            const resolved = (await emailService.resolveUserDeliveryEmail(decoded.userId))?.toLowerCase().trim();
            if (decoded.email?.toLowerCase().trim() === normalizedEmail || resolved === normalizedEmail) {
              authorized = true;
            }
          }
        } catch {
          authorized = false;
        }
      }

      if (!authorized) {
        return res.status(401).json({ success: false, message: 'Unauthorized 2FA OTP request' });
      }

      const otpCode = generateSecureOTPCode();
      storeEmail2FAOTP(normalizedEmail, otpCode);
      await emailService.send2FAVerificationCode(normalizedEmail, otpCode);

      return sendSuccess(res, `2FA verification code sent to ${normalizedEmail}`, {
        email: normalizedEmail,
        codeSent: true,
      });
    } catch (err) {
      next(err);
    }
  }

  // Verify 2FA Setup Code (Authenticated user verifying Email OTP or per-user TOTP)
  static async verify2FACode(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = (req as any).user?.userId;
      const { email, code } = req.body;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
      }
      if (!code || !email) {
        return res.status(400).json({ success: false, message: 'Email address and verification code are required' });
      }

      const normalizedEmail = String(email).toLowerCase().trim();
      const resolved = (await emailService.resolveUserDeliveryEmail(userId))?.toLowerCase().trim();
      const tokenEmail = String((req as any).user?.email || '').toLowerCase().trim();
      if (normalizedEmail !== tokenEmail && normalizedEmail !== resolved) {
        return res.status(403).json({ success: false, message: 'Cannot verify 2FA code for another account' });
      }

      const prisma = require('../../../core/config/db').default;
      const user = await prisma.user.findUnique({ where: { id: userId } });
      const isTotpValid = verifyTOTP(code, (user as any)?.totpSecret);
      const isEmailOtpValid = verifyEmail2FAOTP(normalizedEmail, code);

      if (!isTotpValid && !isEmailOtpValid) {
        return res.status(400).json({ success: false, message: 'Invalid 2FA verification code. Please check the code and try again.' });
      }

      markRecent2FAReauth(userId);
      return sendSuccess(res, '2FA verification code valid', { valid: true });
    } catch (err) {
      next(err);
    }
  }

  // Change Password
  static async changePassword(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = (req as any).user?.userId;
      const { currentPassword, newPassword } = req.body;

      if (!userId) {
        return res.status(401).json({ success: false, message: 'Unauthorized authentication' });
      }
      if (!currentPassword || typeof currentPassword !== 'string') {
        return res.status(400).json({ success: false, message: 'Current password is required' });
      }
      if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
        return res.status(400).json({ success: false, message: 'New password must be at least 8 characters and include letters and numbers' });
      }

      const bcrypt = require('bcryptjs');
      const prisma = require('../../../core/config/db').default;

      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) {
        return res.status(404).json({ success: false, message: 'User account not found' });
      }

      const isMatch = await bcrypt.compare(currentPassword, user.password);
      if (!isMatch) {
        return res.status(400).json({ success: false, message: 'Current password is incorrect' });
      }

      const hashedPassword = await bcrypt.hash(newPassword, 10);
      await prisma.user.update({
        where: { id: userId },
        data: { password: hashedPassword }
      });

      // Revoke older sessions upon password change
      const nowSec = Math.floor(Date.now() / 1000);
      revokeUserSessionsBefore(user.id, nowSec);
      revokeUserSessionsBefore(user.email, nowSec);

      await auditLogRepository.create({
        userId: user.id,
        action: 'CHANGE_PASSWORD',
        details: 'Password changed and prior sessions invalidated',
        ipAddress: req.ip || 'unknown',
      });

      return sendSuccess(res, 'Password changed successfully!', { updated: true });
    } catch (err) {
      next(err);
    }
  }

  static async toggle2FA(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
      }

      const { enabled, currentPassword, password, code, twoFactorCode } = req.body;
      const isEnabled = Boolean(enabled);
      const prisma = require('../../../core/config/db').default;

      if (!isEnabled) {
        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
          return res.status(404).json({ success: false, message: 'User account not found' });
        }
        const suppliedPassword = currentPassword || password;
        const suppliedCode = code || twoFactorCode;
        let reauthenticated = consumeRecent2FAReauth(userId);
        if (!reauthenticated && suppliedPassword) {
          const bcrypt = require('bcryptjs');
          reauthenticated = await bcrypt.compare(suppliedPassword, user.password);
        }
        if (!reauthenticated && suppliedCode) {
          const resolvedEmail = (await emailService.resolveUserDeliveryEmail(userId)) || user.email;
          reauthenticated = verifyEmail2FAOTP(resolvedEmail, suppliedCode) || verifyTOTP(suppliedCode, (user as any)?.totpSecret);
        }
        if (!reauthenticated) {
          return res.status(403).json({
            success: false,
            message: 'Current password or valid 2FA verification code is required to disable 2FA.',
          });
        }
      }

      await prisma.user.update({
        where: { id: userId },
        data: { twoFactorEnabled: isEnabled }
      });

      const alumniProfile = await prisma.alumniProfile.findUnique({ where: { userId } }).catch(() => null);
      if (alumniProfile) {
        const existingPrefs = (alumniProfile.preferences as any) || {};
        await prisma.alumniProfile.update({
          where: { userId },
          data: {
            preferences: { ...existingPrefs, twoFactorEnabled: isEnabled }
          }
        }).catch(() => null);
      }

      return sendSuccess(res, isEnabled ? '2FA protection enabled successfully' : '2FA protection disabled', { twoFactorEnabled: isEnabled });
    } catch (err) {
      next(err);
    }
  }
}
