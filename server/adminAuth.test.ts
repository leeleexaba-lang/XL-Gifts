import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAdminClaims, type AdminClaims } from './adminAuth.ts';

const allowlist = new Set(['owner@xlmedia.co.za']);

function claims(overrides: Partial<AdminClaims>): AdminClaims {
  return { uid: 'uid-1', email: 'owner@xlmedia.co.za', email_verified: true, ...overrides };
}

test('a signed-in verified allowlisted account is authorised', () => {
  const decision = evaluateAdminClaims(claims({}), allowlist, false);
  assert.equal(decision.ok, true);
  if (decision.ok) assert.equal(decision.principal.email, 'owner@xlmedia.co.za');
});

test('an anonymous request is rejected with 401', () => {
  const decision = evaluateAdminClaims(null, allowlist, false);
  assert.equal(decision.ok, false);
  if (!decision.ok) assert.equal(decision.status, 401);
});

test('an authenticated but non-allowlisted Google user is rejected', () => {
  const decision = evaluateAdminClaims(claims({ email: 'stranger@gmail.com' }), allowlist, false);
  assert.equal(decision.ok, false);
  if (!decision.ok) assert.equal(decision.status, 403);
});

test('an unverified email is rejected even when allowlisted', () => {
  const decision = evaluateAdminClaims(claims({ email_verified: false }), allowlist, false);
  assert.equal(decision.ok, false);
  if (!decision.ok) assert.equal(decision.status, 403);
});

test('an account without an email is rejected', () => {
  const decision = evaluateAdminClaims(claims({ email: undefined }), allowlist, false);
  assert.equal(decision.ok, false);
});

test('an admins/{uid} document grants access without an allowlist entry', () => {
  const decision = evaluateAdminClaims(claims({ email: 'staff@xlmedia.co.za' }), allowlist, true);
  assert.equal(decision.ok, true);
});

test('allowlist comparison is case-insensitive', () => {
  const decision = evaluateAdminClaims(claims({ email: 'OWNER@XLMedia.co.za' }), allowlist, false);
  assert.equal(decision.ok, true);
});
