import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createApp } from './server/app.ts';
import { createAdminAuth } from './server/adminAuth.ts';
import { isProduction, PORT } from './server/config.ts';
import { firebaseAdminError, initFirebaseAdmin } from './server/firebaseAdmin.ts';
import { createFileStorage } from './server/fileStorage.ts';
import { CatalogueService } from './server/services/catalogue.ts';
import { OrderService } from './server/services/orders.ts';
import { createStore } from './server/store/index.ts';
import {
  getBackupScheduleConfig,
  reconcileIncompleteBackups,
  startBackupScheduler,
} from './server/backupArchive.ts';

function fatal(message: string, error: unknown): never {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(`${message}: ${detail}`);
  process.exit(1);
}

async function startServer() {
  const { app: firebaseApp, error } = initFirebaseAdmin();
  const adminAllowlistConfigured = Boolean(String(process.env.ADMIN_EMAILS ?? '').trim());
  if (!adminAllowlistConfigured) {
    const warning =
      'ADMIN_EMAILS is not set; using the built-in bootstrap administrator. Set it before going live.';
    if (isProduction) console.warn(`[auth] WARNING: ${warning}`);
    else console.log(`[auth] ${warning}`);
  }
  console.log(`[firebase] admin sdk: ${firebaseApp ? 'initialised' : `unavailable (${error})`}`);
  console.log(
    `[auth] administrator allowlist: ${adminAllowlistConfigured ? 'configured via ADMIN_EMAILS' : 'bootstrap fallback'}`,
  );

  // Production refuses to start without Firestore rather than persisting orders
  // to a container filesystem that disappears on the next deploy.
  const selection = createStore();
  if (selection.warning) console.warn(`[store] ${selection.warning}`);
  console.log(`[store] authoritative backend: ${selection.backend}`);

  const store = selection.store;
  const orders = new OrderService(store, { backend: selection.backend });
  const catalogue = new CatalogueService(store);
  const files = createFileStorage(selection.backend);

  // Safe test-mode bypass is unavailable on production/Firestore; log the
  // authoritative state at startup (never the credentials or banking data).
  const checkoutTestMode =
    process.env.NODE_ENV !== 'production' &&
    process.env.STORE_BACKEND === 'local' &&
    process.env.CHECKOUT_TEST_MODE === 'true' &&
    selection.backend === 'local';
  if (process.env.CHECKOUT_TEST_MODE === 'true' && !checkoutTestMode) {
    console.warn(
      '[checkout] CHECKOUT_TEST_MODE is ignored: it requires a non-production local store and is disabled for real orders.',
    );
  } else if (checkoutTestMode) {
    console.warn(
      '[checkout] Test mode active on the local store: bypassed orders are marked isSample=true and cannot be created in production.',
    );
  }

  const admin = createAdminAuth({
    hasAdminDocument: async (uid: string) => {
      const doc = await store.get(`admins/${uid}`);
      return Boolean(doc && (doc.role === 'admin' || doc.active === true));
    },
  });

  // Touch the database before accepting traffic. Missing or unusable
  // credentials then fail here with a clear message instead of surfacing as an
  // asynchronous driver error after the port is already open.
  try {
    await catalogue.ensureSeeded();
    // Upgrade only untouched placeholder legal pages and add missing PAIA,
    // EFT & Payment and Complaints pages; edited pages are never overwritten.
    await catalogue.ensureLegalPagesCurrent();
    // Reconcile once per start so a restored or reset counter cannot reissue an
    // existing reference. Per-checkout creation only bootstraps when missing.
    await orders.ensureOrderCounter();
    // Any backup left `running` by a previous crash/restart/sleep is marked
    // `incomplete` so administrators never mistake it for a valid backup.
    await reconcileIncompleteBackups(store);
  } catch (startupError) {
    if (isProduction) {
      fatal('[fatal] Firestore is not reachable, refusing to start', startupError);
    }
    console.warn(`[store] startup database check skipped: ${(startupError as Error).message}`);
  }

  const app = createApp({
    store,
    orders,
    catalogue,
    files,
    admin,
    backend: selection.backend,
  });

  if (!isProduction) {
    // Loaded lazily so production installs can omit the vite devDependency.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1h', index: false }));
    // SPA fallback: the API router above has already answered /api requests.
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const scheduler = startBackupScheduler(store, {
    onError: (error) => {
      console.error(
        `[backup] scheduler error: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    },
  });
  const backupConfig = getBackupScheduleConfig();
  console.log(
    `[backup] private archive scheduling ${backupConfig.enabled ? `enabled (every ${backupConfig.intervalHours}h, retain ${backupConfig.retentionCount})` : 'disabled'}${backupConfig.enabled && !backupConfig.passphraseConfigured ? ' — BACKUP_PASSPHRASE missing or too short' : ''}`,
  );

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`XL Media Store running on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
    if (isProduction && !firebaseApp) {
      console.error(
        `[fatal] Production requires Firebase Admin. ${firebaseAdminError() ?? 'Credentials missing.'}`,
      );
    }
  });

  // Keep a way to stop timers during graceful shutdown/tests.
  process.on('SIGTERM', () => scheduler.stop());
}

process.on('unhandledRejection', (reason) => {
  const detail = reason instanceof Error ? reason.message : String(reason);
  console.error(`[fatal] Unhandled rejection: ${detail}`);
  process.exit(1);
});

startServer().catch((err) => {
  console.error('Failed to start XL Media Store server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
