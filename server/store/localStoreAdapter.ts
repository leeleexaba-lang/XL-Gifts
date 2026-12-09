import fs from 'node:fs';
import path from 'node:path';
import {
  DocData,
  DocSnapshot,
  DocumentStore,
  Transaction,
} from './types.ts';

/**
 * File-backed document store for local development and tests.
 *
 * Transactions are serialised through a promise queue, so concurrent order
 * creation inside a single Node process cannot interleave reads and writes.
 * This backend is intentionally NOT used in production: Cloud Run instances
 * have ephemeral disks and can scale horizontally, so `createStore()` refuses
 * to fall back to it when NODE_ENV=production.
 */
export class LocalDocumentStore implements DocumentStore {
  readonly kind = 'local' as const;
  private docs = new Map<string, DocData>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as {
        documents?: Record<string, DocData>;
      };
      for (const [key, value] of Object.entries(parsed.documents ?? {})) {
        if (value && typeof value === 'object') this.docs.set(key, value);
      }
    } catch {
      // A corrupt local store must not be silently overwritten with an empty
      // one, so keep the in-memory map empty but leave the file untouched for
      // manual recovery.
      console.error(
        `[store] Could not read local document store at ${this.filePath}; leaving the file in place.`,
      );
    }
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const documents: Record<string, DocData> = {};
    for (const [key, value] of this.docs) documents[key] = value;
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ documents }, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  private enqueue<T>(fn: () => Promise<T> | T): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async get(docPath: string): Promise<DocData | null> {
    const found = this.docs.get(docPath);
    return found ? structuredClone(found) : null;
  }

  async set(docPath: string, data: DocData): Promise<void> {
    await this.enqueue(() => {
      this.docs.set(docPath, structuredClone(data));
      this.persist();
    });
  }

  async delete(docPath: string): Promise<void> {
    await this.enqueue(() => {
      this.docs.delete(docPath);
      this.persist();
    });
  }

  async list(collectionPath: string, options?: { limit?: number }): Promise<DocSnapshot[]> {
    const prefix = `${collectionPath}/`;
    const out: DocSnapshot[] = [];
    for (const [key, value] of this.docs) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      if (rest.includes('/')) continue;
      out.push({ id: rest, data: structuredClone(value) });
    }
    out.sort((a, b) => a.id.localeCompare(b.id));
    const limit = options?.limit ?? 500;
    return out.slice(0, limit);
  }

  async runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      const staged = new Map<string, DocData | null>();
      const tx: Transaction = {
        get: async (docPath: string) => {
          if (staged.has(docPath)) {
            const value = staged.get(docPath);
            return value ? structuredClone(value) : null;
          }
          const value = this.docs.get(docPath);
          return value ? structuredClone(value) : null;
        },
        set: (docPath: string, data: DocData) => {
          staged.set(docPath, structuredClone(data));
        },
        update: (docPath: string, partial: DocData) => {
          const base = staged.has(docPath)
            ? staged.get(docPath)
            : this.docs.get(docPath);
          if (!base) throw new Error(`Cannot update missing document ${docPath}`);
          staged.set(docPath, { ...structuredClone(base), ...structuredClone(partial) });
        },
        delete: (docPath: string) => {
          staged.set(docPath, null);
        },
      };

      const result = await fn(tx);

      for (const [docPath, value] of staged) {
        if (value === null) this.docs.delete(docPath);
        else this.docs.set(docPath, value);
      }
      this.persist();
      return result;
    });
  }
}
