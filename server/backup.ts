import crypto from 'node:crypto';
import type { DocumentStore } from './store/types.ts';
import { StoreError } from './store/types.ts';

export const BACKUP_FORMAT = 'xlmedia-backup-v1';
export const BACKUP_CONFIRMATION_PHRASE = 'RESTORE XL MEDIA';

const ROOT_COLLECTIONS = [
  'products',
  'departments',
  'legalPages',
  'emailTemplates',
  'quoteRequests',
  'productCosts',
  'suppliers',
  'orders',
  'orderLookups',
  'orderNumbers',
  'counters',
  'orderIdempotency',
  'paymentIdempotency',
  'uploads',
  'uploadBlobs',
  'newsletterSubscribers',
  'newsletterSuppressions',
  'adminAuditLogs',
  'admins',
] as const;

const ROOT_DOCS = [
  'storeConfig/public',
  'storeConfig/banking',
  'storeConfig/integrations',
  'system/catalogue-seeded',
] as const;

const ORDER_SUBCOLLECTIONS = ['proofs', 'payments', 'auditLogs'] as const;

export interface BackupPayload {
  format: typeof BACKUP_FORMAT;
  exportedAtIso: string;
  documents: Record<string, Record<string, unknown>>;
  counts: Record<string, number>;
}

export interface BackupEnvelope {
  format: 'xlmedia-backup-envelope-v1';
  algorithm: 'aes-256-gcm';
  kdf: 'scrypt';
  salt: string;
  iv: string;
  authTag: string;
  ciphertext: string;
  createdAtIso: string;
}

export interface RestoreSummary {
  valid: boolean;
  dryRun: boolean;
  totalDocuments: number;
  existingDocuments: number;
  newDocuments: number;
  collections: Record<string, number>;
  exportedAtIso: string | null;
}

function collectionOf(path: string): string {
  if (path.startsWith('orders/')) {
    const parts = path.split('/');
    if (parts.length >= 4) return `orders/*/${parts[2]}`;
    return 'orders';
  }
  if (path.startsWith('uploadBlobs/')) {
    const parts = path.split('/');
    if (parts.length >= 4) return 'uploadBlobs/*/chunks';
    return 'uploadBlobs';
  }
  return path.split('/')[0];
}

function isAllowedRestorePath(docPath: string): boolean {
  if (!docPath || docPath.length > 400 || docPath.includes('..') || docPath.startsWith('/')) return false;
  if ((ROOT_DOCS as readonly string[]).includes(docPath)) return true;
  const parts = docPath.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return false;

  if (parts.length === 2) {
    return (ROOT_COLLECTIONS as readonly string[]).includes(parts[0]);
  }
  if (parts.length === 4 && parts[0] === 'orders') {
    return (ORDER_SUBCOLLECTIONS as readonly string[]).includes(parts[2]);
  }
  if (parts.length === 4 && parts[0] === 'uploadBlobs' && parts[2] === 'chunks') {
    return true;
  }
  return false;
}

function countByCollection(paths: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const docPath of paths) {
    const key = collectionOf(docPath);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export async function buildBackupPayload(store: DocumentStore, now = new Date()): Promise<BackupPayload> {
  const documents: Record<string, Record<string, unknown>> = {};

  for (const docPath of ROOT_DOCS) {
    const doc = await store.get(docPath);
    if (doc) documents[docPath] = doc;
  }

  for (const collection of ROOT_COLLECTIONS) {
    const snapshots = await store.list(collection, { limit: 20000 });
    for (const snapshot of snapshots) {
      const docPath = `${collection}/${snapshot.id}`;
      documents[docPath] = snapshot.data;

      if (collection === 'orders') {
        for (const sub of ORDER_SUBCOLLECTIONS) {
          const subSnapshots = await store.list(`${docPath}/${sub}`, { limit: 20000 });
          for (const subSnap of subSnapshots) {
            documents[`${docPath}/${sub}/${subSnap.id}`] = subSnap.data;
          }
        }
      } else if (collection === 'uploadBlobs') {
        const chunks = await store.list(`${docPath}/chunks`, { limit: 20000 });
        for (const chunk of chunks) {
          documents[`${docPath}/chunks/${chunk.id}`] = chunk.data;
        }
      }
    }
  }

  return {
    format: BACKUP_FORMAT,
    exportedAtIso: now.toISOString(),
    documents,
    counts: countByCollection(Object.keys(documents)),
  };
}

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
}

export function encryptBackup(payload: BackupPayload, passphrase: string): BackupEnvelope {
  if (typeof passphrase !== 'string' || passphrase.length < 12) {
    throw new StoreError(400, 'Backup passphrase must be at least 12 characters long.');
  }
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    format: 'xlmedia-backup-envelope-v1',
    algorithm: 'aes-256-gcm',
    kdf: 'scrypt',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    createdAtIso: new Date().toISOString(),
  };
}

export function decryptBackup(
  envelopeInput: string | BackupEnvelope,
  passphrase: string,
): BackupPayload {
  if (typeof passphrase !== 'string' || passphrase.length < 8) {
    throw new StoreError(400, 'A valid backup passphrase is required.');
  }
  let envelope: BackupEnvelope;
  try {
    envelope =
      typeof envelopeInput === 'string'
        ? (JSON.parse(envelopeInput) as BackupEnvelope)
        : envelopeInput;
  } catch {
    throw new StoreError(400, 'Backup file is not valid JSON.');
  }
  if (
    !envelope ||
    envelope.format !== 'xlmedia-backup-envelope-v1' ||
    envelope.algorithm !== 'aes-256-gcm' ||
    envelope.kdf !== 'scrypt' ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.authTag ||
    !envelope.ciphertext
  ) {
    throw new StoreError(400, 'Unsupported or corrupt backup file format.');
  }

  let payload: BackupPayload;
  try {
    const key = deriveKey(passphrase, Buffer.from(envelope.salt, 'base64'));
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(envelope.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(envelope.authTag, 'base64'));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
      decipher.final(),
    ]);
    payload = JSON.parse(plaintext.toString('utf8')) as BackupPayload;
  } catch {
    throw new StoreError(400, 'Unable to decrypt backup: wrong passphrase or corrupted/tampered file.');
  }

  if (
    !payload ||
    payload.format !== BACKUP_FORMAT ||
    !payload.documents ||
    typeof payload.documents !== 'object' ||
    Array.isArray(payload.documents)
  ) {
    throw new StoreError(400, 'Decrypted file is not a recognised XL Media backup payload.');
  }

  for (const [docPath, data] of Object.entries(payload.documents)) {
    if (!isAllowedRestorePath(docPath)) {
      throw new StoreError(400, `Backup contains an unsupported document path: ${docPath.slice(0, 120)}`);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new StoreError(400, `Backup document "${docPath}" is not a valid document object.`);
    }
  }

  return payload;
}

export async function summariseRestore(
  store: DocumentStore,
  payload: BackupPayload,
  dryRun: boolean,
): Promise<RestoreSummary> {
  const paths = Object.keys(payload.documents);
  let existingDocuments = 0;
  for (const docPath of paths) {
    if ((await store.get(docPath)) !== null) existingDocuments += 1;
  }
  return {
    valid: true,
    dryRun,
    totalDocuments: paths.length,
    existingDocuments,
    newDocuments: paths.length - existingDocuments,
    collections: countByCollection(paths),
    exportedAtIso: payload.exportedAtIso ?? null,
  };
}

export async function restoreBackup(
  store: DocumentStore,
  payload: BackupPayload,
  confirmation: string,
): Promise<RestoreSummary> {
  if (confirmation !== BACKUP_CONFIRMATION_PHRASE) {
    throw new StoreError(
      400,
      `Restore not performed. Type "${BACKUP_CONFIRMATION_PHRASE}" exactly to confirm.`,
    );
  }
  const entries = Object.entries(payload.documents);
  if (entries.length === 0) {
    throw new StoreError(400, 'Backup contains no documents to restore.');
  }
  // Never bulk-delete: restore writes only backup documents, leaving other
  // live documents (e.g. newer orders) untouched.
  for (const [docPath, data] of entries) {
    await store.set(docPath, data);
  }
  return summariseRestore(store, payload, false);
}

export { isAllowedRestorePath, collectionOf };
