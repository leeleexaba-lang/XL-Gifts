import fs from 'node:fs';
import path from 'node:path';

interface AppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
}

function readAppletConfig(): AppletConfig {
  try {
    return JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8'),
    ) as AppletConfig;
  } catch {
    return {};
  }
}

const applet = readAppletConfig();

export const isProduction = process.env.NODE_ENV === 'production';
export const PORT = Number(process.env.PORT || 3000);

/** Uploaded proofs/images live outside the app bundle and are never committed. */
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'server-data'));

export const FIREBASE_PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || applet.projectId || '').trim();
export const FIRESTORE_DATABASE_ID = (process.env.FIRESTORE_DATABASE_ID || applet.firestoreDatabaseId || '(default)').trim();
export const STORAGE_BUCKET = (
  process.env.UPLOAD_BUCKET ||
  applet.storageBucket ||
  ''
).trim();

/**
 * Accounts explicitly authorised as administrators. Must be set in production.
 * Falls back to the store owner's address only when the variable is unset, so
 * a fresh deployment is never left without any administrator.
 */
const BOOTSTRAP_ADMIN_EMAIL = 'leeleexaba@gmail.com';

export function adminAllowlist(): Set<string> {
  const raw = (process.env.ADMIN_EMAILS || '').trim();
  const emails = raw
    ? raw.split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean)
    : [BOOTSTRAP_ADMIN_EMAIL];
  return new Set(emails);
}

export function isFirestoreEmulator(): boolean {
  return Boolean(process.env.FIRESTORE_EMULATOR_HOST);
}

/**
 * Production must never silently persist to an ephemeral disk. Local JSON is a
 * development/test convenience only.
 */
export function shouldUseFirestore(): boolean {
  // The file-backed store is a development/test convenience only. In
  // production the authoritative backend is always Firestore, even if a stale
  // STORE_BACKEND=local is left in the environment, so orders can never be
  // written to a container disk that disappears on the next deploy.
  if (process.env.STORE_BACKEND === 'local' && !isProduction) return false;
  return true;
}
