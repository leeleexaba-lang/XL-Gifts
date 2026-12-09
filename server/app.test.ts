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

let server: Server;
let baseUrl: string;
let orderId: string;

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-app-'));
  const store = new LocalDocumentStore(path.join(dir, 'store.json'));
  const orders = new OrderService(store);
  const catalogue = new CatalogueService(store);
  await catalogue.ensureSeeded();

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
      lookupHash: 'a'.repeat(64),
      kind: 'deposit',
      fileName: 'receipt.png',
      dataBase64: `data:image/png;base64,${PNG_1X1}`,
    }),
  });
  assert.equal(unknown.status, 404);

  const uploaded = await fetch(`${baseUrl}/api/uploads/proof`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      orderNumber: created.order.orderNumber,
      lookupHash: created.order.lookupHash,
      kind: 'deposit',
      fileName: 'receipt.png',
      dataBase64: `data:image/png;base64,${PNG_1X1}`,
    }),
  });
  assert.equal(uploaded.status, 201);
  const uploadedBody = (await uploaded.json()) as any;
  assert.equal(uploadedBody.orderStatus, 'Awaiting Deposit Verification');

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
});

