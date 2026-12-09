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

async function startServer() {
  const { app: firebaseApp, error } = initFirebaseAdmin();
  const adminMailbox = process.env.ADMIN_EMAILS || 'leeleexaba@gmail.com';
  console.log(`[firebase] admin sdk: ${firebaseApp ? 'initialised' : `unavailable (${error})`}`);
  console.log(`[auth] administrator allowlist: ${adminMailbox}`);

  // Production refuses to start without Firestore rather than persisting orders
  // to a container filesystem that disappears on the next deploy.
  const selection = createStore();
  if (selection.warning) console.warn(`[store] ${selection.warning}`);
  console.log(`[store] authoritative backend: ${selection.backend}`);

  const store = selection.store;
  const orders = new OrderService(store);
  const catalogue = new CatalogueService(store);
  const files = createFileStorage(selection.backend);

  const admin = createAdminAuth({
    hasAdminDocument: async (uid: string) => {
      const doc = await store.get(`admins/${uid}`);
      return Boolean(doc && (doc.role === 'admin' || doc.active === true));
    },
  });

  await catalogue.ensureSeeded();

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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`XL Media Store running on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
    if (isProduction && !firebaseApp) {
      console.error(
        `[fatal] Production requires Firebase Admin. ${firebaseAdminError() ?? 'Credentials missing.'}`,
      );
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start XL Media Store server:', err);
  process.exit(1);
});
