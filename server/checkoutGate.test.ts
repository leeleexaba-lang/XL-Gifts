import test from 'node:test';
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
import { CHECKOUT_UNAVAILABLE_MESSAGE } from '../src/utils/readiness.ts';
import { configureCheckoutReady } from './testHelpers.ts';

test('checkout API blocks order creation while details are unverified without affecting browsing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-gate-'));
  const store = new LocalDocumentStore(path.join(dir, 'store.json'));
  const catalogue = new CatalogueService(store);
  const orders = new OrderService(store);
  await catalogue.ensureSeeded();

  const admin = createAdminAuth({
    allowlist: new Set(['owner@xlmedia.co.za']),
    verifyIdToken: async () => ({ uid: 'uid-guest', email: 'guest@example.com', email_verified: true }),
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
  const server: Server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const bootstrapRes = await fetch(`${baseUrl}/api/store/bootstrap`);
    assert.equal(bootstrapRes.status, 200);
    const bootstrapText = await bootstrapRes.text();
    const bootstrap = JSON.parse(bootstrapText) as any;
    assert.ok(Array.isArray(bootstrap.products) && bootstrap.products.length > 0);
    assert.equal(bootstrap.checkoutReadiness.ready, false);
    assert.match(bootstrap.checkoutReadiness.message, /temporarily unavailable/i);
    assert.equal('bankingConfig' in bootstrap, false);
    assert.equal('banking' in bootstrap, false);
    assert.equal(bootstrapText.includes('[Configure Bank Name in Admin]'), false);
    assert.equal(bootstrapText.includes('accountNumber'), false);

    const product = bootstrap.products.find(
      (entry: any) =>
        entry.orderMode !== 'custom_quote' &&
        entry.availability !== 'out_of_stock' &&
        entry.availability !== 'archived',
    );
    assert.ok(product);
    const orderPayload = {
      customerName: 'Blocked Buyer',
      customerEmail: 'blocked@example.co.za',
      customerPhone: '082 555 1234',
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
    };

    const blocked = await fetch(`${baseUrl}/api/orders/validate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(orderPayload),
    });
    assert.equal(blocked.status, 503);
    const blockedBody = (await blocked.json()) as { error: string };
    assert.equal(blockedBody.error, CHECKOUT_UNAVAILABLE_MESSAGE);
    assert.equal((await store.list('orders')).length, 0);
    assert.equal(await store.get('counters/orders'), null);

    // Completing and verifying details makes checkout available again.
    await configureCheckoutReady(catalogue);
    const allowed = await fetch(`${baseUrl}/api/orders/validate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(orderPayload),
    });
    assert.equal(allowed.status, 201);
    assert.equal((await store.list('orders')).length, 1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
