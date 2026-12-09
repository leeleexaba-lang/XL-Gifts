import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  STORAGE_BUCKET,
  isFirestoreEmulator,
} from './config.ts';

let app: App | null = null;
let initError: string | null = null;
let attempted = false;

function buildApp(): App {
  const serviceAccountJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const serviceAccountPath = (process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '').trim();

  const options: Parameters<typeof initializeApp>[0] = {
    projectId: FIREBASE_PROJECT_ID || undefined,
  };

  if (serviceAccountJson) {
    options.credential = cert(JSON.parse(serviceAccountJson) as Parameters<typeof cert>[0]);
  } else if (serviceAccountPath) {
    options.credential = cert(serviceAccountPath);
  } else if (!isFirestoreEmulator()) {
    // Cloud Run / GCE supply credentials through the metadata server.
    options.credential = applicationDefault();
  }

  if (STORAGE_BUCKET) options.storageBucket = STORAGE_BUCKET;

  return getApps().length > 0 ? getApps()[0] : initializeApp(options);
}

/**
 * Initialises the Firebase Admin SDK once. Returns null (with a readable
 * reason) when credentials are absent instead of crashing the process, so
 * `/api/health` can still answer and API routes can fail closed with 503.
 */
export function initFirebaseAdmin(): { app: App | null; error: string | null } {
  if (attempted) return { app, error: initError };
  attempted = true;

  if (!FIREBASE_PROJECT_ID) {
    initError = 'FIREBASE_PROJECT_ID is not configured.';
    return { app, error: initError };
  }

  try {
    app = buildApp();
    initError = null;
  } catch (error) {
    initError = error instanceof Error ? error.message : 'Firebase Admin initialisation failed.';
  }
  return { app, error: initError };
}

export function getAdminApp(): App | null {
  return initFirebaseAdmin().app;
}

export function getAdminFirestore(): Firestore | null {
  const initialized = getAdminApp();
  if (!initialized) return null;
  try {
    return getFirestore(initialized, FIRESTORE_DATABASE_ID);
  } catch {
    try {
      return getFirestore(initialized);
    } catch {
      return null;
    }
  }
}

export function getAdminAuth(): Auth | null {
  const initialized = getAdminApp();
  if (!initialized) return null;
  try {
    return getAuth(initialized);
  } catch {
    return null;
  }
}

export function getAdminBucket() {
  const initialized = getAdminApp();
  if (!initialized || !STORAGE_BUCKET) return null;
  try {
    return getStorage(initialized).bucket(STORAGE_BUCKET);
  } catch {
    return null;
  }
}

export function firebaseAdminError(): string | null {
  return initFirebaseAdmin().error;
}
