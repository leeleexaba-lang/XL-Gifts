import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalDocumentStore } from '../store/localStoreAdapter.ts';
import { CatalogueService } from './catalogue.ts';
import { OrderService } from './orders.ts';
import { StoreError } from '../store/types.ts';
import type { Product, ProductCost } from '../../src/types/domain.ts';
import { configureCheckoutReady } from '../testHelpers.ts';
import { getCheckoutReadiness } from '../../src/utils/readiness.ts';

async function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-catalogue-'));
  const store = new LocalDocumentStore(path.join(dir, 'store.json'));
  const catalogue = new CatalogueService(store);
  await catalogue.ensureSeeded();
  await configureCheckoutReady(catalogue);
  const orders = new OrderService(store);
  const products = (await store.list('products', { limit: 100 })).map(
    (snapshot) => snapshot.data as unknown as Product,
  );
  const seed = products.find((product) => product.orderMode === 'personalised_preorder') ?? products[0];
  assert.ok(seed, 'seed catalogue must contain a product');

  const build = (overrides: Partial<Product> = {}): Product => ({
    ...structuredClone(seed),
    id: 'prod_test_item',
    slug: 'test-item',
    sku: 'XL-TEST-001',
    name: 'Test Item',
    price: 600,
    images: ['/api/uploads/product-image/test.jpg'],
    ...overrides,
  });

  const baseCost = (productId: string): ProductCost => ({
    productId,
    unitCost: 210,
    estimatedShippingCost: 45,
    notes: 'Private supplier note',
  });

  const validPersonalisation = (product: Product): Record<string, string> =>
    Object.fromEntries(
      (product.personalisationFields ?? []).map((field) => [
        field.key,
        field.type === 'select'
          ? field.options?.[0] ?? ''
          : field.type === 'thread_colour'
            ? field.threadOptions?.[0]?.name ?? ''
            : field.type === 'date'
              ? '2026-12-20'
              : 'Test',
      ]),
    );

  return { store, catalogue, orders, seed, build, baseCost, validPersonalisation };
}

test('draft products are hidden from the public bootstrap but visible to admin', async () => {
  const { catalogue, build, baseCost } = await fixture();
  const draft = build({ status: 'draft', name: 'Hidden Draft' });
  await catalogue.saveProduct(draft, baseCost(draft.id), 'owner@xlmedia.co.za');

  const bootstrap = await catalogue.bootstrap();
  assert.equal(
    bootstrap.products.some((product) => product.id === draft.id),
    false,
  );

  const admin = await catalogue.adminState();
  assert.ok(admin.products.some((product) => product.id === draft.id && product.status === 'draft'));

  // Publishing the draft makes it visible.
  await catalogue.saveProduct({ ...draft, status: 'published' }, baseCost(draft.id), 'owner@xlmedia.co.za');
  const afterPublish = await catalogue.bootstrap();
  assert.ok(afterPublish.products.some((product) => product.id === draft.id));
});

test('legacy products without a status are treated as published', async () => {
  const { catalogue, store } = await fixture();
  const legacy = (await store.get('products/prod-towel')) ?? (await store.list('products', { limit: 1 }))[0].data;
  await store.set(`products/${String((legacy as any).id)}`, { ...(legacy as any), status: undefined });
  const bootstrap = await catalogue.bootstrap();
  assert.ok(bootstrap.products.some((p) => p.id === (legacy as any).id));
});

test('saving a product validates price, promo, deposit, status, images and URLs', async () => {
  const { catalogue, build, baseCost } = await fixture();
  const actor = 'owner@xlmedia.co.za';
  const reject = (product: Product, matcher: RegExp) =>
    assert.rejects(
      () => catalogue.saveProduct(product, baseCost(product.id), actor),
      (error: unknown) => error instanceof StoreError && error.status === 400 && matcher.test(error.message),
    );

  await reject(build({ status: 'published', price: 0 }), /greater than R0/);
  await reject(build({ promotionalPrice: 0 }), /greater than R0/);
  await reject(build({ promotionalPrice: 600 }), /lower than the retail price/);
  await reject(build({ promotionalPrice: 650 }), /lower than the retail price/);
  await reject(build({ depositPercentage: 101 }), /between 0 and 100/);
  await reject(build({ depositPercentage: -5 }), /between 0 and 100/);
  await reject(build({ status: 'live' as never }), /draft or published/);
  await reject(build({ orderMode: 'bogus' as never }), /order mode is invalid/);
  await reject(build({ availability: 'hidden' as never }), /availability value is invalid/);
  await reject(
    build({ images: Array.from({ length: 13 }, (_, i) => `/api/uploads/product-image/p${i}.jpg`) }),
    /at most 12 photographs/,
  );
  await reject(build({ images: ['javascript:alert(1)'] }), /photographs must use/);
  await reject(
    { ...build(), id: 'bad id with spaces' },
    /identifier/,
  );

  // A draft may exist with zero price, and custom-quote products need no price.
  const draft = build({ id: 'prod_zero_draft', status: 'draft', price: 0 });
  const savedDraft = await catalogue.saveProduct(draft, baseCost(draft.id), actor);
  assert.equal(savedDraft.product.price, 0);
  assert.equal(savedDraft.product.status, 'draft');

  const quote = build({ id: 'prod_quote_only', status: 'published', orderMode: 'custom_quote', price: 0 });
  const savedQuote = await catalogue.saveProduct(quote, baseCost(quote.id), actor);
  assert.equal(savedQuote.product.status, 'published');

  // Promotional pricing is not allowed on quote items.
  await assert.rejects(
    () =>
      catalogue.saveProduct(
        { ...quote, id: 'prod_quote_promo', promotionalPrice: 100 },
        baseCost('prod_quote_promo'),
        actor,
      ),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
});

test('saving a product sanitises fields, preserves createdAtIso and keeps supplier costs private', async () => {
  const { catalogue, build, baseCost } = await fixture();
  const actor = 'owner@xlmedia.co.za';
  const product = build({
    name: '  Monogram Towel  ',
    sku: '',
    slug: '',
    images: [
      '/api/uploads/product-image/one.jpg',
      '/api/uploads/product-image/one.jpg',
      '/api/uploads/product-image/two.webp',
    ],
    colours: [
      { name: 'XL Navy', hex: '#17233c', fabricTone: 'dark' },
      { name: 'Bad colour', hex: 'red', fabricTone: 'shiny' as never },
      { name: '', hex: '#FFFFFF' },
    ],
    sizes: [' Standard ', 'Standard', '', 'Large'],
    personalisationEnabled: true,
    personalisationFields: [
      {
        key: 'Name Field!',
        label: ' Name ',
        type: 'text',
        required: true,
        maxLength: 500,
        placeholder: 'Your name',
      },
      { key: 'name_field', label: 'Duplicate key', type: 'text', required: false },
      {
        key: 'thread',
        label: 'Thread colour',
        type: 'thread_colour',
        required: true,
        threadOptions: [
          { name: 'Warm Gold', hex: '#A9894C' },
          { name: 'Bad', hex: 'nope' },
          { name: '', hex: '#000000' },
        ],
      },
    ],
    processingTime: ' 3–5 days ',
    deliveryTimeEstimate: '',
    collectionEligible: false,
    status: 'draft',
  });

  const first = await catalogue.saveProduct(product, baseCost(product.id), actor);
  assert.equal(first.product.name, 'Monogram Towel');
  assert.equal(first.product.sku, product.id.toUpperCase());
  assert.equal(first.product.slug, 'monogram-towel');
  assert.deepEqual(first.product.images, [
    '/api/uploads/product-image/one.jpg',
    '/api/uploads/product-image/two.webp',
  ]);
  assert.equal(first.product.colours.length, 2);
  assert.equal(first.product.colours[1].hex, '#17233C');
  assert.equal(first.product.colours[1].fabricTone, undefined);
  assert.deepEqual(first.product.sizes, ['Standard', 'Large']);
  assert.equal(first.product.personalisationFields.length, 3);
  assert.equal(first.product.personalisationFields[0].maxLength, 300);
  assert.equal(first.product.personalisationFields[1].key, 'name_field_2');
  assert.deepEqual(first.product.personalisationFields[2].threadOptions, [
    { name: 'Warm Gold', hex: '#A9894C' },
    { name: 'Bad', hex: '#A9894C' },
  ]);
  assert.equal(first.product.processingTime, '3–5 days');
  assert.equal(first.product.deliveryTimeEstimate, undefined);
  assert.equal(first.product.collectionEligible, false);
  assert.equal(first.cost?.unitCost, 210);
  assert.equal(first.cost?.notes, 'Private supplier note');
  assert.ok(first.product.createdAtIso);

  // Saving again preserves the original createdAtIso.
  const second = await catalogue.saveProduct(
    { ...first.product, name: 'Monogram Towel Updated' },
    undefined,
    actor,
  );
  assert.equal(second.product.createdAtIso, first.product.createdAtIso);

  // Public bootstrap never contains supplier cost fields; admin state does.
  const bootstrap = JSON.stringify(await catalogue.bootstrap());
  assert.equal(bootstrap.includes('Private supplier note'), false);
  assert.equal(bootstrap.includes('unitCost'), false);
  const admin = await catalogue.adminState();
  assert.equal(admin.productCosts[product.id]?.unitCost, 210);
});

test('published promotional pricing is persisted and used by checkout, with admin override control', async () => {
  const { catalogue, orders, seed, build, baseCost, validPersonalisation } = await fixture();
  const actor = 'owner@xlmedia.co.za';
  const product = build({
    status: 'published',
    price: 600,
    promotionalPrice: 480,
    depositPercentage: 50,
    availability: 'preorder',
  });
  const saved = await catalogue.saveProduct(product, baseCost(product.id), actor);
  assert.equal(saved.product.promotionalPrice, 480);
  assert.ok(saved.product.depositPercentage === 50);

  const created = await orders.createOrder({
    customerName: 'Promo Buyer',
    customerEmail: 'promo@example.co.za',
    customerPhone: '082 555 1234',
    fulfillmentMethod: 'collection',
    items: [
      {
        productId: product.id,
        quantity: 1,
        selectedColour: saved.product.colours[0]?.name,
        selectedSize: saved.product.sizes[0],
        personalisation: validPersonalisation(saved.product),
      },
    ],
  });
  assert.equal(created.order.items[0].unitPrice, 480);
  assert.equal(created.order.subtotal, 480);
  assert.equal(created.order.depositRequired, 240);
  assert.ok(created.order.orderNumber);

  // The seed product's order snapshot keeps its original unit price after an admin price edit.
  const createSeedOrder = await orders.createOrder({
    customerName: 'History Buyer',
    customerEmail: 'history@example.co.za',
    customerPhone: '082 555 4321',
    fulfillmentMethod: 'delivery',
    deliveryAddress: '1 Test Road',
    deliveryCity: 'Johannesburg',
    items: [
      {
        productId: seed.id,
        quantity: 1,
        selectedColour: seed.colours[0]?.name,
        selectedSize: seed.sizes[0],
        personalisation: validPersonalisation(seed),
      },
    ],
  });
  const originalUnitPrice = createSeedOrder.order.items[0].unitPrice;
  const historyProduct = (await catalogue.adminState()).products.find((p) => p.id === seed.id)!;
  await catalogue.saveProduct(
    { ...historyProduct, status: 'published', price: historyProduct.price + 200 },
    baseCost(seed.id),
    actor,
  );
  const reloaded = await orders.getOrder(createSeedOrder.order.id);
  assert.equal(reloaded?.items[0].unitPrice, originalUnitPrice);
});

test('archive hides the product, restore brings it back, and unreferenced products can be deleted', async () => {
  const { catalogue, store, build, baseCost } = await fixture();
  const actor = 'owner@xlmedia.co.za';
  const product = build({ status: 'published', availability: 'available' });
  await catalogue.saveProduct(product, baseCost(product.id), actor);

  const archived = await catalogue.saveProduct(
    { ...product, availability: 'archived' },
    baseCost(product.id),
    actor,
  );
  assert.equal(archived.product.availability, 'archived');
  assert.equal((await catalogue.bootstrap()).products.some((p) => p.id === product.id), false);

  await catalogue.saveProduct(
    { ...archived.product, availability: 'available' },
    undefined,
    actor,
  );
  assert.equal((await catalogue.bootstrap()).products.some((p) => p.id === product.id), true);

  // Delete an unreferenced product: both product and cost are gone.
  await catalogue.deleteProduct(product.id, actor);
  assert.equal(await store.get(`products/${product.id}`), null);
  assert.equal(await store.get(`productCosts/${product.id}`), null);
});

test('deleteProduct blocks deletion when historical orders reference the product', async () => {
  const { catalogue, orders, build, baseCost, store, validPersonalisation } = await fixture();
  const actor = 'owner@xlmedia.co.za';
  const product = build({ status: 'published', availability: 'available', price: 600 });
  await catalogue.saveProduct(product, baseCost(product.id), actor);

  const created = await orders.createOrder({
    customerName: 'History Buyer',
    customerEmail: 'history@example.co.za',
    customerPhone: '082 555 4321',
    fulfillmentMethod: 'collection',
    items: [
      {
        productId: product.id,
        quantity: 1,
        selectedColour: product.colours[0]?.name,
        selectedSize: product.sizes[0],
        personalisation: validPersonalisation(product),
      },
    ],
  });

  await assert.rejects(
    () => catalogue.deleteProduct(product.id, actor),
    (error: unknown) =>
      error instanceof StoreError && error.status === 409 && /Archive it instead/.test(error.message),
  );
  // The product and the historical order both still exist untouched.
  assert.ok(await store.get(`products/${product.id}`));
  const order = await orders.getOrder(created.order.id);
  assert.equal(order?.orderNumber, created.order.orderNumber);
  assert.equal(order?.items[0].productId, product.id);
  assert.equal(order?.total, created.order.total);
});

test('store settings validate logo and favicon URLs', async () => {
  const { catalogue } = await fixture();
  const actor = 'owner@xlmedia.co.za';

  const saved = await catalogue.saveSettings(
    {
      publicConfig: {
        logoUrl: '/api/uploads/product-image/logo.png',
        logoLightUrl: 'https://cdn.example.com/logo-light.webp',
        faviconUrl: '/favicon.png',
      },
    },
    actor,
  );
  assert.equal(saved.publicConfig.logoUrl, '/api/uploads/product-image/logo.png');
  assert.equal(saved.publicConfig.logoLightUrl, 'https://cdn.example.com/logo-light.webp');
  assert.equal(saved.publicConfig.faviconUrl, '/favicon.png');
  assert.equal((await catalogue.bootstrap()).publicConfig.logoUrl, '/api/uploads/product-image/logo.png');

  for (const bad of ['javascript:alert(1)', 'data:image/svg+xml;base64,abc', `/${'a'.repeat(1001)}`]) {
    await assert.rejects(
      () => catalogue.saveSettings({ publicConfig: { logoUrl: bad } }, actor),
      (error: unknown) => error instanceof StoreError && error.status === 400,
    );
  }

  // Empty strings clear the logo rather than failing.
  const cleared = await catalogue.saveSettings({ publicConfig: { logoUrl: '   ' } }, actor);
  assert.equal(cleared.publicConfig.logoUrl, '');
  assert.equal(cleared.publicConfig.logoLightUrl, 'https://cdn.example.com/logo-light.webp');
});

test('changing bank identity resets verification while routine contact edits keep checkout ready', async () => {
  const { catalogue, orders, build, baseCost, validPersonalisation } = await fixture();
  const actor = 'owner@xlmedia.co.za';
  const product = build({ status: 'published', availability: 'available', price: 500 });
  await catalogue.saveProduct(product, baseCost(product.id), actor);
  const created = await orders.createOrder({
    customerName: 'Snapshot Buyer',
    customerEmail: 'snapshot@example.co.za',
    customerPhone: '082 555 4321',
    fulfillmentMethod: 'collection',
    items: [
      {
        productId: product.id,
        quantity: 1,
        selectedColour: product.colours[0]?.name,
        selectedSize: product.sizes[0],
        personalisation: validPersonalisation(product),
      },
    ],
  });
  assert.ok(created.order.bankingSnapshot);

  // Routine contact/support changes must not disable checkout or reset banking.
  const contactEdit = await catalogue.saveSettings(
    {
      publicConfig: {
        contactEmail: 'support@xlmedia.co.za',
        supportHours: 'Mon–Fri 09:00–17:00',
        popiaInformationOfficerName: 'Test Proprietor',
      },
    },
    actor,
  );
  assert.equal(contactEdit.bankingChanged, false);
  assert.equal(contactEdit.bankingVerificationReset, false);
  assert.equal(contactEdit.bankingConfig.isConfigured, true);
  assert.equal(getCheckoutReadiness(contactEdit.publicConfig, contactEdit.bankingConfig).ready, true);

  // Even if isConfigured:true is submitted with new bank identity details,
  // verification is forcibly reset until a separate explicit save.
  const changed = await catalogue.saveSettings(
    { bankingConfig: { accountNumber: '9876543210', isConfigured: true } },
    actor,
  );
  assert.equal(changed.bankingChanged, true);
  assert.equal(changed.bankingVerificationReset, true);
  assert.equal(changed.bankingConfig.isConfigured, false);
  assert.equal(changed.bankingConfig.accountNumber, '9876543210');
  assert.equal(changed.bankingConfig.lastChangedBy, actor);
  assert.ok(changed.bankingConfig.lastChangedAtIso);
  assert.equal(changed.bankingConfig.lastVerifiedAtIso, undefined);
  assert.equal(changed.bankingConfig.lastVerifiedBy, undefined);
  assert.equal(changed.outstandingBalanceOrderCount, 1);
  assert.match(changed.bankingChangeWarning ?? '', /1 existing order/);
  assert.equal(getCheckoutReadiness(changed.publicConfig, changed.bankingConfig).ready, false);

  // The existing order keeps the bank details originally shown to the customer.
  const historical = await orders.getOrder(created.order.id);
  assert.equal(historical?.bankingSnapshot?.accountNumber, '1234567890');

  // Explicit owner verification in a separate save restores readiness.
  const verified = await catalogue.saveSettings({ bankingConfig: { isConfigured: true } }, actor);
  assert.equal(verified.bankingChanged, false);
  assert.equal(verified.bankingVerificationReset, false);
  assert.equal(verified.bankingConfig.isConfigured, true);
  assert.equal(verified.bankingConfig.lastVerifiedBy, actor);
  assert.ok(verified.bankingConfig.lastVerifiedAtIso);
  assert.equal(getCheckoutReadiness(verified.publicConfig, verified.bankingConfig).ready, true);
});

test('legal migration upgrades only untouched placeholders, adds PAIA and preserves owner edits', async () => {
  const { catalogue, store } = await fixture();
  await store.set('legalPages/terms', {
    id: 'terms',
    title: 'Old Terms',
    subtitle: 'Legacy',
    content: 'Old placeholder terms',
    lastReviewed: 'Update before launch',
  });
  await store.set('legalPages/privacy', {
    id: 'privacy',
    title: 'Our Privacy Policy',
    subtitle: 'Owner edited',
    content: 'Owner custom privacy content that must not be overwritten.',
    lastReviewed: 'Owner reviewed 2026-12-01',
  });
  await store.delete('legalPages/paia');

  const migrated = await catalogue.ensureLegalPagesCurrent();
  const terms = migrated.find((page) => page.id === 'terms');
  const privacy = migrated.find((page) => page.id === 'privacy');
  const paia = migrated.find((page) => page.id === 'paia');
  assert.ok(terms && privacy && paia);
  assert.match(terms.lastReviewed, /Template v2/);
  assert.notEqual(terms.content, 'Old placeholder terms');
  assert.ok(terms.version && terms.contentHash && terms.updatedAtIso);
  assert.equal(privacy.content, 'Owner custom privacy content that must not be overwritten.');
  assert.equal(privacy.title, 'Our Privacy Policy');
  assert.equal(privacy.lastReviewed, 'Owner reviewed 2026-12-01');
  assert.ok(privacy.version && privacy.contentHash);
  assert.ok(paia.content.length > 0 && paia.version);

  // A second migration is idempotent: versions stay stable and owner edits survive.
  const again = await catalogue.ensureLegalPagesCurrent();
  assert.equal(again.find((page) => page.id === 'terms')?.version, terms.version);
  assert.equal(again.find((page) => page.id === 'privacy')?.content, privacy.content);

  const allText = (await catalogue.adminState()).legalPages
    .map((page) => `${page.title}\n${page.content}`)
    .join('\n');
  for (const pattern of [
    /section 43/i,
    /section 44/i,
    /sections 55[–-]56/i,
    /POPIA/i,
    /section 69/i,
    /PAIA/i,
    /five \(5\) years/i,
    /section 72/i,
    /identif(?:y|ies) XL Media as the sender/i,
    /unsubscribe link/i,
  ]) {
    assert.match(allText, pattern);
  }
});

test('newsletter subscription records consent, unsubscribe withdraws it and suppression blocks re-add', async () => {
  const { catalogue, store } = await fixture();
  const email = 'newsletter-reader@example.co.za';
  await catalogue.subscribeNewsletter(email, 'homepage_newsletter_form');

  const subscriber = (await catalogue.adminState()).newsletterSubscribers.find(
    (entry) => entry.email === email,
  );
  assert.ok(subscriber);
  assert.equal(subscriber.consent, true);
  assert.equal(subscriber.consentStatus, 'subscribed');
  assert.equal(subscriber.consentSource, 'homepage_newsletter_form');
  assert.ok(subscriber.consentAtIso);
  assert.ok(subscriber.unsubscribeToken);
  const stored = await store.get(`newsletterSubscribers/${subscriber.id}`);
  assert.equal(stored?.consentStatus, 'subscribed');
  assert.ok(stored?.consentAtIso);
  assert.ok(stored?.unsubscribeToken);

  // Repeating the subscription does not create duplicates or lose metadata.
  await catalogue.subscribeNewsletter(email);
  assert.equal(
    (await catalogue.adminState()).newsletterSubscribers.filter((entry) => entry.email === email).length,
    1,
  );

  // Unsubscribe by token withdraws consent and writes a suppression record.
  await catalogue.unsubscribeNewsletter({ token: String(subscriber.unsubscribeToken) });
  const afterUnsubscribe = await store.get(`newsletterSubscribers/${subscriber.id}`);
  assert.equal(afterUnsubscribe?.consent, false);
  assert.equal(afterUnsubscribe?.consentStatus, 'unsubscribed');
  assert.ok(afterUnsubscribe?.unsubscribedAtIso);
  assert.ok(afterUnsubscribe?.consentWithdrawnAtIso);
  const suppression = await store.get(`newsletterSuppressions/${subscriber.id}`);
  assert.ok(suppression);
  assert.equal(suppression?.source, 'unsubscribe_token');
  assert.equal(suppression?.email, email);

  await assert.rejects(
    () => catalogue.subscribeNewsletter(email),
    (error: unknown) => error instanceof StoreError && error.status === 409,
  );

  // Unsubscribe by email path also works for another subscriber.
  const secondEmail = 'newsletter-second@example.co.za';
  await catalogue.subscribeNewsletter(secondEmail, 'footer_newsletter_form');
  await catalogue.unsubscribeNewsletter({ email: secondEmail });
  const second = (await catalogue.adminState()).newsletterSubscribers.find(
    (entry) => entry.email === secondEmail,
  );
  assert.ok(second);
  assert.equal(second.consent, false);
  const secondSuppression = await store.get(`newsletterSuppressions/${second.id}`);
  assert.equal(secondSuppression?.source, 'unsubscribe_email');
  await assert.rejects(
    () => catalogue.subscribeNewsletter(secondEmail),
    (error: unknown) => error instanceof StoreError && error.status === 409,
  );

  // Unknown emails/tokens do not reveal whether a subscriber exists.
  assert.deepEqual(await catalogue.unsubscribeNewsletter({ email: 'unknown@example.co.za' }), {
    ok: true,
  });
  assert.deepEqual(await catalogue.unsubscribeNewsletter({ token: 'unknown-token' }), {
    ok: true,
  });
});

test('public storefront config uses an explicit allowlist and strips private compliance fields', async () => {
  const { catalogue } = await fixture();
  const actor = 'owner@xlmedia.co.za';
  const privateReference = 'IO-REG-SECRET-2026-0042';
  const privateEscalation = 'Private escalation: call proprietor on 082 555 0001 within 1 hour.';
  await catalogue.saveSettings(
    {
      publicConfig: {
        sellerType: 'sole_proprietor',
        tradingName: 'XL Media',
        popiaInformationOfficerRegistrationStatus: 'Not yet registered — confirmation pending',
        popiaInformationOfficerRegistrationReference: privateReference,
        popiaInformationOfficerRegisteredDate: '2026-12-01',
        privacyContact: 'privacy@xlmedia.co.za',
        privacyRequestMethod: 'Email privacy@xlmedia.co.za with proof of identity.',
        privacyDataCategories: 'Identity, contact, delivery, order and payment records.',
        privacyProcessingPurposes: 'Order fulfilment, payment verification, support and legal records.',
        privacyOperators: 'Hosting, database, email, courier and accounting providers.',
        privacyRetention: 'Order records for the statutory tax period; marketing until unsubscribe.',
        privacySecurityContact: 'security@xlmedia.co.za',
        securityIncidentEscalation: privateEscalation,
        deliveryChargesInfo: 'Standard courier R80; free delivery over R1500; collection free.',
        orderProcessingInfo: 'Processed Monday–Friday; dispatched 2–5 working days after verification.',
      },
    },
    actor,
  );

  const bootstrap = await catalogue.bootstrap();
  const publicConfig = bootstrap.publicConfig as unknown as Record<string, unknown>;
  const bootstrapText = JSON.stringify(bootstrap);
  for (const key of [
    'popiaInformationOfficerRegistrationReference',
    'popiaInformationOfficerRegisteredDate',
    'securityIncidentEscalation',
  ]) {
    assert.equal(key in publicConfig, false, `public config leaked ${key}`);
    assert.equal(bootstrapText.includes(key), false, `public payload leaked key ${key}`);
  }
  assert.equal(bootstrapText.includes(privateReference), false);
  assert.equal(bootstrapText.includes(privateEscalation), false);
  assert.equal(publicConfig.sellerType, 'sole_proprietor');
  assert.equal(publicConfig.tradingName, 'XL Media');
  assert.equal(publicConfig.privacyContact, 'privacy@xlmedia.co.za');
  assert.equal(
    publicConfig.orderProcessingInfo,
    'Processed Monday–Friday; dispatched 2–5 working days after verification.',
  );

  // The admin-only state still exposes the private fields for editing.
  const admin = await catalogue.adminState();
  assert.equal(admin.publicConfig.popiaInformationOfficerRegistrationReference, privateReference);
  assert.equal(admin.publicConfig.popiaInformationOfficerRegisteredDate, '2026-12-01');
  assert.equal(admin.publicConfig.securityIncidentEscalation, privateEscalation);

  // Invalid seller types are rejected server-side.
  await assert.rejects(
    () =>
      catalogue.saveSettings(
        { publicConfig: { sellerType: 'trust' as never } },
        actor,
      ),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
});

test('legal migration adds missing EFT/payment and complaints pages without overwriting owner edits', async () => {
  const { catalogue, store } = await fixture();
  await store.set('legalPages/eft-payment', {
    id: 'eft-payment',
    title: 'Owner EFT Terms',
    subtitle: 'Custom owner wording',
    content: 'Owner-authored payment terms that must never be overwritten by migration.',
    lastReviewed: 'Owner reviewed 2026-12-10',
  });
  await store.delete('legalPages/complaints');
  await store.delete('legalPages/paia');

  const migrated = await catalogue.ensureLegalPagesCurrent();
  const eft = migrated.find((page) => page.id === 'eft-payment');
  const complaints = migrated.find((page) => page.id === 'complaints');
  const paia = migrated.find((page) => page.id === 'paia');
  assert.ok(eft && complaints && paia);
  assert.equal(eft.title, 'Owner EFT Terms');
  assert.equal(eft.content, 'Owner-authored payment terms that must never be overwritten by migration.');
  assert.equal(eft.lastReviewed, 'Owner reviewed 2026-12-10');
  assert.ok(eft.version && eft.contentHash);
  assert.match(complaints.content, /editable draft complaints procedure/i);
  assert.match(complaints.content, /National Consumer Commission/i);
  assert.match(paia.content, /PAIA/i);
  assert.ok(complaints.version && complaints.contentHash && complaints.updatedAtIso);
  assert.ok(paia.version && paia.contentHash && paia.updatedAtIso);

  // Idempotent on a second run; owner edit survives.
  const again = await catalogue.ensureLegalPagesCurrent();
  assert.equal(
    again.find((page) => page.id === 'eft-payment')?.content,
    'Owner-authored payment terms that must never be overwritten by migration.',
  );
  assert.equal(again.find((page) => page.id === 'complaints')?.version, complaints.version);
});
