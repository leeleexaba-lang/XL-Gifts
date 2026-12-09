/**
 * Minimal document-store abstraction shared by the Firestore backend
 * (authoritative in production) and the file-backed backend used for local
 * development and automated tests.
 *
 * All domain writes go through this interface so ordering, payment and audit
 * invariants are implemented exactly once, and can be exercised without a
 * live Firestore project.
 */

export type DocData = Record<string, unknown>;

export interface DocSnapshot {
  id: string;
  data: DocData;
}

export interface Transaction {
  get(path: string): Promise<DocData | null>;
  set(path: string, data: DocData): void;
  update(path: string, partial: DocData): void;
  delete(path: string): void;
}

export interface DocumentStore {
  readonly kind: 'firestore' | 'local';
  get(path: string): Promise<DocData | null>;
  set(path: string, data: DocData): Promise<void>;
  delete(path: string): Promise<void>;
  list(collectionPath: string, options?: { limit?: number }): Promise<DocSnapshot[]>;
  runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T>;
}

export class StoreConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoreConflictError';
  }
}

/** Bold, explicitly-typed error carrying an HTTP status for route handlers. */
export class StoreError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'StoreError';
  }
}

export function isMissingDoc(data: DocData | null): boolean {
  return data === null;
}
