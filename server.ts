import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  InMemorySessionStore,
  SlidingWindowRateLimiter,
  detectAllowedMimeFromMagicBytes,
  generateTrackingCodeServer,
  hashPasswordScrypt,
  mimeToExtension,
  resolveConfinedPath,
  sanitizeDisplayFilename,
  sha256HexServer,
  timingSafeStringEqual,
  verifyPasswordScrypt,
} from './server/security.ts';
import {
  PRODUCT_IMAGES_DIR,
  PROOFS_DIR,
  allocateNextOrderNumber,
  readServerState,
  writeServerState,
} from './server/localStore.ts';
import {
  applyPaymentRecord,
  calculateCartTotals,
  computeInventoryAdjustment,
  isOrderNumberFormat,
  isValidEmail,
  isValidPhone,
  maskEmail,
  productsToInventoryCsv,
  renderTemplateText,
  validatePersonalisation,
} from './src/utils/commerce.ts';
import {
  CartItem,
  FulfillmentMethod,
  ORDER_STATUSES,
  OrderLookupRecord,
  OrderProof,
  OrderRecord,
  OrderStatus,
} from './src/types/domain.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// JSON limit supports up to ~5MB base64 file uploads cleanly
app.use(express.json({ limit: '8mb' }));

// Security headers (iframe-compatible — never set X-Frame-Options: DENY inside AI Studio preview)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const sessions = new InMemorySessionStore();
const orderLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 20);
const trackLimiter = new SlidingWindowRateLimiter(10 * 60 * 1000, 40);
const uploadLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 15);
const authLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 15);
const publicFormLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 20);

function clientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function enforceLimit(limiter: SlidingWindowRateLimiter) {
  return (req: Request, res: Response, next: NextFunction) => {
    const decision = limiter.check(clientIp(req));
    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.retryAfterSeconds));
      res.status(429).json({
        error: `Too many requests. Please wait ${decision.retryAfterSeconds} seconds and try again.`,
      });
      return;
    }
    next();
  };
}

function getBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  const session = sessions.verify(token);
  if (!session) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  (req as Request & { adminActor?: string }).adminActor = session.actor;
  next();
}

function buildLookupRecord(order: OrderRecord): OrderLookupRecord {
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    maskedEmail: maskEmail(order.customerEmail),
    status: order.status,
    items: order.items,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    depositRequired: order.depositRequired,
    amountPaid: order.amountPaid,
    balanceRemaining: order.balanceRemaining,
    fulfillmentMethod: order.fulfillmentMethod,
    deliveryCity: order.deliveryCity || undefined,
    estimatedCompletion: order.estimatedCompletion || undefined,
    publicNote: order.publicNote || undefined,
    balanceRequestedAt: order.balanceRequestedAt || undefined,
    proofCount: order.proofs?.length ?? 0,
    orderDateIso: order.createdAtIso,
    updatedAtIso: order.updatedAtIso,
  };
}

function getEnvIntegrationStatus() {
  return {
    emailConfigured: Boolean(
      process.env.EMAIL_PROVIDER &&
        process.env.EMAIL_PROVIDER !== 'none' &&
        process.env.EMAIL_API_KEY,
    ),
    emailProvider: process.env.EMAIL_PROVIDER || 'none',
    whatsappConfigured: Boolean(
      process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID,
    ),
    gateways: {
      eft: { configured: true, active: true },
      yoco: { configured: Boolean(process.env.YOCO_SECRET_KEY), active: false },
      payfast: {
        configured: Boolean(
          process.env.PAYFAST_MERCHANT_ID && process.env.PAYFAST_MERCHANT_KEY,
        ),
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

// ---------------------------------------------------------------------------
// Public Storefront Routes
// ---------------------------------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'xl-media-store' });
});

app.get('/api/store/bootstrap', (_req, res) => {
  const state = readServerState();
  res.json({
    departments: state.departments.filter((d) => d.active).sort((a, b) => a.sortOrder - b.sortOrder),
    products: state.products.filter((p) => p.availability !== 'archived'),
    publicConfig: state.publicConfig,
    bankingConfig: state.bankingConfig,
    legalPages: state.legalPages,
  });
});

// Server-side authoritative order validation, pricing, deposit calculation, and creation
app.post('/api/orders/validate', enforceLimit(orderLimiter), (req, res) => {
  const state = readServerState();
  const body = req.body as {
    idempotencyKey?: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    fulfillmentMethod?: FulfillmentMethod;
    deliveryAddress?: string;
    deliverySuburb?: string;
    deliveryCity?: string;
    deliveryPostalCode?: string;
    deliveryInstructions?: string;
    termsAccepted?: boolean;
    personalisationPolicyAccepted?: boolean;
    items?: Array<{
      productId: string;
      quantity: number;
      selectedColour?: string;
      selectedSize?: string;
      personalisation?: Record<string, string>;
    }>;
  };

  if (!body || typeof body !== 'object') {
    res.status(400).json({ error: 'Invalid request body.' });
    return;
  }

  const idemKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 120) : '';
  if (idemKey && state.idempotencyMap[idemKey]) {
    const existingRef = state.idempotencyMap[idemKey];
    const existingOrder = state.orders.find((o) => o.id === existingRef.orderId);
    if (existingOrder) {
      res.status(200).json({
        deduplicated: true,
        order: { ...existingOrder, internalNotes: undefined, supplierCost: undefined },
        lookup: buildLookupRecord(existingOrder),
        banking: state.bankingConfig,
      });
      return;
    }
  }

  const customerName = String(body.customerName ?? '').trim();
  const customerEmail = String(body.customerEmail ?? '').trim().toLowerCase();
  const customerPhone = String(body.customerPhone ?? '').trim();
  const fulfillmentMethod: FulfillmentMethod =
    body.fulfillmentMethod === 'collection' && state.publicConfig.collectionEnabled
      ? 'collection'
      : 'delivery';

  if (customerName.length < 2 || customerName.length > 140) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  if (!isValidEmail(customerEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (!isValidPhone(customerPhone)) {
    res.status(400).json({ error: 'Please enter a valid South African mobile or contact number.' });
    return;
  }
  if (!body.termsAccepted || !body.personalisationPolicyAccepted) {
    res.status(400).json({
      error: 'Please accept the store terms, delivery estimates, and personalisation policy before placing your order.',
    });
    return;
  }

  const deliveryAddress = String(body.deliveryAddress ?? '').trim().slice(0, 400);
  const deliverySuburb = String(body.deliverySuburb ?? '').trim().slice(0, 120);
  const deliveryCity = String(body.deliveryCity ?? '').trim().slice(0, 120);
  const deliveryPostalCode = String(body.deliveryPostalCode ?? '').trim().slice(0, 20);
  const deliveryInstructions = String(body.deliveryInstructions ?? '').trim().slice(0, 500);

  if (fulfillmentMethod === 'delivery' && (deliveryAddress.length < 4 || deliveryCity.length < 2)) {
    res.status(400).json({ error: 'Please provide a complete delivery street address and city.' });
    return;
  }

  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
    res.status(400).json({ error: 'Your basket is empty or exceeds the item limit.' });
    return;
  }

  // Authoritative server-side price & availability lookup
  const validatedCart: CartItem[] = [];
  for (const reqItem of body.items) {
    const product = state.products.find((p) => p.id === reqItem.productId);
    if (!product || product.availability === 'archived') {
      res.status(400).json({ error: `Product "${reqItem.productId}" is no longer available.` });
      return;
    }
    if (product.orderMode === 'custom_quote') {
      res.status(400).json({
        error: `"${product.name}" requires a custom quotation rather than direct online checkout.`,
      });
      return;
    }
    if (product.availability === 'out_of_stock') {
      res.status(400).json({
        error: `"${product.name}" is currently out of stock and not open for pre-order.`,
      });
      return;
    }

    const qty = Math.floor(Number(reqItem.quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 200) {
      res.status(400).json({ error: `Invalid quantity for "${product.name}".` });
      return;
    }

    if (product.trackInventory && product.orderMode === 'standard' && qty > product.stockQuantity) {
      res.status(400).json({
        error: `Only ${product.stockQuantity} unit(s) of "${product.name}" are currently in stock.`,
      });
      return;
    }

    const cleanPersonalisation: Record<string, string> = {};
    if (reqItem.personalisation && typeof reqItem.personalisation === 'object') {
      for (const field of product.personalisationFields) {
        const val = String(reqItem.personalisation[field.key] ?? '').trim();
        if (val) {
          cleanPersonalisation[field.key] = val.slice(0, field.maxLength ?? 200);
        }
      }
    }

    const pErrors = validatePersonalisation(
      product,
      cleanPersonalisation,
      reqItem.selectedColour,
      reqItem.selectedSize,
    );
    const firstErr = Object.values(pErrors)[0];
    if (firstErr) {
      res.status(400).json({ error: `${product.name}: ${firstErr}` });
      return;
    }

    validatedCart.push({
      cartItemId: crypto.randomUUID(),
      productId: product.id,
      sku: product.sku,
      name: product.name,
      slug: product.slug,
      image: product.images[0] || '',
      unitPrice: product.price,
      quantity: qty,
      orderMode: product.orderMode,
      depositPercentage: product.depositPercentage,
      selectedColour: reqItem.selectedColour?.trim().slice(0, 80),
      selectedSize: reqItem.selectedSize?.trim().slice(0, 80),
      personalisation: cleanPersonalisation,
      leadTimeLabel: product.leadTimeLabel,
    });
  }

  const totals = calculateCartTotals(validatedCart, fulfillmentMethod, state.publicConfig);
  const orderNumber = allocateNextOrderNumber(state);
  const orderId = `ord_${crypto.randomBytes(6).toString('hex')}`;
  const trackingCodePlain = generateTrackingCodeServer();
  const lookupHash = sha256HexServer(`xlmedia:v1:${orderNumber}:${customerEmail}`);
  const trackingCodeHash = sha256HexServer(
    `xlmedia:v1:${orderNumber}:${trackingCodePlain.toLowerCase()}`,
  );
  const nowIso = new Date().toISOString();

  const order: OrderRecord = {
    id: orderId,
    orderNumber,
    lookupHash,
    trackingCodeHash,
    idempotencyKey: idemKey || undefined,
    status: 'Awaiting Deposit',
    customerName,
    customerEmail,
    customerPhone,
    fulfillmentMethod,
    deliveryAddress: fulfillmentMethod === 'delivery' ? deliveryAddress : '',
    deliverySuburb: fulfillmentMethod === 'delivery' ? deliverySuburb : '',
    deliveryCity: fulfillmentMethod === 'delivery' ? deliveryCity : 'Collection',
    deliveryPostalCode: fulfillmentMethod === 'delivery' ? deliveryPostalCode : '',
    deliveryInstructions,
    items: totals.items,
    subtotal: totals.subtotal,
    deliveryFee: totals.deliveryFee,
    total: totals.total,
    depositRequired: totals.depositRequired,
    amountPaid: 0,
    balanceRemaining: totals.total,
    paymentMethod: 'eft',
    paymentVerified: false,
    termsAccepted: true,
    personalisationPolicyAccepted: true,
    supplierCost: 0,
    actualDeliveryCost: 0,
    refundedAmount: 0,
    supplierTracking: '',
    estimatedCompletion: totals.hasPreorderItem
      ? 'Estimated 7–14 working days after deposit verification'
      : 'Estimated 2–5 working days after payment verification',
    internalNotes: '',
    publicNote: '',
    isSample: !state.bankingConfig.isConfigured,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    proofs: [],
    payments: [],
    auditLogs: [
      {
        id: `log_${crypto.randomBytes(5).toString('hex')}`,
        orderId,
        action: 'order_created',
        summary: `Order ${orderNumber} placed via guest checkout (EFT). Required deposit: R${totals.depositRequired}.`,
        actor: 'customer:guest',
        toStatus: 'Awaiting Deposit',
        createdAtIso: nowIso,
      },
    ],
  };

  const lookup = buildLookupRecord(order);
  state.orders.unshift(order);
  state.lookups[lookupHash] = lookup;
  state.lookups[trackingCodeHash] = lookup;
  if (idemKey) {
    state.idempotencyMap[idemKey] = { orderId, orderNumber, createdAt: Date.now() };
  }
  writeServerState(state);

  res.status(201).json({
    deduplicated: false,
    order: {
      ...order,
      trackingCodePlain,
    },
    lookup,
    banking: state.bankingConfig,
  });
});

// Secure customer order lookup (requires Order Number + matching Email OR Tracking Code)
app.post('/api/orders/track', enforceLimit(trackLimiter), (req, res) => {
  const { orderNumber, verifier } = (req.body ?? {}) as {
    orderNumber?: string;
    verifier?: string;
  };
  const cleanOrder = String(orderNumber ?? '').trim().toUpperCase();
  const cleanVerifier = String(verifier ?? '').trim().toLowerCase();

  if (!isOrderNumberFormat(cleanOrder) || cleanVerifier.length < 4) {
    res.status(400).json({
      error: 'Please enter a valid order number (e.g. XL-000001) and your matching email address or tracking code.',
    });
    return;
  }

  const hash = sha256HexServer(`xlmedia:v1:${cleanOrder}:${cleanVerifier}`);
  const state = readServerState();
  const found = state.lookups[hash];

  if (!found) {
    res.status(404).json({
      error: 'No matching order was found. Check your order number and email address or private tracking code.',
    });
    return;
  }

  const order = state.orders.find((o) => o.id === found.orderId);
  const proofs = (order?.proofs ?? []).map((p) => ({
    id: p.id,
    fileName: p.fileName,
    kind: p.kind,
    uploadedAtIso: p.uploadedAtIso,
  }));

  res.json({
    lookup: found,
    lookupHash: hash,
    proofs,
    banking: state.bankingConfig,
    collectionLocation: state.publicConfig.collectionLocation,
    collectionInstructions: state.publicConfig.collectionInstructions,
  });
});

// Secure Proof-of-Payment upload (magic-byte inspected, confined path, NEVER auto-confirms payment!)
app.post('/api/uploads/proof', enforceLimit(uploadLimiter), (req, res) => {
  const body = (req.body ?? {}) as {
    orderNumber?: string;
    lookupHash?: string;
    kind?: 'deposit' | 'balance' | 'additional';
    fileName?: string;
    dataBase64?: string;
    note?: string;
  };

  const cleanOrder = String(body.orderNumber ?? '').trim().toUpperCase();
  const lookupHash = String(body.lookupHash ?? '').trim().toLowerCase();
  if (!isOrderNumberFormat(cleanOrder) || !/^[a-f0-9]{64}$/.test(lookupHash)) {
    res.status(400).json({ error: 'Invalid order reference or verification token.' });
    return;
  }

  const rawBase64 = String(body.dataBase64 ?? '').replace(/^data:[^;]+;base64,/, '');
  if (!rawBase64 || rawBase64.length > 7_200_000) {
    res.status(400).json({ error: 'File exceeds the 5MB maximum size limit.' });
    return;
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    res.status(400).json({ error: 'Uploaded file must be between 1 byte and 5MB.' });
    return;
  }

  const detectedMime = detectAllowedMimeFromMagicBytes(buffer, [
    'image/png',
    'image/jpeg',
    'application/pdf',
  ]);
  if (!detectedMime) {
    res.status(400).json({
      error: 'Only valid PNG, JPG/JPEG, or PDF proof-of-payment files are accepted.',
    });
    return;
  }

  const state = readServerState();
  const order = state.orders.find(
    (o) =>
      o.orderNumber === cleanOrder &&
      (o.lookupHash === lookupHash || o.trackingCodeHash === lookupHash),
  );

  if (!order) {
    res.status(404).json({
      error:
        'No matching order was found for this proof of payment. Check your order number and email address or tracking code, then try again.',
    });
    return;
  }

  const fileId = `pop_${crypto.randomBytes(10).toString('hex')}${mimeToExtension(detectedMime)}`;
  const targetPath = resolveConfinedPath(PROOFS_DIR, fileId);
  if (!targetPath) {
    res.status(400).json({ error: 'Unable to save file safely.' });
    return;
  }

  fs.writeFileSync(targetPath, buffer);
  const safeName = sanitizeDisplayFilename(body.fileName || fileId);
  const nowIso = new Date().toISOString();
  const kind =
    body.kind === 'balance' || body.kind === 'additional' ? body.kind : 'deposit';
  const note = String(body.note ?? '').trim().slice(0, 300);

  state.proofAccess[fileId] = {
    fileId,
    orderNumber: cleanOrder,
    lookupHash,
    trackingCodeHash: order?.trackingCodeHash,
    mimeType: detectedMime,
    fileName: safeName,
    uploadedAtIso: nowIso,
  };

  let updatedStatus: OrderStatus | undefined;
  let proofRecord: OrderProof | null = null;

  if (order) {
    proofRecord = {
      id: `prf_${crypto.randomBytes(6).toString('hex')}`,
      orderId: order.id,
      fileId,
      fileName: safeName,
      mimeType: detectedMime as 'image/png' | 'image/jpeg' | 'application/pdf',
      sizeBytes: buffer.length,
      kind,
      note: note || undefined,
      lookupHash,
      uploadedAtIso: nowIso,
    };
    order.proofs = [...(order.proofs ?? []), proofRecord];
    const prevStatus = order.status;

    // CRITICAL: NEVER confirm payment on upload — only flag for manual admin verification
    if (order.status === 'Awaiting Deposit' && kind === 'deposit') {
      order.status = 'Awaiting Deposit Verification';
    } else if (order.status === 'Balance Due' && (kind === 'balance' || kind === 'additional')) {
      order.status = 'Balance Verification';
    }
    updatedStatus = order.status;
    order.updatedAtIso = nowIso;
    order.auditLogs = [
      ...(order.auditLogs ?? []),
      {
        id: `log_${crypto.randomBytes(5).toString('hex')}`,
        orderId: order.id,
        action: 'proof_uploaded',
        summary: `Customer uploaded ${kind} proof of payment (${safeName}). Awaiting manual bank verification.`,
        actor: 'customer:guest',
        fromStatus: prevStatus,
        toStatus: order.status,
        createdAtIso: nowIso,
      },
    ];
    const lookup = buildLookupRecord(order);
    state.lookups[order.lookupHash] = lookup;
    if (order.trackingCodeHash) state.lookups[order.trackingCodeHash] = lookup;
  }

  writeServerState(state);

  res.status(201).json({
    fileId,
    fileName: safeName,
    mimeType: detectedMime,
    sizeBytes: buffer.length,
    kind,
    uploadedAtIso: nowIso,
    orderStatus: updatedStatus ?? 'Awaiting Deposit Verification',
    proof: proofRecord,
  });
});

// Protected Proof-of-Payment download (admin Bearer token OR matching order lookup hash)
app.get('/api/uploads/proof/:fileId', (req, res) => {
  const fileId = String(req.params.fileId ?? '');
  const resolved = resolveConfinedPath(PROOFS_DIR, fileId);
  if (!resolved || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Proof document not found.' });
    return;
  }

  const state = readServerState();
  const meta = state.proofAccess[fileId];
  const isAdminSession = Boolean(sessions.verify(getBearerToken(req)));
  const tokenQuery = String(req.query.token ?? '').trim().toLowerCase();
  const hasMatchingHash =
    Boolean(meta) &&
    /^[a-f0-9]{64}$/.test(tokenQuery) &&
    (meta.lookupHash === tokenQuery || meta.trackingCodeHash === tokenQuery);

  if (!isAdminSession && !hasMatchingHash) {
    res.status(403).json({ error: 'Not authorised to view this proof of payment.' });
    return;
  }

  res.setHeader('Content-Type', meta?.mimeType || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${sanitizeDisplayFilename(meta?.fileName || fileId)}"`,
  );
  res.setHeader('Cache-Control', 'private, no-store');
  fs.createReadStream(resolved).pipe(res);
});

// Public uploaded product image read (strict path confinement)
app.get('/api/uploads/product-image/:fileId', (req, res) => {
  const fileId = String(req.params.fileId ?? '');
  const resolved = resolveConfinedPath(PRODUCT_IMAGES_DIR, fileId);
  if (!resolved || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  const ext = path.extname(fileId).toLowerCase();
  const mime =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(resolved).pipe(res);
});

// Public newsletter signup (POPIA consent required)
app.post('/api/newsletter', enforceLimit(publicFormLimiter), (req, res) => {
  const { email, consent } = (req.body ?? {}) as { email?: string; consent?: boolean };
  const cleanEmail = String(email ?? '').trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (!consent) {
    res.status(400).json({ error: 'Please confirm your consent to receive updates from XL Media.' });
    return;
  }
  const state = readServerState();
  if (!state.newsletterEmails.some((e) => e.email === cleanEmail)) {
    state.newsletterEmails.push({ email: cleanEmail, subscribedAtIso: new Date().toISOString() });
    writeServerState(state);
  }
  res.status(201).json({ ok: true });
});

// Public custom quotation request (for Corporate & Custom Quote products)
app.post('/api/quotes', enforceLimit(publicFormLimiter), (req, res) => {
  const body = (req.body ?? {}) as {
    productId?: string;
    productName?: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    companyName?: string;
    quantity?: number;
    details?: string;
  };

  const customerName = String(body.customerName ?? '').trim();
  const customerEmail = String(body.customerEmail ?? '').trim().toLowerCase();
  const productName = String(body.productName ?? 'Custom Order').trim().slice(0, 140);
  const quantity = Math.floor(Number(body.quantity ?? 1));

  if (customerName.length < 2 || !isValidEmail(customerEmail) || !Number.isFinite(quantity) || quantity < 1) {
    res.status(400).json({ error: 'Please complete your name, valid email address, and quantity.' });
    return;
  }

  const state = readServerState();
  const quote = {
    id: `qt_${crypto.randomBytes(6).toString('hex')}`,
    productId: body.productId?.slice(0, 80),
    productName,
    customerName: customerName.slice(0, 140),
    customerEmail,
    customerPhone: String(body.customerPhone ?? '').trim().slice(0, 40),
    companyName: String(body.companyName ?? '').trim().slice(0, 140),
    quantity: Math.min(100000, quantity),
    details: String(body.details ?? '').trim().slice(0, 2000),
    status: 'new' as const,
    createdAtIso: new Date().toISOString(),
  };
  state.quoteRequests.unshift(quote);
  writeServerState(state);
  res.status(201).json({ quote });
});

// ---------------------------------------------------------------------------
// Secure Administrator Authentication (Env Passcode OR First-Run Claim)
// ---------------------------------------------------------------------------

app.get('/api/admin/auth/status', (req, res) => {
  const state = readServerState();
  const envConfigured = Boolean((process.env.ADMIN_PASSCODE ?? '').trim().length > 0);
  const claimed = Boolean(state.adminPasswordHash);
  const session = sessions.verify(getBearerToken(req));
  res.json({
    authenticated: Boolean(session),
    actor: session?.actor ?? null,
    envPasscodeConfigured: envConfigured,
    needsFirstRunSetup: !envConfigured && !claimed,
  });
});

app.post('/api/admin/auth/setup', enforceLimit(authLimiter), (req, res) => {
  const envPass = (process.env.ADMIN_PASSCODE ?? '').trim();
  if (envPass) {
    res.status(403).json({
      error: 'Administrator passcode is managed by server environment configuration.',
    });
    return;
  }
  const state = readServerState();
  if (state.adminPasswordHash) {
    res.status(409).json({ error: 'Administrator password has already been claimed. Please sign in.' });
    return;
  }
  const { email, password } = (req.body ?? {}) as { email?: string; password?: string };
  const cleanEmail = String(email ?? 'admin@xlmedia.local').trim().toLowerCase().slice(0, 180);
  const rawPass = String(password ?? '');
  if (rawPass.length < 8) {
    res.status(400).json({ error: 'Please choose an administrator password of at least 8 characters.' });
    return;
  }
  state.adminPasswordHash = hashPasswordScrypt(rawPass);
  state.adminClaimedEmail = isValidEmail(cleanEmail) ? cleanEmail : 'proprietor';
  writeServerState(state);

  const session = sessions.create(state.adminClaimedEmail);
  res.status(201).json({ token: session.token, actor: session.actor });
});

app.post('/api/admin/auth/login', enforceLimit(authLimiter), (req, res) => {
  const { password } = (req.body ?? {}) as { password?: string };
  const rawPass = String(password ?? '');
  if (!rawPass) {
    res.status(400).json({ error: 'Password is required.' });
    return;
  }
  const envPass = (process.env.ADMIN_PASSCODE ?? '').trim();
  const state = readServerState();

  let verified = false;
  let actor = 'admin';

  if (envPass) {
    verified = timingSafeStringEqual(rawPass, envPass);
    actor = 'admin:env';
  } else if (state.adminPasswordHash) {
    verified = verifyPasswordScrypt(rawPass, state.adminPasswordHash);
    actor = state.adminClaimedEmail || 'proprietor';
  } else {
    res.status(400).json({ error: 'No administrator password configured yet. Complete first-run setup.' });
    return;
  }

  if (!verified) {
    res.status(401).json({ error: 'Incorrect administrator password.' });
    return;
  }

  const session = sessions.create(actor);
  res.json({ token: session.token, actor: session.actor });
});

app.post('/api/admin/auth/logout', (req, res) => {
  sessions.revoke(getBearerToken(req));
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Protected Administrator Data & Workflow Routes
// ---------------------------------------------------------------------------

app.get('/api/admin/state', requireAdmin, (_req, res) => {
  const state = readServerState();
  res.json({
    departments: state.departments.sort((a, b) => a.sortOrder - b.sortOrder),
    products: state.products,
    productCosts: state.productCosts,
    suppliers: state.suppliers,
    orders: state.orders,
    publicConfig: state.publicConfig,
    bankingConfig: state.bankingConfig,
    integrationsConfig: state.integrationsConfig,
    legalPages: state.legalPages,
    emailTemplates: state.emailTemplates,
    quoteRequests: state.quoteRequests,
    newsletterCount: state.newsletterEmails.length,
    envStatus: getEnvIntegrationStatus(),
  });
});

// Admin product image upload (PNG/JPG/WebP magic-byte validated)
app.post('/api/uploads/product-image', requireAdmin, enforceLimit(uploadLimiter), (req, res) => {
  const { dataBase64 } = (req.body ?? {}) as { dataBase64?: string };
  const rawBase64 = String(dataBase64 ?? '').replace(/^data:[^;]+;base64,/, '');
  if (!rawBase64 || rawBase64.length > 7_200_000) {
    res.status(400).json({ error: 'Image must be 5MB or smaller.' });
    return;
  }
  const buffer = Buffer.from(rawBase64, 'base64');
  const mime = detectAllowedMimeFromMagicBytes(buffer, [
    'image/png',
    'image/jpeg',
    'image/webp',
  ]);
  if (!mime) {
    res.status(400).json({ error: 'Only PNG, JPG/JPEG, or WebP images are supported.' });
    return;
  }
  const fileId = `prd_${crypto.randomBytes(10).toString('hex')}${mimeToExtension(mime)}`;
  const target = resolveConfinedPath(PRODUCT_IMAGES_DIR, fileId);
  if (!target) {
    res.status(400).json({ error: 'Invalid upload target.' });
    return;
  }
  fs.writeFileSync(target, buffer);
  res.status(201).json({ url: `/api/uploads/product-image/${fileId}`, fileId });
});

// Admin order update (status, tracking, costs, notes, balance request)
app.patch('/api/admin/orders/:orderId', requireAdmin, (req, res) => {
  const state = readServerState();
  const order = state.orders.find((o) => o.id === req.params.orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const actor = (req as Request & { adminActor?: string }).adminActor || 'admin';
  const patch = (req.body ?? {}) as Partial<OrderRecord> & { requestBalance?: boolean };
  const nowIso = new Date().toISOString();
  const prevStatus = order.status;

  if (patch.status && ORDER_STATUSES.includes(patch.status as OrderStatus)) {
    // Never allow an order to be marked Completed/Paid in Full while money is still owed.
    if (
      (patch.status === 'Completed' || patch.status === 'Paid in Full') &&
      order.balanceRemaining > 0
    ) {
      res.status(400).json({
        error: `This order cannot be marked "${patch.status}" while R${order.balanceRemaining.toFixed(2)} remains unpaid. Record the payment first.`,
      });
      return;
    }
    order.status = patch.status as OrderStatus;
  }
  if (patch.requestBalance) {
    if (order.balanceRemaining <= 0) {
      res.status(400).json({
        error: 'This order has no outstanding balance, so a balance request cannot be raised.',
      });
      return;
    }
    order.status = 'Balance Due';
    order.balanceRequestedAt = nowIso;
  }
  if (typeof patch.supplierCost === 'number' && Number.isFinite(patch.supplierCost) && patch.supplierCost >= 0) {
    order.supplierCost = Math.round(patch.supplierCost * 100) / 100;
  }
  if (
    typeof patch.actualDeliveryCost === 'number' &&
    Number.isFinite(patch.actualDeliveryCost) &&
    patch.actualDeliveryCost >= 0
  ) {
    order.actualDeliveryCost = Math.round(patch.actualDeliveryCost * 100) / 100;
  }
  if (typeof patch.supplierTracking === 'string') {
    order.supplierTracking = patch.supplierTracking.trim().slice(0, 300);
  }
  if (typeof patch.estimatedCompletion === 'string') {
    order.estimatedCompletion = patch.estimatedCompletion.trim().slice(0, 80);
  }
  if (typeof patch.internalNotes === 'string') {
    order.internalNotes = patch.internalNotes.slice(0, 2000);
  }
  if (typeof patch.publicNote === 'string') {
    order.publicNote = patch.publicNote.trim().slice(0, 600);
  }

  order.updatedAtIso = nowIso;
  order.auditLogs = [
    ...(order.auditLogs ?? []),
    {
      id: `log_${crypto.randomBytes(5).toString('hex')}`,
      orderId: order.id,
      action: patch.requestBalance ? 'balance_requested' : 'order_updated',
      summary: patch.requestBalance
        ? `Final balance payment requested (R${order.balanceRemaining} remaining).`
        : prevStatus !== order.status
          ? `Status changed from "${prevStatus}" to "${order.status}".`
          : 'Order details / notes / costs updated.',
      actor,
      fromStatus: prevStatus,
      toStatus: order.status,
      createdAtIso: nowIso,
    },
  ];

  const lookup = buildLookupRecord(order);
  state.lookups[order.lookupHash] = lookup;
  if (order.trackingCodeHash) state.lookups[order.trackingCodeHash] = lookup;
  writeServerState(state);

  res.json({ order, lookup });
});

// Admin manual payment / partial payment / refund verification (with duplicate prevention!)
app.post('/api/admin/orders/:orderId/payments', requireAdmin, (req, res) => {
  const state = readServerState();
  const order = state.orders.find((o) => o.id === req.params.orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const body = (req.body ?? {}) as {
    type?: 'deposit' | 'balance' | 'partial' | 'refund';
    amount?: number;
    method?: string;
    bankReference?: string;
    paymentDate?: string;
    note?: string;
    idempotencyKey?: string;
  };

  const idem = String(body.idempotencyKey ?? '').trim().slice(0, 120);
  if (idem && state.paymentIdempotencySet.includes(idem)) {
    res.status(409).json({ error: 'Duplicate payment confirmation blocked.' });
    return;
  }

  const type = body.type;
  if (!type || !['deposit', 'balance', 'partial', 'refund'].includes(type)) {
    res.status(400).json({ error: 'Invalid payment type.' });
    return;
  }

  const actor = (req as Request & { adminActor?: string }).adminActor || 'admin';
  const amount = Number(body.amount);

  try {
    const prevVerified = order.paymentVerified;
    const prevStatus = order.status;
    const next = applyPaymentRecord(order, type, amount);
    const nowIso = new Date().toISOString();

    const payment = {
      id: `pay_${crypto.randomBytes(6).toString('hex')}`,
      orderId: order.id,
      type,
      amount: Math.round(amount * 100) / 100,
      method: String(body.method ?? 'EFT Bank Transfer').trim().slice(0, 60),
      bankReference: String(body.bankReference ?? order.orderNumber).trim().slice(0, 120),
      paymentDate: String(body.paymentDate ?? nowIso.slice(0, 10)).slice(0, 40),
      confirmedBy: actor,
      idempotencyKey: idem || undefined,
      note: String(body.note ?? '').trim().slice(0, 400),
      createdAtIso: nowIso,
    };

    order.amountPaid = next.amountPaid;
    order.balanceRemaining = next.balanceRemaining;
    order.refundedAmount = next.refundedAmount;
    order.paymentVerified = next.paymentVerified;
    order.status = next.suggestedStatus;
    order.updatedAtIso = nowIso;
    order.payments = [...(order.payments ?? []), payment];
    order.auditLogs = [
      ...(order.auditLogs ?? []),
      {
        id: `log_${crypto.randomBytes(5).toString('hex')}`,
        orderId: order.id,
        action: type === 'refund' ? 'refund_recorded' : 'payment_confirmed',
        summary:
          type === 'refund'
            ? `Refund of R${payment.amount} recorded (${payment.method}, ref: ${payment.bankReference}).`
            : `${type.toUpperCase()} payment of R${payment.amount} manually verified against bank (${payment.method}, ref: ${payment.bankReference}).`,
        actor,
        fromStatus: prevStatus,
        toStatus: order.status,
        createdAtIso: nowIso,
      },
    ];

    // Optional automated inventory deduction upon first verified payment
    if (
      !prevVerified &&
      order.paymentVerified &&
      type !== 'refund' &&
      state.integrationsConfig.autoDeductStockOnConfirm
    ) {
      for (const item of order.items) {
        const prod = state.products.find((p) => p.id === item.productId);
        if (prod && prod.trackInventory) {
          const adj = computeInventoryAdjustment(prod, -item.quantity);
          prod.stockQuantity = adj.stockQuantity;
          prod.availability = adj.availability;
        }
      }
    }

    if (idem) state.paymentIdempotencySet.push(idem);

    const lookup = buildLookupRecord(order);
    state.lookups[order.lookupHash] = lookup;
    if (order.trackingCodeHash) state.lookups[order.trackingCodeHash] = lookup;
    writeServerState(state);

    res.status(201).json({ order, payment, lookup });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to record payment.' });
  }
});

// Admin CRUD for products, costs, departments, suppliers, settings, legal, templates, quotes
app.put('/api/admin/products/:productId', requireAdmin, (req, res) => {
  const state = readServerState();
  const { product, cost } = (req.body ?? {}) as { product?: any; cost?: any };
  if (!product || typeof product.name !== 'string' || !product.name.trim()) {
    res.status(400).json({ error: 'Valid product payload required.' });
    return;
  }
  const id = String(req.params.productId);
  const idx = state.products.findIndex((p) => p.id === id);
  const cleanProduct = { ...product, id };
  if (idx >= 0) state.products[idx] = cleanProduct;
  else state.products.unshift(cleanProduct);

  if (cost && typeof cost === 'object') {
    state.productCosts[id] = {
      productId: id,
      supplierId: String(cost.supplierId ?? '').slice(0, 80),
      supplierProductUrl: String(cost.supplierProductUrl ?? '').slice(0, 500),
      supplierSku: String(cost.supplierSku ?? '').slice(0, 100),
      unitCost: Math.max(0, Number(cost.unitCost) || 0),
      estimatedShippingCost: Math.max(0, Number(cost.estimatedShippingCost) || 0),
      notes: String(cost.notes ?? '').slice(0, 600),
    };
  }
  writeServerState(state);
  res.json({ product: cleanProduct, cost: state.productCosts[id] ?? null });
});

app.delete('/api/admin/products/:productId', requireAdmin, (req, res) => {
  const state = readServerState();
  state.products = state.products.filter((p) => p.id !== req.params.productId);
  delete state.productCosts[req.params.productId];
  writeServerState(state);
  res.json({ ok: true });
});

app.put('/api/admin/departments/:deptId', requireAdmin, (req, res) => {
  const state = readServerState();
  const dept = req.body;
  if (!dept || typeof dept.name !== 'string' || !dept.name.trim()) {
    res.status(400).json({ error: 'Department name required.' });
    return;
  }
  const id = String(req.params.deptId);
  const idx = state.departments.findIndex((d) => d.id === id);
  const clean = { ...dept, id };
  if (idx >= 0) state.departments[idx] = clean;
  else state.departments.push(clean);
  writeServerState(state);
  res.json({ department: clean });
});

app.delete('/api/admin/departments/:deptId', requireAdmin, (req, res) => {
  const state = readServerState();
  state.departments = state.departments.filter((d) => d.id !== req.params.deptId);
  writeServerState(state);
  res.json({ ok: true });
});

app.put('/api/admin/suppliers/:supplierId', requireAdmin, (req, res) => {
  const state = readServerState();
  const sup = req.body;
  if (!sup || typeof sup.name !== 'string' || !sup.name.trim()) {
    res.status(400).json({ error: 'Supplier name required.' });
    return;
  }
  const id = String(req.params.supplierId);
  const idx = state.suppliers.findIndex((s) => s.id === id);
  const clean = { ...sup, id };
  if (idx >= 0) state.suppliers[idx] = clean;
  else state.suppliers.push(clean);
  writeServerState(state);
  res.json({ supplier: clean });
});

app.delete('/api/admin/suppliers/:supplierId', requireAdmin, (req, res) => {
  const state = readServerState();
  state.suppliers = state.suppliers.filter((s) => s.id !== req.params.supplierId);
  writeServerState(state);
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const state = readServerState();
  const { publicConfig, bankingConfig, integrationsConfig } = (req.body ?? {}) as any;
  if (publicConfig) {
    state.publicConfig = { ...state.publicConfig, ...publicConfig, id: 'public', currency: 'ZAR' };
  }
  if (bankingConfig) {
    state.bankingConfig = { ...state.bankingConfig, ...bankingConfig, id: 'banking' };
  }
  if (integrationsConfig) {
    state.integrationsConfig = {
      ...state.integrationsConfig,
      ...integrationsConfig,
      id: 'integrations',
    };
  }
  writeServerState(state);
  res.json({
    publicConfig: state.publicConfig,
    bankingConfig: state.bankingConfig,
    integrationsConfig: state.integrationsConfig,
  });
});

app.put('/api/admin/legal/:pageId', requireAdmin, (req, res) => {
  const state = readServerState();
  const page = req.body;
  if (!page || typeof page.title !== 'string' || typeof page.content !== 'string') {
    res.status(400).json({ error: 'Valid legal page title and content required.' });
    return;
  }
  const id = String(req.params.pageId);
  const idx = state.legalPages.findIndex((p) => p.id === id);
  const clean = { ...page, id };
  if (idx >= 0) state.legalPages[idx] = clean;
  else state.legalPages.push(clean);
  writeServerState(state);
  res.json({ page: clean });
});

app.put('/api/admin/templates/:templateId', requireAdmin, (req, res) => {
  const state = readServerState();
  const tpl = req.body;
  if (!tpl || typeof tpl.subject !== 'string' || typeof tpl.body !== 'string') {
    res.status(400).json({ error: 'Valid template subject and body required.' });
    return;
  }
  const id = String(req.params.templateId);
  const idx = state.emailTemplates.findIndex((t) => t.id === id);
  const clean = { ...tpl, id };
  if (idx >= 0) state.emailTemplates[idx] = clean;
  else state.emailTemplates.push(clean);
  writeServerState(state);
  res.json({ template: clean });
});

app.patch('/api/admin/quotes/:quoteId', requireAdmin, (req, res) => {
  const state = readServerState();
  const q = state.quoteRequests.find((item) => item.id === req.params.quoteId);
  if (!q) {
    res.status(404).json({ error: 'Quote request not found.' });
    return;
  }
  if (req.body?.status && ['new', 'quoted', 'closed'].includes(req.body.status)) {
    q.status = req.body.status;
    writeServerState(state);
  }
  res.json({ quote: q });
});

// Inventory bulk CSV export & webhook/batch update
app.get('/api/admin/inventory/export.csv', requireAdmin, (_req, res) => {
  const state = readServerState();
  const csv = productsToInventoryCsv(state.products, state.productCosts);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="xl-media-inventory.csv"');
  res.send(csv);
});

app.post('/api/admin/inventory/bulk-update', requireAdmin, (req, res) => {
  const state = readServerState();
  const updates = (req.body?.updates ?? []) as Array<{
    sku: string;
    stockQuantity: number;
    lowStockThreshold?: number;
    price?: number;
  }>;
  let updatedCount = 0;
  for (const row of updates) {
    const product = state.products.find(
      (p) => p.sku.toLowerCase() === String(row.sku ?? '').trim().toLowerCase(),
    );
    if (!product) continue;
    if (typeof row.lowStockThreshold === 'number' && Number.isFinite(row.lowStockThreshold)) {
      product.lowStockThreshold = Math.max(0, Math.floor(row.lowStockThreshold));
    }
    if (typeof row.price === 'number' && Number.isFinite(row.price) && row.price >= 0) {
      product.price = Math.round(row.price * 100) / 100;
    }
    const delta = Math.floor(Number(row.stockQuantity)) - product.stockQuantity;
    const adj = computeInventoryAdjustment(product, delta);
    product.stockQuantity = adj.stockQuantity;
    product.availability = adj.availability;
    updatedCount += 1;
  }
  writeServerState(state);
  res.json({ updatedCount, products: state.products });
});

// External inventory automation webhook (requires INVENTORY_WEBHOOK_SECRET header)
app.post('/api/webhooks/inventory', (req, res) => {
  const secret = (process.env.INVENTORY_WEBHOOK_SECRET ?? '').trim();
  if (!secret) {
    res.status(503).json({
      error: 'Inventory webhook not configured. Set INVENTORY_WEBHOOK_SECRET on the server.',
    });
    return;
  }
  const provided = String(req.headers['x-xl-inventory-secret'] ?? '');
  if (!timingSafeStringEqual(provided, secret)) {
    res.status(401).json({ error: 'Invalid webhook secret.' });
    return;
  }
  const state = readServerState();
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  let updated = 0;
  for (const item of items) {
    const prod = state.products.find(
      (p) => p.sku.toLowerCase() === String(item?.sku ?? '').trim().toLowerCase(),
    );
    if (prod && Number.isFinite(Number(item?.stockQuantity))) {
      const target = Math.max(0, Math.floor(Number(item.stockQuantity)));
      const adj = computeInventoryAdjustment(prod, target - prod.stockQuantity);
      prod.stockQuantity = adj.stockQuantity;
      prod.availability = adj.availability;
      updated += 1;
    }
  }
  writeServerState(state);
  res.json({ ok: true, updated });
});

// Honest communication preview/dispatch — NEVER pretends an email/WhatsApp was sent without credentials
app.post('/api/admin/communications/render', requireAdmin, (req, res) => {
  const { templateId, variables } = (req.body ?? {}) as {
    templateId?: string;
    variables?: Record<string, string>;
  };
  const state = readServerState();
  const tpl = state.emailTemplates.find((t) => t.id === templateId);
  if (!tpl) {
    res.status(404).json({ error: 'Template not found.' });
    return;
  }
  const safeVars: Record<string, string> = {};
  if (variables && typeof variables === 'object') {
    for (const [k, v] of Object.entries(variables)) {
      safeVars[k] = String(v ?? '');
    }
  }
  const envStatus = getEnvIntegrationStatus();
  res.json({
    sent: false,
    deliveryStatus: envStatus.emailConfigured ? 'ready_to_send' : 'not_configured_draft_only',
    notice: envStatus.emailConfigured
      ? 'Email provider credentials detected.'
      : 'No automated email or WhatsApp provider is configured yet. Copy the rendered message below or open your mail/WhatsApp client to send it manually.',
    subject: renderTemplateText(tpl.subject, safeVars),
    body: renderTemplateText(tpl.body, safeVars),
    whatsappBody: renderTemplateText(tpl.whatsappBody, safeVars),
  });
});

// Unknown API endpoints must return JSON, never the SPA HTML shell.
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ---------------------------------------------------------------------------
// Frontend Serving (Vite middleware in dev, dist/ in production)
// ---------------------------------------------------------------------------

async function startServer() {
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
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`XL Media Store running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start XL Media Store server:', err);
  process.exit(1);
});
