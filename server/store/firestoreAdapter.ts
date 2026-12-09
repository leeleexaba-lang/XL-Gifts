import type { Firestore, QueryDocumentSnapshot, DocumentData } from 'firebase-admin/firestore';
import {
  DocData,
  DocSnapshot,
  DocumentStore,
  Transaction,
} from './types.ts';

function toPlain(value: DocumentData): DocData {
  const out: DocData = {};
  for (const [key, raw] of Object.entries(value)) {
    if (raw && typeof raw === 'object' && 'toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
      out[key] = (raw as { toDate: () => Date }).toDate().toISOString();
    } else if (Array.isArray(raw)) {
      out[key] = raw.map((entry) =>
        entry && typeof entry === 'object' && !Array.isArray(entry)
          ? toPlain(entry as DocumentData)
          : entry,
      );
    } else if (raw && typeof raw === 'object') {
      out[key] = toPlain(raw as DocumentData);
    } else {
      out[key] = raw;
    }
  }
  return out;
}

function fromSnapshot(snap: QueryDocumentSnapshot | { id: string; data: () => DocumentData | undefined; exists: boolean }): DocSnapshot | null {
  if (!('exists' in snap) || !snap.exists) return null;
  const data = snap.data();
  if (!data) return null;
  return { id: snap.id, data: toPlain(data) };
}

/**
 * Firestore-backed authoritative store used in production.
 *
 * All timestamps are written as ISO-8601 strings so the same document shapes
 * are produced by the local backend and by tests.
 */
export class FirestoreDocumentStore implements DocumentStore {
  readonly kind = 'firestore' as const;

  constructor(private readonly db: Firestore) {}

  async get(docPath: string): Promise<DocData | null> {
    const snap = await this.db.doc(docPath).get();
    if (!snap.exists) return null;
    const data = snap.data();
    return data ? toPlain(data) : null;
  }

  async set(docPath: string, data: DocData): Promise<void> {
    await this.db.doc(docPath).set(data);
  }

  async delete(docPath: string): Promise<void> {
    await this.db.doc(docPath).delete();
  }

  async list(collectionPath: string, options?: { limit?: number }): Promise<DocSnapshot[]> {
    const snap = await this.db
      .collection(collectionPath)
      .limit(options?.limit ?? 500)
      .get();
    const out: DocSnapshot[] = [];
    for (const doc of snap.docs) {
      const mapped = fromSnapshot(doc as QueryDocumentSnapshot);
      if (mapped) out.push(mapped);
    }
    return out;
  }

  async runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(async (firestoreTx) => {
      const tx: Transaction = {
        get: async (docPath: string) => {
          const snap = await firestoreTx.get(this.db.doc(docPath));
          if (!snap.exists) return null;
          const data = snap.data();
          return data ? toPlain(data) : null;
        },
        set: (docPath: string, data: DocData) => {
          firestoreTx.set(this.db.doc(docPath), data);
        },
        update: (docPath: string, partial: DocData) => {
          firestoreTx.set(this.db.doc(docPath), partial, { merge: true });
        },
        delete: (docPath: string) => {
          firestoreTx.delete(this.db.doc(docPath));
        },
      };
      return fn(tx);
    });
  }
}
