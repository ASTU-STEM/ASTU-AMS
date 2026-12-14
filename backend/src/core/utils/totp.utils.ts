import crypto from 'crypto';

interface OtpEntry {
  code: string;
  expiresAt: number;
  attempts: number;
}

interface Pending2FAEntry {
  expiresAt: number;
}

const emailOtpStore = new Map<string, OtpEntry>();
const pending2FAChallengeStore = new Map<string, Pending2FAEntry>();
const MAX_OTP_ATTEMPTS = 5;

export function generateSecureOTPCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function markPending2FAChallenge(email: string, ttlMs: number = 10 * 60 * 1000) {
  const normalizedEmail = email.toLowerCase().trim();
  pending2FAChallengeStore.set(normalizedEmail, { expiresAt: Date.now() + ttlMs });
}

export function hasPending2FAChallenge(email: string): boolean {
  const normalizedEmail = email.toLowerCase().trim();
  const entry = pending2FAChallengeStore.get(normalizedEmail);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    pending2FAChallengeStore.delete(normalizedEmail);
    return false;
  }
  return true;
}

export function clearPending2FAChallenge(email: string) {
  pending2FAChallengeStore.delete(email.toLowerCase().trim());
}

export function storeEmail2FAOTP(email: string, code: string, ttlMs: number = 10 * 60 * 1000) {
  const normalizedEmail = email.toLowerCase().trim();
  emailOtpStore.set(normalizedEmail, {
    code: code.trim(),
    expiresAt: Date.now() + ttlMs,
    attempts: 0,
  });
}

export function verifyEmail2FAOTP(email: string, code: string): boolean {
  const normalizedEmail = email.toLowerCase().trim();
  const entry = emailOtpStore.get(normalizedEmail);
  if (!entry) return false;

  if (Date.now() > entry.expiresAt) {
    emailOtpStore.delete(normalizedEmail);
    return false;
  }

  entry.attempts += 1;
  if (entry.attempts > MAX_OTP_ATTEMPTS) {
    emailOtpStore.delete(normalizedEmail);
    return false;
  }

  const expectedBuf = Buffer.from(entry.code, 'utf8');
  const providedBuf = Buffer.from(String(code || '').trim(), 'utf8');
  const isValid =
    expectedBuf.length === providedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, providedBuf);

  if (isValid) {
    emailOtpStore.delete(normalizedEmail); // One-time use
    pending2FAChallengeStore.delete(normalizedEmail);
  }
  return isValid;
}

const recent2FAReauthStore = new Map<string, number>();

export function markRecent2FAReauth(userId: string): void {
  if (!userId) return;
  recent2FAReauthStore.set(userId, Date.now() + 2 * 60 * 1000);
}

export function consumeRecent2FAReauth(userId: string): boolean {
  if (!userId) return false;
  const expiresAt = recent2FAReauthStore.get(userId);
  if (!expiresAt) return false;
  recent2FAReauthStore.delete(userId);
  return Date.now() <= expiresAt;
}

// RFC 6238 Base32 Decoder
function base32Decode(base32: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  let hex = '';
  const clean = base32.toUpperCase().replace(/=+$/, '').replace(/[^A-Z2-7]/g, '');

  for (let i = 0; i < clean.length; i++) {
    const val = alphabet.indexOf(clean.charAt(i));
    if (val < 0) continue;
    bits += val.toString(2).padStart(5, '0');
  }

  for (let i = 0; i + 4 <= bits.length; i += 4) {
    const chunk = bits.substring(i, i + 4);
    hex += parseInt(chunk, 2).toString(16);
  }

  return Buffer.from(hex, 'hex');
}

// RFC 6238 TOTP Authenticator Code Verification (requires explicit per-user secret)
export function verifyTOTP(token: string, secret?: string, window: number = 1): boolean {
  try {
    if (!secret || !secret.trim()) return false;
    const cleanToken = String(token || '').trim();
    if (!/^\d{6}$/.test(cleanToken)) return false;

    const key = base32Decode(secret);
    if (key.length === 0) return false;

    const epoch = Math.floor(Date.now() / 1000);
    const currentStep = Math.floor(epoch / 30);

    for (let i = -window; i <= window; i++) {
      const step = currentStep + i;
      const buf = Buffer.alloc(8);
      buf.writeBigInt64BE(BigInt(step));

      const hmac = crypto.createHmac('sha1', key).update(buf).digest();
      const offset = hmac[hmac.length - 1] & 0xf;
      const code =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff);

      const generatedToken = (code % 1000000).toString().padStart(6, '0');
      if (crypto.timingSafeEqual(Buffer.from(generatedToken), Buffer.from(cleanToken))) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}
