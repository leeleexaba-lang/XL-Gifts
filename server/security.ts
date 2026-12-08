import crypto from 'node:crypto';
import path from 'node:path';

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly windowMs: number,
    private readonly maxRequests: number,
  ) {}

  check(key: string, now = Date.now()): RateLimitDecision {
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.hits.set(key, recent);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    recent.push(now);
    this.hits.set(key, recent);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSeconds: 0,
    };
  }
}

export function hashPasswordScrypt(password: string): string {
  if (password.length < 8 || password.length > 200) {
    throw new Error('Password must be between 8 and 200 characters.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    const pad = Buffer.alloc(bufA.length);
    crypto.timingSafeEqual(bufA, pad);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function detectAllowedMimeFromMagicBytes(
  buffer: Buffer,
  allowed: ReadonlyArray<'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf'>,
): 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf' | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return allowed.includes('image/png') ? 'image/png' : null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return allowed.includes('image/jpeg') ? 'image/jpeg' : null;
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return allowed.includes('image/webp') ? 'image/webp' : null;
  }

  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return allowed.includes('application/pdf') ? 'application/pdf' : null;
  }

  return null;
}

export function mimeToExtension(mime: string): string {
  switch (mime) {
    case 'image/png':
      return '.png';
    case 'image/jpeg':
      return '.jpg';
    case 'image/webp':
      return '.webp';
    case 'application/pdf':
      return '.pdf';
    default:
      return '.bin';
  }
}

export function resolveConfinedPath(baseDir: string, fileId: string): string | null {
  if (!/^[a-zA-Z0-9_\-]+\.(png|jpg|webp|pdf)$/.test(fileId)) {
    return null;
  }
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, fileId);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    return null;
  }
  return resolved;
}

export function sanitizeDisplayFilename(raw: string): string {
  const cleaned = path.basename(raw || 'upload').replace(/[^a-zA-Z0-9._\- ]+/g, '_').trim();
  return cleaned.slice(0, 120) || 'document';
}

export function sha256HexServer(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function generateTrackingCodeServer(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
    if (i === 3) out += '-';
  }
  return out;
}

export interface AdminSession {
  token: string;
  actor: string;
  createdAt: number;
  expiresAt: number;
}

export class InMemorySessionStore {
  private readonly sessions = new Map<string, AdminSession>();

  create(actor: string, ttlMs = 8 * 60 * 60 * 1000): AdminSession {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const session: AdminSession = {
      token,
      actor,
      createdAt: now,
      expiresAt: now + ttlMs,
    };
    this.sessions.set(token, session);
    return session;
  }

  verify(token: string | undefined): AdminSession | null {
    if (!token) return null;
    const session = this.sessions.get(token);
    if (!session) return null;
    if (Date.now() > session.expiresAt) {
      this.sessions.delete(token);
      return null;
    }
    return session;
  }

  revoke(token: string | undefined): void {
    if (!token) return;
    this.sessions.delete(token);
  }
}
