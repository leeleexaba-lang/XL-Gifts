import crypto from 'node:crypto';
import type { DocumentStore } from './store/types.ts';
import { StoreError } from './store/types.ts';
import {
  buildBackupPayload,
  decryptBackup,
  encryptBackup,
  restoreBackup,
  summariseRestore,
  type BackupEnvelope,
  type BackupPayload,
  type RestoreSummary,
} from './backup.ts';
import { logErrorDetail, logEvent } from './logger.ts';

/**
 * Private, server-side backup archive service.
 *
 * Archives are stored in Firestore/local documents under `backupRuns` and
 * `backupArchives/{id}/chunks`. These collections are NOT part of the backup
 * payload or restore allowlist, so archived backups never recursively include
 * earlier backup archives. All routes exposing them require administrator
 * authentication; no archive content is ever served publicly.
 */

export const BACKUP_RUNS_COLLECTION = 'backupRuns';
export const BACKUP_ARCHIVES_COLLECTION = 'backupArchives';
export const BACKUP_CHUNK_CHARS = 600_000;
const RUN_RETENTION_LIMIT = 200;

export type BackupRunStatus = 'running' | 'completed' | 'failed' | 'incomplete';
export type BackupKind = 'manual' | 'scheduled';

export interface BackupRunRecord {
  id: string;
  kind: BackupKind;
  status: BackupRunStatus;
  startedAtIso: string;
  completedAtIso?: string;
  archiveId?: string;
  documentCount?: number;
  chunkCount?: number;
  sizeBytes?: number;
  errorCategory?: string;
  actorHash?: string;
}

export interface BackupEnvelopeMetadata {
  format: 'xlmedia-backup-envelope-v1';
  algorithm: 'aes-256-gcm';
  kdf: 'scrypt';
  salt: string;
  iv: string;
  authTag: string;
  createdAtIso: string;
}

export interface BackupArchiveRecord {
  id: string;
  kind: BackupKind;
  status: BackupRunStatus;
  createdAtIso: string;
  updatedAtIso: string;
  completedAtIso?: string;
  runId: string;
  chunkCount: number;
  ciphertextLength: number;
  integritySha256: string;
  documentCount: number;
  counts: Record<string, number>;
  exportedAtIso: string;
  envelopeMetadata: BackupEnvelopeMetadata;
  errorCategory?: string;
  actorHash?: string;
}

export type BackupArchiveStatus = Omit<BackupArchiveRecord, 'envelopeMetadata' | 'ciphertextLength'> & {
  sizeBytes: number;
  envelopeCreatedAtIso?: string;
};

export interface BackupScheduleConfig {
  enabled: boolean;
  intervalHours: number;
  retentionCount: number;
  passphraseConfigured: boolean;
}

export interface BackupStatus {
  schedule: BackupScheduleConfig;
  storeKind: 'firestore' | 'local';
  lastCompletedAtIso: string | null;
  latestRun: BackupRunRecord | null;
  runs: BackupRunRecord[];
  archives: BackupArchiveStatus[];
  retentionPolicy: string;
}

export interface ScheduledBackupResult {
  ran: boolean;
  reason: 'disabled' | 'not_due' | 'passphrase_not_configured' | 'completed' | 'failed';
  run?: BackupRunRecord;
  archive?: BackupArchiveStatus;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

/** Reads scheduling/retention configuration from environment variables. */
export function getBackupScheduleConfig(): BackupScheduleConfig {
  const enabledRaw = String(process.env.BACKUP_SCHEDULE_ENABLED ?? '').trim().toLowerCase();
  const passphrase = String(process.env.BACKUP_PASSPHRASE ?? '');
  return {
    enabled: enabledRaw === 'true' || enabledRaw === '1' || enabledRaw === 'yes',
    intervalHours: clampInt(process.env.BACKUP_INTERVAL_HOURS, 1, 720, 24),
    retentionCount: clampInt(process.env.BACKUP_RETENTION_COUNT, 1, 100, 7),
    passphraseConfigured: passphrase.length >= 12,
  };
}

function hashActor(actor: string | undefined): string | undefined {
  const value = String(actor ?? '').trim().toLowerCase();
  if (!value) return undefined;
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 12);
}

function validateArchiveId(raw: string): string {
  const id = String(raw ?? '').trim();
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) {
    throw new StoreError(404, 'Backup archive not found.');
  }
  return id;
}

function chunkDocPath(archiveId: string, index: number): string {
  return `${BACKUP_ARCHIVES_COLLECTION}/${archiveId}/chunks/${String(index).padStart(4, '0')}`;
}

function envelopeIntegrityHash(metadata: BackupEnvelopeMetadata, ciphertextLength: number, ciphertext: string): string {
  const material = [
    metadata.format,
    metadata.algorithm,
    metadata.kdf,
    metadata.salt,
    metadata.iv,
    metadata.authTag,
    String(ciphertextLength),
    ciphertext,
  ].join('|');
  return crypto.createHash('sha256').update(material, 'utf8').digest('hex');
}

function toArchiveStatus(record: BackupArchiveRecord): BackupArchiveStatus {
  const { envelopeMetadata, ciphertextLength, ...rest } = record;
  return {
    ...rest,
    sizeBytes: ciphertextLength,
    ...(envelopeMetadata?.createdAtIso ? { envelopeCreatedAtIso: envelopeMetadata.createdAtIso } : {}),
  };
}

function toRunRecord(id: string, data: Record<string, unknown>): BackupRunRecord {
  return {
    id,
    kind: data.kind === 'scheduled' ? 'scheduled' : 'manual',
    status:
      data.status === 'completed' ||
      data.status === 'failed' ||
      data.status === 'incomplete' ||
      data.status === 'running'
        ? data.status
        : 'incomplete',
    startedAtIso: String(data.startedAtIso ?? ''),
    ...(typeof data.completedAtIso === 'string' ? { completedAtIso: data.completedAtIso } : {}),
    ...(typeof data.archiveId === 'string' ? { archiveId: data.archiveId } : {}),
    ...(typeof data.documentCount === 'number' ? { documentCount: data.documentCount } : {}),
    ...(typeof data.chunkCount === 'number' ? { chunkCount: data.chunkCount } : {}),
    ...(typeof data.sizeBytes === 'number' ? { sizeBytes: data.sizeBytes } : {}),
    ...(typeof data.errorCategory === 'string' ? { errorCategory: data.errorCategory } : {}),
    ...(typeof data.actorHash === 'string' ? { actorHash: data.actorHash } : {}),
  };
}

function toArchiveRecord(id: string, data: Record<string, unknown>): BackupArchiveRecord {
  const meta = (data.envelopeMetadata ?? {}) as Partial<BackupEnvelopeMetadata>;
  return {
    id,
    kind: data.kind === 'scheduled' ? 'scheduled' : 'manual',
    status:
      data.status === 'completed' ||
      data.status === 'failed' ||
      data.status === 'incomplete' ||
      data.status === 'running'
        ? data.status
        : 'incomplete',
    createdAtIso: String(data.createdAtIso ?? ''),
    updatedAtIso: String(data.updatedAtIso ?? data.createdAtIso ?? ''),
    ...(typeof data.completedAtIso === 'string' ? { completedAtIso: data.completedAtIso } : {}),
    runId: String(data.runId ?? ''),
    chunkCount: Number(data.chunkCount ?? 0),
    ciphertextLength: Number(data.ciphertextLength ?? 0),
    integritySha256: String(data.integritySha256 ?? ''),
    documentCount: Number(data.documentCount ?? 0),
    counts: (data.counts && typeof data.counts === 'object' && !Array.isArray(data.counts)
      ? (data.counts as Record<string, number>)
      : {}) as Record<string, number>,
    exportedAtIso: String(data.exportedAtIso ?? data.createdAtIso ?? ''),
    envelopeMetadata: {
      format: 'xlmedia-backup-envelope-v1',
      algorithm: 'aes-256-gcm',
      kdf: 'scrypt',
      salt: String(meta.salt ?? ''),
      iv: String(meta.iv ?? ''),
      authTag: String(meta.authTag ?? ''),
      createdAtIso: String(meta.createdAtIso ?? data.createdAtIso ?? ''),
    },
    ...(typeof data.errorCategory === 'string' ? { errorCategory: data.errorCategory } : {}),
    ...(typeof data.actorHash === 'string' ? { actorHash: data.actorHash } : {}),
  };
}

function makeId(prefix: string, now: Date): string {
  return `${prefix}_${now.getTime().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function errorCategoryOf(error: unknown): string {
  if (error instanceof StoreError) return `store_error_${error.status}`;
  if (error instanceof Error && error.name) {
    return error.name.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 60) || 'error';
  }
  return 'unknown_error';
}

async function recordFailedRun(
  store: DocumentStore,
  input: { kind: BackupKind; errorCategory: string; now: Date; actorHash?: string; archiveId?: string },
): Promise<BackupRunRecord> {
  const runId = makeId('run', input.now);
  const record: BackupRunRecord = {
    id: runId,
    kind: input.kind,
    status: input.kind === 'scheduled' && input.errorCategory === 'interrupted' ? 'incomplete' : 'failed',
    startedAtIso: input.now.toISOString(),
    completedAtIso: input.now.toISOString(),
    ...(input.archiveId ? { archiveId: input.archiveId } : {}),
    errorCategory: input.errorCategory,
    ...(input.actorHash ? { actorHash: input.actorHash } : {}),
  };
  await store.set(`${BACKUP_RUNS_COLLECTION}/${runId}`, { ...record });
  return record;
}

/**
 * Creates a complete encrypted backup archive in private storage and records
 * its run lifecycle (`running` → `completed`, or `failed` on error). The
 * passphrase is used only in memory and never stored or logged.
 */
export async function createBackupArchive(
  store: DocumentStore,
  input: {
    passphrase: string;
    kind?: BackupKind;
    actor?: string;
    now?: Date;
  },
): Promise<{ archive: BackupArchiveStatus; summary: RestoreSummary }> {
  const kind: BackupKind = input.kind === 'scheduled' ? 'scheduled' : 'manual';
  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const runId = makeId('run', now);
  const archiveId = makeId('bkp', now);
  const actorHash = hashActor(input.actor);

  if (typeof input.passphrase !== 'string' || input.passphrase.length < 12) {
    const run = await recordFailedRun(store, {
      kind,
      errorCategory: 'weak_passphrase',
      now,
      actorHash,
    });
    logEvent('warning', 'backup.failed', {
      kind,
      archiveId: null,
      errorCategory: 'weak_passphrase',
      runId: run.id,
    });
    throw new StoreError(400, 'Backup passphrase must be at least 12 characters long.');
  }

  const runRecord: BackupRunRecord = {
    id: runId,
    kind,
    status: 'running',
    startedAtIso: nowIso,
    ...(actorHash ? { actorHash } : {}),
  };
  await store.set(`${BACKUP_RUNS_COLLECTION}/${runId}`, { ...runRecord, archiveId });
  await store.set(`${BACKUP_ARCHIVES_COLLECTION}/${archiveId}`, {
    id: archiveId,
    kind,
    status: 'running',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    runId,
    ...(actorHash ? { actorHash } : {}),
  });
  logEvent('info', 'backup.started', { kind, archiveId, runId });

  const writtenChunkIndexes: number[] = [];
  try {
    const payload: BackupPayload = await buildBackupPayload(store, now);
    const envelope: BackupEnvelope = encryptBackup(payload, input.passphrase);
    const ciphertext = envelope.ciphertext;
    const chunks: string[] = [];
    for (let offset = 0; offset < ciphertext.length; offset += BACKUP_CHUNK_CHARS) {
      chunks.push(ciphertext.slice(offset, offset + BACKUP_CHUNK_CHARS));
    }
    if (chunks.length === 0) chunks.push('');

    for (let index = 0; index < chunks.length; index += 1) {
      await store.set(chunkDocPath(archiveId, index), {
        index,
        data: chunks[index],
      });
      writtenChunkIndexes.push(index);
    }

    const envelopeMetadata: BackupEnvelopeMetadata = {
      format: 'xlmedia-backup-envelope-v1',
      algorithm: 'aes-256-gcm',
      kdf: 'scrypt',
      salt: envelope.salt,
      iv: envelope.iv,
      authTag: envelope.authTag,
      createdAtIso: envelope.createdAtIso,
    };
    const completedIso = (input.now ?? now).toISOString();
    const archive: BackupArchiveRecord = {
      id: archiveId,
      kind,
      status: 'completed',
      createdAtIso: nowIso,
      updatedAtIso: completedIso,
      completedAtIso: completedIso,
      runId,
      chunkCount: chunks.length,
      ciphertextLength: ciphertext.length,
      integritySha256: envelopeIntegrityHash(envelopeMetadata, ciphertext.length, ciphertext),
      documentCount: Object.keys(payload.documents).length,
      counts: payload.counts,
      exportedAtIso: payload.exportedAtIso,
      envelopeMetadata,
      ...(actorHash ? { actorHash } : {}),
    };
    await store.set(`${BACKUP_ARCHIVES_COLLECTION}/${archiveId}`, { ...archive });
    const completedRun: BackupRunRecord = {
      ...runRecord,
      status: 'completed',
      completedAtIso: completedIso,
      archiveId,
      documentCount: archive.documentCount,
      chunkCount: archive.chunkCount,
      sizeBytes: archive.ciphertextLength,
    };
    await store.set(`${BACKUP_RUNS_COLLECTION}/${runId}`, { ...completedRun });
    logEvent('info', 'backup.completed', {
      kind,
      archiveId,
      runId,
      documentCount: archive.documentCount,
      chunkCount: archive.chunkCount,
      sizeBytes: archive.ciphertextLength,
    });
    const summary: RestoreSummary = {
      valid: true,
      dryRun: false,
      totalDocuments: archive.documentCount,
      existingDocuments: 0,
      newDocuments: archive.documentCount,
      collections: archive.counts,
      exportedAtIso: archive.exportedAtIso,
    };
    return { archive: toArchiveStatus(archive), summary };
  } catch (error) {
    // Remove partial chunks so an interrupted archive cannot be mistaken for
    // a complete one, then record the failure for administrator visibility.
    for (const index of writtenChunkIndexes) {
      try {
        await store.delete(chunkDocPath(archiveId, index));
      } catch {
        // Best-effort cleanup; reconciliation/pruning handles leftovers.
      }
    }
    try {
      await store.set(`${BACKUP_ARCHIVES_COLLECTION}/${archiveId}`, {
        id: archiveId,
        kind,
        status: 'failed',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        completedAtIso: nowIso,
        runId,
        errorCategory: errorCategoryOf(error),
        ...(actorHash ? { actorHash } : {}),
      });
      await store.set(`${BACKUP_RUNS_COLLECTION}/${runId}`, {
        ...runRecord,
        status: 'failed',
        completedAtIso: nowIso,
        archiveId,
        errorCategory: errorCategoryOf(error),
      });
    } catch {
      // Preserve the original error if failure bookkeeping also fails.
    }
    logEvent('error', 'backup.failed', {
      kind,
      archiveId,
      runId,
      errorCategory: errorCategoryOf(error),
      ...logErrorDetail(error),
    });
    if (error instanceof StoreError) throw error;
    throw new StoreError(500, 'Backup creation failed. Check server logs for details.');
  }
}

async function loadArchiveRecord(store: DocumentStore, archiveId: string): Promise<BackupArchiveRecord> {
  const raw = await store.get(`${BACKUP_ARCHIVES_COLLECTION}/${archiveId}`);
  if (!raw) throw new StoreError(404, 'Backup archive not found.');
  return toArchiveRecord(archiveId, raw);
}

async function assembleEnvelope(
  store: DocumentStore,
  record: BackupArchiveRecord,
): Promise<BackupEnvelope> {
  if (record.status !== 'completed') {
    throw new StoreError(
      409,
      `Backup archive is ${record.status} and cannot be restored or exported.`,
    );
  }
  const chunkCount = Number(record.chunkCount);
  if (!Number.isInteger(chunkCount) || chunkCount < 1) {
    throw new StoreError(400, 'Stored backup archive is incomplete or corrupted.');
  }
  const chunks: string[] = [];
  for (let index = 0; index < chunkCount; index += 1) {
    const doc = await store.get(chunkDocPath(record.id, index));
    const data = doc && typeof doc.data === 'string' ? doc.data : null;
    if (data === null) {
      throw new StoreError(400, 'Stored backup archive is incomplete or corrupted (missing chunk).');
    }
    chunks.push(data);
  }
  const ciphertext = chunks.join('');
  if (ciphertext.length !== record.ciphertextLength) {
    throw new StoreError(400, 'Stored backup archive integrity check failed (length mismatch).');
  }
  const actualHash = envelopeIntegrityHash(record.envelopeMetadata, ciphertext.length, ciphertext);
  if (!record.integritySha256 || actualHash !== record.integritySha256) {
    throw new StoreError(400, 'Stored backup archive integrity check failed (hash mismatch).');
  }
  return {
    format: record.envelopeMetadata.format,
    algorithm: record.envelopeMetadata.algorithm,
    kdf: record.envelopeMetadata.kdf,
    salt: record.envelopeMetadata.salt,
    iv: record.envelopeMetadata.iv,
    authTag: record.envelopeMetadata.authTag,
    ciphertext,
    createdAtIso: record.envelopeMetadata.createdAtIso,
  };
}

/** Reassembles a stored archive for encrypted file download (admin only). */
export async function exportStoredBackupArchive(
  store: DocumentStore,
  archiveIdInput: string,
): Promise<{
  fileName: string;
  envelope: BackupEnvelope;
  summary: RestoreSummary;
  archive: BackupArchiveStatus;
}> {
  const archiveId = validateArchiveId(archiveIdInput);
  const record = await loadArchiveRecord(store, archiveId);
  const envelope = await assembleEnvelope(store, record);
  const date = record.createdAtIso.slice(0, 10) || new Date().toISOString().slice(0, 10);
  return {
    fileName: `xl-media-backup-${date}.json`,
    envelope,
    archive: toArchiveStatus(record),
    summary: {
      valid: true,
      dryRun: false,
      totalDocuments: record.documentCount,
      existingDocuments: 0,
      newDocuments: record.documentCount,
      collections: record.counts,
      exportedAtIso: record.exportedAtIso,
    },
  };
}

/** Integrity-checks and dry-run validates a stored archive without writing. */
export async function verifyStoredBackupArchive(
  store: DocumentStore,
  archiveIdInput: string,
  passphrase: string,
): Promise<{ archive: BackupArchiveStatus; summary: RestoreSummary; integrityVerified: true }> {
  const archiveId = validateArchiveId(archiveIdInput);
  const record = await loadArchiveRecord(store, archiveId);
  const envelope = await assembleEnvelope(store, record);
  const payload = decryptBackup(envelope, passphrase);
  const summary = await summariseRestore(store, payload, true);
  return {
    archive: toArchiveStatus(record),
    summary: {
      ...summary,
      totalDocuments: record.documentCount,
      collections: record.counts,
      exportedAtIso: record.exportedAtIso || summary.exportedAtIso,
    },
    integrityVerified: true,
  };
}

/**
 * Restores a stored archive only after integrity verification, decryption and
 * the exact confirmation phrase. Never bulk-deletes live documents.
 */
export async function restoreStoredBackupArchive(
  store: DocumentStore,
  archiveIdInput: string,
  input: { passphrase: string; confirmation: string },
): Promise<RestoreSummary & { restoredDocuments: number; archiveId: string }> {
  const archiveId = validateArchiveId(archiveIdInput);
  const record = await loadArchiveRecord(store, archiveId);
  if (record.status !== 'completed') {
    throw new StoreError(409, `Backup archive is ${record.status} and cannot be restored.`);
  }
  const envelope = await assembleEnvelope(store, record);
  const payload = decryptBackup(envelope, input.passphrase);
  const preview = await summariseRestore(store, payload, false);
  const result = await restoreBackup(store, payload, input.confirmation);
  logEvent('warning', 'backup.restored', {
    archiveId,
    documentCount: result.totalDocuments,
  });
  return {
    ...preview,
    dryRun: false,
    restoredDocuments: result.totalDocuments,
    archiveId,
  };
}

export async function deleteBackupArchive(
  store: DocumentStore,
  archiveIdInput: string,
): Promise<{ deleted: true; archiveId: string; deletedChunks: number }> {
  const archiveId = validateArchiveId(archiveIdInput);
  const raw = await store.get(`${BACKUP_ARCHIVES_COLLECTION}/${archiveId}`);
  if (!raw) throw new StoreError(404, 'Backup archive not found.');
  const record = toArchiveRecord(archiveId, raw);
  if (record.status === 'running') {
    throw new StoreError(409, 'Backup archive is still running and cannot be deleted yet.');
  }
  const chunks = await store.list(`${BACKUP_ARCHIVES_COLLECTION}/${archiveId}/chunks`, { limit: 5000 });
  for (const chunk of chunks) {
    await store.delete(`${BACKUP_ARCHIVES_COLLECTION}/${archiveId}/chunks/${chunk.id}`);
  }
  await store.delete(`${BACKUP_ARCHIVES_COLLECTION}/${archiveId}`);
  logEvent('info', 'backup.archive_deleted', {
    archiveId,
    deletedChunks: chunks.length,
  });
  return { deleted: true, archiveId, deletedChunks: chunks.length };
}

export async function getBackupStatus(store: DocumentStore): Promise<BackupStatus> {
  const schedule = getBackupScheduleConfig();
  const [runSnapshots, archiveSnapshots] = await Promise.all([
    store.list(BACKUP_RUNS_COLLECTION, { limit: 200 }),
    store.list(BACKUP_ARCHIVES_COLLECTION, { limit: 200 }),
  ]);
  const runs = runSnapshots
    .map((snapshot) => toRunRecord(snapshot.id, snapshot.data))
    .sort((a, b) => b.startedAtIso.localeCompare(a.startedAtIso));
  const archives = archiveSnapshots
    .map((snapshot) => toArchiveStatus(toArchiveRecord(snapshot.id, snapshot.data)))
    .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  const lastCompleted = runs.find((run) => run.status === 'completed');
  return {
    schedule,
    storeKind: store.kind,
    lastCompletedAtIso: lastCompleted?.completedAtIso ?? null,
    latestRun: runs[0] ?? null,
    runs: runs.slice(0, 20),
    archives: archives.slice(0, 50),
    retentionPolicy: `Keep the newest ${schedule.retentionCount} completed archive(s); remove older completed archives and failed/incomplete archives older than 24 hours.`,
  };
}

/**
 * Retention cleanup: keeps the newest configured number of completed backups,
 * deletes older completed archives and removes failed/incomplete archives
 * older than 24 hours. Never deletes a `running` archive (reconcile first).
 */
export async function pruneBackupArchives(
  store: DocumentStore,
  options: { retentionCount?: number; now?: Date } = {},
): Promise<{ keptArchiveIds: string[]; deletedArchiveIds: string[] }> {
  const retentionCount =
    options.retentionCount !== undefined
      ? clampInt(options.retentionCount, 1, 100, 7)
      : getBackupScheduleConfig().retentionCount;
  const now = options.now ?? new Date();
  const snapshots = await store.list(BACKUP_ARCHIVES_COLLECTION, { limit: 500 });
  const records = snapshots
    .map((snapshot) => toArchiveRecord(snapshot.id, snapshot.data))
    .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  const completed = records.filter((record) => record.status === 'completed');
  const keepCompleted = new Set(completed.slice(0, retentionCount).map((record) => record.id));
  const keptArchiveIds: string[] = [];
  const deletedArchiveIds: string[] = [];
  const staleCutoff = now.getTime() - 24 * 60 * 60 * 1000;

  for (const record of records) {
    if (record.status === 'running') {
      keptArchiveIds.push(record.id);
      continue;
    }
    const shouldKeep =
      record.status === 'completed'
        ? keepCompleted.has(record.id)
        : Date.parse(record.updatedAtIso || record.createdAtIso) >= staleCutoff;
    if (shouldKeep) {
      keptArchiveIds.push(record.id);
      continue;
    }
    const chunks = await store.list(`${BACKUP_ARCHIVES_COLLECTION}/${record.id}/chunks`, {
      limit: 5000,
    });
    for (const chunk of chunks) {
      await store.delete(`${BACKUP_ARCHIVES_COLLECTION}/${record.id}/chunks/${chunk.id}`);
    }
    await store.delete(`${BACKUP_ARCHIVES_COLLECTION}/${record.id}`);
    deletedArchiveIds.push(record.id);
  }

  if (completed.length > retentionCount) {
    logEvent('info', 'backup.retention_pruned', {
      kept: keptArchiveIds.length,
      deleted: deletedArchiveIds.length,
      retentionCount,
    });
  }
  return { keptArchiveIds, deletedArchiveIds };
}

/**
 * Startup reconciliation: any run/archive left in `running` state by a crash,
 * restart or free-tier sleep is marked `incomplete` so administrators can see
 * that a backup did not finish. Completed archives are not modified.
 */
export async function reconcileIncompleteBackups(
  store: DocumentStore,
  now = new Date(),
): Promise<{ markedRuns: number; markedArchives: number }> {
  const nowIso = now.toISOString();
  const [runSnapshots, archiveSnapshots] = await Promise.all([
    store.list(BACKUP_RUNS_COLLECTION, { limit: 500 }),
    store.list(BACKUP_ARCHIVES_COLLECTION, { limit: 500 }),
  ]);
  let markedRuns = 0;
  let markedArchives = 0;

  for (const snapshot of runSnapshots) {
    const record = toRunRecord(snapshot.id, snapshot.data);
    if (record.status !== 'running') continue;
    await store.set(`${BACKUP_RUNS_COLLECTION}/${record.id}`, {
      ...snapshot.data,
      id: record.id,
      status: 'incomplete',
      completedAtIso: nowIso,
      errorCategory: 'interrupted',
    });
    markedRuns += 1;
  }
  for (const snapshot of archiveSnapshots) {
    const record = toArchiveRecord(snapshot.id, snapshot.data);
    if (record.status !== 'running') continue;
    // Remove any chunks that were written before interruption; metadata marks
    // the archive incomplete for visibility and retention cleanup.
    const chunks = await store.list(`${BACKUP_ARCHIVES_COLLECTION}/${record.id}/chunks`, {
      limit: 5000,
    });
    for (const chunk of chunks) {
      await store.delete(`${BACKUP_ARCHIVES_COLLECTION}/${record.id}/chunks/${chunk.id}`);
    }
    await store.set(`${BACKUP_ARCHIVES_COLLECTION}/${record.id}`, {
      ...snapshot.data,
      id: record.id,
      status: 'incomplete',
      updatedAtIso: nowIso,
      completedAtIso: nowIso,
      errorCategory: 'interrupted',
    });
    markedArchives += 1;
  }

  if (markedRuns > 0 || markedArchives > 0) {
    logEvent('warning', 'backup.reconciled_incomplete', { markedRuns, markedArchives });
  }
  return { markedRuns, markedArchives };
}

/**
 * Scheduled backup runner. Enabling requires BACKUP_SCHEDULE_ENABLED=true and
 * BACKUP_PASSPHRASE (>=12 chars). Runs at most once per interval and records a
 * failed run if the passphrase is missing, so administrators see the problem.
 */
export async function runScheduledBackupIfDue(
  store: DocumentStore,
  now = new Date(),
): Promise<ScheduledBackupResult> {
  const config = getBackupScheduleConfig();
  if (!config.enabled) return { ran: false, reason: 'disabled' };

  const runSnapshots = await store.list(BACKUP_RUNS_COLLECTION, { limit: 200 });
  const scheduledRuns = runSnapshots
    .map((snapshot) => toRunRecord(snapshot.id, snapshot.data))
    .filter(
      (run) =>
        run.kind === 'scheduled' &&
        (run.status === 'completed' || run.status === 'failed' || run.status === 'incomplete') &&
        run.startedAtIso,
    )
    .sort((a, b) => b.startedAtIso.localeCompare(a.startedAtIso));
  const intervalMs = config.intervalHours * 60 * 60 * 1000;
  const lastRun = scheduledRuns[0];
  if (lastRun && now.getTime() - Date.parse(lastRun.startedAtIso) < intervalMs) {
    return { ran: false, reason: 'not_due', run: lastRun };
  }

  if (!config.passphraseConfigured) {
    const run = await recordFailedRun(store, {
      kind: 'scheduled',
      errorCategory: 'passphrase_not_configured',
      now,
    });
    logEvent('warning', 'backup.scheduled_skipped', {
      reason: 'passphrase_not_configured',
      runId: run.id,
    });
    return { ran: false, reason: 'passphrase_not_configured', run };
  }

  try {
    const result = await createBackupArchive(store, {
      passphrase: String(process.env.BACKUP_PASSPHRASE ?? ''),
      kind: 'scheduled',
      now,
    });
    await pruneBackupArchives(store, { now });
    return { ran: true, reason: 'completed', archive: result.archive };
  } catch (error) {
    logEvent('error', 'backup.scheduled_failed', {
      ...logErrorDetail(error),
    });
    const latest = await store.list(BACKUP_RUNS_COLLECTION, { limit: 20 });
    const run = latest
      .map((snapshot) => toRunRecord(snapshot.id, snapshot.data))
      .sort((a, b) => b.startedAtIso.localeCompare(a.startedAtIso))[0];
    return { ran: false, reason: 'failed', ...(run ? { run } : {}) };
  }
}

/**
 * Starts the in-process backup scheduler. This is best-effort on free-tier
 * hosting (the instance must be awake for timers to fire); the server startup
 * path also runs a due-check and reconciles interrupted backups. Intervals are
 * unref'd only for tests; in production the HTTP listener keeps the process up.
 */
export function startBackupScheduler(
  store: DocumentStore,
  options: { onError?: (error: unknown) => void } = {},
): { stop: () => void } {
  const config = getBackupScheduleConfig();
  if (!config.enabled) {
    return { stop: () => undefined };
  }
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    try {
      await runScheduledBackupIfDue(store);
    } catch (error) {
      if (options.onError) options.onError(error);
      logEvent('error', 'backup.scheduler_tick_failed', logErrorDetail(error));
    }
  };
  // Run a due-check shortly after startup, then poll at the configured interval.
  const startupTimer = setTimeout(() => {
    void tick();
  }, 10_000);
  const intervalMs = Math.min(config.intervalHours * 60 * 60 * 1000, 60 * 60 * 1000);
  const pollTimer = setInterval(() => {
    void tick();
  }, Math.max(60_000, intervalMs));
  if (typeof startupTimer.unref === 'function') startupTimer.unref();
  if (typeof pollTimer.unref === 'function') pollTimer.unref();
  logEvent('info', 'backup.scheduler_started', {
    intervalHours: config.intervalHours,
    retentionCount: config.retentionCount,
    passphraseConfigured: config.passphraseConfigured,
  });
  return {
    stop: () => {
      stopped = true;
      clearTimeout(startupTimer);
      clearInterval(pollTimer);
    },
  };
}

/** Removes old run rows beyond the visible status window (best effort). */
export async function pruneBackupRuns(store: DocumentStore): Promise<number> {
  const snapshots = await store.list(BACKUP_RUNS_COLLECTION, { limit: 500 });
  const records = snapshots
    .map((snapshot) => toRunRecord(snapshot.id, snapshot.data))
    .sort((a, b) => b.startedAtIso.localeCompare(a.startedAtIso));
  let deleted = 0;
  for (const record of records.slice(RUN_RETENTION_LIMIT)) {
    if (record.status === 'running') continue;
    await store.delete(`${BACKUP_RUNS_COLLECTION}/${record.id}`);
    deleted += 1;
  }
  return deleted;
}
