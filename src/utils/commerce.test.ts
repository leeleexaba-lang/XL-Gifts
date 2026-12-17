import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPaymentRecord,
  calculateCartTotals,
  calculateLineDeposit,
  computeInventoryAdjustment,
  computeOrderMetrics,
  formatPersonalisationFieldLabel,
  formatZar,
  getEffectivePrice,
  getProductPricingSummary,
  isProductPublished,
  isProductVisibleOnStorefront,
  isSafeUrl,
  isValidEmail,
  isValidPhone,
  maskEmail,
  productsToInventoryCsv,
  renderTemplateText,
  validatePersonalisation,
} from './commerce';
import { DEFAULT_PRODUCTS, DEFAULT_PUBLIC_CONFIG } from '../data/seedData';
import { CartItem, OrderRecord } from '../types/domain';

test('formatZar formats South African Rand amounts cleanly', () => {
  assert.equal(formatZar(600), 'R600');
  assert.match(formatZar(1250.5), /^R1[\s,]250[.,]50$/);
});

test('calculateLineDeposit computes 50% deposit for personalised pre-order (R600 -> R300)', () => {
  const res = calculateLineDeposit(600, 1, 'personalised_preorder', undefined, 50);
  assert.equal(res.lineTotal, 600);
  assert.equal(res.lineDeposit, 300);
  assert.equal(res.depositPercentageApplied, 50);
});

test('calculateLineDeposit supports product-specific deposit override and standard 100%', () => {
  const override = calculateLineDeposit(1000, 2, 'personalised_preorder', 40, 50);
  assert.equal(override.lineTotal, 2000);
  assert.equal(override.lineDeposit, 800);

  const std = calculateLineDeposit(220, 2, 'standard', undefined, 50);
  assert.equal(std.lineTotal, 440);
  assert.equal(std.lineDeposit, 440);
});

test('calculateCartTotals handles delivery fee, free delivery threshold, and collection zero fee', () => {
  const item: CartItem = {
    cartItemId: 'c1',
    productId: 'prod-baby-blanket',
    sku: 'XL-BBY-001',
    name: 'Heirloom Cable-Knit Baby Blanket',
    slug: 'heirloom-cable-knit-baby-blanket',
    image: '',
    unitPrice: 600,
    quantity: 1,
    orderMode: 'personalised_preorder',
    depositPercentage: 50,
    personalisation: { baby_name: 'Amara' },
    leadTimeLabel: '7-10 days',
  };

  const delivery = calculateCartTotals([item], 'delivery', DEFAULT_PUBLIC_CONFIG);
  assert.equal(delivery.subtotal, 600);
  assert.equal(delivery.deliveryFee, 95);
  assert.equal(delivery.total, 695);
  assert.equal(delivery.depositRequired, 300);
  assert.equal(delivery.balanceRemaining, 395);

  const collection = calculateCartTotals([item], 'collection', DEFAULT_PUBLIC_CONFIG);
  assert.equal(collection.deliveryFee, 0);
  assert.equal(collection.total, 600);
  assert.equal(collection.depositRequired, 300);
  assert.equal(collection.balanceRemaining, 300);

  const freeDelivery = calculateCartTotals([{ ...item, quantity: 3 }], 'delivery', DEFAULT_PUBLIC_CONFIG);
  assert.equal(freeDelivery.subtotal, 1800);
  assert.equal(freeDelivery.freeDeliveryQualified, true);
  assert.equal(freeDelivery.deliveryFee, 0);
  assert.equal(freeDelivery.depositRequired, 900);
  assert.equal(freeDelivery.balanceRemaining, 900);
});

test('validatePersonalisation rejects missing required fields and excessive lengths', () => {
  const towel = DEFAULT_PRODUCTS[0];
  const emptyErrors = validatePersonalisation(towel, {}, undefined, undefined);
  assert.ok(emptyErrors._colour);
  assert.ok(emptyErrors._size);
  assert.ok(emptyErrors.first_name);
  assert.ok(emptyErrors.second_name);
  assert.ok(emptyErrors.thread_colour);

  const okErrors = validatePersonalisation(
    towel,
    {
      first_name: 'Thabo',
      second_name: 'Lerato',
      thread_colour: 'Warm Gold',
      placement: 'Centre above header band',
    },
    towel.colours[0].name,
    towel.sizes[0],
  );
  assert.deepEqual(okErrors, {});

  const tooLong = validatePersonalisation(
    towel,
    {
      first_name: 'WayTooLongNameForEmbroideryHere',
      second_name: 'Lerato',
      thread_colour: 'Warm Gold',
      placement: 'Centre above header band',
    },
    towel.colours[0].name,
    towel.sizes[0],
  );
  assert.ok(tooLong.first_name);
});

test('applyPaymentRecord confirms deposit, rejects overpayment, completes balance, and handles refunds', () => {
  const baseOrder = {
    total: 695,
    depositRequired: 300,
    amountPaid: 0,
    refundedAmount: 0,
    status: 'Awaiting Deposit Verification' as const,
  };

  const dep = applyPaymentRecord(baseOrder, 'deposit', 300);
  assert.equal(dep.amountPaid, 300);
  assert.equal(dep.balanceRemaining, 395);
  assert.equal(dep.suggestedStatus, 'Deposit Confirmed');

  assert.throws(() => applyPaymentRecord({ ...baseOrder, amountPaid: 300 }, 'balance', 500));

  const bal = applyPaymentRecord(
    { ...baseOrder, amountPaid: 300, status: 'Balance Verification' },
    'balance',
    395,
  );
  assert.equal(bal.amountPaid, 695);
  assert.equal(bal.balanceRemaining, 0);
  assert.equal(bal.suggestedStatus, 'Paid in Full');

  const ref = applyPaymentRecord({ ...baseOrder, amountPaid: 300, status: 'Refund Pending' }, 'refund', 300);
  assert.equal(ref.refundedAmount, 300);
  assert.equal(ref.suggestedStatus, 'Refunded');
});

test('computeInventoryAdjustment transitions stock to low_stock and out_of_stock automatically', () => {
  const prod = {
    stockQuantity: 4,
    lowStockThreshold: 3,
    trackInventory: true,
    availability: 'available' as const,
    orderMode: 'standard' as const,
  };
  const low = computeInventoryAdjustment(prod, -1);
  assert.equal(low.stockQuantity, 3);
  assert.equal(low.availability, 'low_stock');

  const out = computeInventoryAdjustment({ ...prod, stockQuantity: 1 }, -2);
  assert.equal(out.stockQuantity, 0);
  assert.equal(out.availability, 'out_of_stock');
});

test('computeOrderMetrics computes accurate revenue, costs, balances, and gross profit', () => {
  const mockOrders: OrderRecord[] = [
    {
      id: 'o1',
      orderNumber: 'XL-000001',
      lookupHash: 'a'.repeat(64),
      status: 'Deposit Confirmed',
      customerName: 'A',
      customerEmail: 'a@example.com',
      customerPhone: '0820000000',
      fulfillmentMethod: 'delivery',
      items: [],
      subtotal: 600,
      deliveryFee: 95,
      total: 695,
      depositRequired: 300,
      amountPaid: 300,
      balanceRemaining: 395,
      paymentMethod: 'eft',
      paymentVerified: true,
      termsAccepted: true,
      personalisationPolicyAccepted: true,
      supplierCost: 210,
      actualDeliveryCost: 0,
      refundedAmount: 0,
      createdAtIso: '2026-12-07T00:00:00Z',
      updatedAtIso: '2026-12-07T00:00:00Z',
    },
    {
      id: 'o2',
      orderNumber: 'XL-000002',
      lookupHash: 'b'.repeat(64),
      status: 'Awaiting Deposit Verification',
      customerName: 'B',
      customerEmail: 'b@example.com',
      customerPhone: '0820000001',
      fulfillmentMethod: 'collection',
      items: [],
      subtotal: 920,
      deliveryFee: 0,
      total: 920,
      depositRequired: 460,
      amountPaid: 0,
      balanceRemaining: 920,
      paymentMethod: 'eft',
      paymentVerified: false,
      termsAccepted: true,
      personalisationPolicyAccepted: true,
      supplierCost: 0,
      actualDeliveryCost: 0,
      refundedAmount: 0,
      createdAtIso: '2026-12-07T00:00:00Z',
      updatedAtIso: '2026-12-07T00:00:00Z',
    },
  ];

  const m = computeOrderMetrics(mockOrders);
  assert.equal(m.totalOrders, 2);
  assert.equal(m.depositsAwaitingVerification, 1);
  assert.equal(m.confirmedDeposits, 1);
  assert.equal(m.revenueReceived, 300);
  assert.equal(m.outstandingCustomerBalances, 1315);
  assert.equal(m.productCosts, 210);
  assert.equal(m.estimatedGrossProfit, 90);
});

test('validation helpers block unsafe URLs and mask customer emails', () => {
  assert.equal(isSafeUrl('https://xlmedia.example'), true);
  assert.equal(isSafeUrl('/src/assets/test.jpg'), true);
  assert.equal(isSafeUrl('javascript:alert(1)'), false);
  assert.equal(isSafeUrl('data:text/html,hi'), false);
  assert.equal(maskEmail('lerato@example.co.za'), 'l***@example.co.za');
  assert.equal(isValidEmail('lerato@example.co.za'), true);
  assert.equal(isValidEmail('bad-email'), false);
  assert.equal(isValidPhone('+27 82 555 1234'), true);
  assert.equal(isValidPhone('123'), false);
  assert.equal(renderTemplateText('Hi {{name}} — {{ref}}', { name: 'Lerato', ref: 'XL-000001' }), 'Hi Lerato — XL-000001');
  const csv = productsToInventoryCsv(DEFAULT_PRODUCTS.slice(0, 1), {});
  assert.ok(csv.includes('XL-CPL-001'));
});

test('product visibility treats legacy products as published but hides drafts and archived items', () => {
  assert.equal(isProductPublished({}), true);
  assert.equal(isProductPublished({ status: 'published' }), true);
  assert.equal(isProductPublished({ status: 'draft' }), false);

  assert.equal(isProductVisibleOnStorefront({ availability: 'available' }), true);
  assert.equal(isProductVisibleOnStorefront({ status: 'draft', availability: 'available' }), false);
  assert.equal(isProductVisibleOnStorefront({ status: 'published', availability: 'archived' }), false);
  assert.equal(isProductVisibleOnStorefront({ availability: 'out_of_stock' }), true);
});

test('effective price uses a valid promotional price and ignores invalid or quote promos', () => {
  assert.equal(getEffectivePrice({ price: 600, orderMode: 'personalised_preorder' }), 600);
  assert.equal(
    getEffectivePrice({ price: 600, promotionalPrice: 480, orderMode: 'personalised_preorder' }),
    480,
  );
  // Promo must be lower than the retail price and positive.
  assert.equal(getEffectivePrice({ price: 600, promotionalPrice: 700, orderMode: 'standard' }), 600);
  assert.equal(getEffectivePrice({ price: 600, promotionalPrice: 0, orderMode: 'standard' }), 600);
  assert.equal(getEffectivePrice({ price: 600, promotionalPrice: 480, orderMode: 'custom_quote' }), 600);
});

test('product pricing summary calculates promotion, deposit and balance on the effective price', () => {
  const summary = getProductPricingSummary(
    { price: 600, promotionalPrice: 480, orderMode: 'personalised_preorder', depositPercentage: 50 },
    50,
  );
  assert.equal(summary.listPrice, 600);
  assert.equal(summary.effectivePrice, 480);
  assert.equal(summary.hasPromotion, true);
  assert.equal(summary.discountAmount, 120);
  assert.equal(summary.depositPercentage, 50);
  assert.equal(summary.depositAmount, 240);
  assert.equal(summary.balanceAmount, 240);

  const standard = getProductPricingSummary({ price: 320, orderMode: 'standard' }, 50);
  assert.equal(standard.hasPromotion, false);
  assert.equal(standard.depositPercentage, 100);
  assert.equal(standard.depositAmount, 320);
  assert.equal(standard.balanceAmount, 0);
});

test('formatPersonalisationFieldLabel resolves product labels and falls back gracefully', () => {
  const products = [
    {
      id: 'prod_1',
      personalisationFields: [
        { key: 'field_abc', label: 'Placement', type: 'select' as const, required: true },
      ],
    },
  ];
  assert.equal(
    formatPersonalisationFieldLabel(products, 'prod_1', 'field_abc'),
    'Placement',
  );
  assert.equal(
    formatPersonalisationFieldLabel(products, 'prod_1', 'custom_name'),
    'Custom Name',
  );
  assert.equal(formatPersonalisationFieldLabel(products, 'prod_missing', 'field_abc'), 'Field Abc');
  assert.equal(formatPersonalisationFieldLabel(undefined, 'prod_1', 'field_abc'), 'Field Abc');
});
