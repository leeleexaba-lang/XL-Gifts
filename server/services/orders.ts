import crypto from 'node:crypto';
import { DocumentStore, StoreError } from '../store/types.ts';
import { cleanData } from '../store/clean.ts';
import { sha256HexServer } from '../security.ts';
import {
  AcceptedPolicySnapshot,
  BankingConfig,
  CustomerOrder,
  FulfillmentMethod,
  LegalPage,
  OrderBankingSnapshot,
  OrderRecord,
  Product,
  ProductCost,
  PublicOrderProof,
  PublicStoreConfig,
  OrderItemSummary,
  OrderProof,
} from '../../src/types/domain.ts';
import {
  DEFAULT_BANKING_CONFIG,
  DEFAULT_DEPARTMENTS,
  DEFAULT_EMAIL_TEMPLATES,
  DEFAULT_INTEGRATIONS_CONFIG,
  DEFAULT_LEGAL_PAGES,
  DEFAULT_PRODUCTS,
  DEFAULT_PUBLIC_CONFIG,
} from '../../src/data/seedData.ts';
import {
  applyPaymentRecord,
  calculateCartTotals,
  computeInventoryAdjustment,
  getEffectivePrice,
  isProductPublished,
  maskEmail,
  productsToInventoryCsv,
  validatePersonalisation,
} from '../../src/utils/commerce.ts';
import { generateTrackingCodeServer, sanitizeDisplayFilename } from '../security.ts';
import {
  CHECKOUT_UNAVAILABLE_MESSAGE,
  REQUIRED_LEGAL_PAGE_IDS,
  getCheckoutReadiness,
} from '../../src/utils/readiness.ts';
import { buildAcceptedPolicySnapshot, ORDER_POLICY_PAGE_IDS } from '../legalUtils.ts';
import { logEvent } from '../logger.ts';

const ORDER_COUNTER_PATH = 'counters/orders';
const MAX_ORDER_SEQUENCE = 999_999;

export interface CartRequestItem {
  productId: string;
  quantity: number;
  selectedColour?: string;
  selectedSize?: string;
  personalisation?: Record<string, string>;
}

export interface CreateOrderInput {
  idempotencyKey?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  fulfillmentMethod: FulfillmentMethod;
  deliveryAddress?: string;
  deliverySuburb?: string;
  deliveryCity?: string;
  deliveryPostalCode?: string;
  deliveryInstructions?: string;
  items: CartRequestItem[];
}

export interface CreatedOrder {
  deduplicated: boolean;
  order: OrderRecord;
  lookup: ReturnType<typeof buildLookupRecord>;
  banking: OrderBankingSnapshot;
  trackingCodePlain?: string;
}

export interface PaymentInput {
  type: 'deposit' | 'balance' | 'partial' | 'refund';
  amount: number;
  method?: string;
  bankReference?: string;
  paymentDate?: string;
  note?: string;
  idempotencyKey?: string;
}

function mergeConfig<T extends { id: string }>(defaults: T, stored: Record<string, unknown> | null): T {
  if (!stored) return structuredClone(defaults);
  return { ...structuredClone(defaults), ...(stored as Partial<T>) } as T;
}

function orderNumberFor(sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > MAX_ORDER_SEQUENCE) {
    throw new StoreError(
      503,
      'Order reference sequence is exhausted. Contact the store before accepting further orders.',
    );
  }
  return `XL-${String(sequence).padStart(6, '0')}`;
}

function orderToDoc(order: OrderRecord): Record<string, unknown> {
  const { proofs, payments, auditLogs, trackingCodePlain: _plain, ...rest } = order;
  // Proofs and payments live in subcollections, so an order read directly from
  // the store has no hydrated arrays. Only recompute the counters when those
  // arrays are present; otherwise preserve the stored values so a status or
  // payment write never resets the customer's proof history.
  return cleanData({
    ...rest,
    ...(proofs ? { proofCount: proofs.length } : {}),
    ...(payments ? { paymentCount: payments.length } : {}),
  });
}

function asIso(value: unknown, fallback = new Date().toISOString()): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function numberOrZero(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function sanitizeProofName(value: unknown): string {
  return sanitizeDisplayFilename(String(value ?? 'proof-document'));
}

function sortByIso<T extends { createdAtIso?: string; uploadedAtIso?: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    (a.createdAtIso ?? a.uploadedAtIso ?? '').localeCompare(b.createdAtIso ?? b.uploadedAtIso ?? ''),
  );
}

export function toBankingSnapshot(config: BankingConfig | OrderBankingSnapshot): OrderBankingSnapshot {
  return {
    bankName: String(config.bankName ?? ''),
    accountHolder: String(config.accountHolder ?? ''),
    accountType: String(config.accountType ?? ''),
    accountNumber: String(config.accountNumber ?? ''),
    branchCode: String(config.branchCode ?? ''),
    paymentInstructions: String(config.paymentInstructions ?? ''),
    isConfigured: config.isConfigured === true,
  };
}

export function toPublicProof(proof: OrderProof): PublicOrderProof {
  return {
    id: String(proof.id ?? ''),
    fileName: String(proof.fileName ?? ''),
    ...(proof.mimeType === 'image/png' || proof.mimeType === 'image/jpeg' || proof.mimeType === 'application/pdf'
      ? { mimeType: proof.mimeType }
      : {}),
    ...(typeof proof.sizeBytes === 'number' && Number.isFinite(proof.sizeBytes)
      ? { sizeBytes: proof.sizeBytes }
      : {}),
    kind: String(proof.kind ?? 'deposit'),
    ...(typeof proof.note === 'string' && proof.note ? { note: proof.note } : {}),
    uploadedAtIso: asIso(proof.uploadedAtIso),
  };
}

/** Explicit customer-safe allowlist for an order line item. */
export function toPublicOrderItem(item: Partial<OrderItemSummary>): OrderItemSummary {
  const personalisation: Record<string, string> = {};
  if (item.personalisation && typeof item.personalisation === 'object') {
    for (const [key, value] of Object.entries(item.personalisation)) {
      if (typeof value === 'string') personalisation[key] = value;
    }
  }
  return {
    productId: String(item.productId ?? ''),
    sku: String(item.sku ?? ''),
    name: String(item.name ?? ''),
    image: String(item.image ?? ''),
    unitPrice: numberOrZero(item.unitPrice),
    quantity: numberOrZero(item.quantity),
    lineTotal: numberOrZero(item.lineTotal),
    lineDeposit: numberOrZero(item.lineDeposit),
    depositPercentageApplied: numberOrZero(item.depositPercentageApplied),
    orderMode: item.orderMode === 'personalised_preorder' || item.orderMode === 'standard' || item.orderMode === 'custom_quote'
      ? item.orderMode
      : 'standard',
    ...(typeof item.selectedColour === 'string' && item.selectedColour
      ? { selectedColour: item.selectedColour }
      : {}),
    ...(typeof item.selectedSize === 'string' && item.selectedSize
      ? { selectedSize: item.selectedSize }
      : {}),
    personalisation,
    leadTimeLabel: String(item.leadTimeLabel ?? ''),
  };
}

/** Explicit allowlist for policy snapshots accepted at checkout. */
export function toPublicAcceptedPolicy(policy: Partial<AcceptedPolicySnapshot>): AcceptedPolicySnapshot {
  return {
    pageId: String(policy.pageId ?? ''),
    title: String(policy.title ?? ''),
    version: String(policy.version ?? ''),
    contentHash: String(policy.contentHash ?? ''),
    acceptedAtIso: asIso(policy.acceptedAtIso),
  };
}

/**
 * Strips internal/supplier/audit fields from an order before it is returned to
 * the customer who placed it. This is an explicit allowlist — new internal
 * fields added to OrderRecord are never leaked automatically. Never exposes
 * supplier costs, internal notes, actual delivery costs, supplier tracking,
 * lookup/tracking hashes, idempotency keys, raw audit logs or payment
 * confirmation internals.
 */
export function toCustomerOrder(
  order: OrderRecord,
  fallbackBanking?: BankingConfig | OrderBankingSnapshot,
): CustomerOrder {
  return {
    id: String(order.id ?? ''),
    orderNumber: String(order.orderNumber ?? ''),
    status: order.status,
    customerName: String(order.customerName ?? ''),
    customerEmail: String(order.customerEmail ?? ''),
    customerPhone: String(order.customerPhone ?? ''),
    fulfillmentMethod: order.fulfillmentMethod,
    deliveryAddress: order.deliveryAddress || undefined,
    deliverySuburb: order.deliverySuburb || undefined,
    deliveryCity: order.deliveryCity || undefined,
    deliveryPostalCode: order.deliveryPostalCode || undefined,
    deliveryInstructions: order.deliveryInstructions || undefined,
    items: (order.items ?? []).map(toPublicOrderItem),
    subtotal: numberOrZero(order.subtotal),
    deliveryFee: numberOrZero(order.deliveryFee),
    total: numberOrZero(order.total),
    depositRequired: numberOrZero(order.depositRequired),
    amountPaid: numberOrZero(order.amountPaid),
    balanceRemaining: numberOrZero(order.balanceRemaining),
    paymentMethod: String(order.paymentMethod ?? 'eft'),
    paymentVerified: order.paymentVerified === true,
    termsAccepted: order.termsAccepted === true,
    personalisationPolicyAccepted: order.personalisationPolicyAccepted === true,
    refundedAmount: numberOrZero(order.refundedAmount),
    estimatedCompletion: order.estimatedCompletion || undefined,
    publicNote: order.publicNote || undefined,
    balanceRequestedAt: order.balanceRequestedAt || undefined,
    isSample: order.isSample === true,
    bankingSnapshot:
      order.bankingSnapshot ??
      (fallbackBanking ? toBankingSnapshot(fallbackBanking) : toBankingSnapshot(DEFAULT_BANKING_CONFIG)),
    acceptedPolicies: (order.acceptedPolicies ?? []).map(toPublicAcceptedPolicy),
    policyAcceptedAtIso: order.policyAcceptedAtIso || undefined,
    createdAtIso: asIso(order.createdAtIso),
    updatedAtIso: asIso(order.updatedAtIso),
    proofs: (order.proofs ?? []).map(toPublicProof),
  };
}

/** Explicit customer-safe allowlist for the stored tracking lookup document. */
export function buildLookupRecord(order: OrderRecord) {
  return {
    orderId: String(order.id ?? ''),
    orderNumber: String(order.orderNumber ?? ''),
    maskedEmail: maskEmail(String(order.customerEmail ?? '')),
    status: order.status,
    items: (order.items ?? []).map(toPublicOrderItem),
    subtotal: numberOrZero(order.subtotal),
    deliveryFee: numberOrZero(order.deliveryFee),
    total: numberOrZero(order.total),
    depositRequired: numberOrZero(order.depositRequired),
    amountPaid: numberOrZero(order.amountPaid),
    balanceRemaining: numberOrZero(order.balanceRemaining),
    fulfillmentMethod: order.fulfillmentMethod,
    deliveryCity: order.deliveryCity || undefined,
    estimatedCompletion: order.estimatedCompletion || undefined,
    publicNote: order.publicNote || undefined,
    balanceRequestedAt: order.balanceRequestedAt || undefined,
    proofCount: Array.isArray(order.proofs)
      ? order.proofs.length
      : numberOrZero((order as unknown as Record<string, unknown>).proofCount),
    orderDateIso: asIso(order.createdAtIso),
    updatedAtIso: asIso(order.updatedAtIso),
  };
}

/**
 * Rebuilds a tracking response from the stored lookup using an explicit
 * allowlist so legacy/extra fields can never be returned to a customer.
 */
export function sanitiseStoredLookup(
  raw: Record<string, unknown> | null | undefined,
): ReturnType<typeof buildLookupRecord> | null {
  if (!raw) return null;
  const itemsRaw = Array.isArray(raw.items) ? raw.items : [];
  const items = itemsRaw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .map((entry) => toPublicOrderItem(entry as Partial<OrderItemSummary>));
  const status = raw.status as OrderRecord['status'];
  return {
    orderId: String(raw.orderId ?? ''),
    orderNumber: String(raw.orderNumber ?? ''),
    maskedEmail: String(raw.maskedEmail ?? ''),
    status,
    items,
    subtotal: numberOrZero(raw.subtotal),
    deliveryFee: numberOrZero(raw.deliveryFee),
    total: numberOrZero(raw.total),
    depositRequired: numberOrZero(raw.depositRequired),
    amountPaid: numberOrZero(raw.amountPaid),
    balanceRemaining: numberOrZero(raw.balanceRemaining),
    fulfillmentMethod: raw.fulfillmentMethod === 'collection' ? 'collection' : 'delivery',
    deliveryCity: typeof raw.deliveryCity === 'string' && raw.deliveryCity ? raw.deliveryCity : undefined,
    estimatedCompletion:
      typeof raw.estimatedCompletion === 'string' && raw.estimatedCompletion
        ? raw.estimatedCompletion
        : undefined,
    publicNote: typeof raw.publicNote === 'string' && raw.publicNote ? raw.publicNote : undefined,
    balanceRequestedAt:
      typeof raw.balanceRequestedAt === 'string' && raw.balanceRequestedAt
        ? raw.balanceRequestedAt
        : undefined,
    proofCount: numberOrZero(raw.proofCount),
    orderDateIso: asIso(raw.orderDateIso),
    updatedAtIso: asIso(raw.updatedAtIso),
  };
}

export interface RepairSuccess {
  order: OrderRecord;
  lookup: ReturnType<typeof buildLookupRecord>;
}

export interface OrderServiceOptions {
  /** Authoritative backend selected at startup; used only to gate safe test mode. */
  backend?: 'firestore' | 'local';
}

export class OrderService {
  private readonly backend?: 'firestore' | 'local';

  constructor(
    private readonly store: DocumentStore,
    options: OrderServiceOptions = {},
  ) {
    this.backend = options.backend;
  }

  /**
   * Safe development/test checkout bypass. It can only activate when ALL of
   * the following are true: not production, local JSON store, explicit
   * CHECKOUT_TEST_MODE=true and the service known to be on the local backend.
   * Production and Firestore always ignore it. Orders created through the
   * bypass are permanently marked isSample: true.
   */
  private isCheckoutTestModeAllowed(): boolean {
    const backend = this.backend ?? (process.env.STORE_BACKEND === 'local' ? 'local' : undefined);
    return (
      process.env.NODE_ENV !== 'production' &&
      process.env.STORE_BACKEND === 'local' &&
      process.env.CHECKOUT_TEST_MODE === 'true' &&
      backend === 'local'
    );
  }

  private async readPublicConfig(tx?: { get(path: string): Promise<Record<string, unknown> | null> }): Promise<PublicStoreConfig> {
    const stored = tx
      ? await tx.get('storeConfig/public')
      : await this.store.get('storeConfig/public');
    return mergeConfig(DEFAULT_PUBLIC_CONFIG, stored);
  }

  private async readBankingConfig(
    tx?: { get(path: string): Promise<Record<string, unknown> | null> },
  ): Promise<BankingConfig> {
    const stored = tx
      ? await tx.get('storeConfig/banking')
      : await this.store.get('storeConfig/banking');
    return mergeConfig(DEFAULT_BANKING_CONFIG, stored);
  }

  /**
   * Makes sure the order counter is at least as high as the highest existing
   * reference. Without this a new/empty Firestore project, or a restored
   * database without counters, could reissue XL-000001.
   */
  async ensureOrderCounter(): Promise<number> {
    const existing = await this.store.get(ORDER_COUNTER_PATH);
    const current = numberOrZero(existing?.value);
    const orders = await this.store.list('orders', { limit: 5000 });
    let highest = current;
    for (const snapshot of orders) {
      const match = /^XL-([0-9]{6})$/.exec(String(snapshot.data.orderNumber ?? ''));
      if (match) highest = Math.max(highest, Number(match[1]));
    }
    if (highest !== current) {
      await this.store.set(ORDER_COUNTER_PATH, { value: highest });
    }
    return highest;
  }

  async createOrder(input: CreateOrderInput): Promise<CreatedOrder> {
    // Bootstrap the counter from history only when it is missing. The checkout
    // transaction has an `orderNumbers/{ref}` uniqueness backstop, so a stale
    // counter self-heals without listing thousands of orders on every checkout.
    if (!(await this.store.get(ORDER_COUNTER_PATH))) {
      await this.ensureOrderCounter();
    }

    const nowIso = new Date().toISOString();
    const orderId = `ord_${crypto.randomBytes(6).toString('hex')}`;
    const trackingCodePlain = generateTrackingCodeServer();

    const outcome = await this.store.runTransaction(async (tx) => {
      if (input.idempotencyKey) {
        const existing = await tx.get(`orderIdempotency/${input.idempotencyKey}`);
        if (existing?.orderId) {
          return { deduplicated: true as const, orderId: String(existing.orderId) };
        }
      }

      const publicConfig = await this.readPublicConfig(tx);
      const bankingConfig = await this.readBankingConfig(tx);
      const readinessPages: LegalPage[] = [];
      for (const pageId of REQUIRED_LEGAL_PAGE_IDS) {
        const storedPage = await tx.get(`legalPages/${pageId}`);
        if (storedPage) readinessPages.push(storedPage as unknown as LegalPage);
      }

      const readiness = getCheckoutReadiness(publicConfig, bankingConfig, readinessPages);
      let sampleOrder = false;
      if (!readiness.ready) {
        if (this.isCheckoutTestModeAllowed()) {
          sampleOrder = true;
          logEvent('warning', 'checkout.test_mode_bypass', {
            issueCount: readiness.issues.length,
            sampleOrder: true,
          });
        } else {
          logEvent('warning', 'checkout.blocked', {
            reason: 'configuration_not_ready',
            issueCount: readiness.issues.length,
            issues: readiness.issues.map((issue) => issue.replace(/[^A-Za-z0-9 &/()-]/g, '').slice(0, 80)),
          });
          throw new StoreError(503, CHECKOUT_UNAVAILABLE_MESSAGE);
        }
      }

      const fulfillmentMethod: FulfillmentMethod =
        input.fulfillmentMethod === 'collection' && publicConfig.collectionEnabled
          ? 'collection'
          : 'delivery';

      if (
        fulfillmentMethod === 'delivery' &&
        (String(input.deliveryAddress ?? '').trim().length < 4 ||
          String(input.deliveryCity ?? '').trim().length < 2)
      ) {
        throw new StoreError(400, 'Please provide a complete delivery street address and city.');
      }

      const productsById = new Map<string, Product>();
      for (const item of input.items) {
        if (!productsById.has(item.productId)) {
          const raw = await tx.get(`products/${item.productId}`);
          if (raw) productsById.set(item.productId, raw as unknown as Product);
        }
      }

      const counter = await tx.get(ORDER_COUNTER_PATH);
      let sequence = numberOrZero(counter?.value) + 1;

      // Backstop against a counter that was reset or restored from an old
      // backup: never reuse a reference that already exists.
      for (let attempts = 0; attempts < 10_000; attempts += 1) {
        const taken = await tx.get(`orderNumbers/${orderNumberFor(sequence)}`);
        if (!taken) break;
        sequence += 1;
      }

      const orderNumber = orderNumberFor(sequence);

      const validatedCart = input.items.map((requested) => {
        const product = productsById.get(requested.productId);
        if (!product) {
          throw new StoreError(400, `Product "${requested.productId}" is no longer available.`);
        }
        if (product.availability === 'archived' || !isProductPublished(product)) {
          throw new StoreError(400, `Product "${requested.productId}" is no longer available.`);
        }
        if (fulfillmentMethod === 'collection' && product.collectionEligible === false) {
          throw new StoreError(
            400,
            `"${product.name}" is not eligible for scheduled collection. Please choose courier delivery.`,
          );
        }
        if (product.orderMode === 'custom_quote') {
          throw new StoreError(
            400,
            `"${product.name}" requires a custom quotation rather than direct online checkout.`,
          );
        }
        if (product.availability === 'out_of_stock') {
          throw new StoreError(
            400,
            `"${product.name}" is currently out of stock and not open for pre-order.`,
          );
        }

        const qty = Math.floor(Number(requested.quantity));
        if (!Number.isFinite(qty) || qty < 1 || qty > 200) {
          throw new StoreError(400, `Invalid quantity for "${product.name}".`);
        }
        if (product.trackInventory && product.orderMode === 'standard' && qty > product.stockQuantity) {
          throw new StoreError(
            400,
            `Only ${product.stockQuantity} unit(s) of "${product.name}" are currently in stock.`,
          );
        }

        const personalisation: Record<string, string> = {};
        if (requested.personalisation && typeof requested.personalisation === 'object') {
          for (const field of product.personalisationFields ?? []) {
            const value = String(requested.personalisation[field.key] ?? '').trim();
            if (value) personalisation[field.key] = value.slice(0, field.maxLength ?? 200);
          }
        }

        const personalisationErrors = validatePersonalisation(
          product,
          personalisation,
          requested.selectedColour,
          requested.selectedSize,
        );
        const firstError = Object.values(personalisationErrors)[0];
        if (firstError) {
          throw new StoreError(400, `${product.name}: ${firstError}`);
        }

        return {
          cartItemId: crypto.randomUUID(),
          productId: product.id,
          sku: product.sku,
          name: product.name,
          slug: product.slug,
          image: product.images?.[0] || '',
          unitPrice: getEffectivePrice(product),
          quantity: qty,
          orderMode: product.orderMode,
          depositPercentage: product.depositPercentage,
          selectedColour: requested.selectedColour?.trim().slice(0, 80),
          selectedSize: requested.selectedSize?.trim().slice(0, 80),
          personalisation,
          leadTimeLabel: product.leadTimeLabel,
        };
      });

      const totals = calculateCartTotals(validatedCart, fulfillmentMethod, publicConfig);
      const normalizedCustomerEmail = input.customerEmail.trim().toLowerCase();
      const finalLookupHash = sha256HexServer(`xlmedia:v1:${orderNumber}:${normalizedCustomerEmail}`);

      const acceptedPolicies: AcceptedPolicySnapshot[] = [];
      for (const pageId of ORDER_POLICY_PAGE_IDS) {
        const storedPage = await tx.get(`legalPages/${pageId}`);
        const fallbackPage = DEFAULT_LEGAL_PAGES.find((page) => page.id === pageId);
        const page = (storedPage as unknown as LegalPage | null) ?? fallbackPage;
        const snapshot = buildAcceptedPolicySnapshot(page, nowIso);
        if (snapshot) acceptedPolicies.push(snapshot);
      }
      const finalTrackingHash = sha256HexServer(
        `xlmedia:v1:${orderNumber}:${trackingCodePlain.toLowerCase()}`,
      );

      const order: OrderRecord = {
        id: orderId,
        orderNumber,
        lookupHash: finalLookupHash,
        trackingCodeHash: finalTrackingHash,
        idempotencyKey: input.idempotencyKey,
        status: 'Awaiting Deposit',
        customerName: input.customerName,
        customerEmail: normalizedCustomerEmail,
        customerPhone: input.customerPhone,
        fulfillmentMethod,
        deliveryAddress: fulfillmentMethod === 'delivery' ? input.deliveryAddress ?? '' : '',
        deliverySuburb: fulfillmentMethod === 'delivery' ? input.deliverySuburb ?? '' : '',
        deliveryCity: fulfillmentMethod === 'delivery' ? input.deliveryCity ?? '' : 'Collection',
        deliveryPostalCode: fulfillmentMethod === 'delivery' ? input.deliveryPostalCode ?? '' : '',
        deliveryInstructions: input.deliveryInstructions ?? '',
        items: totals.items as OrderItemSummary[],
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
        isSample: sampleOrder,
        bankingSnapshot: toBankingSnapshot(bankingConfig),
        acceptedPolicies,
        policyAcceptedAtIso: nowIso,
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

      tx.set(ORDER_COUNTER_PATH, { value: sequence });
      tx.set(`orderNumbers/${orderNumber}`, { orderNumber, orderId, createdAtIso: nowIso });
      tx.set(`orders/${orderId}`, orderToDoc(order));
      tx.set(`orderLookups/${finalLookupHash}`, cleanData(lookup));
      tx.set(`orderLookups/${finalTrackingHash}`, cleanData(lookup));
      tx.set(
        `orders/${orderId}/auditLogs/${order.auditLogs![0].id}`,
        cleanData(order.auditLogs![0]),
      );
      if (input.idempotencyKey) {
        tx.set(`orderIdempotency/${input.idempotencyKey}`, {
          orderId,
          orderNumber,
          createdAtIso: nowIso,
        });
      }

      return {
        deduplicated: false as const,
        orderId,
        order,
        lookup,
        bankingSnapshot: order.bankingSnapshot!,
      };
    });

    if (outcome.deduplicated) {
      const existing = await this.getOrder(outcome.orderId);
      if (!existing) {
        throw new StoreError(409, 'This order was already submitted but could not be reloaded.');
      }
      return {
        deduplicated: true,
        order: existing,
        lookup: buildLookupRecord(existing),
        banking:
          existing.bankingSnapshot ??
          toBankingSnapshot(await this.readBankingConfig()),
      };
    }

    return {
      deduplicated: false,
      order: outcome.order!,
      lookup: outcome.lookup!,
      banking: outcome.bankingSnapshot!,
      trackingCodePlain,
    };
  }

  async getOrder(orderId: string): Promise<OrderRecord | null> {
    const raw = await this.store.get(`orders/${orderId}`);
    if (!raw) return null;
    return this.hydrate(orderId, raw);
  }

  private async hydrate(orderId: string, raw: Record<string, unknown>): Promise<OrderRecord> {
    const [proofs, payments, auditLogs] = await Promise.all([
      this.store.list(`orders/${orderId}/proofs`, { limit: 200 }),
      this.store.list(`orders/${orderId}/payments`, { limit: 500 }),
      this.store.list(`orders/${orderId}/auditLogs`, { limit: 500 }),
    ]);

    const base = raw as unknown as OrderRecord;

    return {
      ...base,
      supplierCost: numberOrZero(base.supplierCost),
      actualDeliveryCost: numberOrZero(base.actualDeliveryCost),
      refundedAmount: numberOrZero(base.refundedAmount),
      createdAtIso: asIso(base.createdAtIso),
      updatedAtIso: asIso(base.updatedAtIso),
      proofs: sortByIso(proofs.map((entry) => entry.data as unknown as OrderProof)),
      payments: sortByIso(payments.map((entry) => entry.data as unknown as NonNullable<OrderRecord['payments']>[number])),
      auditLogs: sortByIso(auditLogs.map((entry) => entry.data as unknown as NonNullable<OrderRecord['auditLogs']>[number])),
    };
  }

  async listOrders(limit = 200): Promise<OrderRecord[]> {
    const snapshots = await this.store.list('orders', { limit });
    const orders = await Promise.all(
      snapshots.map((snapshot) => this.hydrate(snapshot.id, snapshot.data)),
    );
    return orders.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  }

  async trackOrder(
    orderNumber: string,
    verifier: string,
  ): Promise<{
    lookup: ReturnType<typeof buildLookupRecord>;
    proofs: PublicOrderProof[];
    banking: OrderBankingSnapshot;
    collectionLocation: string;
    collectionInstructions: string;
  } | null> {
    const hash = sha256HexServer(
      `xlmedia:v1:${orderNumber.trim().toUpperCase()}:${verifier.trim().toLowerCase()}`,
    );
    const lookup = await this.store.get(`orderLookups/${hash}`);
    if (!lookup) return null;

    const orderId = String(lookup.orderId ?? '');
    const [proofSnapshots, orderRaw, publicConfig] = await Promise.all([
      orderId ? this.store.list(`orders/${orderId}/proofs`, { limit: 200 }) : Promise.resolve([]),
      orderId ? this.store.get(`orders/${orderId}`) : Promise.resolve(null),
      this.readPublicConfig(),
    ]);
    const storedSnapshot = orderRaw?.bankingSnapshot as OrderBankingSnapshot | undefined;

    return {
      lookup: sanitiseStoredLookup(lookup)!,
      proofs: sortByIso(
        proofSnapshots.map((entry) => toPublicProof(entry.data as unknown as OrderProof)),
      ),
      banking: storedSnapshot
        ? toBankingSnapshot(storedSnapshot)
        : toBankingSnapshot(await this.readBankingConfig()),
      collectionLocation: publicConfig.collectionLocation,
      collectionInstructions: publicConfig.collectionInstructions,
    };
  }

  async getUploadMeta(fileId: string): Promise<Record<string, unknown> | null> {
    return this.store.get(`uploads/${fileId}`);
  }

  /**
   * Validates that a proof file belongs to the requested order before an admin
   * is allowed to stream it. Supports explicit (orderId, proofId) lookup for
   * POST downloads and legacy fileId lookup for authenticated GET compatibility.
   */
  async resolveProofDownload(input: {
    orderId?: string;
    proofId?: string;
    fileId?: string;
  }): Promise<{
    orderId: string;
    proofId: string;
    fileId: string;
    fileName: string;
    mimeType: 'image/png' | 'image/jpeg' | 'application/pdf';
  }> {
    const safeFileId = (value: unknown): string => {
      const fileId = String(value ?? '');
      if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|pdf)$/.test(fileId)) {
        throw new StoreError(404, 'Proof document not found.');
      }
      return fileId;
    };
    const safeMime = (value: unknown): 'image/png' | 'image/jpeg' | 'application/pdf' => {
      const mime = String(value ?? '');
      if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'application/pdf') return mime;
      throw new StoreError(404, 'Proof document not found.');
    };

    let resolvedOrderId = String(input.orderId ?? '').trim();
    let resolvedProofId = String(input.proofId ?? '').trim();
    let resolvedFileId = input.fileId ? safeFileId(input.fileId) : '';

    if (resolvedOrderId && resolvedProofId) {
      const orderRaw = await this.store.get(`orders/${resolvedOrderId}`);
      if (!orderRaw) throw new StoreError(404, 'Proof document not found.');
      const proofRaw = await this.store.get(
        `orders/${resolvedOrderId}/proofs/${resolvedProofId}`,
      );
      if (!proofRaw) throw new StoreError(404, 'Proof document not found.');
      const proof = proofRaw as unknown as OrderProof;
      if (String(proof.orderId ?? '') !== resolvedOrderId || !proof.fileId) {
        throw new StoreError(404, 'Proof document not found.');
      }
      resolvedFileId = safeFileId(proof.fileId);
      const meta = await this.getUploadMeta(resolvedFileId);
      if (
        !meta ||
        String(meta.orderId ?? '') !== resolvedOrderId ||
        String(meta.fileId ?? '') !== resolvedFileId
      ) {
        throw new StoreError(404, 'Proof document not found.');
      }
      return {
        orderId: resolvedOrderId,
        proofId: resolvedProofId,
        fileId: resolvedFileId,
        fileName: sanitizeProofName(proof.fileName || meta.fileName || resolvedFileId),
        mimeType: safeMime(proof.mimeType ?? meta.mimeType),
      };
    }

    if (resolvedFileId) {
      const meta = await this.getUploadMeta(resolvedFileId);
      if (!meta) throw new StoreError(404, 'Proof document not found.');
      resolvedOrderId = String(meta.orderId ?? '').trim();
      if (!resolvedOrderId) throw new StoreError(404, 'Proof document not found.');
      const orderRaw = await this.store.get(`orders/${resolvedOrderId}`);
      if (!orderRaw) throw new StoreError(404, 'Proof document not found.');
      const proofSnapshots = await this.store.list(`orders/${resolvedOrderId}/proofs`, {
        limit: 200,
      });
      const matched = proofSnapshots.find(
        (entry) => String((entry.data as Record<string, unknown>).fileId ?? '') === resolvedFileId,
      );
      if (!matched) throw new StoreError(404, 'Proof document not found.');
      const proof = matched.data as unknown as OrderProof;
      if (String(proof.orderId ?? '') !== resolvedOrderId) {
        throw new StoreError(404, 'Proof document not found.');
      }
      return {
        orderId: resolvedOrderId,
        proofId: String(proof.id ?? matched.id),
        fileId: resolvedFileId,
        fileName: sanitizeProofName(proof.fileName || meta.fileName || resolvedFileId),
        mimeType: safeMime(proof.mimeType ?? meta.mimeType),
      };
    }

    throw new StoreError(400, 'Order and proof references are required.');
  }

  /**
   * Resolves an order from an order number plus the customer's plaintext
   * verifier (checkout email or private tracking code). The hash is never
   * returned to the browser.
   */
  async findOrderForProof(
    orderNumber: string,
    verifier: string,
  ): Promise<{ orderId: string; lookupHash: string; trackingCodeHash?: string } | null> {
    const cleanOrder = orderNumber.trim().toUpperCase();
    const cleanVerifier = verifier.trim().toLowerCase();
    if (!cleanOrder || cleanVerifier.length < 4) return null;
    const verifierHash = sha256HexServer(`xlmedia:v1:${cleanOrder}:${cleanVerifier}`);
    const lookup = await this.store.get(`orderLookups/${verifierHash}`);
    if (!lookup) return null;
    if (String(lookup.orderNumber ?? '') !== cleanOrder) return null;
    return {
      orderId: String(lookup.orderId ?? ''),
      lookupHash: verifierHash,
      trackingCodeHash: undefined,
    };
  }

  /**
   * Registers an uploaded proof and moves the order into a *verification*
   * state. Payment is never confirmed here; only an administrator can do that.
   */
  async addProof(input: {
    orderNumber: string;
    lookupHash: string;
    proof: OrderProof;
  }): Promise<{ proof: OrderProof; orderStatus: OrderRecord['status'] }> {
    const { proof, lookupHash, orderNumber } = input;

    return this.store.runTransaction(async (tx) => {
      const raw = await tx.get(`orders/${proof.orderId}`);
      if (!raw) throw new StoreError(404, 'Order not found.');

      const order = raw as unknown as OrderRecord;
      if (order.orderNumber !== orderNumber) {
        throw new StoreError(404, 'Order not found.');
      }
      // The proof may only be attached by someone presenting this exact
      // order's lookup hash or private tracking code.
      if (lookupHash !== order.lookupHash && lookupHash !== order.trackingCodeHash) {
        throw new StoreError(
          404,
          'No matching order was found for this proof of payment. Check your order number and email address or tracking code, then try again.',
        );
      }

      const nowIso = new Date().toISOString();
      const previousStatus = order.status;
      let nextStatus = order.status;
      if (order.status === 'Awaiting Deposit' && proof.kind === 'deposit') {
        nextStatus = 'Awaiting Deposit Verification';
      } else if (order.status === 'Balance Due' && (proof.kind === 'balance' || proof.kind === 'additional')) {
        nextStatus = 'Balance Verification';
      }

      const updated: OrderRecord = {
        ...order,
        status: nextStatus,
        updatedAtIso: nowIso,
      };

      const proofCount = numberOrZero((order as unknown as Record<string, unknown>).proofCount) + 1;
      const auditId = `log_${crypto.randomBytes(5).toString('hex')}`;

      tx.set(`orders/${proof.orderId}/proofs/${proof.id}`, cleanData(proof));
      tx.set(
        `orders/${proof.orderId}`,
        cleanData({
          ...orderToDoc(updated),
          proofCount,
        }),
      );
      tx.set(
        `orders/${proof.orderId}/auditLogs/${auditId}`,
        cleanData({
          id: auditId,
          orderId: proof.orderId,
          action: 'proof_uploaded',
          summary: `Customer uploaded ${proof.kind} proof of payment (${proof.fileName}). Awaiting manual bank verification.`,
          actor: 'customer:guest',
          fromStatus: previousStatus,
          toStatus: nextStatus,
          createdAtIso: nowIso,
        }),
      );

      const lookupSource: OrderRecord & { proofCount: number } = { ...updated, proofCount };
      const lookup = buildLookupRecord(lookupSource);
      tx.set(`orderLookups/${order.lookupHash}`, cleanData(lookup));
      if (order.trackingCodeHash) {
        tx.set(`orderLookups/${order.trackingCodeHash}`, cleanData(lookup));
      }

      tx.set(
        `uploads/${proof.fileId}`,
        cleanData({
          fileId: proof.fileId,
          orderNumber: order.orderNumber,
          orderId: order.id,
          lookupHash: order.lookupHash,
          trackingCodeHash: order.trackingCodeHash,
          mimeType: proof.mimeType,
          fileName: proof.fileName,
          sizeBytes: proof.sizeBytes,
          kind: proof.kind,
          uploadedAtIso: nowIso,
        }),
      );

      return { proof, orderStatus: nextStatus };
    });
  }

  async updateOrder(
    orderId: string,
    patch: Partial<OrderRecord> & { requestBalance?: boolean },
    actor: string,
  ): Promise<RepairSuccess> {
    return this.store.runTransaction(async (tx) => {
      const raw = await tx.get(`orders/${orderId}`);
      if (!raw) throw new StoreError(404, 'Order not found.');

      const order = raw as unknown as OrderRecord;
      const previousStatus = order.status;
      const nowIso = new Date().toISOString();

      if (patch.status && (patch.status === 'Completed' || patch.status === 'Paid in Full')) {
        if (numberOrZero(order.balanceRemaining) > 0) {
          throw new StoreError(
            400,
            `This order cannot be marked "${patch.status}" while R${numberOrZero(
              order.balanceRemaining,
            ).toFixed(2)} remains unpaid. Record the payment first.`,
          );
        }
      }

      const updated: OrderRecord = { ...order, updatedAtIso: nowIso };

      if (patch.status) updated.status = patch.status;
      if (patch.requestBalance) {
        if (numberOrZero(order.balanceRemaining) <= 0) {
          throw new StoreError(
            400,
            'This order has no outstanding balance, so a balance request cannot be raised.',
          );
        }
        updated.status = 'Balance Due';
        updated.balanceRequestedAt = nowIso;
      }
      if (typeof patch.supplierCost === 'number' && Number.isFinite(patch.supplierCost) && patch.supplierCost >= 0) {
        updated.supplierCost = Math.round(patch.supplierCost * 100) / 100;
      }
      if (
        typeof patch.actualDeliveryCost === 'number' &&
        Number.isFinite(patch.actualDeliveryCost) &&
        patch.actualDeliveryCost >= 0
      ) {
        updated.actualDeliveryCost = Math.round(patch.actualDeliveryCost * 100) / 100;
      }
      if (typeof patch.supplierTracking === 'string') {
        updated.supplierTracking = patch.supplierTracking.trim().slice(0, 300);
      }
      if (typeof patch.estimatedCompletion === 'string') {
        updated.estimatedCompletion = patch.estimatedCompletion.trim().slice(0, 80);
      }
      if (typeof patch.internalNotes === 'string') {
        updated.internalNotes = patch.internalNotes.slice(0, 2000);
      }
      if (typeof patch.publicNote === 'string') {
        updated.publicNote = patch.publicNote.trim().slice(0, 600);
      }

      const auditId = `log_${crypto.randomBytes(5).toString('hex')}`;
      tx.set(`orders/${orderId}`, orderToDoc(updated));
      tx.set(
        `orders/${orderId}/auditLogs/${auditId}`,
        cleanData({
          id: auditId,
          orderId,
          action: patch.requestBalance ? 'balance_requested' : 'order_updated',
          summary: patch.requestBalance
            ? `Final balance payment requested (R${updated.balanceRemaining} remaining).`
            : previousStatus !== updated.status
              ? `Status changed from "${previousStatus}" to "${updated.status}".`
              : 'Order details / notes / costs updated.',
          actor,
          fromStatus: previousStatus,
          toStatus: updated.status,
          createdAtIso: nowIso,
        }),
      );

      const lookup = buildLookupRecord(updated);
      tx.set(`orderLookups/${order.lookupHash}`, cleanData(lookup));
      if (order.trackingCodeHash) {
        tx.set(`orderLookups/${order.trackingCodeHash}`, cleanData(lookup));
      }

      return { order: updated, lookup };
    });
  }

  async recordPayment(
    orderId: string,
    input: PaymentInput,
    actor: string,
  ): Promise<{ order: OrderRecord; payment: Record<string, unknown>; lookup: ReturnType<typeof buildLookupRecord> }> {
    return this.store.runTransaction(async (tx) => {
      const idem = input.idempotencyKey?.trim();
      if (idem) {
        const existing = await tx.get(`paymentIdempotency/${idem}`);
        if (existing) {
          throw new StoreError(409, 'Duplicate payment confirmation blocked.');
        }
      }

      const raw = await tx.get(`orders/${orderId}`);
      if (!raw) throw new StoreError(404, 'Order not found.');

      const order = raw as unknown as OrderRecord;
      const integrations = mergeConfig(
        DEFAULT_INTEGRATIONS_CONFIG,
        await tx.get('storeConfig/integrations'),
      );

      const productDocs = new Map<string, Product>();
      if (integrations.autoDeductStockOnConfirm && !order.paymentVerified && input.type !== 'refund') {
        for (const item of order.items ?? []) {
          const product = await tx.get(`products/${item.productId}`);
          if (product) productDocs.set(item.productId, product as unknown as Product);
        }
      }

      const nowIso = new Date().toISOString();
      let next: ReturnType<typeof applyPaymentRecord>;
      try {
        next = applyPaymentRecord(order, input.type, Number(input.amount));
      } catch (error) {
        throw new StoreError(400, error instanceof Error ? error.message : 'Unable to record payment.');
      }

      const payment = {
        id: `pay_${crypto.randomBytes(6).toString('hex')}`,
        orderId: order.id,
        type: input.type,
        amount: Math.round(Number(input.amount) * 100) / 100,
        method: String(input.method ?? 'EFT Bank Transfer').trim().slice(0, 60),
        bankReference: String(input.bankReference ?? order.orderNumber).trim().slice(0, 120),
        paymentDate: String(input.paymentDate ?? nowIso.slice(0, 10)).slice(0, 40),
        confirmedBy: actor,
        idempotencyKey: idem || undefined,
        note: String(input.note ?? '').trim().slice(0, 400),
        createdAtIso: nowIso,
      };

      const updated: OrderRecord = {
        ...order,
        amountPaid: next.amountPaid,
        balanceRemaining: next.balanceRemaining,
        refundedAmount: next.refundedAmount,
        paymentVerified: next.paymentVerified,
        status: next.suggestedStatus,
        updatedAtIso: nowIso,
      };

      const auditId = `log_${crypto.randomBytes(5).toString('hex')}`;
      const paymentCount = numberOrZero((order as unknown as Record<string, unknown>).paymentCount) + 1;
      tx.set(`orders/${orderId}/payments/${payment.id}`, cleanData(payment));
      tx.set(`orders/${orderId}`, cleanData({ ...orderToDoc(updated), paymentCount }));
      tx.set(
        `orders/${orderId}/auditLogs/${auditId}`,
        cleanData({
          id: auditId,
          orderId,
          action: input.type === 'refund' ? 'refund_recorded' : 'payment_confirmed',
          summary:
            input.type === 'refund'
              ? `Refund of R${payment.amount} recorded (${payment.method}, ref: ${payment.bankReference}).`
              : `${input.type.toUpperCase()} payment of R${payment.amount} manually verified against bank (${payment.method}, ref: ${payment.bankReference}).`,
          actor,
          fromStatus: order.status,
          toStatus: updated.status,
          createdAtIso: nowIso,
        }),
      );

      if (idem) {
        tx.set(`paymentIdempotency/${idem}`, {
          orderId,
          paymentId: payment.id,
          createdAtIso: nowIso,
        });
      }

      for (const [productId, product] of productDocs) {
        const item = (order.items ?? []).find((entry) => entry.productId === productId);
        if (!item) continue;
        const adjustment = computeInventoryAdjustment(product, -item.quantity);
        tx.set(
          `products/${productId}`,
          cleanData({
            ...product,
            stockQuantity: adjustment.stockQuantity,
            availability: adjustment.availability,
          }),
        );
      }

      const lookup = buildLookupRecord(updated);
      tx.set(`orderLookups/${order.lookupHash}`, cleanData(lookup));
      if (order.trackingCodeHash) {
        tx.set(`orderLookups/${order.trackingCodeHash}`, cleanData(lookup));
      }

      return { order: updated, payment, lookup };
    });
  }

  /** Exposed for the admin inventory CSV. */
  async inventoryCsv(): Promise<string> {
    const [products, costs] = await Promise.all([
      this.store.list('products', { limit: 1000 }),
      this.store.list('productCosts', { limit: 1000 }),
    ]);
    const costMap: Record<string, ProductCost> = {};
    for (const entry of costs) {
      costMap[entry.id] = entry.data as unknown as ProductCost;
    }
    return productsToInventoryCsv(
      products.map((entry) => entry.data as unknown as Product),
      costMap,
    );
  }
}

export { ORDER_COUNTER_PATH };
