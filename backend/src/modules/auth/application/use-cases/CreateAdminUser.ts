import { IUserRepository } from '../ports/IUserRepository';
import { Role } from '@prisma/client';
import { EmailService } from '../../../../core/services/EmailService';
import { generateSecureRandomPassword } from '../../../../core/utils/security.utils';
import prisma from '../../../../core/config/db';

export interface CreateAdminUserRequest {
  email: string;
  role: 'REGISTRAR' | 'DEPARTMENT_HEAD' | 'ADMIN';
  fullName?: string;
}

export class CreateAdminUser {
  constructor(private userRepo: IUserRepository, private emailService: EmailService) {}

  async execute(req: CreateAdminUserRequest, adminId: string) {
    const existingUser = await this.userRepo.findByEmail(req.email.toLowerCase());
    if (existingUser) {
      throw new Error('Email address already in use');
    }

    const tempPassword = generateSecureRandomPassword(14);
    const bcrypt = require('bcryptjs');
    const hashedPassword = await bcrypt.hash(tempPassword, 10);

    const user = await this.userRepo.create({
      email: req.email.toLowerCase(),
      password: hashedPassword,
      role: req.role as Role,
      isActive: true,
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'CREATE_USER',
        details: `${req.role} account created: ${req.email}`,
        ipAddress: 'admin-panel',
      },
    });

    await this.emailService.sendTemporaryPassword(req.email, tempPassword, req.role);

    return {
      userId: user.id,
      email: user.email,
      role: user.role,
      message: 'Account created. Temporary password sent to email. User must change password on first login.',
    };
  }
}
