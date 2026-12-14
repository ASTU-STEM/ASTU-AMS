import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';

/**
 * Escapes HTML special characters to prevent HTML / XSS injection in email templates & exports.
 */
export function sanitizeHtml(input: unknown): string {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
}

/**
 * Neutralizes CSV/Excel formula injection (DDE / spreadsheet macro formulas).
 */
export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Masks sensitive secret values when returning config summaries to API clients.
 */
export function maskSecret(secret: unknown): string {
  const str = String(secret ?? '').trim();
  if (!str) return '';
  if (str.length <= 6) return '********';
  return `${str.slice(0, 3)}••••••••${str.slice(-2)}`;
}

/**
 * Checks whether an IPv4/IPv6 address belongs to loopback, link-local, RFC1918 private, or multicast/unspecified space.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (normalized.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }

  const family = net.isIP(normalized);
  if (family === 4) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (family === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
      return true;
    }
    return false;
  }

  return true;
}

/**
 * Validates external URLs against SSRF (blocks non-HTTP(S), credentials in URL, localhost, private/metadata IPs).
 */
export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP/HTTPS protocols are permitted.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are not permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    host.endsWith('.local') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Internal or localhost hosts are blocked.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or reserved IP addresses are blocked.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true }).catch(() => []);
  if (records.length === 0) {
    throw new Error('Hostname could not be resolved.');
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('Destination resolves to a private or reserved network address.');
    }
  }

  return parsed;
}

/**
 * Sanitizes upload or download filenames to prevent HTTP header injection and path traversal.
 */
export function sanitizeDownloadFilename(name: string, fallback = 'download.dat'): string {
  const base = String(name || '').replace(/[\r\n"\\\/]+/g, '_').replace(/[^\w.\- ]+/g, '_').trim();
  if (!base || base === '.' || base === '..') return fallback;
  return base.slice(0, 120);
}

// =========================================================================
// Token & Session Revocation Store (bounded in-memory + DB sync support)
// =========================================================================

const revokedTokenJtis = new Map<string, number>(); // jti -> expiresAtMs
const revokedUserBeforeSec = new Map<string, number>(); // userId/email -> epoch seconds

export function revokeTokenJti(jti: string, ttlMs: number = 24 * 60 * 60 * 1000) {
  if (!jti) return;
  const now = Date.now();
  // Prune expired entries periodically
  if (revokedTokenJtis.size > 5000) {
    for (const [k, exp] of revokedTokenJtis.entries()) {
      if (exp < now) revokedTokenJtis.delete(k);
    }
  }
  revokedTokenJtis.set(jti, now + ttlMs);
}

export function isTokenJtiRevoked(jti?: string): boolean {
  if (!jti) return false;
  const exp = revokedTokenJtis.get(jti);
  if (!exp) return false;
  if (Date.now() > exp) {
    revokedTokenJtis.delete(jti);
    return false;
  }
  return true;
}

export function revokeUserSessionsBefore(identifier: string, epochSec: number = Math.floor(Date.now() / 1000)) {
  if (!identifier) return;
  revokedUserBeforeSec.set(identifier.toLowerCase().trim(), epochSec);
}

export function getUserRevokedBefore(userId?: string, email?: string): number {
  const byId = userId ? revokedUserBeforeSec.get(userId.toLowerCase().trim()) || 0 : 0;
  const byEmail = email ? revokedUserBeforeSec.get(email.toLowerCase().trim()) || 0 : 0;
  return Math.max(byId, byEmail);
}

/**
 * Generates a cryptographically secure random password.
 */
export function generateSecureRandomPassword(length: number = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*()-_=+';
  const all = upper + lower + digits + symbols;
  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];
  for (let i = chars.length; i < length; i++) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
