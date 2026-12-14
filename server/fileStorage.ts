import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { DATA_DIR, STORAGE_BUCKET, isProduction } from './config.ts';
import { getAdminBucket, getAdminFirestore } from './firebaseAdmin.ts';
import { FirestoreDocumentStore } from './store/firestoreAdapter.ts';
import type { DocumentStore } from './store/types.ts';

export type UploadKind = 'proofs' | 'products';

export interface FileStorage {
  readonly backend: 'gcs' | 'local' | 'firestore';
  readonly bucket?: string;
  save(kind: UploadKind, fileId: string, buffer: Buffer, mimeType: string): Promise<void>;
  exists(kind: UploadKind, fileId: string): Promise<boolean>;
  stream(kind: UploadKind, fileId: string): Promise<Readable | null>;
  delete(kind: UploadKind, fileId: string): Promise<void>;
}

const LOCAL_ROOTS: Record<UploadKind, string> = {
  proofs: path.join(DATA_DIR, 'uploads', 'proofs'),
  products: path.join(DATA_DIR, 'uploads', 'products'),
};

function assertSafeFileId(fileId: string): void {
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|pdf)$/.test(fileId)) {
    throw new Error('Unsafe upload file identifier.');
  }
}

class LocalFileStorage implements FileStorage {
  readonly backend = 'local' as const;

  private root(kind: UploadKind): string {
    return LOCAL_ROOTS[kind];
  }

  private target(kind: UploadKind, fileId: string): string {
    assertSafeFileId(fileId);
    const root = path.resolve(this.root(kind));
    const resolved = path.resolve(root, fileId);
    if (!resolved.startsWith(root + path.sep)) throw new Error('Upload path escaped its root.');
    return resolved;
  }

  async save(kind: UploadKind, fileId: string, buffer: Buffer): Promise<void> {
    const target = this.target(kind, fileId);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, buffer);
  }

  async exists(kind: UploadKind, fileId: string): Promise<boolean> {
    try {
      return fs.existsSync(this.target(kind, fileId));
    } catch {
      return false;
    }
  }

  async stream(kind: UploadKind, fileId: string): Promise<Readable | null> {
    try {
      const target = this.target(kind, fileId);
      if (!fs.existsSync(target)) return null;
      return fs.createReadStream(target);
    } catch {
      return null;
    }
  }

  async delete(kind: UploadKind, fileId: string): Promise<void> {
    try {
      const target = this.target(kind, fileId);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // Best effort cleanup only.
    }
  }
}

class GcsFileStorage implements FileStorage {
  readonly backend = 'gcs' as const;
  readonly bucket: string;

  constructor(
    private readonly bucketHandle: NonNullable<ReturnType<typeof getAdminBucket>>,
    bucketName: string,
  ) {
    this.bucket = bucketName;
  }

  private objectName(kind: UploadKind, fileId: string): string {
    assertSafeFileId(fileId);
    return `uploads/${kind}/${fileId}`;
  }

  async save(kind: UploadKind, fileId: string, buffer: Buffer, mimeType: string): Promise<void> {
    await this.bucketHandle.file(this.objectName(kind, fileId)).save(buffer, {
      contentType: mimeType,
      resumable: false,
      metadata: { cacheControl: kind === 'products' ? 'public, max-age=86400' : 'private, no-store' },
    });
  }

  async exists(kind: UploadKind, fileId: string): Promise<boolean> {
    try {
      const [found] = await this.bucketHandle.file(this.objectName(kind, fileId)).exists();
      return found;
    } catch {
      return false;
    }
  }

  async stream(kind: UploadKind, fileId: string): Promise<Readable | null> {
    try {
      return this.bucketHandle.file(this.objectName(kind, fileId)).createReadStream();
    } catch {
      return null;
    }
  }

  async delete(kind: UploadKind, fileId: string): Promise<void> {
    try {
      await this.bucketHandle.file(this.objectName(kind, fileId)).delete({ ignoreNotFound: true });
    } catch {
      // Best effort cleanup only.
    }
  }
}

/**
 * Stores uploads as base64 chunks in Firestore so the store works on a free
 * plan with no Cloud Storage bucket. Proof files are private: Firestore rules
 * deny all client access and the API streams them with the Admin SDK.
 *
 * Chunk size stays well under Firestore's 1 MiB document limit after base64
 * expansion. Metadata is written last so a partial upload is never advertised
 * as complete.
 */
const FIRESTORE_CHUNK_BYTES = 512 * 1024;

export class FirestoreFileStorage implements FileStorage {
  readonly backend = 'firestore' as const;

  constructor(private readonly store: DocumentStore) {}

  private metaPath(kind: UploadKind, fileId: string): string {
    assertSafeFileId(fileId);
    return `uploadBlobs/${kind}__${fileId}`;
  }

  private chunksPath(kind: UploadKind, fileId: string): string {
    return `${this.metaPath(kind, fileId)}/chunks`;
  }

  private chunkPath(kind: UploadKind, fileId: string, index: number): string {
    return `${this.chunksPath(kind, fileId)}/${String(index).padStart(4, '0')}`;
  }

  async save(kind: UploadKind, fileId: string, buffer: Buffer, mimeType: string): Promise<void> {
    const chunksPath = this.chunksPath(kind, fileId);
    const existing = await this.store.list(chunksPath, { limit: 1000 });
    for (const chunk of existing) {
      await this.store.delete(`${chunksPath}/${chunk.id}`);
    }

    const chunks: Buffer[] = [];
    for (let offset = 0; offset < buffer.length; offset += FIRESTORE_CHUNK_BYTES) {
      chunks.push(buffer.subarray(offset, offset + FIRESTORE_CHUNK_BYTES));
    }
    if (chunks.length === 0) chunks.push(Buffer.alloc(0));

    for (let index = 0; index < chunks.length; index += 1) {
      await this.store.set(this.chunkPath(kind, fileId, index), {
        data: chunks[index].toString('base64'),
      });
    }

    await this.store.set(this.metaPath(kind, fileId), {
      kind,
      fileId,
      mimeType,
      sizeBytes: buffer.length,
      chunkCount: chunks.length,
      createdAtIso: new Date().toISOString(),
    });
  }

  async exists(kind: UploadKind, fileId: string): Promise<boolean> {
    try {
      return (await this.store.get(this.metaPath(kind, fileId))) !== null;
    } catch {
      return false;
    }
  }

  async stream(kind: UploadKind, fileId: string): Promise<Readable | null> {
    const meta = await this.store.get(this.metaPath(kind, fileId));
    if (!meta) return null;
    const count = Number(meta.chunkCount);
    if (!Number.isInteger(count) || count < 1) return null;

    const store = this.store;
    const base = this.chunksPath(kind, fileId);
    async function* readChunks() {
      for (let index = 0; index < count; index += 1) {
        const doc = await store.get(`${base}/${String(index).padStart(4, '0')}`);
        if (!doc || typeof doc.data !== 'string') {
          throw new Error('Upload chunk missing from storage.');
        }
        yield Buffer.from(doc.data, 'base64');
      }
    }
    return Readable.from(readChunks());
  }

  async delete(kind: UploadKind, fileId: string): Promise<void> {
    try {
      const chunksPath = this.chunksPath(kind, fileId);
      const chunks = await this.store.list(chunksPath, { limit: 1000 });
      for (const chunk of chunks) {
        await this.store.delete(`${chunksPath}/${chunk.id}`);
      }
      await this.store.delete(this.metaPath(kind, fileId));
    } catch {
      // Best effort cleanup only.
    }
  }
}

/**
 * Persists customer proofs and product images.
 *
 * Cloud Run containers are ephemeral, so durable storage requires a Cloud
 * Storage bucket (`UPLOAD_BUCKET`). Without one, files are written to disk and
 * will be lost on redeploy/scale-in; that is logged loudly in production.
 */
export function createFileStorage(backend?: 'firestore' | 'local'): FileStorage {
  const uploadMode = (process.env.UPLOAD_STORAGE || '').trim().toLowerCase();

  // Explicit opt-in for the free-plan path: keep files in Firestore instead of
  // requiring a Cloud Storage bucket. This is the only durable option when
  // billing (and therefore GCS) is unavailable.
  if (uploadMode === 'firestore') {
    const db = getAdminFirestore();
    if (db) return new FirestoreFileStorage(new FirestoreDocumentStore(db));
    console.warn(
      '[uploads] UPLOAD_STORAGE=firestore but Firestore is unavailable; falling back to local disk.',
    );
  }

  // A local development/test store keeps uploads on local disk too. Without
  // this, every proof upload 500s on a machine where the configured Cloud
  // Storage bucket is not provisioned. An explicit UPLOAD_BUCKET still wins.
  const explicitBucket = (process.env.UPLOAD_BUCKET || '').trim();
  if (backend === 'local' && !explicitBucket) {
    return new LocalFileStorage();
  }

  if (STORAGE_BUCKET && uploadMode !== 'local') {
    const bucket = getAdminBucket();
    if (bucket) return new GcsFileStorage(bucket, STORAGE_BUCKET);
    console.warn(
      `[uploads] UPLOAD_BUCKET="${STORAGE_BUCKET}" is set but Cloud Storage is unavailable; falling back to local disk.`,
    );
  }

  if (isProduction && uploadMode !== 'local') {
    console.warn(
      '[uploads] WARNING: no durable upload backend configured. Proofs and images are written to the container filesystem and will not survive a redeploy or scale-out. Set UPLOAD_STORAGE=firestore or UPLOAD_BUCKET.',
    );
  }

  return new LocalFileStorage();
}
