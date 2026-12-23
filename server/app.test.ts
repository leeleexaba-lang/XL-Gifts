import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from './app.ts';
import { createAdminAuth } from './adminAuth.ts';
import { createFileStorage } from './fileStorage.ts';
import { CatalogueService } from './services/catalogue.ts';
import { OrderService } from './services/orders.ts';
import { LocalDocumentStore } from './store/localStoreAdapter.ts';
import { configureCheckoutReady } from './testHelpers.ts';

let server: Server;
let baseUrl: string;
let orderId: string;

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-app-'));
  const store = new LocalDocumentStore(path.join(dir, 'store.json'));
  const orders = new OrderService(store);
  const catalogue = new CatalogueService(store);
  await catalogue.ensureSeeded();
  await configureCheckoutReady(catalogue);

  const admin = createAdminAuth({
    allowlist: new Set(['owner@xlmedia.co.za']),
    verifyIdToken: async (token: string) => {
      if (token === 'admin-token') {
        return { uid: 'uid-admin', email: 'owner@xlmedia.co.za', email_verified: true };
      }
      return { uid: 'uid-guest', email: 'stranger@gmail.com', email_verified: true };
    },
    hasAdminDocument: async () => false,
  });

  const app = createApp({
    store,
    orders,
    catalogue,
    files: createFileStorage('local'),
    admin,
    backend: 'local',
  });

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const products = await store.list('products', { limit: 10 });
  const product = products
    .map((snapshot) => snapshot.data as any)
    .find((entry) => entry.orderMode !== 'custom_quote' && entry.availability !== 'out_of_stock');

  const response = await fetch(`${baseUrl}/api/orders/validate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      customerName: 'HTTP Tester',
      customerEmail: 'http-tester@example.co.za',
      customerPhone: '082 555 1234',
      fulfillmentMethod: 'delivery',
      deliveryAddress: '1 Test Street',
      deliveryCity: 'Cape Town',
      termsAccepted: true,
      personalisationPolicyAccepted: true,
      items: [
        {
          productId: product.id,
          quantity: 1,
          selectedColour: product.colours?.[0]?.name,
          selectedSize: product.sizes?.[0],
          personalisation: Object.fromEntries(
            ((product.personalisationFields ?? []) as Array<{ key: string }>).map((field) => [
              field.key,
              'Test',
            ]),
          ),
        },
      ],
    }),
  });
  assert.equal(response.status, 201);
  orderId = ((await response.json()) as any).order.id;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('health and storefront bootstrap are public', async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);

  const bootstrap = await fetch(`${baseUrl}/api/store/bootstrap`);
  assert.equal(bootstrap.status, 200);
  const payload = (await bootstrap.json()) as any;
  assert.ok(Array.isArray(payload.products) && payload.products.length > 0);
});

test('an invalid order payload is rejected as a 400 JSON error', async () => {
  const response = await fetch(`${baseUrl}/api/orders/validate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ items: [] }),
  });
  assert.equal(response.status, 400);
  assert.ok(String((await response.json() as any).error).length > 0);
});

test('administrator endpoints reject anonymous callers with 401', async () => {
  const response = await fetch(`${baseUrl}/api/admin/state`);
  assert.equal(response.status, 401);
});

test('administrator endpoints reject authenticated non-administrators with 403', async () => {
  const response = await fetch(`${baseUrl}/api/admin/state`, {
    headers: { authorization: 'Bearer guest-token' },
  });
  assert.equal(response.status, 403);
});

test('administrator endpoints allow an allowlisted, verified account', async () => {
  const response = await fetch(`${baseUrl}/api/admin/state`, {
    headers: { authorization: 'Bearer admin-token' },
  });
  assert.equal(response.status, 200);
  const payload = (await response.json()) as any;
  assert.ok(Array.isArray(payload.orders));
});

test('payment confirmation requires administrator authorisation', async () => {
  const response = await fetch(`${baseUrl}/api/admin/orders/${orderId}/payments`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'deposit', amount: 10 }),
  });
  assert.equal(response.status, 401);
});

test('an authorised administrator can record a payment', async () => {
  const response = await fetch(`${baseUrl}/api/admin/orders/${orderId}/payments`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer admin-token' },
    body: JSON.stringify({ type: 'deposit', amount: 10, idempotencyKey: 'http-deposit-1' }),
  });
  assert.equal(response.status, 201);
  const payload = (await response.json()) as any;
  assert.ok(payload.order.amountPaid > 0);
});

// A 1x1 PNG is enough for the magic-byte validator.
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

test('proof upload is rejected for unknown orders and never confirms payment', async () => {
  const bootstrap = (await (await fetch(`${baseUrl}/api/store/bootstrap`)).json()) as any;
  const product = bootstrap.products.find(
    (entry: any) =>
      entry.orderMode !== 'custom_quote' &&
      entry.availability !== 'out_of_stock' &&
      entry.availability !== 'archived',
  );
  assert.ok(product, 'expected a sellable product');

  const created = (await (
    await fetch(`${baseUrl}/api/orders/validate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Proof Tester',
        customerEmail: 'proof-tester@example.co.za',
        customerPhone: '082 555 9999',
        fulfillmentMethod: 'collection',
        termsAccepted: true,
        personalisationPolicyAccepted: true,
        items: [
          {
            productId: product.id,
            quantity: 1,
            selectedColour: product.colours?.[0]?.name,
            selectedSize: product.sizes?.[0],
            personalisation: Object.fromEntries(
              ((product.personalisationFields ?? []) as Array<{ key: string }>).map((field) => [
                field.key,
                'Test',
              ]),
            ),
          },
        ],
      }),
    })
  ).json()) as any;

  const unknown = await fetch(`${baseUrl}/api/uploads/proof`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      orderNumber: 'XL-999999',
      verifier: 'unknown@example.co.za',
      kind: 'deposit',
      fileName: 'receipt.png',
      dataBase64: `data:image/png;base64,${PNG_1X1}`,
    }),
  });
  assert.equal(unknown.status, 404);

  const wrongVerifier = await fetch(`${baseUrl}/api/uploads/proof`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      orderNumber: created.order.orderNumber,
      verifier: 'wrong-email@example.co.za',
      kind: 'deposit',
      fileName: 'receipt.png',
      dataBase64: `data:image/png;base64,${PNG_1X1}`,
    }),
  });
  assert.equal(wrongVerifier.status, 404);

  const uploaded = await fetch(`${baseUrl}/api/uploads/proof`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      orderNumber: created.order.orderNumber,
      verifier: 'proof-tester@example.co.za',
      kind: 'deposit',
      fileName: 'receipt.png',
      dataBase64: `data:image/png;base64,${PNG_1X1}`,
    }),
  });
  assert.equal(uploaded.status, 201);
  const uploadedBody = (await uploaded.json()) as any;
  assert.equal(uploadedBody.orderStatus, 'Awaiting Deposit Verification');
  assert.equal(uploadedBody.proof.lookupHash, undefined);
  assert.equal(uploadedBody.proof.fileId, undefined);
  assert.equal(uploadedBody.proof.orderId, undefined);
  assert.equal(uploadedBody.lookupHash, undefined);

  const proofFileId = String(uploadedBody.fileId);
  const proofQuery = `?token=${encodeURIComponent(created.order.lookupHash)}`;
  const proofAnonymous = await fetch(`${baseUrl}/api/uploads/proof/${proofFileId}${proofQuery}`);
  assert.equal(proofAnonymous.status, 401);
  const proofGuest = await fetch(`${baseUrl}/api/uploads/proof/${proofFileId}${proofQuery}`, {
    headers: { authorization: 'Bearer guest-token' },
  });
  assert.equal(proofGuest.status, 403);
  const proofAdmin = await fetch(`${baseUrl}/api/uploads/proof/${proofFileId}`, {
    headers: { authorization: 'Bearer admin-token' },
  });
  assert.equal(proofAdmin.status, 200);
  assert.equal(proofAdmin.headers.get('content-type'), 'image/png');
  assert.equal(proofAdmin.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(
    Buffer.from(await proofAdmin.arrayBuffer()),
    Buffer.from(PNG_1X1, 'base64'),
  );

  const tracked = (await (
    await fetch(`${baseUrl}/api/orders/track`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        orderNumber: created.order.orderNumber,
        verifier: 'proof-tester@example.co.za',
      }),
    })
  ).json()) as any;

  // Uploading a proof must never mark the order as paid.
  assert.equal(tracked.lookup.amountPaid, 0);
  assert.equal(tracked.lookup.status, 'Awaiting Deposit Verification');
  assert.equal(tracked.proofs.length, 1);
  assert.equal(tracked.proofs[0].lookupHash, undefined);
  assert.equal(tracked.proofs[0].fileId, undefined);
  assert.equal(tracked.proofs[0].orderId, undefined);
  assert.equal(tracked.lookupHash, undefined);
  assert.equal(tracked.banking.bankName, 'Test Bank');
});

test('product image upload requires admin, validates bytes and streams publicly', async () => {
  const anonymous = await fetch(`${baseUrl}/api/uploads/product-image`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ dataBase64: `data:image/png;base64,${PNG_1X1}` }),
  });
  assert.equal(anonymous.status, 401);

  const adminHeaders = {
    'content-type': 'application/json',
    authorization: 'Bearer admin-token',
  };

  const invalid = await fetch(`${baseUrl}/api/uploads/product-image`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ dataBase64: `data:image/png;base64,${Buffer.from('not an image').toString('base64')}` }),
  });
  assert.equal(invalid.status, 400);

  const uploaded = await fetch(`${baseUrl}/api/uploads/product-image`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ dataBase64: `data:image/png;base64,${PNG_1X1}` }),
  });
  assert.equal(uploaded.status, 201);
  const { url } = (await uploaded.json()) as { url: string };
  assert.match(url, /^\/api\/uploads\/product-image\/prd_[a-f0-9]+\.png$/);

  const fetched = await fetch(`${baseUrl}${url}`);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.headers.get('content-type'), 'image/png');
  const bytes = Buffer.from(await fetched.arrayBuffer());
  assert.deepEqual(bytes, Buffer.from(PNG_1X1, 'base64'));

  const missing = await fetch(`${baseUrl}/api/uploads/product-image/prd_missing.png`);
  assert.equal(missing.status, 404);
});

test('admin product lifecycle is enforced end-to-end and order-referenced deletes return 409', async () => {
  const headers = {
    'content-type': 'application/json',
    authorization: 'Bearer admin-token',
  };
  const productId = 'prod_http_test';
  const baseProduct = {
    name: 'HTTP Test Product',
    sku: 'XL-HTTP-001',
    slug: 'http-test-product',
    departmentId: 'dept-couples',
    subcategory: 'Test',
    shortDescription: 'Created by automated test',
    description: 'Automated test product',
    price: 320,
    orderMode: 'standard',
    availability: 'available',
    images: [],
    colours: [{ name: 'XL Navy', hex: '#17233C', fabricTone: 'dark' }],
    sizes: ['Standard'],
    personalisationEnabled: false,
    personalisationFields: [],
    leadTimeLabel: '2–4 working days',
  };

  // Save as draft: hidden from the public catalogue.
  const draftRes = await fetch(`${baseUrl}/api/admin/products/${productId}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ product: { ...baseProduct, status: 'draft' }, cost: { unitCost: 150 } }),
  });
  assert.equal(draftRes.status, 200);
  let bootstrap = (await (await fetch(`${baseUrl}/api/store/bootstrap`)).json()) as any;
  assert.equal(bootstrap.products.some((p: any) => p.id === productId), false);
  assert.equal(JSON.stringify(bootstrap).includes('"unitCost"'), false);

  // Publish with an uploaded image and flat promotional pricing.
  const upload = await fetch(`${baseUrl}/api/uploads/product-image`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ dataBase64: `data:image/png;base64,${PNG_1X1}` }),
  });
  const { url: imageUrl } = (await upload.json()) as { url: string };
  const publishRes = await fetch(`${baseUrl}/api/admin/products/${productId}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      product: { ...baseProduct, status: 'published', price: 400, promotionalPrice: 320, images: [imageUrl] },
    }),
  });
  assert.equal(publishRes.status, 200);
  bootstrap = (await (await fetch(`${baseUrl}/api/store/bootstrap`)).json()) as any;
  const visible = bootstrap.products.find((p: any) => p.id === productId);
  assert.ok(visible);
  assert.equal(visible.promotionalPrice, 320);
  assert.deepEqual(visible.images, [imageUrl]);

  // Logo settings accept uploaded URLs and reject unsafe schemes.
  const logoBad = await fetch(`${baseUrl}/api/admin/settings`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ publicConfig: { logoUrl: 'javascript:alert(1)' } }),
  });
  assert.equal(logoBad.status, 400);
  const logoSaved = await fetch(`${baseUrl}/api/admin/settings`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ publicConfig: { logoUrl: imageUrl, faviconUrl: imageUrl } }),
  });
  assert.equal(logoSaved.status, 200);
  bootstrap = (await (await fetch(`${baseUrl}/api/store/bootstrap`)).json()) as any;
  assert.equal(bootstrap.publicConfig.logoUrl, imageUrl);
  assert.equal(bootstrap.publicConfig.faviconUrl, imageUrl);

  // Create an order referencing the product, then confirm checkout price.
  const orderRes = await fetch(`${baseUrl}/api/orders/validate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      customerName: 'HTTP Product Buyer',
      customerEmail: 'http-product@example.co.za',
      customerPhone: '082 555 0000',
      fulfillmentMethod: 'collection',
      termsAccepted: true,
      personalisationPolicyAccepted: true,
      items: [{ productId, quantity: 1, selectedColour: 'XL Navy', selectedSize: 'Standard' }],
    }),
  });
  assert.equal(orderRes.status, 201);
  const orderBody = (await orderRes.json()) as any;
  assert.equal(orderBody.order.items[0].unitPrice, 320);
  assert.equal(orderBody.order.subtotal, 320);

  // Delete is blocked while the order references the product.
  const blockedDelete = await fetch(`${baseUrl}/api/admin/products/${productId}`, {
    method: 'DELETE',
    headers,
  });
  assert.equal(blockedDelete.status, 409);

  // Archive hides it; historical order remains intact.
  const archiveRes = await fetch(`${baseUrl}/api/admin/products/${productId}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      product: { ...baseProduct, status: 'published', price: 400, promotionalPrice: 320, availability: 'archived', images: [imageUrl] },
    }),
  });
  assert.equal(archiveRes.status, 200);
  bootstrap = (await (await fetch(`${baseUrl}/api/store/bootstrap`)).json()) as any;
  assert.equal(bootstrap.products.some((p: any) => p.id === productId), false);

  // A separate, unreferenced product can be permanently deleted.
  const tempId = 'prod_http_temp';
  const tempSave = await fetch(`${baseUrl}/api/admin/products/${tempId}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ product: { ...baseProduct, name: 'Temporary Product', status: 'draft' } }),
  });
  assert.equal(tempSave.status, 200);
  const tempDelete = await fetch(`${baseUrl}/api/admin/products/${tempId}`, {
    method: 'DELETE',
    headers,
  });
  assert.equal(tempDelete.status, 200);
});

test('storefront bootstrap hides banking details and reports checkout readiness', async () => {
  const response = await fetch(`${baseUrl}/api/store/bootstrap`);
  assert.equal(response.status, 200);
  const text = await response.text();
  const payload = JSON.parse(text) as any;
  assert.equal(payload.checkoutReadiness.ready, true);
  assert.equal('bankingConfig' in payload, false);
  assert.equal('banking' in payload, false);
  assert.equal(text.includes('1234567890'), false);
  assert.equal(text.includes('bankName'), false);
  assert.equal(text.includes('[Configure Bank Name in Admin]'), false);
  assert.ok(Array.isArray(payload.legalPages));
  assert.ok(payload.legalPages.some((page: any) => page.id === 'paia'));
});

test('security headers and CSP are applied to API and document responses', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    headers: { 'x-forwarded-proto': 'https' },
  });
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('cross-origin-opener-policy'), 'unsafe-none');
  assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.match(response.headers.get('permissions-policy') ?? '', /camera=\(\)/);
  assert.match(response.headers.get('strict-transport-security') ?? '', /max-age=31536000/);
  const csp = response.headers.get('content-security-policy') ?? '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /script-src [^;]*'self'/);
  assert.match(csp, /script-src [^;]*data:/);
  assert.match(csp, /script-src [^;]*https:\/\/apis\.google\.com/);
  assert.match(csp, /style-src [^;]*fonts\.googleapis\.com/);
  assert.match(csp, /connect-src [^;]*firestore\.googleapis\.com/);
  assert.match(csp, /connect-src [^;]*supple-axle-mc9s2\.firebaseapp\.com/);
  assert.match(csp, /img-src [^;]*data:/);
  assert.match(csp, /base-uri 'self'/);
  // Broad wildcards removed; only explicit Firebase project endpoints remain.
  for (const wildcard of [
    '*.google.com',
    '*.googleapis.com',
    '*.firebaseio.com',
    '*.firebaseapp.com',
  ]) {
    assert.equal(csp.includes(wildcard), false, `CSP must not include broad wildcard ${wildcard}`);
  }
});

test('production CSP omits development-only eval/loopback sources and upgrades insecure requests', async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const app = createApp({
      store: {} as never,
      orders: {} as never,
      catalogue: {} as never,
      files: {} as never,
      admin: {
        requireAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
      } as never,
      backend: 'local',
    });
    const server: Server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    try {
      const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const response = await fetch(`${baseUrl}/api/health`);
      const csp = response.headers.get('content-security-policy') ?? '';
      assert.equal(csp.includes("'unsafe-eval'"), false);
      assert.equal(csp.includes('ws://localhost'), false);
      assert.equal(csp.includes('http://127.0.0.1'), false);
      assert.match(csp, /upgrade-insecure-requests/);
      assert.match(csp, /script-src [^;]*https:\/\/supple-axle-mc9s2\.firebaseapp\.com/);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});

test('customer checkout response excludes supplier, internal and audit fields', async () => {
  const bootstrap = (await (await fetch(`${baseUrl}/api/store/bootstrap`)).json()) as any;
  const product = bootstrap.products.find(
    (entry: any) =>
      entry.orderMode !== 'custom_quote' &&
      entry.availability !== 'out_of_stock' &&
      entry.availability !== 'archived',
  );
  assert.ok(product);
  const response = await fetch(`${baseUrl}/api/orders/validate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      customerName: 'DTO Privacy Tester',
      customerEmail: 'dto-privacy@example.co.za',
      customerPhone: '082 555 1111',
      fulfillmentMethod: 'collection',
      termsAccepted: true,
      personalisationPolicyAccepted: true,
      items: [
        {
          productId: product.id,
          quantity: 1,
          selectedColour: product.colours?.[0]?.name,
          selectedSize: product.sizes?.[0],
          personalisation: Object.fromEntries(
            ((product.personalisationFields ?? []) as Array<{ key: string }>).map((field) => [
              field.key,
              'Test',
            ]),
          ),
        },
      ],
    }),
  });
  assert.equal(response.status, 201);
  const text = await response.text();
  const payload = JSON.parse(text) as any;
  for (const forbidden of [
    'lookupHash',
    'trackingCodeHash',
    'idempotencyKey',
    'supplierCost',
    'actualDeliveryCost',
    'internalNotes',
    'supplierTracking',
    'auditLogs',
    'payments',
  ]) {
    assert.equal(forbidden in payload.order, false, `customer order leaked ${forbidden}`);
    assert.equal(text.includes(`"${forbidden}"`), false, `response body leaked ${forbidden}`);
  }
  assert.ok(payload.order.bankingSnapshot);
  assert.equal(payload.order.bankingSnapshot.bankName, 'Test Bank');
  assert.equal(payload.banking.bankName, 'Test Bank');
  assert.ok(Array.isArray(payload.order.acceptedPolicies));
  assert.ok(payload.order.acceptedPolicies.length >= 6);
});

test('newsletter endpoints require consent, allow unsubscribe and block re-subscription', async () => {
  const noConsent = await fetch(`${baseUrl}/api/newsletter`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'no-consent@example.co.za' }),
  });
  assert.equal(noConsent.status, 400);

  const email = 'http-newsletter@example.co.za';
  const subscribed = await fetch(`${baseUrl}/api/newsletter`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email,
      consent: true,
      source: 'homepage_newsletter_form',
    }),
  });
  assert.equal(subscribed.status, 201);
  assert.deepEqual(await subscribed.json(), { ok: true });

  const state = (await (
    await fetch(`${baseUrl}/api/admin/state`, {
      headers: { authorization: 'Bearer admin-token' },
    })
  ).json()) as any;
  const subscriber = state.newsletterSubscribers.find((entry: any) => entry.email === email);
  assert.ok(subscriber);
  assert.equal(subscriber.consent, true);
  assert.equal(subscriber.consentStatus, 'subscribed');
  assert.equal(subscriber.consentSource, 'homepage_newsletter_form');
  assert.ok(subscriber.consentAtIso);
  assert.ok(subscriber.unsubscribeToken);

  const unsubscribedByToken = await fetch(
    `${baseUrl}/api/newsletter/unsubscribe?token=${encodeURIComponent(subscriber.unsubscribeToken)}`,
  );
  assert.equal(unsubscribedByToken.status, 200);
  assert.deepEqual(await unsubscribedByToken.json(), { ok: true });

  const resubscribe = await fetch(`${baseUrl}/api/newsletter`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, consent: true }),
  });
  assert.equal(resubscribe.status, 409);

  const secondEmail = 'http-newsletter-two@example.co.za';
  assert.equal(
    (
      await fetch(`${baseUrl}/api/newsletter`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: secondEmail, consent: true, source: 'footer_form' }),
      })
    ).status,
    201,
  );
  const unsubscribedByEmail = await fetch(`${baseUrl}/api/newsletter/unsubscribe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: secondEmail }),
  });
  assert.equal(unsubscribedByEmail.status, 200);
  assert.equal(
    (
      await fetch(`${baseUrl}/api/newsletter`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: secondEmail, consent: true }),
      })
    ).status,
    409,
  );

  // Unknown addresses return the same acknowledgement without enumeration.
  const unknown = await fetch(`${baseUrl}/api/newsletter/unsubscribe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'never-subscribed@example.co.za' }),
  });
  assert.equal(unknown.status, 200);
});

test('PAIA private-body manual is available inline and as a download with live seller details', async () => {
  const inline = await fetch(`${baseUrl}/api/legal/paia-manual`);
  assert.equal(inline.status, 200);
  assert.match(inline.headers.get('content-type') ?? '', /text\/plain/);
  assert.match(inline.headers.get('content-disposition') ?? '', /^inline; filename="xl-media-paia-manual\.txt"/);
  const text = await inline.text();
  assert.match(text, /PAIA MANUAL — PRIVATE BODY/);
  assert.match(text, /Test Proprietor/);
  assert.match(text, /owner@xlmedia\.co\.za/);
  assert.match(text, /Information Officer/);

  const download = await fetch(`${baseUrl}/api/legal/paia-manual?download=1`);
  assert.equal(download.status, 200);
  assert.match(
    download.headers.get('content-disposition') ?? '',
    /^attachment; filename="xl-media-paia-manual\.txt"/,
  );
});


test('proof download POST validates admin auth and order/proof association and rejects URL credentials', async () => {
  const bootstrap = (await (await fetch(`${baseUrl}/api/store/bootstrap`)).json()) as any;
  const product = bootstrap.products.find(
    (entry: any) =>
      entry.orderMode !== 'custom_quote' &&
      entry.availability !== 'out_of_stock' &&
      entry.availability !== 'archived',
  );
  assert.ok(product, 'expected a sellable product');

  const createRes = await fetch(`${baseUrl}/api/orders/validate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      customerName: 'Proof Download Tester',
      customerEmail: 'proof-download@example.co.za',
      customerPhone: '082 555 4242',
      fulfillmentMethod: 'collection',
      termsAccepted: true,
      personalisationPolicyAccepted: true,
      items: [
        {
          productId: product.id,
          quantity: 1,
          selectedColour: product.colours?.[0]?.name,
          selectedSize: product.sizes?.[0],
          personalisation: Object.fromEntries(
            ((product.personalisationFields ?? []) as Array<{ key: string }>).map((field) => [
              field.key,
              'Test',
            ]),
          ),
        },
      ],
    }),
  });
  assert.equal(createRes.status, 201);
  const created = (await createRes.json()) as any;

  const uploadRes = await fetch(`${baseUrl}/api/uploads/proof`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      orderNumber: created.order.orderNumber,
      verifier: 'proof-download@example.co.za',
      kind: 'deposit',
      fileName: 'bank-receipt.png',
      dataBase64: `data:image/png;base64,${PNG_1X1}`,
    }),
  });
  assert.equal(uploadRes.status, 201);
  const uploaded = (await uploadRes.json()) as any;
  const proofId = String(uploaded.proof.id);
  const body = JSON.stringify({ orderId: created.order.id, proofId });
  const adminHeaders = {
    'content-type': 'application/json',
    authorization: 'Bearer admin-token',
  };

  const anonymous = await fetch(`${baseUrl}/api/admin/proofs/download`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  assert.equal(anonymous.status, 401);

  const guest = await fetch(`${baseUrl}/api/admin/proofs/download`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer guest-token' },
    body,
  });
  assert.equal(guest.status, 403);

  const missingRefs = await fetch(`${baseUrl}/api/admin/proofs/download`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({}),
  });
  assert.equal(missingRefs.status, 400);

  const missingProof = await fetch(`${baseUrl}/api/admin/proofs/download`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ orderId: created.order.id, proofId: 'prf_does_not_exist' }),
  });
  assert.equal(missingProof.status, 404);

  const wrongOrder = await fetch(`${baseUrl}/api/admin/proofs/download`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ orderId: 'ord_does_not_exist', proofId }),
  });
  assert.equal(wrongOrder.status, 404);

  const valid = await fetch(`${baseUrl}/api/admin/proofs/download`, {
    method: 'POST',
    headers: adminHeaders,
    body,
  });
  assert.equal(valid.status, 200);
  assert.equal(valid.headers.get('content-type'), 'image/png');
  assert.equal(valid.headers.get('cache-control'), 'private, no-store');
  assert.match(valid.headers.get('content-disposition') ?? '', /^attachment; filename="bank-receipt\.png"$/);
  assert.deepEqual(
    Buffer.from(await valid.arrayBuffer()),
    Buffer.from(PNG_1X1, 'base64'),
  );

  // Legacy GET still works for admins without query credentials, but rejects
  // any credential-like query string rather than accepting tokens in URLs.
  const legacyOk = await fetch(`${baseUrl}/api/uploads/proof/${String(uploaded.fileId)}`, {
    headers: { authorization: 'Bearer admin-token' },
  });
  assert.equal(legacyOk.status, 200);
  const legacyQuery = await fetch(
    `${baseUrl}/api/uploads/proof/${String(uploaded.fileId)}?token=${encodeURIComponent(created.order.lookupHash)}`,
    { headers: { authorization: 'Bearer admin-token' } },
  );
  assert.equal(legacyQuery.status, 400);
  const legacyBody = (await legacyQuery.json()) as { error: string };
  assert.match(legacyBody.error, /do not accept credentials in the URL/i);
});
