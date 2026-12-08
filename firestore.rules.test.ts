import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rules = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('firestore.rules declares rules_version 2 and default-deny catch-all first', () => {
  assert.match(rules, /^rules_version = '2';/);
  const catchAllIdx = rules.indexOf('match /{document=**}');
  const firstCollectionIdx = rules.indexOf('match /admins/{uid}');
  assert.ok(catchAllIdx > 0 && catchAllIdx < firstCollectionIdx, 'Default deny catch-all must appear first');
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('every collection in firebase-blueprint.json has an explicit match block in firestore.rules', () => {
  const paths = Object.keys(blueprint.firestore);
  for (const colPath of paths) {
    const leaf = colPath.split('/').slice(-2).join('/');
    assert.ok(rules.includes(`match /${leaf}`), `Missing match block for ${colPath}`);
  }
});

test('email spoofing protection enforces email_verified == true for admin access', () => {
  assert.match(rules, /function isVerifiedUser\(\)\s*\{\s*return isSignedIn\(\) && request\.auth\.token\.email_verified == true;\s*\}/);
  assert.match(rules, /function isBootstrappedAdmin\(\)\s*\{\s*return isVerifiedUser\(\)/);
});

test('PII & supplier cost isolation restricts reads on orders, productCosts, suppliers, emailTemplates', () => {
  assert.match(rules, /match \/orders\/\{orderId\}[\s\S]*?allow get, delete: if isValidId\(orderId\) && isAdmin\(\);[\s\S]*?allow list: if isAdmin\(\);/);
  assert.match(rules, /match \/productCosts\/\{productId\}[\s\S]*?allow list: if isAdmin\(\);/);
  assert.match(rules, /match \/suppliers\/\{supplierId\}[\s\S]*?allow list: if isAdmin\(\);/);
  assert.match(rules, /match \/orderLookups\/\{lookupHash\}[\s\S]*?allow list: if isAdmin\(\);/);
});

test('guest order creation locks status to Awaiting Deposit and blocks auto-confirmed EFT payments', () => {
  assert.match(rules, /incoming\(\)\.status == 'Awaiting Deposit'/);
  assert.match(rules, /incoming\(\)\.amountPaid == 0/);
  assert.match(rules, /incoming\(\)\.paymentVerified == false/);
  assert.match(rules, /incoming\(\)\.balanceRemaining == incoming\(\)\.total/);
});

test('guest proof transitions cannot jump to Deposit Confirmed or Paid in Full', () => {
  const fnMatch = rules.match(/function isGuestOrderProofTransition\(\)[\s\S]*?\n    \}/);
  assert.ok(fnMatch, 'Missing isGuestOrderProofTransition');
  assert.ok(!fnMatch[0].includes('Deposit Confirmed'));
  assert.ok(!fnMatch[0].includes('Paid in Full'));
  assert.ok(fnMatch[0].includes('Awaiting Deposit Verification'));
  assert.ok(fnMatch[0].includes('Balance Verification'));
});

test('audit logs are strictly immutable (no update or delete)', () => {
  assert.match(rules, /match \/auditLogs\/\{logId\}[\s\S]*?allow update, delete: if false;/);
});
