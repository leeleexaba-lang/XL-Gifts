import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';

/**
 * These tests exercise the deployed rules against the Firestore emulator.
 * The emulator requires Java 11+. When it is not running the suite is skipped
 * with an explicit message instead of silently passing.
 */
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const skip = emulator
  ? false
  : 'Firestore emulator not running (set FIRESTORE_EMULATOR_HOST or run `npm run test:rules`). Requires Java 11+.';

let env: RulesTestEnvironment | null = null;

before(async () => {
  if (!emulator) return;
  const [host, port] = emulator.split(':');
  env = await initializeTestEnvironment({
    projectId: 'xl-media-rules-test',
    firestore: {
      rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host,
      port: Number(port),
    },
  });
});

after(async () => {
  await env?.cleanup();
});

function dbFor(uid?: string) {
  assert.ok(env);
  return uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore();
}

test('rules file is present and versioned', { skip }, () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /^rules_version = '2';/);
  assert.match(rules, /allow read, write: if false;/);
});

test('public catalogue is readable by anyone', { skip }, async () => {
  const db = dbFor();
  await assertSucceeds(getDoc(doc(db, 'products/prod-1')));
  await assertSucceeds(getDoc(doc(db, 'departments/dept-1')));
});

test('clients cannot write the catalogue', { skip }, async () => {
  const db = dbFor();
  await assertFails(setDoc(doc(db, 'products/prod-1'), { name: 'tampered' }));
  const admin = dbFor('admin-uid');
  await assertFails(setDoc(doc(admin, 'products/prod-1'), { name: 'tampered' }));
});

test('orders and order lookups are unreadable and un-writable by clients', { skip }, async () => {
  const guest = dbFor();
  await assertFails(getDoc(doc(guest, 'orders/ord_1')));
  await assertFails(setDoc(doc(guest, 'orders/ord_1'), { orderNumber: 'XL-999999' }));

  const signedIn = dbFor('user-1');
  await assertFails(getDoc(doc(signedIn, 'orders/ord_1')));
  await assertFails(getDoc(doc(signedIn, 'orderLookups/abc')));
});

test('order numbering internals cannot be touched by clients', { skip }, async () => {
  const db = dbFor('user-1');
  await assertFails(setDoc(doc(db, 'counters/orders'), { value: 1 }));
  await assertFails(setDoc(doc(db, 'orderNumbers/XL-000001'), { orderId: 'x' }));
  await assertFails(setDoc(doc(db, 'orderIdempotency/key'), { orderId: 'x' }));
});

test('a client cannot grant itself administrator access', { skip }, async () => {
  const db = dbFor('attacker');
  await assertFails(setDoc(doc(db, 'admins/attacker'), { role: 'admin' }));
  await assertFails(getDoc(doc(db, 'admins/attacker')));
});

test('private configuration, costs, uploads and audit logs stay server-only', { skip }, async () => {
  const db = dbFor('user-1');
  await assertFails(getDoc(doc(db, 'storeConfig/integrations')));
  await assertFails(getDoc(doc(db, 'productCosts/prod-1')));
  await assertFails(getDoc(doc(db, 'suppliers/sup-1')));
  await assertFails(getDoc(doc(db, 'uploads/pop_1.png')));
  await assertFails(getDoc(doc(db, 'auditLogs/log_1')));
  await assertFails(setDoc(doc(db, 'auditLogs/log_1'), { action: 'forged' }));
});

test('public storefront settings remain readable', { skip }, async () => {
  const db = dbFor();
  await assertSucceeds(getDoc(doc(db, 'storeConfig/public')));
  await assertSucceeds(getDoc(doc(db, 'storeConfig/banking')));
});
