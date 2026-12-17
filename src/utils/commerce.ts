import {
  CartItem,
  FulfillmentMethod,
  OrderItemSummary,
  OrderMetrics,
  OrderRecord,
  OrderStatus,
  Product,
  ProductCost,
  ProductOrderMode,
  PublicStoreConfig,
} from '../types/domain';

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatZar(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-ZA', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `R${formatted.replace(/\u00a0/g, ' ')}`;
}

export function resolveDepositPercentage(
  orderMode: ProductOrderMode,
  productDepositPct: number | undefined,
  globalDepositPct: number,
): number {
  if (orderMode === 'custom_quote') return 0;
  if (orderMode === 'standard') {
    if (typeof productDepositPct === 'number' && Number.isFinite(productDepositPct)) {
      return Math.min(100, Math.max(0, productDepositPct));
    }
    return 100;
  }
  const pct =
    typeof productDepositPct === 'number' && Number.isFinite(productDepositPct)
      ? productDepositPct
      : globalDepositPct;
  return Math.min(100, Math.max(0, pct));
}

export function calculateLineDeposit(
  unitPrice: number,
  quantity: number,
  orderMode: ProductOrderMode,
  productDepositPct: number | undefined,
  globalDepositPct: number,
): { lineTotal: number; lineDeposit: number; depositPercentageApplied: number } {
  const safeQty = Math.max(1, Math.floor(quantity));
  const safePrice = Math.max(0, roundCurrency(unitPrice));
  const lineTotal = roundCurrency(safePrice * safeQty);
  const pct = resolveDepositPercentage(orderMode, productDepositPct, globalDepositPct);
  const lineDeposit = roundCurrency(lineTotal * (pct / 100));
  return { lineTotal, lineDeposit, depositPercentageApplied: pct };
}

export function isProductPublished(product: Pick<Product, 'status'>): boolean {
  return product.status !== 'draft';
}

export function isProductVisibleOnStorefront(
  product: Pick<Product, 'status' | 'availability'>,
): boolean {
  return isProductPublished(product) && product.availability !== 'archived';
}

/**
 * Resolve the customer-facing label for a stored personalisation entry.
 * Orders store the field key; current product definitions supply the label,
 * with a readable title-cased fallback if the product or field is gone.
 */
export function formatPersonalisationFieldLabel(
  products: ReadonlyArray<Pick<Product, 'id' | 'personalisationFields'>> | undefined,
  productId: string,
  key: string,
): string {
  const product = products?.find((entry) => entry.id === productId);
  const field = product?.personalisationFields?.find((entry) => entry.key === key);
  if (field && field.label.trim()) return field.label.trim();
  return key.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function getEffectivePrice(
  product: Pick<Product, 'price' | 'promotionalPrice' | 'orderMode'>,
): number {
  const base = Number.isFinite(product.price) ? Math.max(0, roundCurrency(product.price)) : 0;
  if (product.orderMode === 'custom_quote') return base;
  const promo = product.promotionalPrice;
  if (typeof promo === 'number' && Number.isFinite(promo)) {
    const rounded = roundCurrency(promo);
    if (rounded > 0 && rounded < base) return rounded;
  }
  return base;
}

export interface ProductPricingSummary {
  listPrice: number;
  effectivePrice: number;
  hasPromotion: boolean;
  discountAmount: number;
  depositPercentage: number;
  depositAmount: number;
  balanceAmount: number;
}

export function getProductPricingSummary(
  product: Pick<Product, 'price' | 'promotionalPrice' | 'orderMode' | 'depositPercentage'>,
  defaultDepositPercentage: number,
): ProductPricingSummary {
  const listPrice = roundCurrency(
    Number.isFinite(product.price) ? Math.max(0, product.price) : 0,
  );
  const effectivePrice = getEffectivePrice(product);
  const hasPromotion = effectivePrice < listPrice;
  const depositPercentage = resolveDepositPercentage(
    product.orderMode,
    product.depositPercentage,
    defaultDepositPercentage,
  );
  const depositAmount = roundCurrency(effectivePrice * (depositPercentage / 100));
  const balanceAmount = roundCurrency(Math.max(0, effectivePrice - depositAmount));
  return {
    listPrice,
    effectivePrice,
    hasPromotion,
    discountAmount: roundCurrency(Math.max(0, listPrice - effectivePrice)),
    depositPercentage,
    depositAmount,
    balanceAmount,
  };
}

export interface CartTotals {
  items: OrderItemSummary[];
  subtotal: number;
  deliveryFee: number;
  freeDeliveryQualified: boolean;
  amountToFreeDelivery: number;
  total: number;
  depositRequired: number;
  balanceRemaining: number;
  totalItemCount: number;
  hasPreorderItem: boolean;
}

export function calculateCartTotals(
  cartItems: CartItem[],
  fulfillmentMethod: FulfillmentMethod,
  config: Pick<
    PublicStoreConfig,
    'standardDeliveryFee' | 'freeDeliveryThreshold' | 'defaultDepositPercentage' | 'collectionEnabled'
  >,
): CartTotals {
  let subtotal = 0;
  let itemDepositTotal = 0;
  let totalItemCount = 0;
  let hasPreorderItem = false;

  const items: OrderItemSummary[] = cartItems.map((item) => {
    const qty = Math.max(1, Math.min(999, Math.floor(item.quantity)));
    const { lineTotal, lineDeposit, depositPercentageApplied } = calculateLineDeposit(
      item.unitPrice,
      qty,
      item.orderMode,
      item.depositPercentage,
      config.defaultDepositPercentage,
    );
    subtotal = roundCurrency(subtotal + lineTotal);
    itemDepositTotal = roundCurrency(itemDepositTotal + lineDeposit);
    totalItemCount += qty;
    if (item.orderMode === 'personalised_preorder') {
      hasPreorderItem = true;
    }
    return {
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      image: item.image,
      unitPrice: roundCurrency(item.unitPrice),
      quantity: qty,
      lineTotal,
      lineDeposit,
      depositPercentageApplied,
      orderMode: item.orderMode,
      selectedColour: item.selectedColour,
      selectedSize: item.selectedSize,
      personalisation: { ...item.personalisation },
      leadTimeLabel: item.leadTimeLabel,
    };
  });

  const effectiveMethod: FulfillmentMethod =
    fulfillmentMethod === 'collection' && config.collectionEnabled ? 'collection' : 'delivery';

  const threshold = Math.max(0, config.freeDeliveryThreshold);
  const freeDeliveryQualified =
    effectiveMethod === 'delivery' && threshold > 0 && subtotal >= threshold;

  const deliveryFee =
    subtotal === 0 || effectiveMethod === 'collection' || freeDeliveryQualified
      ? 0
      : Math.max(0, roundCurrency(config.standardDeliveryFee));

  const amountToFreeDelivery =
    effectiveMethod === 'delivery' && threshold > 0 && subtotal < threshold
      ? roundCurrency(threshold - subtotal)
      : 0;

  const total = roundCurrency(subtotal + deliveryFee);

  // Delivery fee is collected with the remaining balance if there is a deposit split,
  // or immediately if the entire cart is 100% due upfront.
  const allFullUpfront = subtotal > 0 && itemDepositTotal >= subtotal;
  const depositRequired = allFullUpfront ? total : Math.min(total, itemDepositTotal);
  const balanceRemaining = roundCurrency(Math.max(0, total - depositRequired));

  return {
    items,
    subtotal,
    deliveryFee,
    freeDeliveryQualified,
    amountToFreeDelivery,
    total,
    depositRequired,
    balanceRemaining,
    totalItemCount,
    hasPreorderItem,
  };
}

export function validatePersonalisation(
  product: Product,
  values: Record<string, string>,
  selectedColour?: string,
  selectedSize?: string,
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (product.colours.length > 0 && (!selectedColour || !selectedColour.trim())) {
    errors._colour = 'Please select a colour option.';
  }
  if (product.sizes.length > 0 && (!selectedSize || !selectedSize.trim())) {
    errors._size = 'Please select a size option.';
  }

  if (product.personalisationEnabled) {
    for (const field of product.personalisationFields) {
      const raw = (values[field.key] ?? '').trim();
      if (field.required && !raw) {
        errors[field.key] = `${field.label} is required before adding to your basket.`;
        continue;
      }
      if (field.maxLength && raw.length > field.maxLength) {
        errors[field.key] = `${field.label} must be ${field.maxLength} characters or fewer.`;
      }
    }
  }

  return errors;
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 180) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/[\s\-().+]/g, '');
  return digits.length >= 9 && digits.length <= 15 && /^\d+$/.test(digits);
}

export function maskEmail(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 1) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local[0]}***@${domain}`;
}

export function isSafeUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isOrderNumberFormat(input: string): boolean {
  return /^XL-\d{6}$/.test(input.trim().toUpperCase());
}

export function renderTemplateText(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_match, key: string) => {
    return key in variables ? variables[key] : '';
  });
}

export function applyPaymentRecord(
  order: Pick<OrderRecord, 'total' | 'depositRequired' | 'amountPaid' | 'refundedAmount' | 'status'>,
  type: 'deposit' | 'balance' | 'partial' | 'refund',
  amount: number,
): {
  amountPaid: number;
  balanceRemaining: number;
  refundedAmount: number;
  paymentVerified: boolean;
  suggestedStatus: OrderStatus;
} {
  const safeAmt = roundCurrency(Math.max(0, amount));
  if (safeAmt <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  if (type === 'refund') {
    const maxRefundable = roundCurrency(Math.max(0, order.amountPaid - (order.refundedAmount || 0)));
    if (safeAmt > maxRefundable) {
      throw new Error(`Refund exceeds net verified amount received (${formatZar(maxRefundable)}).`);
    }
    const refundedAmount = roundCurrency((order.refundedAmount || 0) + safeAmt);
    const fullyRefunded = refundedAmount >= order.amountPaid;
    return {
      amountPaid: order.amountPaid,
      balanceRemaining: roundCurrency(Math.max(0, order.total - order.amountPaid)),
      refundedAmount,
      paymentVerified: order.amountPaid > 0,
      suggestedStatus: fullyRefunded ? 'Refunded' : 'Refund Pending',
    };
  }

  const remaining = roundCurrency(Math.max(0, order.total - order.amountPaid));
  if (safeAmt > remaining + 0.01) {
    throw new Error(`Amount exceeds remaining balance (${formatZar(remaining)}).`);
  }

  const nextPaid = roundCurrency(Math.min(order.total, order.amountPaid + safeAmt));
  const nextBalance = roundCurrency(Math.max(0, order.total - nextPaid));

  let suggestedStatus: OrderStatus = order.status;
  if (nextBalance === 0) {
    suggestedStatus = 'Paid in Full';
  } else if (nextPaid >= order.depositRequired) {
    suggestedStatus =
      order.status === 'Awaiting Deposit' || order.status === 'Awaiting Deposit Verification'
        ? 'Deposit Confirmed'
        : order.status;
  }

  return {
    amountPaid: nextPaid,
    balanceRemaining: nextBalance,
    refundedAmount: order.refundedAmount || 0,
    paymentVerified: nextPaid > 0,
    suggestedStatus,
  };
}

export function computeInventoryAdjustment(
  product: Pick<Product, 'stockQuantity' | 'lowStockThreshold' | 'trackInventory' | 'availability' | 'orderMode'>,
  delta: number,
): { stockQuantity: number; availability: Product['availability'] } {
  const nextQty = Math.max(0, Math.floor(product.stockQuantity + delta));
  if (!product.trackInventory || product.availability === 'archived') {
    return { stockQuantity: nextQty, availability: product.availability };
  }
  if (nextQty === 0) {
    return {
      stockQuantity: 0,
      availability: product.orderMode === 'personalised_preorder' ? 'preorder' : 'out_of_stock',
    };
  }
  if (nextQty <= Math.max(0, product.lowStockThreshold)) {
    return { stockQuantity: nextQty, availability: 'low_stock' };
  }
  return {
    stockQuantity: nextQty,
    availability: product.orderMode === 'personalised_preorder' ? 'preorder' : 'available',
  };
}

export function computeOrderMetrics(orders: OrderRecord[]): OrderMetrics {
  const metrics: OrderMetrics = {
    totalOrders: orders.length,
    newOrders: 0,
    depositsAwaitingVerification: 0,
    confirmedDeposits: 0,
    supplierOrdersPending: 0,
    ordersInTransit: 0,
    balancesOutstandingCount: 0,
    completedOrders: 0,
    revenueReceived: 0,
    outstandingCustomerBalances: 0,
    productCosts: 0,
    deliveryCosts: 0,
    refundedTotal: 0,
    estimatedGrossProfit: 0,
  };

  for (const order of orders) {
    const isCancelledOrRefunded =
      order.status === 'Cancelled' || order.status === 'Refunded';

    if (order.status === 'Awaiting Deposit') metrics.newOrders += 1;
    if (order.status === 'Awaiting Deposit Verification') metrics.depositsAwaitingVerification += 1;
    if (order.paymentVerified && order.amountPaid >= order.depositRequired && !isCancelledOrRefunded) {
      metrics.confirmedDeposits += 1;
    }
    if (order.status === 'Supplier Order Pending' || order.status === 'Deposit Confirmed') {
      metrics.supplierOrdersPending += 1;
    }
    if (order.status === 'In Transit' || order.status === 'Dispatched') {
      metrics.ordersInTransit += 1;
    }
    if (
      !isCancelledOrRefunded &&
      order.status !== 'Refund Pending' &&
      order.balanceRemaining > 0 &&
      order.amountPaid > 0
    ) {
      metrics.balancesOutstandingCount += 1;
    }
    if (order.status === 'Completed') metrics.completedOrders += 1;

    const netReceived = Math.max(0, (order.amountPaid || 0) - (order.refundedAmount || 0));
    metrics.revenueReceived = roundCurrency(metrics.revenueReceived + netReceived);
    metrics.refundedTotal = roundCurrency(metrics.refundedTotal + (order.refundedAmount || 0));

    if (!isCancelledOrRefunded && order.status !== 'Refund Pending') {
      metrics.outstandingCustomerBalances = roundCurrency(
        metrics.outstandingCustomerBalances + Math.max(0, order.balanceRemaining || 0),
      );
    }

    metrics.productCosts = roundCurrency(metrics.productCosts + Math.max(0, order.supplierCost || 0));
    metrics.deliveryCosts = roundCurrency(
      metrics.deliveryCosts + Math.max(0, order.actualDeliveryCost || 0),
    );
  }

  metrics.estimatedGrossProfit = roundCurrency(
    metrics.revenueReceived - metrics.productCosts - metrics.deliveryCosts,
  );
  return metrics;
}

export function buildCustomerTrackingStage(status: OrderStatus): {
  stepIndex: number;
  label: string;
  tone: 'neutral' | 'attention' | 'positive' | 'muted';
  summary: string;
} {
  switch (status) {
    case 'Awaiting Deposit':
      return {
        stepIndex: 0,
        label: 'Awaiting EFT Deposit',
        tone: 'attention',
        summary: 'Order received. Please pay the deposit via EFT using your exact order reference.',
      };
    case 'Awaiting Deposit Verification':
      return {
        stepIndex: 0,
        label: 'Deposit Verification Pending',
        tone: 'attention',
        summary: 'Proof of payment received. The store administrator is verifying cleared funds in the bank account.',
      };
    case 'Deposit Confirmed':
    case 'Supplier Order Pending':
      return {
        stepIndex: 1,
        label: 'Deposit Verified',
        tone: 'positive',
        summary: 'Your EFT deposit has cleared and been confirmed. Preparing supplier & personalisation order.',
      };
    case 'Ordered from Supplier':
    case 'Supplier Processing':
      return {
        stepIndex: 2,
        label: 'In Production',
        tone: 'neutral',
        summary: 'Your items have been placed with our supplier/studio for preparation and embroidery.',
      };
    case 'In Transit':
      return {
        stepIndex: 3,
        label: 'In Transit to Store',
        tone: 'neutral',
        summary: 'Items are travelling to our Gauteng studio for quality inspection and gift packing.',
      };
    case 'Received by Store':
    case 'Ready for Collection/Dispatch':
      return {
        stepIndex: 4,
        label: 'Inspected & Ready',
        tone: 'positive',
        summary: 'Your order is at our store, quality checked, and ready for final balance or handover.',
      };
    case 'Balance Due':
      return {
        stepIndex: 4,
        label: 'Final Balance Due',
        tone: 'attention',
        summary: 'Your order is ready. Please settle the outstanding balance via EFT to release dispatch/collection.',
      };
    case 'Balance Verification':
      return {
        stepIndex: 4,
        label: 'Verifying Final Balance',
        tone: 'attention',
        summary: 'Balance proof received. The administrator is confirming receipt in the bank account.',
      };
    case 'Paid in Full':
      return {
        stepIndex: 5,
        label: 'Paid in Full',
        tone: 'positive',
        summary: 'Full payment confirmed. Finalising courier handover or collection slot.',
      };
    case 'Dispatched':
      return {
        stepIndex: 5,
        label: 'Dispatched',
        tone: 'positive',
        summary: 'Your parcel has been dispatched with our courier.',
      };
    case 'Completed':
      return {
        stepIndex: 6,
        label: 'Completed',
        tone: 'positive',
        summary: 'Order delivered and completed. Thank you for shopping with XL Media.',
      };
    case 'Cancelled':
    case 'Refund Pending':
    case 'Refunded':
      return {
        stepIndex: -1,
        label: status,
        tone: 'muted',
        summary: 'This order is cancelled or undergoing refund processing.',
      };
  }
}

function escapeCsvCell(value: string | number | boolean | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function productsToInventoryCsv(
  products: Product[],
  costs: Record<string, ProductCost>,
): string {
  const header = [
    'sku',
    'name',
    'orderMode',
    'availability',
    'price_zar',
    'deposit_pct',
    'track_inventory',
    'stock_quantity',
    'low_stock_threshold',
    'supplier_unit_cost_zar',
    'supplier_sku',
  ];
  const rows = products.map((p) => {
    const cost = costs[p.id];
    return [
      p.sku,
      p.name,
      p.orderMode,
      p.availability,
      p.price,
      p.depositPercentage ?? '',
      p.trackInventory,
      p.stockQuantity,
      p.lowStockThreshold,
      cost?.unitCost ?? '',
      cost?.supplierSku ?? '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return [header.join(','), ...rows].join('\n');
}
