import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  SlidingWindowRateLimiter,
  detectAllowedMimeFromMagicBytes,
  hashPasswordScrypt,
  resolveConfinedPath,
  verifyPasswordScrypt,
} from './security';

test('scrypt password hashing verifies correct password and rejects wrong password', () => {
  const hash = hashPasswordScrypt('StrongPass!2026');
  assert.ok(hash.startsWith('scrypt:'));
  assert.equal(verifyPasswordScrypt('StrongPass!2026', hash), true);
  assert.equal(verifyPasswordScrypt('WrongPass!2026', hash), false);
});

test('detectAllowedMimeFromMagicBytes inspects real headers and rejects spoofed files', () => {
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const pdfHeader = Buffer.from('%PDF-1.7\n1 0 obj', 'ascii');
  const scriptPayload = Buffer.from('<script>alert(1)</script>', 'ascii');

  assert.equal(detectAllowedMimeFromMagicBytes(pngHeader, ['image/png', 'application/pdf']), 'image/png');
  assert.equal(detectAllowedMimeFromMagicBytes(pdfHeader, ['image/png', 'application/pdf']), 'application/pdf');
  assert.equal(detectAllowedMimeFromMagicBytes(scriptPayload, ['image/png', 'image/jpeg', 'application/pdf']), null);
});

test('resolveConfinedPath blocks path traversal and disallowed extensions', () => {
  const base = path.resolve('/tmp/xl-uploads');
  assert.ok(resolveConfinedPath(base, 'proof_1234abcd.png')?.startsWith(base + path.sep));
  assert.equal(resolveConfinedPath(base, '../secret.png'), null);
  assert.equal(resolveConfinedPath(base, 'shell.html'), null);
  assert.equal(resolveConfinedPath(base, 'nested/file.png'), null);
});

test('SlidingWindowRateLimiter blocks bursts above threshold', () => {
  const limiter = new SlidingWindowRateLimiter(60_000, 2);
  assert.equal(limiter.check('127.0.0.1', 1000).allowed, true);
  assert.equal(limiter.check('127.0.0.1', 2000).allowed, true);
  const blocked = limiter.check('127.0.0.1', 3000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
  assert.equal(limiter.check('127.0.0.1', 62_000).allowed, true);
});
