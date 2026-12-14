import { IUserRepository } from '../ports/IUserRepository';
import { InvalidTokenError } from '../../domain/errors/AuthErrors';
import { verifyRefreshToken, generateAccessToken, generateRefreshToken } from '../../../../core/utils/jwt.utils';
import { isTokenJtiRevoked, revokeTokenJti, getUserRevokedBefore } from '../../../../core/utils/security.utils';
import { Role } from '@prisma/client';

export class RefreshToken {
  constructor(private readonly userRepository: IUserRepository) {}

  async execute(refreshToken: string) {
    if (!refreshToken || typeof refreshToken !== 'string') {
      throw new InvalidTokenError();
    }

    try {
      const decoded = verifyRefreshToken(refreshToken);

      if (isTokenJtiRevoked(decoded.jti)) {
        throw new InvalidTokenError();
      }

      const revokedBefore = getUserRevokedBefore(decoded.userId, decoded.email);
      if (revokedBefore > 0 && (decoded.iat || 0) <= revokedBefore) {
        throw new InvalidTokenError();
      }

      const user = await this.userRepository.findById(decoded.userId);
      if (!user || !user.isActive) {
        throw new InvalidTokenError();
      }

      // Rotate refresh token: revoke the consumed JTI to prevent reuse
      if (decoded.jti) {
        revokeTokenJti(decoded.jti, 7 * 24 * 60 * 60 * 1000);
      }

      const payload = { userId: user.id, email: user.email, role: user.role as Role };
      const newAccessToken = generateAccessToken(payload);
      const newRefreshToken = generateRefreshToken(payload);

      return { accessToken: newAccessToken, refreshToken: newRefreshToken };
    } catch {
      throw new InvalidTokenError();
    }
  }
}
