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
 * The emulator requires Java 21+. When it is not running the suite is skipped
 * with an explicit message instead of silently passing.
 */
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const skip = emulator
  ? false
  : 'Firestore emulator not running (set FIRESTORE_EMULATOR_HOST or run `npm run test:rules`). Requires Java 21+.';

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
  await assertFails(setDoc(doc(db, 'paymentIdempotency/key'), { orderId: 'x' }));
});

test('order subcollections cannot be read or written by clients', { skip }, async () => {
  const guest = dbFor();
  for (const path of [
    'orders/ord_1/proofs/prf_1',
    'orders/ord_1/payments/pay_1',
    'orders/ord_1/auditLogs/log_1',
  ]) {
    await assertFails(getDoc(doc(guest, path)));
    await assertFails(setDoc(doc(guest, path), { tampered: true }));
  }
});

test('a client cannot grant itself administrator access', { skip }, async () => {
  const db = dbFor('attacker');
  await assertFails(setDoc(doc(db, 'admins/attacker'), { role: 'admin' }));
  await assertFails(getDoc(doc(db, 'admins/attacker')));
});

test('private configuration, costs, uploads, newsletter, backup archives and audit logs stay server-only', { skip }, async () => {
  const db = dbFor('user-1');
  for (const path of [
    'storeConfig/public',
    'storeConfig/banking',
    'storeConfig/integrations',
    'backupRuns/run_1',
    'backupArchives/bkp_1',
    'backupArchives/bkp_1/chunks/0001',
    'productCosts/prod-1',
    'suppliers/sup-1',
    'uploads/pop_1.png',
    'uploadBlobs/blob_1',
    'uploadBlobs/blob_1/chunks/chunk_1',
    'newsletterSubscribers/nl_1',
    'newsletterSuppressions/nl_1',
    'adminAuditLogs/alog_1',
    'auditLogs/log_1',
  ]) {
    await assertFails(getDoc(doc(db, path)));
    await assertFails(setDoc(doc(db, path), { tampered: true }));
  }
});

test('rules source denies private collections and keeps only public catalogue/legal pages readable', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.doesNotMatch(rules, /allow\s+read,\s*write:\s*if\s+true/);
  assert.doesNotMatch(rules, /allow\s+write:\s*if\s+true/);
  // ALL storeConfig documents (including public settings with private
  // compliance fields) are server-only; never readable by browsers.
  assert.match(
    rules,
    /match \/storeConfig\/\{configId\} \{[\s\S]*?allow read, write: if false;/,
  );
  assert.doesNotMatch(rules, /allow read: if configId == 'public'/);
  for (const collectionName of [
    'storeConfig',
    'orders',
    'orderLookups',
    'orderNumbers',
    'counters',
    'orderIdempotency',
    'paymentIdempotency',
    'uploads',
    'uploadBlobs',
    'backupRuns',
    'backupArchives',
    'newsletterSubscribers',
    'newsletterSuppressions',
    'productCosts',
    'suppliers',
    'adminAuditLogs',
    'admins',
    'system',
  ]) {
    const escaped = collectionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(
      rules,
      new RegExp(
        `match /${escaped}/\\{[^}]+\\}(?:/\\{[^}]+\\})?(?:/\\{[^}]+\\})? \\{[\\s\\S]*?allow read, write: if false;`,
      ),
      `expected explicit deny for ${collectionName}`,
    );
  }
});

test('store settings and private backup archives remain unreadable and unwritable by clients', { skip }, async () => {
  const guest = dbFor();
  await assertFails(getDoc(doc(guest, 'storeConfig/public')));
  await assertFails(getDoc(doc(guest, 'storeConfig/banking')));
  await assertFails(setDoc(doc(guest, 'storeConfig/public'), { contactEmail: 'attacker@example.com' }));
  await assertFails(getDoc(doc(guest, 'backupArchives/bkp_1')));
  await assertFails(getDoc(doc(guest, 'backupArchives/bkp_1/chunks/0001')));
  await assertFails(setDoc(doc(guest, 'backupRuns/run_1'), { status: 'completed' }));
});
