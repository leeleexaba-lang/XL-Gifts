import express, { NextFunction, Request, RequestHandler, Response } from 'express';
import crypto from 'node:crypto';
import {
  SlidingWindowRateLimiter,
  detectAllowedMimeFromMagicBytes,
  mimeToExtension,
  sanitizeDisplayFilename,
  timingSafeStringEqual,
} from './security.ts';
import { AdminAuth, adminActorOf, sendAdminDecision } from './adminAuth.ts';
import { FileStorage } from './fileStorage.ts';
import { CatalogueService } from './services/catalogue.ts';
import { OrderService, buildLookupRecord, toCustomerOrder, toPublicProof } from './services/orders.ts';
import { DocumentStore, StoreError } from './store/types.ts';
import {
  FulfillmentMethod,
  ORDER_STATUSES,
  OrderProof,
  OrderRecord,
  OrderStatus,
} from '../src/types/domain.ts';
import { isOrderNumberFormat, isValidEmail, isValidPhone, renderTemplateText } from '../src/utils/commerce.ts';
import {
  decryptBackup,
  restoreBackup,
  summariseRestore,
  type BackupEnvelope,
} from './backup.ts';
import {
  createCorrelationId,
  logErrorDetail,
  logEvent,
  runWithCorrelationId,
} from './logger.ts';
import {
  createBackupArchive,
  deleteBackupArchive,
  exportStoredBackupArchive,
  getBackupStatus,
  pruneBackupArchives,
  reconcileIncompleteBackups,
  restoreStoredBackupArchive,
  verifyStoredBackupArchive,
} from './backupArchive.ts';

export interface AppDependencies {
  store: DocumentStore;
  orders: OrderService;
  catalogue: CatalogueService;
  files: FileStorage;
  admin: AdminAuth;
  backend: 'firestore' | 'local';
}

const orderLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 20);
const trackLimiter = new SlidingWindowRateLimiter(10 * 60 * 1000, 40);
const uploadLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 15);
const productImageLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 120);
const publicFormLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 20);

function clientIp(req: Request): string {
  // Express resolves the client address through `trust proxy`; reading
  // X-Forwarded-For directly would let a caller choose their own bucket.
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function safeLogPath(path: string): string {
  return path
    .replace(/\/[A-Za-z0-9_-]{16,}/g, '/:id')
    .replace(/\/pop_[A-Za-z0-9_.-]+/g, '/:proof')
    .replace(/\/prd_[A-Za-z0-9_.-]+/g, '/:image');
}

function actorHash(actor: string | undefined): string | undefined {
  if (!actor) return undefined;
  return crypto.createHash('sha256').update(actor.trim().toLowerCase()).digest('hex').slice(0, 12);
}

function enforceLimit(limiter: SlidingWindowRateLimiter): RequestHandler {
  return (req, res, next) => {
    const decision = limiter.check(clientIp(req));
    if (!decision.allowed) {
      logEvent('warning', 'security.rate_limited', {
        method: req.method,
        path: safeLogPath(req.path),
        retryAfterSeconds: decision.retryAfterSeconds,
      });
      res.setHeader('Retry-After', String(decision.retryAfterSeconds));
      res.status(429).json({
        error: `Too many requests. Please wait ${decision.retryAfterSeconds} seconds and try again.`,
      });
      return;
    }
    next();
  };
}

type AsyncRoute = (req: Request, res: Response) => Promise<void>;

function asyncRoute(fn: AsyncRoute): RequestHandler {
  return (req, res, next) => {
    fn(req, res).catch((error: unknown) => {
      if (error instanceof StoreError) {
        if (error.status === 401 || error.status === 403 || error.status === 429) {
          logEvent('warning', 'security.request_denied', {
            method: req.method,
            path: safeLogPath(req.path),
            statusCode: error.status,
          });
        }
        res.status(error.status).json({ error: error.message });
        return;
      }
      // Never log request bodies, tokens, PII, banking details or secrets.
      // Only the method, sanitised route and scrub-safe error metadata.
      logEvent('error', 'api.unhandled_error', {
        method: req.method,
        path: safeLogPath(req.path),
        ...logErrorDetail(error),
      });
      res.status(500).json({ error: 'An unexpected server error occurred.' });
    });
  };
}

function getEnvIntegrationStatus() {
  return {
    emailConfigured: Boolean(
      process.env.EMAIL_PROVIDER && process.env.EMAIL_PROVIDER !== 'none' && process.env.EMAIL_API_KEY,
    ),
    emailProvider: process.env.EMAIL_PROVIDER || 'none',
    whatsappConfigured: Boolean(
      process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID,
    ),
    gateways: {
      eft: { configured: true, active: true },
      yoco: { configured: Boolean(process.env.YOCO_SECRET_KEY), active: false },
      payfast: {
        configured: Boolean(process.env.PAYFAST_MERCHANT_ID && process.env.PAYFAST_MERCHANT_KEY),
        active: false,
      },
      ozow: {
        configured: Boolean(process.env.OZOW_SITE_CODE && process.env.OZOW_PRIVATE_KEY),
        active: false,
      },
    },
    inventoryWebhookConfigured: Boolean(process.env.INVENTORY_WEBHOOK_SECRET),
  };
}


async function normaliseBackupFile(file: unknown): Promise<string | BackupEnvelope> {
  if (typeof file === 'string') return file;
  if (file && typeof file === 'object' && !Array.isArray(file)) {
    return file as BackupEnvelope;
  }
  throw new StoreError(400, 'Provide a valid encrypted backup file.');
}

export function createApp(deps: AppDependencies): express.Express {
  const { store, orders, catalogue, files, admin, backend } = deps;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  const jsonParser = express.json({ limit: '8mb' });
  const backupJsonParser = express.json({ limit: '64mb' });
  // Backup export/validate/restore payloads can be much larger than normal
  // API bodies; parsing them with a separate limit keeps ordinary routes
  // tightly bounded.
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/admin/backup')) {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  const isProduction = process.env.NODE_ENV === 'production';
  // Tightened CSP: Firebase Auth/Firestore endpoints are explicitly listed
  // instead of broad *.google.com / *.googleapis.com wildcards. `data:` in
  // script-src is required by @vitejs/plugin-legacy's inline modern-browser
  // detection module; `img-src https:` remains for owner-configured product
  // and logo images and is documented in docs/security.md.
  // Dev-only loopback/ws and unsafe-eval entries are omitted in production.
  const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' data: https://apis.google.com https://www.gstatic.com https://supple-axle-mc9s2.firebaseapp.com https://accounts.google.com${isProduction ? '' : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    `connect-src 'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebaseinstallations.googleapis.com https://firebase.googleapis.com https://www.googleapis.com https://supple-axle-mc9s2.firebaseapp.com https://supple-axle-mc9s2.web.app https://accounts.google.com${isProduction ? '' : ' ws://localhost:* ws://127.0.0.1:* http://localhost:* http://127.0.0.1:*'}`,
    "frame-src 'self' https://supple-axle-mc9s2.firebaseapp.com https://accounts.google.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isProduction ? ['upgrade-insecure-requests'] : []),
  ].join('; ');

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    // The store is not intended to be embedded by third parties.
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', contentSecurityPolicy);
    // Keep popup-based Google/Firebase sign-in working on browsers that
    // otherwise sever the opener reference under COOP. Clickjacking protection
    // is enforced separately by X-Frame-Options and CSP frame-ancestors.
    res.setHeader('Cross-Origin-Opener-Policy', 'unsafe-none');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Correlate all events for a request and expose the ID for support/debugging.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const supplied = String(req.headers['x-request-id'] ?? '').trim();
    const correlationId = /^[A-Za-z0-9_-]{8,80}$/.test(supplied)
      ? supplied
      : createCorrelationId();
    res.setHeader('X-Request-Id', correlationId);
    runWithCorrelationId(correlationId, () => next());
  });

  // Structured admin action log (never includes request bodies or raw emails).
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.on('finish', () => {
      if (req.path.startsWith('/api/admin/') && res.statusCode < 400) {
        const actor = (req as Request & { adminActor?: string }).adminActor;
        logEvent('info', 'admin.action', {
          method: req.method,
          path: safeLogPath(req.path),
          statusCode: res.statusCode,
          actorHash: actorHash(actor),
        });
      }
    });
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'xl-media-store', storeBackend: backend });
  });

  // -------------------------------------------------------------------------
  // Public storefront
  // -------------------------------------------------------------------------

  app.get(
    '/api/store/bootstrap',
    asyncRoute(async (_req, res) => {
      await catalogue.ensureSeeded();
      res.json(await catalogue.bootstrap());
    }),
  );

  app.get(
    '/api/legal/paia-manual',
    asyncRoute(async (req, res) => {
      const { fileName, text } = await catalogue.paiaManualText();
      const download = req.query.download === '1' || req.query.download === 'true';
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `${download ? 'attachment' : 'inline'}; filename="${fileName}"`,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(text);
    }),
  );

  app.post(
    '/api/orders/validate',
    enforceLimit(orderLimiter),
    asyncRoute(async (req, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;

      const customerName = String(body.customerName ?? '').trim();
      const customerEmail = String(body.customerEmail ?? '').trim().toLowerCase();
      const customerPhone = String(body.customerPhone ?? '').trim();
      const rawItems = body.items;

      if (customerName.length < 2 || customerName.length > 140) {
        throw new StoreError(400, 'Please enter your full name.');
      }
      if (!isValidEmail(customerEmail)) {
        throw new StoreError(400, 'Please enter a valid email address.');
      }
      if (!isValidPhone(customerPhone)) {
        throw new StoreError(400, 'Please enter a valid South African mobile or contact number.');
      }
      if (!body.termsAccepted || !body.personalisationPolicyAccepted) {
        throw new StoreError(
          400,
          'Please accept the store terms, delivery estimates, and personalisation policy before placing your order.',
        );
      }
      if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 50) {
        throw new StoreError(400, 'Your basket is empty or exceeds the item limit.');
      }

      const items = rawItems.map((raw) => {
        const entry = raw as Record<string, unknown>;
        return {
          productId: String(entry.productId ?? ''),
          quantity: Number(entry.quantity),
          selectedColour: entry.selectedColour ? String(entry.selectedColour) : undefined,
          selectedSize: entry.selectedSize ? String(entry.selectedSize) : undefined,
          personalisation:
            entry.personalisation && typeof entry.personalisation === 'object'
              ? (entry.personalisation as Record<string, string>)
              : undefined,
        };
      });

      const result = await orders.createOrder({
        idempotencyKey:
          typeof body.idempotencyKey === 'string'
            ? body.idempotencyKey.trim().slice(0, 120) || undefined
            : undefined,
        customerName,
        customerEmail,
        customerPhone,
        fulfillmentMethod:
          body.fulfillmentMethod === 'collection' ? ('collection' as FulfillmentMethod) : 'delivery',
        deliveryAddress: String(body.deliveryAddress ?? '').trim().slice(0, 400),
        deliverySuburb: String(body.deliverySuburb ?? '').trim().slice(0, 120),
        deliveryCity: String(body.deliveryCity ?? '').trim().slice(0, 120),
        deliveryPostalCode: String(body.deliveryPostalCode ?? '').trim().slice(0, 20),
        deliveryInstructions: String(body.deliveryInstructions ?? '').trim().slice(0, 500),
        items,
      });

      const customerOrder = toCustomerOrder(result.order, result.banking);
      res.status(result.deduplicated ? 200 : 201).json({
        deduplicated: result.deduplicated,
        order: result.trackingCodePlain
          ? { ...customerOrder, trackingCodePlain: result.trackingCodePlain }
          : customerOrder,
        lookup: result.lookup,
        banking: customerOrder.bankingSnapshot,
      });
    }),
  );

  app.post(
    '/api/orders/track',
    enforceLimit(trackLimiter),
    asyncRoute(async (req, res) => {
      const { orderNumber, verifier } = (req.body ?? {}) as {
        orderNumber?: string;
        verifier?: string;
      };
      const cleanOrder = String(orderNumber ?? '').trim().toUpperCase();
      const cleanVerifier = String(verifier ?? '').trim().toLowerCase();

      if (!isOrderNumberFormat(cleanOrder) || cleanVerifier.length < 4) {
        throw new StoreError(
          400,
          'Please enter a valid order number (e.g. XL-000001) and your matching email address or tracking code.',
        );
      }

      const result = await orders.trackOrder(cleanOrder, cleanVerifier);
      if (!result) {
        throw new StoreError(
          404,
          'No matching order was found. Check your order number and email address or private tracking code.',
        );
      }
      res.json(result);
    }),
  );

  // -------------------------------------------------------------------------
  // Uploads
  // -------------------------------------------------------------------------

  app.post(
    '/api/uploads/proof',
    enforceLimit(uploadLimiter),
    asyncRoute(async (req, res) => {
      const body = (req.body ?? {}) as {
        orderNumber?: string;
        verifier?: string;
        kind?: 'deposit' | 'balance' | 'additional';
        fileName?: string;
        dataBase64?: string;
        note?: string;
      };

      const cleanOrder = String(body.orderNumber ?? '').trim().toUpperCase();
      const verifier = String(body.verifier ?? '').trim();
      if (!isOrderNumberFormat(cleanOrder) || verifier.length < 4 || verifier.length > 254) {
        throw new StoreError(400, 'Enter your order number and the checkout email or tracking code.');
      }

      const rawBase64 = String(body.dataBase64 ?? '').replace(/^data:[^;]+;base64,/, '');
      if (!rawBase64 || rawBase64.length > 7_200_000) {
        throw new StoreError(400, 'File exceeds the 5MB maximum size limit.');
      }

      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
        throw new StoreError(400, 'Uploaded file must be between 1 byte and 5MB.');
      }

      const detectedMime = detectAllowedMimeFromMagicBytes(buffer, [
        'image/png',
        'image/jpeg',
        'application/pdf',
      ]);
      if (!detectedMime) {
        throw new StoreError(
          400,
          'Only valid PNG, JPG/JPEG, or PDF proof-of-payment files are accepted.',
        );
      }

      const target = await orders.findOrderForProof(cleanOrder, verifier);
      if (!target) {
        throw new StoreError(
          404,
          'No matching order was found for this proof of payment. Check your order number and email address or tracking code, then try again.',
        );
      }

      const fileId = `pop_${crypto.randomBytes(10).toString('hex')}${mimeToExtension(detectedMime)}`;
      const safeName = sanitizeDisplayFilename(body.fileName || fileId);
      const nowIso = new Date().toISOString();
      const kind = body.kind === 'balance' || body.kind === 'additional' ? body.kind : 'deposit';

      await files.save('proofs', fileId, buffer, detectedMime);
      const proofMime = detectedMime as 'image/png' | 'image/jpeg' | 'application/pdf';

      const proof: OrderProof = {
        id: `prf_${crypto.randomBytes(6).toString('hex')}`,
        orderId: target.orderId,
        fileId,
        fileName: safeName,
        mimeType: proofMime,
        sizeBytes: buffer.length,
        kind,
        note: String(body.note ?? '').trim().slice(0, 300) || undefined,
        uploadedAtIso: nowIso,
      };

      try {
        const result = await orders.addProof({
          orderNumber: cleanOrder,
          lookupHash: target.lookupHash,
          proof,
        });

        res.status(201).json({
          fileId,
          fileName: safeName,
          mimeType: detectedMime,
          sizeBytes: buffer.length,
          kind,
          uploadedAtIso: nowIso,
          orderStatus: result.orderStatus,
          proof: toPublicProof(result.proof),
        });
      } catch (error) {
        // Never leave an orphan proof file when the order could not record it.
        await files.delete('proofs', fileId);
        throw error;
      }
    }),
  );

  // Legacy GET compatibility for administrators: never accepts tokens in the
  // URL query string, still requires an authenticated admin and validates the
  // file↔order association server-side. The admin UI uses the POST route below.
  app.get(
    '/api/uploads/proof/:fileId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const sensitiveQueryKeys = Object.keys(req.query ?? {}).filter((key) =>
        /token|auth|key|sig|secret|password|credential|jwt|session/i.test(key),
      );
      if (sensitiveQueryKeys.length > 0) {
        logEvent('warning', 'security.proof_query_credential_rejected', {
          path: '/api/uploads/proof/:fileId',
          queryKeyCount: sensitiveQueryKeys.length,
        });
        throw new StoreError(
          400,
          'Proof downloads do not accept credentials in the URL. Authenticate as an administrator and use the authenticated download action.',
        );
      }
      const fileId = String(req.params.fileId ?? '');
      const resolved = await orders.resolveProofDownload({ fileId });
      const stream = await files.stream('proofs', resolved.fileId);
      if (!stream) throw new StoreError(404, 'Proof document not found.');

      res.setHeader('Content-Type', resolved.mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitizeDisplayFilename(resolved.fileName)}"`,
      );
      res.setHeader('Cache-Control', 'private, no-store');
      stream.pipe(res);
    }),
  );

  // Preferred proof download: POST body with explicit order/proof references,
  // validated server-side before streaming. Requires administrator auth.
  app.post(
    '/api/admin/proofs/download',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const body = (req.body ?? {}) as { orderId?: unknown; proofId?: unknown };
      const orderId = String(body.orderId ?? '').trim();
      const proofId = String(body.proofId ?? '').trim();
      if (!orderId || !proofId) {
        throw new StoreError(400, 'Order and proof references are required.');
      }
      const resolved = await orders.resolveProofDownload({ orderId, proofId });
      const stream = await files.stream('proofs', resolved.fileId);
      if (!stream) throw new StoreError(404, 'Proof document not found.');

      res.setHeader('Content-Type', resolved.mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitizeDisplayFilename(resolved.fileName)}"`,
      );
      res.setHeader('Cache-Control', 'private, no-store');
      stream.pipe(res);
    }),
  );

  app.get(
    '/api/uploads/product-image/:fileId',
    asyncRoute(async (req, res) => {
      const fileId = String(req.params.fileId ?? '');
      if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(fileId)) {
        throw new StoreError(404, 'Image not found.');
      }
      if (!(await files.exists('products', fileId))) {
        throw new StoreError(404, 'Image not found.');
      }
      const stream = await files.stream('products', fileId);
      if (!stream) throw new StoreError(404, 'Image not found.');

      const ext = fileId.slice(fileId.lastIndexOf('.')).toLowerCase();
      res.setHeader(
        'Content-Type',
        ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg',
      );
      res.setHeader('Cache-Control', 'public, max-age=86400');
      stream.pipe(res);
    }),
  );

  // -------------------------------------------------------------------------
  // Public forms
  // -------------------------------------------------------------------------

  app.post(
    '/api/newsletter',
    enforceLimit(publicFormLimiter),
    asyncRoute(async (req, res) => {
      const { email, consent, source } = (req.body ?? {}) as {
        email?: string;
        consent?: boolean;
        source?: string;
      };
      const cleanEmail = String(email ?? '').trim().toLowerCase();
      if (!isValidEmail(cleanEmail)) throw new StoreError(400, 'Please enter a valid email address.');
      if (consent !== true) {
        throw new StoreError(400, 'Please confirm your consent to receive updates from XL Media.');
      }
      await catalogue.subscribeNewsletter(
        cleanEmail,
        String(source ?? 'website_newsletter_form').trim().slice(0, 80) || 'website_newsletter_form',
      );
      res.status(201).json({ ok: true });
    }),
  );

  app.post(
    '/api/newsletter/unsubscribe',
    enforceLimit(publicFormLimiter),
    asyncRoute(async (req, res) => {
      const { token, email } = (req.body ?? {}) as { token?: string; email?: string };
      const cleanToken = String(token ?? '').trim();
      const cleanEmail = String(email ?? '').trim().toLowerCase();
      if (!cleanToken && !cleanEmail) {
        throw new StoreError(400, 'Please provide your email address or unsubscribe link.');
      }
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        throw new StoreError(400, 'Please enter a valid email address.');
      }
      await catalogue.unsubscribeNewsletter({
        token: cleanToken || undefined,
        email: cleanEmail || undefined,
      });
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/newsletter/unsubscribe',
    enforceLimit(publicFormLimiter),
    asyncRoute(async (req, res) => {
      const cleanToken = String(req.query.token ?? '').trim();
      if (!cleanToken) {
        throw new StoreError(400, 'Missing unsubscribe token.');
      }
      await catalogue.unsubscribeNewsletter({ token: cleanToken });
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/quotes',
    enforceLimit(publicFormLimiter),
    asyncRoute(async (req, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const customerName = String(body.customerName ?? '').trim().slice(0, 140);
      const customerEmail = String(body.customerEmail ?? '').trim().toLowerCase();
      const quantity = Math.floor(Number(body.quantity ?? 1));

      if (customerName.length < 2 || !isValidEmail(customerEmail) || !Number.isFinite(quantity) || quantity < 1) {
        throw new StoreError(400, 'Please complete your name, valid email address, and quantity.');
      }

      const quote = await catalogue.addQuoteRequest({
        productId: body.productId ? String(body.productId).slice(0, 80) : undefined,
        productName: String(body.productName ?? 'Custom Order').trim().slice(0, 140) || 'Custom Order',
        customerName,
        customerEmail,
        customerPhone: String(body.customerPhone ?? '').trim().slice(0, 40),
        companyName: String(body.companyName ?? '').trim().slice(0, 140),
        quantity: Math.min(100000, quantity),
        details: String(body.details ?? '').trim().slice(0, 2000),
      });

      res.status(201).json({ quote });
    }),
  );

  // -------------------------------------------------------------------------
  // Administrator authentication (Firebase Google Sign-In + allowlist)
  // -------------------------------------------------------------------------

  app.get(
    '/api/admin/auth/status',
    asyncRoute(async (req, res) => {
      const decision = await admin.resolve(req);
      if (!decision.ok) {
        res.status(decision.status).json({
          authenticated: false,
          isAdmin: false,
          error: decision.error,
          firebaseConfigured: admin.configured,
        });
        return;
      }
      sendAdminDecision(res, decision);
    }),
  );

  // -------------------------------------------------------------------------
  // Protected administrator API
  // -------------------------------------------------------------------------

  app.get(
    '/api/admin/backup/status',
    admin.requireAdmin,
    asyncRoute(async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json(await getBackupStatus(store));
    }),
  );

  app.post(
    '/api/admin/backup/export',
    admin.requireAdmin,
    backupJsonParser,
    asyncRoute(async (req, res) => {
      const passphrase = String((req.body ?? {}).passphrase ?? '');
      const created = await createBackupArchive(store, {
        passphrase,
        kind: 'manual',
        actor: adminActorOf(req),
      });
      const exported = await exportStoredBackupArchive(store, created.archive.id);
      await pruneBackupArchives(store);
      await catalogue.recordAdminAudit({
        actor: adminActorOf(req),
        action: 'backup_exported',
        entity: 'backup',
        entityId: created.archive.id,
        summary: `Encrypted backup exported and stored privately (${created.archive.documentCount} document(s)).`,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        fileName: exported.fileName,
        envelope: exported.envelope,
        archive: created.archive,
        summary: {
          ...created.summary,
          valid: true,
          dryRun: false,
          totalDocuments: created.summary.totalDocuments,
          existingDocuments: 0,
          newDocuments: created.summary.totalDocuments,
          collections: created.archive.counts,
          exportedAtIso: created.archive.exportedAtIso,
        },
      });
    }),
  );

  app.post(
    '/api/admin/backup/archives',
    admin.requireAdmin,
    backupJsonParser,
    asyncRoute(async (req, res) => {
      const passphrase = String((req.body ?? {}).passphrase ?? '');
      const created = await createBackupArchive(store, {
        passphrase,
        kind: 'manual',
        actor: adminActorOf(req),
      });
      await pruneBackupArchives(store);
      await catalogue.recordAdminAudit({
        actor: adminActorOf(req),
        action: 'backup_archived',
        entity: 'backup',
        entityId: created.archive.id,
        summary: `Private backup archive created (${created.archive.documentCount} document(s)).`,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(created);
    }),
  );

  app.post(
    '/api/admin/backup/archives/:archiveId/export',
    admin.requireAdmin,
    backupJsonParser,
    asyncRoute(async (req, res) => {
      const exported = await exportStoredBackupArchive(store, String(req.params.archiveId));
      await catalogue.recordAdminAudit({
        actor: adminActorOf(req),
        action: 'backup_archive_exported',
        entity: 'backup',
        entityId: exported.archive.id,
        summary: `Stored backup archive downloaded (${exported.summary.totalDocuments} document(s)).`,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(exported);
    }),
  );

  app.post(
    '/api/admin/backup/archives/:archiveId/verify',
    admin.requireAdmin,
    backupJsonParser,
    asyncRoute(async (req, res) => {
      const passphrase = String((req.body ?? {}).passphrase ?? '');
      const verified = await verifyStoredBackupArchive(
        store,
        String(req.params.archiveId),
        passphrase,
      );
      logEvent('info', 'backup.archive_verified', {
        archiveId: verified.archive.id,
        documentCount: verified.summary.totalDocuments,
      });
      await catalogue.recordAdminAudit({
        actor: adminActorOf(req),
        action: 'backup_archive_verified',
        entity: 'backup',
        entityId: verified.archive.id,
        summary: `Stored backup archive integrity + dry-run verified (${verified.summary.totalDocuments} document(s)).`,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(verified);
    }),
  );

  app.post(
    '/api/admin/backup/archives/:archiveId/restore',
    admin.requireAdmin,
    backupJsonParser,
    asyncRoute(async (req, res) => {
      const body = (req.body ?? {}) as { passphrase?: string; confirmation?: string };
      const result = await restoreStoredBackupArchive(store, String(req.params.archiveId), {
        passphrase: String(body.passphrase ?? ''),
        confirmation: String(body.confirmation ?? ''),
      });
      await catalogue.recordAdminAudit({
        actor: adminActorOf(req),
        action: 'backup_archive_restored',
        entity: 'backup',
        entityId: result.archiveId,
        summary: `Stored backup restored (${result.restoredDocuments} document(s) written; no live documents deleted).`,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        summary: {
          ...result,
          dryRun: false,
          restoredDocuments: result.restoredDocuments,
        },
      });
    }),
  );

  app.delete(
    '/api/admin/backup/archives/:archiveId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const result = await deleteBackupArchive(store, String(req.params.archiveId));
      await catalogue.recordAdminAudit({
        actor: adminActorOf(req),
        action: 'backup_archive_deleted',
        entity: 'backup',
        entityId: result.archiveId,
        summary: `Stored backup archive deleted (${result.deletedChunks} chunk(s) removed).`,
      });
      res.json(result);
    }),
  );

  app.post(
    '/api/admin/backup/validate',
    admin.requireAdmin,
    backupJsonParser,
    asyncRoute(async (req, res) => {
      const body = (req.body ?? {}) as { file?: unknown; passphrase?: string };
      const payload = decryptBackup(
        await normaliseBackupFile(body.file),
        String(body.passphrase ?? ''),
      );
      const summary = await summariseRestore(store, payload, true);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ summary });
    }),
  );

  app.post(
    '/api/admin/backup/restore',
    admin.requireAdmin,
    backupJsonParser,
    asyncRoute(async (req, res) => {
      const body = (req.body ?? {}) as {
        file?: unknown;
        passphrase?: string;
        confirmation?: string;
      };
      const payload = decryptBackup(
        await normaliseBackupFile(body.file),
        String(body.passphrase ?? ''),
      );
      const preview = await summariseRestore(store, payload, false);
      const result = await restoreBackup(store, payload, String(body.confirmation ?? ''));
      logEvent('warning', 'backup.file_restored', {
        documentCount: result.totalDocuments,
      });
      await catalogue.recordAdminAudit({
        actor: adminActorOf(req),
        action: 'backup_restored',
        entity: 'backup',
        entityId: 'restore',
        summary: `Backup restored (${result.totalDocuments} document(s) written; no live documents deleted).`,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        summary: {
          ...preview,
          dryRun: false,
          restoredDocuments: result.totalDocuments,
        },
      });
    }),
  );

  app.get(
    '/api/admin/state',
    admin.requireAdmin,
    asyncRoute(async (_req, res) => {
      const [state, ordersList] = await Promise.all([
        catalogue.adminState(),
        orders.listOrders(),
      ]);
      res.json({
        ...state,
        orders: ordersList,
        envStatus: getEnvIntegrationStatus(),
        storeBackend: backend,
      });
    }),
  );

  app.post(
    '/api/uploads/product-image',
    admin.requireAdmin,
    enforceLimit(productImageLimiter),
    asyncRoute(async (req, res) => {
      const { dataBase64 } = (req.body ?? {}) as { dataBase64?: string };
      const rawBase64 = String(dataBase64 ?? '').replace(/^data:[^;]+;base64,/, '');
      if (!rawBase64 || rawBase64.length > 7_200_000) {
        throw new StoreError(400, 'Image must be 5MB or smaller.');
      }
      const buffer = Buffer.from(rawBase64, 'base64');
      const mime = detectAllowedMimeFromMagicBytes(buffer, ['image/png', 'image/jpeg', 'image/webp']);
      if (!mime) {
        throw new StoreError(400, 'Only PNG, JPG/JPEG, or WebP images are supported.');
      }
      const fileId = `prd_${crypto.randomBytes(10).toString('hex')}${mimeToExtension(mime)}`;
      await files.save('products', fileId, buffer, mime);
      res.status(201).json({ url: `/api/uploads/product-image/${fileId}`, fileId });
    }),
  );

  app.patch(
    '/api/admin/orders/:orderId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const patch = (req.body ?? {}) as Partial<OrderRecord> & { requestBalance?: boolean };
      if (patch.status && !ORDER_STATUSES.includes(patch.status as OrderStatus)) {
        throw new StoreError(400, 'Invalid order status.');
      }
      const result = await orders.updateOrder(
        String(req.params.orderId),
        patch,
        adminActorOf(req),
      );
      res.json(result);
    }),
  );

  app.post(
    '/api/admin/orders/:orderId/payments',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const body = (req.body ?? {}) as {
        type?: 'deposit' | 'balance' | 'partial' | 'refund';
        amount?: number;
        method?: string;
        bankReference?: string;
        paymentDate?: string;
        note?: string;
        idempotencyKey?: string;
      };

      if (!body.type || !['deposit', 'balance', 'partial', 'refund'].includes(body.type)) {
        throw new StoreError(400, 'Invalid payment type.');
      }

      const result = await orders.recordPayment(
        String(req.params.orderId),
        {
          type: body.type,
          amount: Number(body.amount),
          method: body.method,
          bankReference: body.bankReference,
          paymentDate: body.paymentDate,
          note: body.note,
          idempotencyKey: body.idempotencyKey
            ? String(body.idempotencyKey).trim().slice(0, 120)
            : undefined,
        },
        adminActorOf(req),
      );

      res.status(201).json(result);
    }),
  );

  app.put(
    '/api/admin/products/:productId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const { product, cost } = (req.body ?? {}) as { product?: Record<string, unknown>; cost?: unknown };
      if (!product) throw new StoreError(400, 'Valid product payload required.');
      const result = await catalogue.saveProduct(
        { ...(product as object), id: String(req.params.productId) } as never,
        (cost as never) ?? undefined,
        adminActorOf(req),
      );
      res.json(result);
    }),
  );

  app.delete(
    '/api/admin/products/:productId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      await catalogue.deleteProduct(String(req.params.productId), adminActorOf(req));
      res.json({ ok: true });
    }),
  );

  app.put(
    '/api/admin/departments/:deptId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const department = { ...(req.body ?? {}), id: String(req.params.deptId) };
      const saved = await catalogue.saveDepartment(department as never, adminActorOf(req));
      res.json({ department: saved });
    }),
  );

  app.delete(
    '/api/admin/departments/:deptId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      await catalogue.deleteDepartment(String(req.params.deptId), adminActorOf(req));
      res.json({ ok: true });
    }),
  );

  app.put(
    '/api/admin/suppliers/:supplierId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const supplier = { ...(req.body ?? {}), id: String(req.params.supplierId) };
      const saved = await catalogue.saveSupplier(supplier as never, adminActorOf(req));
      res.json({ supplier: saved });
    }),
  );

  app.delete(
    '/api/admin/suppliers/:supplierId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      await catalogue.deleteSupplier(String(req.params.supplierId), adminActorOf(req));
      res.json({ ok: true });
    }),
  );

  app.put(
    '/api/admin/settings',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const body = (req.body ?? {}) as {
        publicConfig?: Record<string, unknown>;
        bankingConfig?: Record<string, unknown>;
        integrationsConfig?: Record<string, unknown>;
      };
      res.json(
        await catalogue.saveSettings(
          {
            publicConfig: body.publicConfig as never,
            bankingConfig: body.bankingConfig as never,
            integrationsConfig: body.integrationsConfig as never,
          },
          adminActorOf(req),
        ),
      );
    }),
  );

  app.put(
    '/api/admin/legal/:pageId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const page = { ...(req.body ?? {}), id: String(req.params.pageId) };
      const saved = await catalogue.saveLegalPage(page as never, adminActorOf(req));
      res.json({ page: saved });
    }),
  );

  app.put(
    '/api/admin/templates/:templateId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const template = { ...(req.body ?? {}), id: String(req.params.templateId) };
      const saved = await catalogue.saveEmailTemplate(template as never, adminActorOf(req));
      res.json({ template: saved });
    }),
  );

  app.patch(
    '/api/admin/quotes/:quoteId',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const status = String(req.body?.status ?? '');
      if (!['new', 'quoted', 'closed'].includes(status)) {
        throw new StoreError(400, 'Invalid quotation status.');
      }
      const quote = await catalogue.updateQuoteStatus(
        String(req.params.quoteId),
        status as 'new' | 'quoted' | 'closed',
        adminActorOf(req),
      );
      res.json({ quote });
    }),
  );

  app.get(
    '/api/admin/inventory/export.csv',
    admin.requireAdmin,
    asyncRoute(async (_req, res) => {
      const csv = await orders.inventoryCsv();
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="xl-media-inventory.csv"');
      res.send(csv);
    }),
  );

  app.post(
    '/api/admin/inventory/bulk-update',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
      const result = await catalogue.bulkInventoryUpdate(updates, adminActorOf(req));
      res.json(result);
    }),
  );

  app.post(
    '/api/webhooks/inventory',
    asyncRoute(async (req, res) => {
      const secret = (process.env.INVENTORY_WEBHOOK_SECRET ?? '').trim();
      if (!secret) {
        throw new StoreError(
          503,
          'Inventory webhook not configured. Set INVENTORY_WEBHOOK_SECRET on the server.',
        );
      }
      const provided = String(req.headers['x-xl-inventory-secret'] ?? '');
      if (!timingSafeStringEqual(provided, secret)) {
        throw new StoreError(401, 'Invalid webhook secret.');
      }
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const updated = await catalogue.applyInventoryWebhook(items);
      res.json({ ok: true, updated });
    }),
  );

  app.post(
    '/api/admin/communications/render',
    admin.requireAdmin,
    asyncRoute(async (req, res) => {
      const { templateId, variables } = (req.body ?? {}) as {
        templateId?: string;
        variables?: Record<string, string>;
      };
      const template = await catalogue.findEmailTemplate(String(templateId ?? ''));
      if (!template) throw new StoreError(404, 'Template not found.');

      const safeVars: Record<string, string> = {};
      if (variables && typeof variables === 'object') {
        for (const [key, value] of Object.entries(variables)) safeVars[key] = String(value ?? '');
      }

      const envStatus = getEnvIntegrationStatus();
      res.json({
        sent: false,
        deliveryStatus: envStatus.emailConfigured ? 'ready_to_send' : 'not_configured_draft_only',
        notice: envStatus.emailConfigured
          ? 'Email provider credentials detected.'
          : 'No automated email or WhatsApp provider is configured yet. Copy the rendered message below or open your mail/WhatsApp client to send it manually.',
        subject: renderTemplateText(template.subject, safeVars),
        body: renderTemplateText(template.body, safeVars),
        whatsappBody: renderTemplateText(template.whatsappBody ?? '', safeVars),
      });
    }),
  );

  // Unknown API endpoints must return JSON, never the SPA HTML shell.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Malformed JSON should also fail as JSON.
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const status = (error as { status?: number })?.status;
    if (status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    if (status === 413) {
      res.status(413).json({ error: 'Request body is too large.' });
      return;
    }
    next(error);
  });

  return app;
}

export { buildLookupRecord };
