import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { LocalDocumentStore } from './store/localStoreAdapter.ts';
import { StoreError } from './store/types.ts';
import { BACKUP_CONFIRMATION_PHRASE, decryptBackup, restoreBackup } from './backup.ts';
import {
  BACKUP_ARCHIVES_COLLECTION,
  BACKUP_RUNS_COLLECTION,
  createBackupArchive,
  deleteBackupArchive,
  exportStoredBackupArchive,
  getBackupStatus,
  pruneBackupArchives,
  reconcileIncompleteBackups,
  restoreStoredBackupArchive,
  runScheduledBackupIfDue,
  verifyStoredBackupArchive,
} from './backupArchive.ts';
import { createApp } from './app.ts';
import { createAdminAuth } from './adminAuth.ts';
import { createFileStorage } from './fileStorage.ts';
import { CatalogueService } from './services/catalogue.ts';
import { OrderService } from './services/orders.ts';

const PASSPHRASE = 'correct horse battery staple';
const ACTOR = 'owner@xlmedia.co.za';

async function seededStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-archive-'));
  const store = new LocalDocumentStore(path.join(dir, 'store.json'));
  await store.set('products/prod_1', { id: 'prod_1', name: 'Archived Product', price: 250 });
  await store.set('storeConfig/public', { id: 'public', storeName: 'XL Media' });
  await store.set('orders/ord_1', {
    id: 'ord_1',
    orderNumber: 'XL-000001',
    customerEmail: 'customer@example.co.za',
    status: 'Awaiting Deposit',
  });
  await store.set('orders/ord_1/proofs/prf_1', { id: 'prf_1', fileId: 'pop_1.png' });
  await store.set('orders/ord_1/payments/pay_1', { id: 'pay_1', amount: 50 });
  await store.set('orders/ord_1/auditLogs/log_1', { id: 'log_1', action: 'order_created' });
  await store.set('uploadBlobs/pop_1', { fileId: 'pop_1.png', chunkCount: 1 });
  await store.set('uploadBlobs/pop_1/chunks/0000', { data: 'aGVsbG8=' });
  await store.set('backupRuns/run_old', { id: 'run_old', status: 'completed' });
  await store.set('backupArchives/bkp_old', { id: 'bkp_old', status: 'completed' });
  return { dir, store };
}

test('private archive creation records run status, excludes backup collections and keeps secrets out of status', async () => {
  const { store } = await seededStore();
  const now = new Date('2026-12-22T10:00:00.000Z');
  const created = await createBackupArchive(store, {
    passphrase: PASSPHRASE,
    kind: 'manual',
    actor: ACTOR,
    now,
  });
  assert.equal(created.archive.status, 'completed');
  assert.equal(created.archive.documentCount, created.summary.totalDocuments);
  assert.equal(created.archive.kind, 'manual');
  assert.equal(created.archive.completedAtIso, now.toISOString());
  assert.ok(created.archive.chunkCount >= 1);
  assert.ok(created.archive.integritySha256.length === 64);
  assert.equal(JSON.stringify(created).includes(PASSPHRASE), false);
  assert.equal(JSON.stringify(created).includes('customer@example.co.za'), false);

  const chunks = await store.list(
    `${BACKUP_ARCHIVES_COLLECTION}/${created.archive.id}/chunks`,
    { limit: 100 },
  );
  assert.equal(chunks.length, created.archive.chunkCount);

  const runs = await store.list(BACKUP_RUNS_COLLECTION, { limit: 100 });
  const completedRun = runs
    .map((entry) => entry.data as Record<string, unknown>)
    .find((entry) => entry.archiveId === created.archive.id);
  assert.ok(completedRun);
  assert.equal(completedRun.status, 'completed');
  assert.equal(completedRun.kind, 'manual');
  assert.equal(typeof completedRun.actorHash, 'string');
  assert.equal(JSON.stringify(completedRun).includes(ACTOR), false, 'actor email must be hashed');

  // Backup payload never recursively includes backup metadata/chunks collections.
  const exported = await exportStoredBackupArchive(store, created.archive.id);
  const payload = decryptBackup(exported.envelope, PASSPHRASE);
  assert.ok('products/prod_1' in payload.documents);
  assert.ok('orders/ord_1/proofs/prf_1' in payload.documents);
  assert.ok('uploadBlobs/pop_1/chunks/0000' in payload.documents);
  assert.equal(
    Object.keys(payload.documents).some(
      (docPath) =>
        docPath.startsWith('backupRuns/') || docPath.startsWith('backupArchives/'),
    ),
    false,
  );

  const status = await getBackupStatus(store);
  const statusText = JSON.stringify(status);
  for (const forbidden of [
    PASSPHRASE,
    'customer@example.co.za',
    'Archived Product',
    'ciphertext',
    '"data"',
    'salt',
  ]) {
    assert.equal(statusText.includes(forbidden), false, `status leaked ${forbidden}`);
  }
  assert.equal(status.archives.some((entry) => entry.id === created.archive.id), true);
  assert.equal(status.lastCompletedAtIso, now.toISOString());
  assert.equal(status.schedule.passphraseConfigured, false);
});

test('stored archive verification detects wrong passphrase, tampered chunks and missing chunks', async () => {
  const { store } = await seededStore();
  const created = await createBackupArchive(store, { passphrase: PASSPHRASE, actor: ACTOR });
  const verified = await verifyStoredBackupArchive(store, created.archive.id, PASSPHRASE);
  assert.equal(verified.integrityVerified, true);
  assert.equal(verified.summary.valid, true);
  assert.equal(verified.summary.dryRun, true);
  assert.equal(verified.summary.totalDocuments, created.archive.documentCount);

  await assert.rejects(
    () => verifyStoredBackupArchive(store, created.archive.id, 'wrong passphrase here'),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );

  const chunkPath = `${BACKUP_ARCHIVES_COLLECTION}/${created.archive.id}/chunks/0000`;
  const original = (await store.get(chunkPath)) as Record<string, unknown>;
  await store.set(chunkPath, { ...original, data: `${String(original.data ?? '')}tampered` });
  await assert.rejects(
    () => verifyStoredBackupArchive(store, created.archive.id, PASSPHRASE),
    (error: unknown) => error instanceof StoreError && /integrity/.test(error.message),
  );

  await store.set(chunkPath, original);
  await store.delete(chunkPath);
  await assert.rejects(
    () => verifyStoredBackupArchive(store, created.archive.id, PASSPHRASE),
    (error: unknown) => error instanceof StoreError && /missing chunk/.test(error.message),
  );
  await assert.rejects(
    () => exportStoredBackupArchive(store, 'bkp_does_not_exist'),
    (error: unknown) => error instanceof StoreError && error.status === 404,
  );
});

test('stored archive restore requires exact confirmation and can be rehearsed in a separate store', async () => {
  const { dir: sourceDir, store: sourceStore } = await seededStore();
  const created = await createBackupArchive(sourceStore, { passphrase: PASSPHRASE, actor: ACTOR });
  await sourceStore.set('products/prod_1', { id: 'prod_1', name: 'Changed After Backup' });
  await sourceStore.set('orders/ord_newer', { id: 'ord_newer', orderNumber: 'XL-000002' });

  await assert.rejects(
    () =>
      restoreStoredBackupArchive(sourceStore, created.archive.id, {
        passphrase: PASSPHRASE,
        confirmation: 'yes',
      }),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
  assert.equal((await sourceStore.get('products/prod_1'))?.name, 'Changed After Backup');

  // Separate-environment rehearsal: copy only the stored archive documents into
  // a fresh store and restore there, without touching the "production" store.
  const destDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-archive-restore-'));
  const destStore = new LocalDocumentStore(path.join(destDir, 'restore-target.json'));
  await destStore.set('products/existing_live', { id: 'existing_live', name: 'Keep Me' });
  const archiveDocs = await sourceStore.list(BACKUP_ARCHIVES_COLLECTION, { limit: 100 });
  for (const snapshot of archiveDocs) {
    const base = `${BACKUP_ARCHIVES_COLLECTION}/${snapshot.id}`;
    await destStore.set(base, snapshot.data);
    const chunks = await sourceStore.list(`${base}/chunks`, { limit: 1000 });
    for (const chunk of chunks) {
      await destStore.set(`${base}/chunks/${chunk.id}`, chunk.data);
    }
  }

  const rehearsal = await restoreStoredBackupArchive(destStore, created.archive.id, {
    passphrase: PASSPHRASE,
    confirmation: BACKUP_CONFIRMATION_PHRASE,
  });
  assert.equal(rehearsal.restoredDocuments, created.archive.documentCount);
  assert.equal(rehearsal.archiveId, created.archive.id);
  assert.equal((await destStore.get('products/prod_1'))?.name, 'Archived Product');
  assert.ok(await destStore.get('orders/ord_1/proofs/prf_1'));
  // Existing unrelated documents in the restore target are not deleted.
  assert.equal((await destStore.get('products/existing_live'))?.name, 'Keep Me');
  // The source/production store was not modified by the rehearsal.
  assert.equal((await sourceStore.get('products/prod_1'))?.name, 'Changed After Backup');
  assert.ok(await sourceStore.get('orders/ord_newer'));

  // Restoring in place also preserves documents not present in the backup.
  await restoreStoredBackupArchive(sourceStore, created.archive.id, {
    passphrase: PASSPHRASE,
    confirmation: BACKUP_CONFIRMATION_PHRASE,
  });
  assert.equal((await sourceStore.get('products/prod_1'))?.name, 'Archived Product');
  assert.ok(await sourceStore.get('orders/ord_newer'));

  // The exported envelope can also be restored via the documented file flow.
  const exported = await exportStoredBackupArchive(sourceStore, created.archive.id);
  const payload = decryptBackup(exported.envelope, PASSPHRASE);
  const thirdDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-archive-file-'));
  const thirdStore = new LocalDocumentStore(path.join(thirdDir, 'third.json'));
  const summary = await restoreBackup(thirdStore, payload, BACKUP_CONFIRMATION_PHRASE);
  assert.equal(summary.totalDocuments, created.archive.documentCount);
  assert.ok(sourceDir.length > 0);
});

test('retention cleanup keeps newest archives and reconciliation marks interrupted runs incomplete', async () => {
  const { store } = await seededStore();
  const times = [
    new Date('2026-12-19T10:00:00.000Z'),
    new Date('2026-12-20T10:00:00.000Z'),
    new Date('2026-12-21T10:00:00.000Z'),
  ];
  const created = [];
  for (const now of times) {
    created.push(
      (await createBackupArchive(store, { passphrase: PASSPHRASE, kind: 'scheduled', now })).archive,
    );
  }
  const pruned = await pruneBackupArchives(store, {
    retentionCount: 2,
    now: new Date('2026-12-22T10:00:00.000Z'),
  });
  assert.equal(pruned.deletedArchiveIds.includes(created[0].id), true);
  assert.equal(pruned.keptArchiveIds.includes(created[1].id), true);
  assert.equal(pruned.keptArchiveIds.includes(created[2].id), true);
  assert.equal(await store.get(`${BACKUP_ARCHIVES_COLLECTION}/${created[0].id}`), null);
  assert.equal(
    (await store.list(`${BACKUP_ARCHIVES_COLLECTION}/${created[0].id}/chunks`)).length,
    0,
  );
  assert.ok(await store.get(`${BACKUP_ARCHIVES_COLLECTION}/${created[2].id}`));

  // Simulate a crash while a run/archive was still `running`.
  await store.set(`${BACKUP_RUNS_COLLECTION}/run_interrupted`, {
    id: 'run_interrupted',
    kind: 'scheduled',
    status: 'running',
    startedAtIso: '2026-12-22T09:00:00.000Z',
  });
  await store.set(`${BACKUP_ARCHIVES_COLLECTION}/bkp_interrupted`, {
    id: 'bkp_interrupted',
    kind: 'scheduled',
    status: 'running',
    createdAtIso: '2026-12-22T09:00:00.000Z',
    updatedAtIso: '2026-12-22T09:00:00.000Z',
    runId: 'run_interrupted',
  });
  await store.set(`${BACKUP_ARCHIVES_COLLECTION}/bkp_interrupted/chunks/0000`, {
    index: 0,
    data: 'partial',
  });
  const reconciled = await reconcileIncompleteBackups(store, new Date('2026-12-22T10:00:00.000Z'));
  assert.ok(reconciled.markedRuns >= 1);
  assert.ok(reconciled.markedArchives >= 1);
  const runDoc = (await store.get(`${BACKUP_RUNS_COLLECTION}/run_interrupted`)) as Record<
    string,
    unknown
  >;
  assert.equal(runDoc.status, 'incomplete');
  assert.equal(runDoc.errorCategory, 'interrupted');
  const archiveDoc = (await store.get(`${BACKUP_ARCHIVES_COLLECTION}/bkp_interrupted`)) as Record<
    string,
    unknown
  >;
  assert.equal(archiveDoc.status, 'incomplete');
  assert.equal(
    (await store.list(`${BACKUP_ARCHIVES_COLLECTION}/bkp_interrupted/chunks`)).length,
    0,
  );
  await assert.rejects(
    () => verifyStoredBackupArchive(store, 'bkp_interrupted', PASSPHRASE),
    (error: unknown) => error instanceof StoreError && error.status === 409,
  );
});

test('scheduled backups run when due, record missing-passphrase failures and prune old archives', async () => {
  const previous = {
    enabled: process.env.BACKUP_SCHEDULE_ENABLED,
    passphrase: process.env.BACKUP_PASSPHRASE,
    interval: process.env.BACKUP_INTERVAL_HOURS,
    retention: process.env.BACKUP_RETENTION_COUNT,
  };
  const restoreEnv = () => {
    if (previous.enabled === undefined) delete process.env.BACKUP_SCHEDULE_ENABLED;
    else process.env.BACKUP_SCHEDULE_ENABLED = previous.enabled;
    if (previous.passphrase === undefined) delete process.env.BACKUP_PASSPHRASE;
    else process.env.BACKUP_PASSPHRASE = previous.passphrase;
    if (previous.interval === undefined) delete process.env.BACKUP_INTERVAL_HOURS;
    else process.env.BACKUP_INTERVAL_HOURS = previous.interval;
    if (previous.retention === undefined) delete process.env.BACKUP_RETENTION_COUNT;
    else process.env.BACKUP_RETENTION_COUNT = previous.retention;
  };
  try {
    const { store } = await seededStore();
    process.env.BACKUP_SCHEDULE_ENABLED = 'true';
    process.env.BACKUP_INTERVAL_HOURS = '24';
    process.env.BACKUP_RETENTION_COUNT = '1';
    delete process.env.BACKUP_PASSPHRASE;

    const missing = await runScheduledBackupIfDue(store, new Date('2026-12-22T08:00:00.000Z'));
    assert.equal(missing.ran, false);
    assert.equal(missing.reason, 'passphrase_not_configured');
    assert.equal(missing.run?.status, 'failed');
    assert.equal(missing.run?.errorCategory, 'passphrase_not_configured');

    // Same interval: not due again yet.
    const notDue = await runScheduledBackupIfDue(store, new Date('2026-12-22T09:00:00.000Z'));
    assert.equal(notDue.ran, false);
    assert.equal(notDue.reason, 'not_due');

    process.env.BACKUP_PASSPHRASE = PASSPHRASE;
    const dueAgain = await runScheduledBackupIfDue(store, new Date('2026-12-23T09:00:00.000Z'));
    assert.equal(dueAgain.ran, true);
    assert.equal(dueAgain.reason, 'completed');
    assert.equal(dueAgain.archive?.kind, 'scheduled');
    assert.equal(dueAgain.archive?.status, 'completed');

    const second = await runScheduledBackupIfDue(store, new Date('2026-12-24T10:00:00.000Z'));
    assert.equal(second.ran, true);
    const archives = (await store.list(BACKUP_ARCHIVES_COLLECTION, { limit: 100 })).filter(
      (entry) => (entry.data as Record<string, unknown>).status === 'completed',
    );
    assert.equal(archives.length, 1, 'retention count 1 keeps only the newest completed archive');

    process.env.BACKUP_SCHEDULE_ENABLED = 'false';
    const disabled = await runScheduledBackupIfDue(store, new Date('2026-12-25T10:00:00.000Z'));
    assert.equal(disabled.ran, false);
    assert.equal(disabled.reason, 'disabled');
  } finally {
    restoreEnv();
  }
});

test('admin archive HTTP routes require auth, verify integrity and restore only with confirmation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-archive-http-'));
  const store = new LocalDocumentStore(path.join(dir, 'store.json'));
  const catalogue = new CatalogueService(store);
  const orders = new OrderService(store);
  await store.set('products/prod_http', { id: 'prod_http', name: 'HTTP Archived Product' });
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
  const headers = {
    'content-type': 'application/json',
    authorization: 'Bearer admin-token',
  };
  try {
    const anonymous = await fetch(`${baseUrl}/api/admin/backup/status`);
    assert.equal(anonymous.status, 401);

    const statusRes = await fetch(`${baseUrl}/api/admin/backup/status`, { headers });
    assert.equal(statusRes.status, 200);
    const statusText = await statusRes.text();
    assert.equal(statusText.includes(PASSPHRASE), false);
    const status = JSON.parse(statusText) as {
      schedule: { enabled: boolean };
      archives: unknown[];
      retentionPolicy: string;
    };
    assert.equal(status.schedule.enabled, false);
    assert.ok(Array.isArray(status.archives));
    assert.match(status.retentionPolicy, /newest/i);

    const createdRes = await fetch(`${baseUrl}/api/admin/backup/archives`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ passphrase: PASSPHRASE }),
    });
    assert.equal(createdRes.status, 200);
    const created = (await createdRes.json()) as {
      archive: { id: string; status: string; documentCount: number };
      summary: { totalDocuments: number };
    };
    assert.equal(created.archive.status, 'completed');
    assert.equal(created.archive.documentCount, created.summary.totalDocuments);

    const wrongVerify = await fetch(
      `${baseUrl}/api/admin/backup/archives/${created.archive.id}/verify`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ passphrase: 'not the passphrase' }),
      },
    );
    assert.equal(wrongVerify.status, 400);

    const verifiedRes = await fetch(
      `${baseUrl}/api/admin/backup/archives/${created.archive.id}/verify`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ passphrase: PASSPHRASE }),
      },
    );
    assert.equal(verifiedRes.status, 200);
    const verified = (await verifiedRes.json()) as { integrityVerified: boolean };
    assert.equal(verified.integrityVerified, true);

    await store.set('products/prod_http', { id: 'prod_http', name: 'Modified Live Product' });
    const refused = await fetch(
      `${baseUrl}/api/admin/backup/archives/${created.archive.id}/restore`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          passphrase: PASSPHRASE,
          confirmation: 'RESTORE',
        }),
      },
    );
    assert.equal(refused.status, 400);
    assert.equal((await store.get('products/prod_http'))?.name, 'Modified Live Product');

    const restoredRes = await fetch(
      `${baseUrl}/api/admin/backup/archives/${created.archive.id}/restore`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          passphrase: PASSPHRASE,
          confirmation: BACKUP_CONFIRMATION_PHRASE,
        }),
      },
    );
    assert.equal(restoredRes.status, 200);
    assert.equal((await store.get('products/prod_http'))?.name, 'HTTP Archived Product');

    const exportedRes = await fetch(
      `${baseUrl}/api/admin/backup/archives/${created.archive.id}/export`,
      { method: 'POST', headers, body: JSON.stringify({}) },
    );
    assert.equal(exportedRes.status, 200);
    const exportedText = await exportedRes.text();
    assert.equal(exportedText.includes('HTTP Archived Product'), false);
    assert.equal(exportedText.includes('customer@example.co.za'), false);

    const deletedRes = await fetch(
      `${baseUrl}/api/admin/backup/archives/${created.archive.id}`,
      { method: 'DELETE', headers },
    );
    assert.equal(deletedRes.status, 200);
    assert.equal(await store.get(`${BACKUP_ARCHIVES_COLLECTION}/${created.archive.id}`), null);
    const deleteAgain = await fetch(
      `${baseUrl}/api/admin/backup/archives/${created.archive.id}`,
      { method: 'DELETE', headers },
    );
    assert.equal(deleteAgain.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
