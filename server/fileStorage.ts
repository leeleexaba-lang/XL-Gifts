import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { DATA_DIR, STORAGE_BUCKET, isProduction } from './config.ts';
import { getAdminBucket } from './firebaseAdmin.ts';

export type UploadKind = 'proofs' | 'products';

export interface FileStorage {
  readonly backend: 'gcs' | 'local';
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
 * Persists customer proofs and product images.
 *
 * Cloud Run containers are ephemeral, so durable storage requires a Cloud
 * Storage bucket (`UPLOAD_BUCKET`). Without one, files are written to disk and
 * will be lost on redeploy/scale-in; that is logged loudly in production.
 */
export function createFileStorage(backend?: 'firestore' | 'local'): FileStorage {
  // A local development/test store keeps uploads on local disk too. Without
  // this, every proof upload 500s on a machine where the configured Cloud
  // Storage bucket is not provisioned. An explicit UPLOAD_BUCKET still wins.
  const explicitBucket = (process.env.UPLOAD_BUCKET || '').trim();
  if (backend === 'local' && !explicitBucket) {
    return new LocalFileStorage();
  }

  if (STORAGE_BUCKET) {
    const bucket = getAdminBucket();
    if (bucket) return new GcsFileStorage(bucket, STORAGE_BUCKET);
    console.warn(
      `[uploads] UPLOAD_BUCKET="${STORAGE_BUCKET}" is set but Cloud Storage is unavailable; falling back to local disk.`,
    );
  }

  if (isProduction) {
    console.warn(
      '[uploads] WARNING: no UPLOAD_BUCKET configured. Proofs and images are written to the container filesystem and will not survive a redeploy or scale-out.',
    );
  }

  return new LocalFileStorage();
}
