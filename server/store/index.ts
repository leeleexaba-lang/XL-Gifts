import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, isProduction, shouldUseFirestore } from '../config.ts';
import { firebaseAdminError, getAdminFirestore } from '../firebaseAdmin.ts';
import { FirestoreDocumentStore } from './firestoreAdapter.ts';
import { LocalDocumentStore } from './localStoreAdapter.ts';
import { DocumentStore } from './types.ts';

const LEGACY_STATE_FILE = path.join(DATA_DIR, 'store.json');
const LOCAL_DOC_FILE = path.join(DATA_DIR, 'local-store.json');

export interface StoreSelection {
  store: DocumentStore;
  backend: 'firestore' | 'local';
  warning?: string;
}

/**
 * Chooses the authoritative store.
 *
 * Production: Firestore only. If Firestore is unreachable the application
 * refuses to start rather than writing orders to a disposable disk.
 * Development/test: Firestore when credentials/emulator are available,
 * otherwise a file-backed store so the storefront and tests still work.
 */
export function createStore(): StoreSelection {
  if (shouldUseFirestore()) {
    const db = getAdminFirestore();
    if (db) {
      return { store: new FirestoreDocumentStore(db), backend: 'firestore' };
    }
    if (isProduction) {
      throw new Error(
        `Firestore is required in production but Firebase Admin is not configured: ${
          firebaseAdminError() ?? 'unknown error'
        }`,
      );
    }
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const local = new LocalDocumentStore(LOCAL_DOC_FILE);
  return {
    store: local,
    backend: 'local',
    warning: isProduction
      ? undefined
      : `Using the file-backed local store at ${LOCAL_DOC_FILE}. Set Firebase Admin credentials (or FIRESTORE_EMULATOR_HOST) to use Firestore.`,
  };
}

/** Reads the pre-Firestore JSON state for migration/backup tooling only. */
export function readLegacyStateFile(): Record<string, unknown> | null {
  if (!fs.existsSync(LEGACY_STATE_FILE)) return null;
  return JSON.parse(fs.readFileSync(LEGACY_STATE_FILE, 'utf8')) as Record<string, unknown>;
}

export function legacyStatePath(): string {
  return LEGACY_STATE_FILE;
}

export { LOCAL_DOC_FILE };
