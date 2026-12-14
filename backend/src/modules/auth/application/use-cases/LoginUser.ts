import { IUserRepository } from '../ports/IUserRepository';
import { IAuditLogRepository } from '../ports/IAuditLogRepository';
import { InvalidCredentialsError, AccountPendingApprovalError } from '../../domain/errors/AuthErrors';
import bcrypt from 'bcryptjs';
import {
  generateAccessToken,
  generateRefreshToken,
  generateTwoFactorChallengeToken,
  verifyTwoFactorChallengeToken,
} from '../../../../core/utils/jwt.utils';
import {
  verifyTOTP,
  verifyEmail2FAOTP,
  storeEmail2FAOTP,
  generateSecureOTPCode,
  markPending2FAChallenge,
} from '../../../../core/utils/totp.utils';
import { Role } from '@prisma/client';
import { EmailService } from '../../../../core/services/EmailService';
import prisma from '../../../../core/config/db';

export class LoginUser {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly auditLogRepository: IAuditLogRepository
  ) {}

  async execute(data: any, ipAddress: string) {
    let user: any = null;
    let verifiedByChallengeToken = false;

    if (data.twoFactorToken && data.twoFactorCode) {
      try {
        const challenge = verifyTwoFactorChallengeToken(data.twoFactorToken);
        user = await this.userRepository.findById(challenge.userId);
        verifiedByChallengeToken = Boolean(user);
      } catch {
        throw new InvalidCredentialsError();
      }
    } else {
      const identifier = data.emailOrStudentId?.trim();
      if (!identifier || !data.password) {
        throw new InvalidCredentialsError();
      }

      if (identifier.includes('@')) {
        user = await this.userRepository.findByEmail(identifier.toLowerCase());
      } else {
        const profile = await prisma.alumniProfile.findUnique({
          where: { studentId: identifier },
          include: { user: true },
        });
        if (profile?.user) {
          user = profile.user;
        }
      }
    }

    if (!user) {
      throw new InvalidCredentialsError();
    }

    if (!user.isActive) {
      throw new AccountPendingApprovalError();
    }

    if (data.isEmployerLoginFlow && user.role !== Role.EMPLOYER) {
      throw new InvalidCredentialsError();
    }

    // Password verification (required unless already authenticated via short-lived 2FA challenge token)
    if (!verifiedByChallengeToken) {
      const isPasswordValid = await bcrypt.compare(data.password, user.password as string);
      if (!isPasswordValid) {
        throw new InvalidCredentialsError();
      }
    }

    // Check 2FA enablement across all profiles & roles
    let is2FAEnabled = false;

    const alumniProfile = await prisma.alumniProfile.findUnique({
      where: { userId: user.id }
    }).catch(() => null);

    if (alumniProfile) {
      const prefs = (alumniProfile.preferences as any) || {};
      if (prefs.twoFactorEnabled) is2FAEnabled = true;
    }

    const employerProfile = await prisma.employerProfile.findUnique({
      where: { userId: user.id }
    }).catch(() => null);

    if (employerProfile) {
      if ((employerProfile as any).twoFactorEnabled || (employerProfile as any).is2FAEnabled) {
        is2FAEnabled = true;
      }
    }

    if ((user as any).twoFactorEnabled) {
      is2FAEnabled = true;
    }

    if (is2FAEnabled) {
      const emailService = new EmailService();
      const deliveryEmail = await emailService.resolveUserDeliveryEmail(user.id);
      const targetEmail = deliveryEmail || user.email;

      if (!data.twoFactorCode) {
        const otpCode = generateSecureOTPCode();
        storeEmail2FAOTP(targetEmail, otpCode);
        markPending2FAChallenge(targetEmail);
        await emailService.send2FAVerificationCode(targetEmail, otpCode);

        const twoFactorToken = generateTwoFactorChallengeToken({
          userId: user.id,
          email: user.email,
          role: user.role as Role,
        });

        return {
          requires2FA: true,
          email: targetEmail,
          twoFactorToken,
          message: 'Two-Factor Authentication required. Verification code sent to your email.',
        };
      }

      const isTotpValid = verifyTOTP(data.twoFactorCode, (user as any).totpSecret);
      const isEmailOtpValid = verifyEmail2FAOTP(targetEmail, data.twoFactorCode);

      if (!isTotpValid && !isEmailOtpValid) {
        throw new InvalidCredentialsError();
      }
    }

    // 4. Admin Profile
    const adminProfile = await prisma.adminProfile.findUnique({
      where: { userId: user.id }
    }).catch(() => null);

    const payload = { userId: user.id, email: user.email, role: user.role as Role };
    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    await this.auditLogRepository.create({
      userId: user.id,
      action: data.isEmployerLoginFlow ? 'EMPLOYER_LOGIN' : 'LOGIN',
      details: 'User logged in successfully',
      ipAddress,
    });

    let displayName = (user as any).firstName
      ? `${(user as any).firstName} ${(user as any).lastName || ''}`.trim()
      : user.email.split('@')[0];

    if (alumniProfile?.fullName) {
      displayName = alumniProfile.fullName;
    } else if (employerProfile?.companyName) {
      displayName = employerProfile.companyName;
    } else if (adminProfile?.firstName) {
      displayName = `${adminProfile.firstName} ${adminProfile.lastName}`.trim();
    } else if (user.role === Role.SUPER_ADMIN) {
      displayName = 'Super Admin';
    } else if (user.role === Role.ADMIN) {
      displayName = 'ICT Administrator';
    } else if (user.role === Role.REGISTRAR) {
      displayName = 'Office of Registrar';
    } else if (user.role === Role.DEPARTMENT_HEAD) {
      displayName = 'Department Head';
    } else if (user.role === Role.ALUMNI_OFFICE) {
      displayName = 'CMS Manager';
    }

    const firstName = adminProfile?.firstName || (user as any).firstName || (displayName ? displayName.split(' ')[0] : undefined);
    const lastName = adminProfile?.lastName || (user as any).lastName || (displayName ? displayName.split(' ').slice(1).join(' ') : undefined);

    let userDepartment = (user as any).department;
    if (user.role === Role.DEPARTMENT_HEAD) {
      const headProfile = await prisma.departmentHeadProfile.findUnique({
        where: { userId: user.id },
        include: { department: true } as any
      }).catch(() => null);

      if ((headProfile as any)?.department?.name) {
        userDepartment = (headProfile as any).department.name;
      } else {
        const email = user.email.toLowerCase();
        if (email.includes('swe') || email.includes('software')) userDepartment = 'Software Engineering';
        else if (email.includes('ece') || email.includes('electrical')) userDepartment = 'Electrical and Computer Engineering';
        else if (email.includes('meg') || email.includes('mechanical')) userDepartment = 'Mechanical Engineering';
        else if (email.includes('cve') || email.includes('civil')) userDepartment = 'Civil Engineering';
        else if (email.includes('che') || email.includes('chemical')) userDepartment = 'Chemical Engineering';
        else if (email.includes('geo') || email.includes('geology')) userDepartment = 'Applied Geology';
        else userDepartment = userDepartment || 'Computer Science';
      }
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        name: displayName,
        fullName: displayName,
        firstName: firstName || undefined,
        lastName: lastName || undefined,
        department: userDepartment || undefined,
        alumniProfile: alumniProfile ? { id: alumniProfile.id, fullName: alumniProfile.fullName } : undefined,
        employerProfile: employerProfile ? { id: employerProfile.id, companyName: employerProfile.companyName } : undefined,
      },
      token: accessToken,
      refreshToken,
    };
  }
}
