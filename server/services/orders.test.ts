import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalDocumentStore } from '../store/localStoreAdapter.ts';
import { CatalogueService } from './catalogue.ts';
import {
  OrderService,
  sanitiseStoredLookup,
  toCustomerOrder,
  type CreateOrderInput,
} from './orders.ts';
import type { OrderRecord } from '../../src/types/domain.ts';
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

test('customer order DTO is an explicit allowlist and strips injected internal fields', () => {
  const fakeOrder = {
    id: 'ord_dto',
    orderNumber: 'XL-000777',
    status: 'Awaiting Deposit',
    customerName: 'DTO Customer',
    customerEmail: 'dto@example.co.za',
    customerPhone: '082 555 0000',
    fulfillmentMethod: 'delivery',
    deliveryAddress: '1 Test Road',
    deliveryCity: 'Johannesburg',
    items: [
      {
        productId: 'prod_1',
        sku: 'SKU-1',
        name: 'Public Item',
        image: '/api/uploads/product-image/p.png',
        unitPrice: 100,
        quantity: 1,
        lineTotal: 100,
        lineDeposit: 50,
        depositPercentageApplied: 50,
        orderMode: 'standard',
        selectedColour: 'Navy',
        selectedSize: 'Standard',
        personalisation: { name: 'Test' },
        leadTimeLabel: '2–4 days',
        supplierCost: 42,
        internalNotes: 'internal item note',
        costPrice: 10,
      },
    ],
    subtotal: 100,
    deliveryFee: 0,
    total: 100,
    depositRequired: 50,
    amountPaid: 0,
    balanceRemaining: 100,
    paymentMethod: 'eft',
    paymentVerified: false,
    termsAccepted: true,
    personalisationPolicyAccepted: true,
    refundedAmount: 0,
    isSample: true,
    acceptedPolicies: [
      {
        pageId: 'terms',
        title: 'Terms',
        version: 'v1',
        contentHash: 'hash',
        acceptedAtIso: '2026-12-22T10:00:00.000Z',
        internalNote: 'hidden policy note',
      },
    ],
    createdAtIso: '2026-12-22T10:00:00.000Z',
    updatedAtIso: '2026-12-22T10:00:00.000Z',
    proofs: [
      {
        id: 'prf_1',
        orderId: 'ord_dto',
        fileId: 'pop_secret.pdf',
        fileName: 'receipt.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 123,
        kind: 'deposit',
        lookupHash: 'secret-proof-hash',
        uploadedAtIso: '2026-12-22T10:05:00.000Z',
        internalNote: 'hidden proof note',
      },
    ],
    supplierCost: 500,
    actualDeliveryCost: 80,
    supplierTracking: 'secret supplier ref',
    internalNotes: 'confidential internal notes',
    lookupHash: 'a'.repeat(64),
    trackingCodeHash: 'b'.repeat(64),
    idempotencyKey: 'idem-secret',
    trackingCodePlain: 'TRACK-SECRET',
    payments: [{ id: 'pay_1', amount: 50, bankReference: 'internal' }],
    auditLogs: [{ id: 'log_1', action: 'internal_audit', summary: 'hidden audit' }],
  } as unknown as OrderRecord;

  const dto = toCustomerOrder(fakeOrder);
  const serialised = JSON.stringify(dto);
  for (const forbidden of [
    'supplierCost',
    'actualDeliveryCost',
    'supplierTracking',
    'internalNotes',
    'lookupHash',
    'trackingCodeHash',
    'idempotencyKey',
    'trackingCodePlain',
    'payments',
    'auditLogs',
    'internalNote',
    'costPrice',
    'pop_secret.pdf',
    'secret-proof-hash',
    'secret supplier ref',
    'internal item note',
    'hidden policy note',
    'hidden proof note',
    'TRACK-SECRET',
  ]) {
    assert.equal(serialised.includes(forbidden), false, `customer DTO leaked ${forbidden}`);
  }
  assert.equal(dto.id, 'ord_dto');
  assert.equal(dto.items[0].name, 'Public Item');
  assert.equal(dto.items[0].personalisation.name, 'Test');
  assert.equal(dto.isSample, true);
  assert.equal(dto.proofs.length, 1);
  assert.equal(dto.proofs[0].fileName, 'receipt.pdf');
  assert.equal(dto.proofs[0].kind, 'deposit');
  assert.equal('fileId' in dto.proofs[0], false);
  assert.equal('orderId' in dto.proofs[0], false);
  assert.equal(dto.acceptedPolicies.length, 1);
  assert.equal(dto.acceptedPolicies[0].pageId, 'terms');
  assert.equal('internalNote' in dto.acceptedPolicies[0], false);
});

test('stored lookup sanitiser strips injected extra fields and only returns allowlisted tracking data', () => {
  const dirty = {
    orderId: 'ord_lookup',
    orderNumber: 'XL-000888',
    maskedEmail: 'c***@example.co.za',
    status: 'Awaiting Deposit',
    items: [
      {
        productId: 'prod_1',
        sku: 'SKU-1',
        name: 'Lookup Item',
        image: '',
        unitPrice: 200,
        quantity: 1,
        lineTotal: 200,
        lineDeposit: 100,
        depositPercentageApplied: 50,
        orderMode: 'standard',
        personalisation: {},
        leadTimeLabel: '2–4 days',
        supplierCost: 99,
        internalNotes: 'hidden item note',
      },
    ],
    subtotal: 200,
    deliveryFee: 0,
    total: 200,
    depositRequired: 100,
    amountPaid: 0,
    balanceRemaining: 200,
    fulfillmentMethod: 'delivery',
    deliveryCity: 'Cape Town',
    proofCount: 1,
    orderDateIso: '2026-12-22T10:00:00.000Z',
    updatedAtIso: '2026-12-22T10:00:00.000Z',
    supplierCost: 500,
    actualDeliveryCost: 50,
    internalNotes: 'confidential',
    auditLogs: [{ summary: 'hidden' }],
    payments: [{ amount: 50 }],
    lookupHash: 'c'.repeat(64),
    trackingCodeHash: 'd'.repeat(64),
    idempotencyKey: 'idem',
  };

  const clean = sanitiseStoredLookup(dirty);
  assert.ok(clean);
  const serialised = JSON.stringify(clean);
  for (const forbidden of [
    'supplierCost',
    'actualDeliveryCost',
    'internalNotes',
    'auditLogs',
    'payments',
    'lookupHash',
    'trackingCodeHash',
    'idempotencyKey',
    'hidden item note',
  ]) {
    assert.equal(serialised.includes(forbidden), false, `lookup DTO leaked ${forbidden}`);
  }
  assert.equal(clean.orderId, 'ord_lookup');
  assert.equal(clean.items[0].name, 'Lookup Item');
  assert.equal(clean.proofCount, 1);
  assert.equal(sanitiseStoredLookup(null), null);
});

test('tracking is isolated per customer, strips injected stored fields and rejects invalid references', async () => {
  const { store, orders, base } = await fixture();
  const first = await orders.createOrder(
    base({ customerEmail: 'first-customer@example.co.za', idempotencyKey: 'iso-first' }),
  );
  const second = await orders.createOrder(
    base({ customerEmail: 'second-customer@example.co.za', idempotencyKey: 'iso-second' }),
  );

  const proofId = 'prf_iso';
  await orders.addProof({
    orderNumber: first.order.orderNumber,
    lookupHash: first.order.lookupHash,
    proof: {
      id: proofId,
      orderId: first.order.id,
      fileId: `${proofId}.png`,
      fileName: 'receipt.png',
      mimeType: 'image/png',
      sizeBytes: 68,
      kind: 'deposit',
      lookupHash: first.order.lookupHash,
      uploadedAtIso: new Date().toISOString(),
    },
  });

  // Simulate legacy/dirty stored lookup data containing internal fields.
  const lookupPath = `orderLookups/${first.order.lookupHash}`;
  const storedLookup = (await store.get(lookupPath)) as Record<string, unknown>;
  await store.set(lookupPath, {
    ...storedLookup,
    supplierCost: 123,
    actualDeliveryCost: 45,
    internalNotes: 'hidden lookup note',
    auditLogs: [{ secret: 'hidden audit' }],
    lookupHash: first.order.lookupHash,
    items: ((storedLookup.items as Array<Record<string, unknown>>) ?? []).map((item) => ({
      ...item,
      supplierCost: 77,
      internalNotes: 'hidden line note',
    })),
  });

  const firstTracked = await orders.trackOrder(
    first.order.orderNumber,
    'first-customer@example.co.za',
  );
  assert.ok(firstTracked);
  assert.equal(firstTracked.lookup.orderId, first.order.id);
  assert.equal(firstTracked.lookup.orderNumber, first.order.orderNumber);
  assert.equal(firstTracked.lookup.proofCount, 1);
  assert.equal(firstTracked.proofs.length, 1);
  assert.equal(firstTracked.banking.bankName, 'Test Bank');
  const trackedText = JSON.stringify(firstTracked);
  for (const forbidden of [
    'supplierCost',
    'actualDeliveryCost',
    'internalNotes',
    'auditLogs',
    'lookupHash',
    'trackingCodeHash',
    'idempotencyKey',
    'hidden lookup note',
    'hidden line note',
    'hidden audit',
    'fileId',
    'pop_',
  ]) {
    assert.equal(trackedText.includes(forbidden), false, `tracking leaked ${forbidden}`);
  }

  // Another customer's email cannot track this order, and vice versa.
  assert.equal(
    await orders.trackOrder(first.order.orderNumber, 'second-customer@example.co.za'),
    null,
  );
  assert.equal(
    await orders.trackOrder(second.order.orderNumber, 'first-customer@example.co.za'),
    null,
  );
  const secondTracked = await orders.trackOrder(
    second.order.orderNumber,
    'second-customer@example.co.za',
  );
  assert.ok(secondTracked);
  assert.equal(secondTracked.lookup.orderId, second.order.id);
  assert.notEqual(secondTracked.lookup.orderId, first.order.id);
  assert.equal(secondTracked.proofs.length, 0);

  // Private tracking code is also bound to its own order number.
  assert.ok(
    await orders.trackOrder(
      first.order.orderNumber,
      String(first.trackingCodePlain).toLowerCase(),
    ),
  );
  assert.equal(
    await orders.trackOrder(
      second.order.orderNumber,
      String(first.trackingCodePlain).toLowerCase(),
    ),
    null,
  );

  // Invalid/missing order references are rejected cleanly.
  assert.equal(await orders.trackOrder('XL-999999', 'first-customer@example.co.za'), null);
  assert.equal(await orders.trackOrder('', 'first-customer@example.co.za'), null);
  await assert.rejects(
    () => orders.resolveProofDownload({ orderId: 'ord_does_not_exist', proofId }),
    (error: unknown) => error instanceof StoreError && error.status === 404,
  );
  await assert.rejects(
    () => orders.resolveProofDownload({ orderId: second.order.id, proofId }),
    (error: unknown) => error instanceof StoreError && error.status === 404,
  );
  await assert.rejects(
    () => orders.resolveProofDownload({ orderId: first.order.id, proofId: 'prf_missing' }),
    (error: unknown) => error instanceof StoreError && error.status === 404,
  );
  await assert.rejects(
    () => orders.resolveProofDownload({}),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
  await assert.rejects(
    () => orders.resolveProofDownload({ orderId: first.order.id, proofId: 'prf_bad_id' }),
    (error: unknown) => error instanceof StoreError && error.status === 404,
  );

  // Legitimate admin association resolves safely.
  const resolved = await orders.resolveProofDownload({
    orderId: first.order.id,
    proofId,
  });
  assert.equal(resolved.orderId, first.order.id);
  assert.equal(resolved.proofId, proofId);
  assert.equal(resolved.fileId, `${proofId}.png`);
  assert.equal(resolved.fileName, 'receipt.png');
  assert.equal(resolved.mimeType, 'image/png');
});

test('safe checkout test mode is local-only, marks sample orders and never bypasses production/Firestore', async () => {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    STORE_BACKEND: process.env.STORE_BACKEND,
    CHECKOUT_TEST_MODE: process.env.CHECKOUT_TEST_MODE,
  };
  const restoreEnv = () => {
    if (previous.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.NODE_ENV;
    if (previous.STORE_BACKEND === undefined) delete process.env.STORE_BACKEND;
    else process.env.STORE_BACKEND = previous.STORE_BACKEND;
    if (previous.CHECKOUT_TEST_MODE === undefined) delete process.env.CHECKOUT_TEST_MODE;
    else process.env.CHECKOUT_TEST_MODE = previous.CHECKOUT_TEST_MODE;
  };

  const logs: string[] = [];
  const originalWarn = console.warn;
  try {
    process.env.NODE_ENV = 'development';
    process.env.STORE_BACKEND = 'local';
    process.env.CHECKOUT_TEST_MODE = 'true';
    console.warn = (...args: unknown[]) => {
      logs.push(args.map((arg) => String(arg)).join(' '));
    };

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-test-mode-'));
    const store = new LocalDocumentStore(path.join(dir, 'store.json'));
    const catalogue = new CatalogueService(store);
    await catalogue.ensureSeeded();

    const products = await store.list('products', { limit: 100 });
    const product = products
      .map((snapshot) => snapshot.data as any)
      .find(
        (entry) =>
          entry.orderMode !== 'custom_quote' &&
          entry.availability !== 'out_of_stock' &&
          entry.availability !== 'archived',
      );
    assert.ok(product);

    const input: CreateOrderInput = {
      idempotencyKey: 'test-mode-order',
      customerName: 'Sample Tester',
      customerEmail: 'sample@example.co.za',
      customerPhone: '082 555 7777',
      fulfillmentMethod: 'delivery',
      deliveryAddress: '1 Sample Street',
      deliveryCity: 'Johannesburg',
      deliveryPostalCode: '2000',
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

    // Local + non-production + explicit flag + local backend: allowed, marked sample.
    const local = new OrderService(store, { backend: 'local' });
    const sample = await local.createOrder({ ...input, idempotencyKey: 'sample-order' });
    assert.equal(sample.order.isSample, true);
    assert.match(
      logs.join('\n'),
      /"event":"checkout\.test_mode_bypass"/,
      'test mode bypass must be logged',
    );
    assert.equal((await store.list('orders')).length, 1);

    // Firestore backend (even with env flags and local store) never bypasses.
    const firestoreBacked = new OrderService(store, { backend: 'firestore' });
    await assert.rejects(
      () => firestoreBacked.createOrder({ ...input, idempotencyKey: 'firestore-blocked' }),
      (error: unknown) =>
        error instanceof StoreError &&
        error.status === 503 &&
        error.message === CHECKOUT_UNAVAILABLE_MESSAGE,
    );
    assert.equal((await store.list('orders')).length, 1);

    // Production never bypasses, even with a local backend + test flag.
    process.env.NODE_ENV = 'production';
    const production = new OrderService(store, { backend: 'local' });
    await assert.rejects(
      () => production.createOrder({ ...input, idempotencyKey: 'production-blocked' }),
      (error: unknown) =>
        error instanceof StoreError &&
        error.status === 503 &&
        error.message === CHECKOUT_UNAVAILABLE_MESSAGE,
    );
    assert.equal((await store.list('orders')).length, 1);

    // Non-local STORE_BACKEND never bypasses either.
    process.env.NODE_ENV = 'development';
    process.env.STORE_BACKEND = 'firestore';
    const localServiceWrongEnv = new OrderService(store, { backend: 'local' });
    await assert.rejects(
      () => localServiceWrongEnv.createOrder({ ...input, idempotencyKey: 'wrong-backend-env' }),
      (error: unknown) => error instanceof StoreError && error.status === 503,
    );
    assert.equal((await store.list('orders')).length, 1);

    // With real readiness complete, production creates a normal (non-sample) order.
    await configureCheckoutReady(catalogue);
    process.env.NODE_ENV = 'production';
    process.env.STORE_BACKEND = 'local';
    const real = await production.createOrder({ ...input, idempotencyKey: 'real-production-order' });
    assert.equal(real.order.isSample, false);
    assert.equal((await store.list('orders')).length, 2);
  } finally {
    console.warn = originalWarn;
    restoreEnv();
  }
});
