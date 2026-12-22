import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { LocalDocumentStore } from './store/localStoreAdapter.ts';
import { StoreError } from './store/types.ts';
import {
  BACKUP_CONFIRMATION_PHRASE,
  BACKUP_FORMAT,
  buildBackupPayload,
  decryptBackup,
  encryptBackup,
  restoreBackup,
  summariseRestore,
  type BackupPayload,
} from './backup.ts';
import { createApp } from './app.ts';
import { createAdminAuth } from './adminAuth.ts';
import { createFileStorage } from './fileStorage.ts';
import { CatalogueService } from './services/catalogue.ts';
import { OrderService } from './services/orders.ts';

const PASSPHRASE = 'correct horse battery staple';
const ACTOR = 'owner@xlmedia.co.za';

async function seedBackupFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-backup-'));
  const store = new LocalDocumentStore(path.join(dir, 'store.json'));
  await store.set('products/prod_1', { id: 'prod_1', name: 'Backup Product', price: 250 });
  await store.set('departments/dept_1', { id: 'dept_1', name: 'Backup Dept' });
  await store.set('productCosts/prod_1', { productId: 'prod_1', unitCost: 100, notes: 'private' });
  await store.set('suppliers/sup_1', { id: 'sup_1', name: 'Private Supplier' });
  await store.set('storeConfig/public', { id: 'public', storeName: 'XL Media' });
  await store.set('storeConfig/banking', { id: 'banking', bankName: 'Test Bank' });
  await store.set('orders/ord_1', {
    id: 'ord_1',
    orderNumber: 'XL-000001',
    customerEmail: 'secret-customer@example.co.za',
    status: 'Awaiting Deposit',
  });
  await store.set('orders/ord_1/proofs/prf_1', { id: 'prf_1', fileId: 'pop_1.png' });
  await store.set('orders/ord_1/payments/pay_1', { id: 'pay_1', amount: 50 });
  await store.set('orders/ord_1/auditLogs/log_1', { id: 'log_1', action: 'order_created' });
  await store.set('uploadBlobs/pop_1', { fileId: 'pop_1.png', chunkCount: 1 });
  await store.set('uploadBlobs/pop_1/chunks/0000', { data: 'aGVsbG8=' });
  await store.set('newsletterSubscribers/nl_1', { email: 'reader@example.co.za', consent: true });
  await store.set('newsletterSuppressions/nl_2', { emailHash: 'nl_2', source: 'unsubscribe' });
  await store.set('quoteRequests/quote_1', { id: 'quote_1', customerEmail: 'quote@example.co.za' });
  await store.set('admins/uid_1', { role: 'admin' });
  return { dir, store };
}

test('backup payload includes documents, orders subcollections and upload chunks', async () => {
  const { store } = await seedBackupFixture();
  const payload = await buildBackupPayload(store, new Date('2026-12-22T10:00:00.000Z'));

  assert.equal(payload.format, BACKUP_FORMAT);
  assert.equal(payload.exportedAtIso, '2026-12-22T10:00:00.000Z');
  for (const docPath of [
    'products/prod_1',
    'departments/dept_1',
    'productCosts/prod_1',
    'suppliers/sup_1',
    'storeConfig/public',
    'storeConfig/banking',
    'orders/ord_1',
    'orders/ord_1/proofs/prf_1',
    'orders/ord_1/payments/pay_1',
    'orders/ord_1/auditLogs/log_1',
    'uploadBlobs/pop_1',
    'uploadBlobs/pop_1/chunks/0000',
    'newsletterSubscribers/nl_1',
    'newsletterSuppressions/nl_2',
    'quoteRequests/quote_1',
    'admins/uid_1',
  ]) {
    assert.ok(docPath in payload.documents, `missing backup path ${docPath}`);
  }
  assert.equal(payload.counts.orders, 1);
  assert.equal(payload.counts['orders/*/proofs'], 1);
  assert.equal(payload.counts['uploadBlobs/*/chunks'], 1);
});

test('backup encryption protects contents and requires the correct passphrase', async () => {
  const { store } = await seedBackupFixture();
  const payload = await buildBackupPayload(store);

  assert.throws(
    () => encryptBackup(payload, 'short'),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );

  const envelope = encryptBackup(payload, PASSPHRASE);
  assert.equal(envelope.format, 'xlmedia-backup-envelope-v1');
  assert.equal(envelope.algorithm, 'aes-256-gcm');
  assert.equal(envelope.kdf, 'scrypt');
  const serialised = JSON.stringify(envelope);
  assert.equal(serialised.includes('secret-customer@example.co.za'), false);
  assert.equal(serialised.includes('Backup Product'), false);
  assert.equal(serialised.includes('Private Supplier'), false);

  const decrypted = decryptBackup(envelope, PASSPHRASE);
  assert.deepEqual(decrypted.documents, payload.documents);

  assert.throws(
    () => decryptBackup(envelope, 'wrong passphrase value'),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );

  const tampered = { ...envelope, ciphertext: Buffer.from('tampered').toString('base64') };
  assert.throws(
    () => decryptBackup(tampered, PASSPHRASE),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
});

test('backup decryption rejects unsupported document paths and invalid formats', async () => {
  const { store } = await seedBackupFixture();
  const payload = await buildBackupPayload(store);

  const unsafePayload = {
    ...payload,
    documents: {
      ...payload.documents,
      'orders/../secrets': { value: 'nope' },
    },
  } as unknown as BackupPayload;
  const unsafeEnvelope = encryptBackup(unsafePayload, PASSPHRASE);
  assert.throws(
    () => decryptBackup(unsafeEnvelope, PASSPHRASE),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );

  assert.throws(
    () => decryptBackup('not json', PASSPHRASE),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
  assert.throws(
    () => decryptBackup({ format: 'wrong' } as never, PASSPHRASE),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
});

test('restore dry-run reports conflicts without writing and restore never deletes live documents', async () => {
  const { store } = await seedBackupFixture();
  const payload = await buildBackupPayload(store);

  // Change an existing doc and add a newer doc after export.
  await store.set('products/prod_1', { id: 'prod_1', name: 'Changed After Export' });
  await store.set('orders/ord_newer', { id: 'ord_newer', orderNumber: 'XL-000002' });

  const preview = await summariseRestore(store, payload, true);
  assert.equal(preview.valid, true);
  assert.equal(preview.dryRun, true);
  assert.equal(preview.totalDocuments, Object.keys(payload.documents).length);
  assert.equal(preview.existingDocuments, preview.totalDocuments);
  assert.equal(preview.newDocuments, 0);
  // Dry-run performed no writes.
  assert.equal((await store.get('products/prod_1'))?.name, 'Changed After Export');

  await assert.rejects(
    () => restoreBackup(store, payload, 'RESTORE'),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
  assert.equal((await store.get('products/prod_1'))?.name, 'Changed After Export');

  const result = await restoreBackup(store, payload, BACKUP_CONFIRMATION_PHRASE);
  assert.equal(result.totalDocuments, preview.totalDocuments);
  assert.equal(result.dryRun, false);
  assert.equal((await store.get('products/prod_1'))?.name, 'Backup Product');
  // A newer live order that is not in the backup is preserved: no bulk delete.
  assert.ok(await store.get('orders/ord_newer'));
  assert.ok(await store.get('orders/ord_1/proofs/prf_1'));
});

test('admin backup HTTP routes require auth, encrypt exports and enforce confirmation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-backup-http-'));
  const store = new LocalDocumentStore(path.join(dir, 'store.json'));
  const catalogue = new CatalogueService(store);
  const orders = new OrderService(store);
  await catalogue.ensureSeeded();
  await store.set('orders/ord_secret', {
    id: 'ord_secret',
    orderNumber: 'XL-000001',
    customerEmail: 'secret-customer@example.co.za',
  });

  const admin = createAdminAuth({
    allowlist: new Set([ACTOR]),
    verifyIdToken: async (token: string) =>
      token === 'admin-token'
        ? { uid: 'uid-admin', email: ACTOR, email_verified: true }
        : { uid: 'uid-guest', email: 'guest@example.com', email_verified: true },
    hasAdminDocument: async () => false,
  });
  const app = createApp({
    store,
    orders,
    catalogue,
    files: createFileStorage('local'),
    admin,
    backend: 'local',
  });
  const server: Server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const adminHeaders = {
    'content-type': 'application/json',
    authorization: 'Bearer admin-token',
  };

  try {
    const anonymous = await fetch(`${baseUrl}/api/admin/backup/export`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: PASSPHRASE }),
    });
    assert.equal(anonymous.status, 401);

    const shortPassphrase = await fetch(`${baseUrl}/api/admin/backup/export`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ passphrase: 'short' }),
    });
    assert.equal(shortPassphrase.status, 400);

    const exportedRes = await fetch(`${baseUrl}/api/admin/backup/export`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ passphrase: PASSPHRASE }),
    });
    assert.equal(exportedRes.status, 200);
    assert.equal(exportedRes.headers.get('cache-control'), 'no-store');
    const exportedText = await exportedRes.text();
    assert.equal(exportedText.includes('secret-customer@example.co.za'), false);
    assert.equal(exportedText.includes('Backup Product'), false);
    const exported = JSON.parse(exportedText) as {
      fileName: string;
      envelope: Record<string, unknown>;
      summary: { valid: boolean; totalDocuments: number; collections: Record<string, number> };
    };
    assert.match(exported.fileName, /^xl-media-backup-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(exported.envelope.algorithm, 'aes-256-gcm');
    assert.equal(exported.summary.valid, true);
    assert.ok(exported.summary.totalDocuments > 10);

    const validateRes = await fetch(`${baseUrl}/api/admin/backup/validate`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ file: exported.envelope, passphrase: PASSPHRASE }),
    });
    assert.equal(validateRes.status, 200);
    const validated = (await validateRes.json()) as {
      summary: { valid: boolean; dryRun: boolean; totalDocuments: number };
    };
    assert.equal(validated.summary.valid, true);
    assert.equal(validated.summary.dryRun, true);
    assert.equal(validated.summary.totalDocuments, exported.summary.totalDocuments);

    const wrongPass = await fetch(`${baseUrl}/api/admin/backup/validate`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ file: exported.envelope, passphrase: 'not the right passphrase' }),
    });
    assert.equal(wrongPass.status, 400);

    // Change a backed-up document and add a newer one, then confirm wrong phrase does nothing.
    await store.set('products/prod_change', { name: 'Original Product' });
    const reExport = await fetch(`${baseUrl}/api/admin/backup/export`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ passphrase: PASSPHRASE }),
    });
    const envelope2 = ((await reExport.json()) as { envelope: Record<string, unknown> }).envelope;
    await store.set('products/prod_change', { name: 'Changed Later' });

    const refused = await fetch(`${baseUrl}/api/admin/backup/restore`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        file: envelope2,
        passphrase: PASSPHRASE,
        confirmation: 'yes',
      }),
    });
    assert.equal(refused.status, 400);
    assert.equal((await store.get('products/prod_change'))?.name, 'Changed Later');

    await store.set('orders/ord_added_later', { id: 'ord_added_later' });
    const restoredRes = await fetch(`${baseUrl}/api/admin/backup/restore`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        file: envelope2,
        passphrase: PASSPHRASE,
        confirmation: BACKUP_CONFIRMATION_PHRASE,
      }),
    });
    assert.equal(restoredRes.status, 200);
    const restored = (await restoredRes.json()) as {
      summary: { restoredDocuments: number; dryRun: boolean };
    };
    assert.equal(restored.summary.dryRun, false);
    assert.ok(restored.summary.restoredDocuments > 0);
    assert.equal((await store.get('products/prod_change'))?.name, 'Original Product');
    // Newer docs not present in the backup survive restore.
    assert.ok(await store.get('orders/ord_added_later'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
