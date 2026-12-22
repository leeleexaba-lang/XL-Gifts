import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalDocumentStore } from '../store/localStoreAdapter.ts';
import { CatalogueService } from './catalogue.ts';
import { OrderService, type CreateOrderInput } from './orders.ts';
import { StoreError } from '../store/types.ts';
import { resolveDepositPercentage } from '../../src/utils/commerce.ts';
import { CHECKOUT_UNAVAILABLE_MESSAGE } from '../../src/utils/readiness.ts';
import { configureCheckoutReady } from '../testHelpers.ts';

async function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-orders-'));
  const store = new LocalDocumentStore(path.join(dir, 'store.json'));
  const catalogue = new CatalogueService(store);
  await catalogue.ensureSeeded();
  await configureCheckoutReady(catalogue);
  const orders = new OrderService(store);

  const products = await store.list('products', { limit: 100 });
  const product = products
    .map((snapshot) => snapshot.data as any)
    .find(
      (entry) =>
        entry.orderMode !== 'custom_quote' &&
        entry.availability !== 'out_of_stock' &&
        entry.availability !== 'archived',
    );
  assert.ok(product, 'seed catalogue must contain a purchasable product');

  // Seed products may require a colour, size and personalisation values.
  const cartItem = {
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
  };

  const base = (overrides: Partial<CreateOrderInput> = {}): CreateOrderInput => ({
    customerName: 'Test Customer',
    customerEmail: 'customer@example.co.za',
    customerPhone: '082 555 1234',
    fulfillmentMethod: 'delivery',
    deliveryAddress: '12 Test Road',
    deliveryCity: 'Johannesburg',
    deliveryPostalCode: '2196',
    items: [cartItem],
    ...overrides,
  });

  return { store, catalogue, orders, product, base };
}

test('order references follow XL-XXXXXX and increment without duplicates', async () => {
  const { orders, base } = await fixture();
  const first = await orders.createOrder(base());
  const second = await orders.createOrder(base({ idempotencyKey: 'second' }));

  assert.match(first.order.orderNumber, /^XL-[0-9]{6}$/);
  assert.notEqual(first.order.orderNumber, second.order.orderNumber);
  assert.equal(Number(second.order.orderNumber.slice(3)), Number(first.order.orderNumber.slice(3)) + 1);
});

test('concurrent checkouts cannot receive the same order number', async () => {
  const { orders, base } = await fixture();
  const results = await Promise.all(
    Array.from({ length: 12 }, (_, index) => orders.createOrder(base({ idempotencyKey: `burst-${index}` }))),
  );
  const numbers = new Set(results.map((result) => result.order.orderNumber));
  assert.equal(numbers.size, results.length);
});

test('a reset counter can never reissue an existing reference', async () => {
  const { store, orders, base } = await fixture();
  const first = await orders.createOrder(base());
  await store.set('counters/orders', { value: 0 });

  const next = await orders.createOrder(base({ idempotencyKey: 'after-reset' }));
  assert.notEqual(next.order.orderNumber, first.order.orderNumber);
  assert.ok(Number(next.order.orderNumber.slice(3)) > Number(first.order.orderNumber.slice(3)));
});

test('the same idempotency key returns the original order instead of a duplicate', async () => {
  const { orders, base } = await fixture();
  const first = await orders.createOrder(base({ idempotencyKey: 'checkout-1' }));
  const second = await orders.createOrder(base({ idempotencyKey: 'checkout-1' }));

  assert.equal(second.deduplicated, true);
  assert.equal(second.order.id, first.order.id);
  assert.equal(second.order.orderNumber, first.order.orderNumber);
});

test('an order is only visible to its own customer email or tracking code', async () => {
  const { orders, base } = await fixture();
  const created = await orders.createOrder(base());

  assert.ok(await orders.trackOrder(created.order.orderNumber, 'customer@example.co.za'));
  assert.ok(
    await orders.trackOrder(created.order.orderNumber, String(created.trackingCodePlain).toLowerCase()),
  );
  assert.equal(await orders.trackOrder(created.order.orderNumber, 'someone-else@example.co.za'), null);
});

test('a proof of payment cannot be attached with another customer lookup hash', async () => {
  const { orders, base } = await fixture();
  const created = await orders.createOrder(base());

  await assert.rejects(
    () =>
      orders.addProof({
        orderNumber: created.order.orderNumber,
        lookupHash: 'f'.repeat(64),
        proof: {
          id: 'prf_test',
          orderId: created.order.id,
          fileId: 'pop_test.png',
          fileName: 'pop.png',
          mimeType: 'image/png',
          sizeBytes: 10,
          kind: 'deposit',
          lookupHash: 'f'.repeat(64),
          uploadedAtIso: new Date().toISOString(),
        },
      }),
    (error: unknown) => error instanceof StoreError && error.status === 404,
  );
});

test('payments cannot exceed the balance, refunds cannot exceed money received', async () => {
  const { orders, base } = await fixture();
  const created = await orders.createOrder(base());
  const orderId = created.order.id;

  await assert.rejects(
    () =>
      orders.recordPayment(
        orderId,
        { type: 'deposit', amount: created.order.total + 100 },
        'owner@xlmedia.co.za',
      ),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );

  await orders.recordPayment(orderId, { type: 'deposit', amount: 50 }, 'owner@xlmedia.co.za');

  await assert.rejects(
    () => orders.recordPayment(orderId, { type: 'refund', amount: 60 }, 'owner@xlmedia.co.za'),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
});

test('a duplicated payment confirmation is blocked by its idempotency key', async () => {
  const { orders, base } = await fixture();
  const created = await orders.createOrder(base());
  const payment = { type: 'deposit' as const, amount: 25, idempotencyKey: 'bank-ref-1' };

  await orders.recordPayment(created.order.id, payment, 'owner@xlmedia.co.za');
  await assert.rejects(
    () => orders.recordPayment(created.order.id, payment, 'owner@xlmedia.co.za'),
    (error: unknown) => error instanceof StoreError && error.status === 409,
  );
});

test('an order with an outstanding balance cannot be marked Paid in Full', async () => {
  const { orders, base } = await fixture();
  const created = await orders.createOrder(base());

  await assert.rejects(
    () => orders.updateOrder(created.order.id, { status: 'Paid in Full' }, 'owner@xlmedia.co.za'),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
});

test('proof count survives proof, payment and status writes', async () => {
  const { orders, base } = await fixture();
  const created = await orders.createOrder(base());
  const orderId = created.order.id;

  const makeProof = (id: string) => ({
    id,
    orderId,
    fileId: `${id}.png`,
    fileName: `${id}.png`,
    mimeType: 'image/png' as const,
    sizeBytes: 10,
    kind: 'deposit' as const,
    lookupHash: created.order.lookupHash,
    uploadedAtIso: new Date().toISOString(),
  });

  await orders.addProof({
    orderNumber: created.order.orderNumber,
    lookupHash: created.order.lookupHash,
    proof: makeProof('prf_one'),
  });
  await orders.addProof({
    orderNumber: created.order.orderNumber,
    lookupHash: created.order.lookupHash,
    proof: makeProof('prf_two'),
  });

  const afterProofs = await orders.trackOrder(
    created.order.orderNumber,
    'customer@example.co.za',
  );
  assert.equal(afterProofs?.lookup.proofCount, 2);

  // Recording a payment must not reset the customer-visible proof count.
  await orders.recordPayment(orderId, { type: 'deposit', amount: 10 }, 'owner@xlmedia.co.za');
  const afterPayment = await orders.trackOrder(
    created.order.orderNumber,
    'customer@example.co.za',
  );
  assert.equal(afterPayment?.lookup.proofCount, 2);

  // Nor should an unrelated status/notes update.
  await orders.updateOrder(orderId, { publicNote: 'Packed for collection' }, 'owner@xlmedia.co.za');
  const afterUpdate = await orders.trackOrder(
    created.order.orderNumber,
    'customer@example.co.za',
  );
  assert.equal(afterUpdate?.lookup.proofCount, 2);
});

test('checkout charges the promotional price and calculates the deposit on it', async () => {
  const { store, catalogue, orders, product, base } = await fixture();
  const full = (await store.get(`products/${product.id}`)) as Record<string, unknown>;
  const promo = Math.max(100, Number(product.price) - 100);
  const saved = await catalogue.saveProduct(
    {
      ...(full as any),
      status: 'published',
      availability: availableFor(product.orderMode),
      promotionalPrice: promo,
    },
    undefined,
    'owner@xlmedia.co.za',
  );
  assert.equal(saved.product.promotionalPrice, promo);

  const created = await orders.createOrder(base({ idempotencyKey: 'promo-order' }));
  assert.equal(created.order.items[0].unitPrice, promo);
  assert.equal(created.order.subtotal, promo);
  const depositPct = resolveDepositPercentage(
    saved.product.orderMode,
    saved.product.depositPercentage,
    50,
  );
  const expectedDeposit = Math.round((promo * depositPct) / 100);
  assert.equal(created.order.depositRequired, expectedDeposit);
});

test('draft, unpublished and archived products cannot be ordered', async () => {
  const { store, catalogue, orders, product, base } = await fixture();
  const full = (await store.get(`products/${product.id}`)) as Record<string, unknown>;
  const actor = 'owner@xlmedia.co.za';

  await catalogue.saveProduct({ ...(full as any), status: 'draft' }, undefined, actor);
  await assert.rejects(
    () => orders.createOrder(base({ idempotencyKey: 'draft-order' })),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );

  await catalogue.saveProduct(
    { ...(full as any), status: 'published', availability: 'archived' },
    undefined,
    actor,
  );
  await assert.rejects(
    () => orders.createOrder(base({ idempotencyKey: 'archived-order' })),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );

  await catalogue.saveProduct(
    { ...(full as any), status: 'published', availability: availableFor(product.orderMode) },
    undefined,
    actor,
  );
  const rePublished = await orders.createOrder(base({ idempotencyKey: 'republished-order' }));
  assert.equal(rePublished.order.items[0].productId, product.id);
});

test('courier-only products block scheduled collection on both the order and fulfillment choice', async () => {
  const { store, catalogue, orders, product, base } = await fixture();
  const full = (await store.get(`products/${product.id}`)) as Record<string, unknown>;
  const actor = 'owner@xlmedia.co.za';

  await catalogue.saveProduct(
    {
      ...(full as any),
      status: 'published',
      availability: availableFor(product.orderMode),
      collectionEligible: false,
    },
    undefined,
    actor,
  );

  await assert.rejects(
    () =>
      orders.createOrder(
        base({
          idempotencyKey: 'collection-blocked',
          fulfillmentMethod: 'collection',
          deliveryAddress: '',
          deliveryCity: '',
        }),
      ),
    (error: unknown) => error instanceof StoreError && error.status === 400 && /collection/i.test(error.message),
  );

  // Courier delivery still works for the same item.
  const delivered = await orders.createOrder(base({ idempotencyKey: 'delivery-ok' }));
  assert.equal(delivered.order.fulfillmentMethod, 'delivery');
});

function availableFor(orderMode: string): 'available' | 'preorder' {
  return orderMode === 'personalised_preorder' ? 'preorder' : 'available';
}

test('checkout readiness gate rejects orders with 503 and writes nothing while bank details are unverified', async () => {
  const { store, catalogue, orders, base } = await fixture();
  const actor = 'owner@xlmedia.co.za';
  await orders.createOrder(base({ idempotencyKey: 'before-reset' }));
  const ordersBefore = await store.list('orders', { limit: 100 });
  const counterBefore = await store.get('counters/orders');
  assert.equal(ordersBefore.length, 1);
  assert.ok(counterBefore);

  const reset = await catalogue.saveSettings(
    { bankingConfig: { bankName: 'Another Bank' } },
    actor,
  );
  assert.equal(reset.bankingVerificationReset, true);
  assert.equal(reset.bankingConfig.isConfigured, false);
  assert.equal(reset.outstandingBalanceOrderCount, 1);

  await assert.rejects(
    () => orders.createOrder(base({ idempotencyKey: 'while-unverified' })),
    (error: unknown) =>
      error instanceof StoreError &&
      error.status === 503 &&
      error.message === CHECKOUT_UNAVAILABLE_MESSAGE,
  );

  const ordersAfter = await store.list('orders', { limit: 100 });
  assert.equal(ordersAfter.length, 1);
  assert.deepEqual(await store.get('counters/orders'), counterBefore);
  assert.equal(await store.get('orders/ord_does_not_exist'), null);

  // Re-verification happens in its own save and unblocks checkout.
  await catalogue.saveSettings({ bankingConfig: { isConfigured: true } }, actor);
  const allowed = await orders.createOrder(base({ idempotencyKey: 'after-verify' }));
  assert.equal(allowed.order.bankingSnapshot?.bankName, 'Another Bank');
  assert.equal((await store.list('orders', { limit: 100 })).length, 2);
});

test('historical orders keep their banking snapshot and accepted policy versions after edits', async () => {
  const { catalogue, orders, base } = await fixture();
  const actor = 'owner@xlmedia.co.za';
  const first = await orders.createOrder(base({ idempotencyKey: 'snapshot-first' }));
  const originalBanking = first.order.bankingSnapshot;
  const originalPolicies = first.order.acceptedPolicies ?? [];
  assert.ok(originalBanking);
  assert.equal(originalBanking.bankName, 'Test Bank');
  assert.ok(originalPolicies.length >= 6);
  const originalTerms = originalPolicies.find((policy) => policy.pageId === 'terms');
  assert.ok(originalTerms);

  const admin = await catalogue.adminState();
  const terms = admin.legalPages.find((page) => page.id === 'terms');
  assert.ok(terms);
  await catalogue.saveLegalPage(
    { ...terms, content: `${terms.content}\n\nNew clause added after order.` },
    actor,
  );
  await catalogue.saveSettings(
    { bankingConfig: { bankName: 'Changed Bank', accountNumber: '5555555555' } },
    actor,
  );
  await catalogue.saveSettings({ bankingConfig: { isConfigured: true } }, actor);

  const reloaded = await orders.getOrder(first.order.id);
  assert.deepEqual(reloaded?.bankingSnapshot, originalBanking);
  assert.deepEqual(reloaded?.acceptedPolicies, originalPolicies);

  const tracked = await orders.trackOrder(first.order.orderNumber, 'customer@example.co.za');
  assert.equal(tracked?.banking.bankName, 'Test Bank');
  assert.equal(tracked?.banking.accountNumber, '1234567890');

  const second = await orders.createOrder(base({ idempotencyKey: 'snapshot-second' }));
  assert.equal(second.order.bankingSnapshot?.bankName, 'Changed Bank');
  const newTerms = second.order.acceptedPolicies?.find((policy) => policy.pageId === 'terms');
  assert.ok(newTerms);
  assert.notEqual(newTerms.contentHash, originalTerms.contentHash);
  assert.notEqual(newTerms.version, originalTerms.version);
});
