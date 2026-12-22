import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  generateId,
  generateTrackingCode,
  hashOrderLookup,
  sha256Hex,
  sha256HexFallback,
} from './crypto.ts';

const samples = [
  '',
  'abc',
  'XL-000001',
  'The quick brown fox jumps over the lazy dog',
  'Unicode ✨ ë ü 中文',
  'a'.repeat(1000),
];

test('pure JavaScript SHA-256 fallback matches Node crypto for varied inputs', () => {
  for (const sample of samples) {
    const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
    assert.equal(sha256HexFallback(sample), expected, `fallback mismatch for ${sample.slice(0, 20)}`);
  }
});

test('sha256Hex uses Web Crypto when available and matches the fallback', async () => {
  for (const sample of samples) {
    const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
    assert.equal(await sha256Hex(sample), expected);
  }
});

test('sha256Hex still produces correct hashes when crypto.subtle is unavailable', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  assert.ok(descriptor && descriptor.configurable, 'test environment must allow temporarily replacing crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
    });
    const expected = crypto.createHash('sha256').update('legacy-webview', 'utf8').digest('hex');
    assert.equal(await sha256Hex('legacy-webview'), expected);
    assert.equal(
      await hashOrderLookup(' xl-000001 ', ' Customer@Example.co.za '),
      crypto
        .createHash('sha256')
        .update('xlmedia:v1:XL-000001:customer@example.co.za', 'utf8')
        .digest('hex'),
    );
  } finally {
    Object.defineProperty(globalThis, 'crypto', descriptor);
  }
  assert.equal(generateId('prefix').startsWith('prefix_'), true);
  assert.match(generateTrackingCode(), /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
});
