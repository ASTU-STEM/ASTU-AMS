import { IAuditLogRepository } from '../ports/IAuditLogRepository';
import { verifyAccessToken } from '../../../../core/utils/jwt.utils';
import { revokeTokenJti } from '../../../../core/utils/security.utils';

export class LogoutUser {
  constructor(private readonly auditLogRepository: IAuditLogRepository) {}

  async execute(userId: string | undefined, ipAddress: string, rawToken?: string) {
    if (rawToken) {
      try {
        const decoded = verifyAccessToken(rawToken);
        if (decoded.jti) {
          revokeTokenJti(decoded.jti);
        }
      } catch {
        // Ignore already expired tokens
      }
    }

    if (userId) {
      await this.auditLogRepository.create({
        userId,
        action: 'LOGOUT',
        details: 'User logged out',
        ipAddress,
      });
    }
    return true;
  }
}
