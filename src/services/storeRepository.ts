import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BankingConfig,
  Department,
  EmailTemplate,
  IntegrationsConfig,
  LegalPage,
  OperationType,
  OrderLookupRecord,
  OrderPayment,
  OrderProof,
  OrderRecord,
  Product,
  ProductCost,
  PublicStoreConfig,
  QuoteRequest,
  Supplier,
} from '../types/domain';
import {
  DEFAULT_BANKING_CONFIG,
  DEFAULT_DEPARTMENTS,
  DEFAULT_EMAIL_TEMPLATES,
  DEFAULT_INTEGRATIONS_CONFIG,
  DEFAULT_LEGAL_PAGES,
  DEFAULT_PRODUCTS,
  DEFAULT_PUBLIC_CONFIG,
} from '../data/seedData';
import { db, handleFirestoreError } from './firebase';
import { hashOrderLookup } from '../utils/crypto';
import { maskEmail } from '../utils/commerce';

export interface StoreBootstrapPayload {
  departments: Department[];
  products: Product[];
  publicConfig: PublicStoreConfig;
  bankingConfig: BankingConfig;
  legalPages: LegalPage[];
  source: 'firestore' | 'server' | 'defaults';
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Loads public storefront catalogue & configuration.
 * Checks Express backend store first for authoritative synced catalogue/pricing,
 * and overlays any cloud Firestore records managed via Firebase Admin Google auth.
 */
export async function loadPublicStorefront(): Promise<StoreBootstrapPayload> {
  let serverData: Partial<StoreBootstrapPayload> | null = null;
  try {
    const res = await fetch('/api/store/bootstrap');
    if (res.ok) {
      serverData = (await res.json()) as Partial<StoreBootstrapPayload>;
    }
  } catch {
    // Offline/static fallback
  }

  try {
    const [deptSnap, prodSnap, pubSnap, bankSnap, legalSnap] = await Promise.all([
      getDocs(query(collection(db, 'departments'), where('active', '==', true), limit(50))),
      getDocs(query(collection(db, 'products'), where('availability', '!=', 'archived'), limit(120))),
      getDoc(doc(db, 'storeConfig', 'public')),
      getDoc(doc(db, 'storeConfig', 'banking')),
      getDocs(query(collection(db, 'legalPages'), limit(20))),
    ]);

    const hasCloudCatalogue = !deptSnap.empty || !prodSnap.empty || pubSnap.exists();
    if (hasCloudCatalogue) {
      const departments = deptSnap.empty
        ? serverData?.departments ?? DEFAULT_DEPARTMENTS
        : deptSnap.docs
            .map((d) => d.data() as Department)
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      const products = prodSnap.empty
        ? serverData?.products ?? DEFAULT_PRODUCTS
        : prodSnap.docs.map((d) => d.data() as Product);
      const publicConfig = pubSnap.exists()
        ? { ...DEFAULT_PUBLIC_CONFIG, ...(pubSnap.data() as Partial<PublicStoreConfig>), id: 'public' as const }
        : serverData?.publicConfig ?? DEFAULT_PUBLIC_CONFIG;
      const bankingConfig = bankSnap.exists()
        ? { ...DEFAULT_BANKING_CONFIG, ...(bankSnap.data() as Partial<BankingConfig>), id: 'banking' as const }
        : serverData?.bankingConfig ?? DEFAULT_BANKING_CONFIG;
      const legalPages = legalSnap.empty
        ? serverData?.legalPages ?? DEFAULT_LEGAL_PAGES
        : legalSnap.docs.map((d) => d.data() as LegalPage);

      return {
        departments,
        products,
        publicConfig,
        bankingConfig,
        legalPages,
        source: 'firestore',
      };
    }
  } catch {
    // Fall back silently to Express server store when Firestore catalogue hasn't been seeded yet
  }

  if (serverData && serverData.products && serverData.departments) {
    return {
      departments: serverData.departments,
      products: serverData.products,
      publicConfig: serverData.publicConfig ?? DEFAULT_PUBLIC_CONFIG,
      bankingConfig: serverData.bankingConfig ?? DEFAULT_BANKING_CONFIG,
      legalPages: serverData.legalPages ?? DEFAULT_LEGAL_PAGES,
      source: 'server',
    };
  }

  return {
    departments: DEFAULT_DEPARTMENTS,
    products: DEFAULT_PRODUCTS,
    publicConfig: DEFAULT_PUBLIC_CONFIG,
    bankingConfig: DEFAULT_BANKING_CONFIG,
    legalPages: DEFAULT_LEGAL_PAGES,
    source: 'defaults',
  };
}

/**
 * Mirrors a newly server-validated guest order atomically into Cloud Firestore
 * (`orders/{id}` + `orderLookups/{emailHash}` + `orderLookups/{trackingHash}`).
 */
export async function syncOrderToFirestore(order: OrderRecord): Promise<void> {
  const pathRef = `orders/${order.id}`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    const orderDoc = stripUndefined({
      id: order.id,
      orderNumber: order.orderNumber,
      lookupHash: order.lookupHash,
      trackingCodeHash: order.trackingCodeHash,
      idempotencyKey: order.idempotencyKey,
      status: 'Awaiting Deposit',
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      fulfillmentMethod: order.fulfillmentMethod,
      deliveryAddress: order.deliveryAddress ?? '',
      deliverySuburb: order.deliverySuburb ?? '',
      deliveryCity: order.deliveryCity ?? '',
      deliveryPostalCode: order.deliveryPostalCode ?? '',
      deliveryInstructions: order.deliveryInstructions ?? '',
      items: order.items,
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      total: order.total,
      depositRequired: order.depositRequired,
      amountPaid: 0,
      balanceRemaining: order.total,
      paymentMethod: order.paymentMethod,
      paymentVerified: false,
      termsAccepted: true,
      personalisationPolicyAccepted: true,
      supplierCost: 0,
      actualDeliveryCost: 0,
      refundedAmount: 0,
      supplierTracking: '',
      estimatedCompletion: order.estimatedCompletion ?? '',
      internalNotes: '',
      publicNote: '',
      isSample: Boolean(order.isSample),
      createdAt: now,
      updatedAt: now,
    });

    const lookupDoc = stripUndefined({
      orderId: order.id,
      orderNumber: order.orderNumber,
      maskedEmail: maskEmail(order.customerEmail),
      status: 'Awaiting Deposit',
      items: order.items,
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      total: order.total,
      depositRequired: order.depositRequired,
      amountPaid: 0,
      balanceRemaining: order.total,
      fulfillmentMethod: order.fulfillmentMethod,
      deliveryCity: order.deliveryCity ?? '',
      estimatedCompletion: order.estimatedCompletion ?? '',
      publicNote: '',
      proofCount: 0,
      orderDateIso: order.createdAtIso,
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'orders', order.id), orderDoc);
    batch.set(doc(db, 'orderLookups', order.lookupHash), lookupDoc);
    if (order.trackingCodeHash) {
      batch.set(doc(db, 'orderLookups', order.trackingCodeHash), lookupDoc);
    }
    await batch.commit();
  } catch (error) {
    // Log structured Firestore info without breaking server-validated order completion
    try {
      handleFirestoreError(error, OperationType.CREATE, pathRef);
    } catch {
      // Handled gracefully
    }
  }
}

export async function lookupOrderInFirestore(
  orderNumber: string,
  verifier: string,
): Promise<{ lookup: OrderLookupRecord; lookupHash: string } | null> {
  const hash = await hashOrderLookup(orderNumber, verifier);
  try {
    const snap = await getDoc(doc(db, 'orderLookups', hash));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      lookupHash: hash,
      lookup: {
        orderId: String(data.orderId),
        orderNumber: String(data.orderNumber),
        maskedEmail: String(data.maskedEmail ?? ''),
        status: data.status as OrderLookupRecord['status'],
        items: (data.items as OrderLookupRecord['items']) ?? [],
        subtotal: Number(data.subtotal ?? 0),
        deliveryFee: Number(data.deliveryFee ?? 0),
        total: Number(data.total ?? 0),
        depositRequired: Number(data.depositRequired ?? 0),
        amountPaid: Number(data.amountPaid ?? 0),
        balanceRemaining: Number(data.balanceRemaining ?? 0),
        fulfillmentMethod: (data.fulfillmentMethod as 'delivery' | 'collection') ?? 'delivery',
        deliveryCity: data.deliveryCity ? String(data.deliveryCity) : undefined,
        estimatedCompletion: data.estimatedCompletion ? String(data.estimatedCompletion) : undefined,
        publicNote: data.publicNote ? String(data.publicNote) : undefined,
        balanceRequestedAt: data.balanceRequestedAt ? String(data.balanceRequestedAt) : undefined,
        proofCount: Number(data.proofCount ?? 0),
        orderDateIso: String(data.orderDateIso ?? new Date().toISOString()),
        updatedAtIso: new Date().toISOString(),
      },
    };
  } catch {
    return null;
  }
}

export async function syncProofToFirestore(
  proof: OrderProof,
  nextStatus: OrderRecord['status'],
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    batch.set(
      doc(db, 'orders', proof.orderId, 'proofs', proof.id),
      stripUndefined({
        ...proof,
        createdAt: now,
      }),
    );
    if (
      nextStatus === 'Awaiting Deposit Verification' ||
      nextStatus === 'Balance Verification'
    ) {
      batch.update(doc(db, 'orders', proof.orderId), {
        status: nextStatus,
        submittedProofToken: proof.lookupHash,
        updatedAt: now,
      });
      batch.update(doc(db, 'orderLookups', proof.lookupHash), {
        status: nextStatus,
        proofCount: 1,
        updatedAt: now,
      });
    }
    await batch.commit();
  } catch {
    // Non-fatal if order only exists in server store
  }
}

/**
 * Admin-only Firestore synchronization helpers (requires verified Google Admin auth).
 */
export async function seedCatalogueToFirestore(): Promise<void> {
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    for (const d of DEFAULT_DEPARTMENTS) {
      batch.set(doc(db, 'departments', d.id), stripUndefined({ ...d, updatedAt: now }));
    }
    for (const p of DEFAULT_PRODUCTS) {
      batch.set(doc(db, 'products', p.id), stripUndefined({ ...p, updatedAt: now }));
    }
    for (const l of DEFAULT_LEGAL_PAGES) {
      batch.set(doc(db, 'legalPages', l.id), stripUndefined({ ...l, updatedAt: now }));
    }
    for (const t of DEFAULT_EMAIL_TEMPLATES) {
      batch.set(doc(db, 'emailTemplates', t.id), stripUndefined({ ...t, updatedAt: now }));
    }
    batch.set(doc(db, 'storeConfig', 'public'), stripUndefined({ ...DEFAULT_PUBLIC_CONFIG, updatedAt: now }));
    batch.set(doc(db, 'storeConfig', 'banking'), stripUndefined({ ...DEFAULT_BANKING_CONFIG, updatedAt: now }));
    batch.set(
      doc(db, 'storeConfig', 'integrations'),
      stripUndefined({ ...DEFAULT_INTEGRATIONS_CONFIG, updatedAt: now }),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'catalogue/seed');
  }
}

export async function loadFirestoreAdminOrders(): Promise<OrderRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'orders'), limit(100)));
    return snap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      const toIso = (val: unknown) => {
        if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
          return (val as { toDate: () => Date }).toDate().toISOString();
        }
        return typeof val === 'string' ? val : new Date().toISOString();
      };
      return {
        ...(raw as unknown as OrderRecord),
        id: d.id,
        supplierCost: Number(raw.supplierCost ?? 0),
        actualDeliveryCost: Number(raw.actualDeliveryCost ?? 0),
        refundedAmount: Number(raw.refundedAmount ?? 0),
        createdAtIso: toIso(raw.createdAt),
        updatedAtIso: toIso(raw.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function saveProductToFirestore(product: Product, cost?: ProductCost): Promise<void> {
  try {
    await setDoc(
      doc(db, 'products', product.id),
      stripUndefined({ ...product, updatedAt: serverTimestamp() }),
    );
    if (cost) {
      await setDoc(
        doc(db, 'productCosts', product.id),
        stripUndefined({ ...cost, productId: product.id, updatedAt: serverTimestamp() }),
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${product.id}`);
  }
}

export async function deleteProductFromFirestore(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
}

export async function saveDepartmentToFirestore(dept: Department): Promise<void> {
  try {
    await setDoc(
      doc(db, 'departments', dept.id),
      stripUndefined({ ...dept, updatedAt: serverTimestamp() }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `departments/${dept.id}`);
  }
}

export async function saveSupplierToFirestore(supplier: Supplier): Promise<void> {
  try {
    await setDoc(
      doc(db, 'suppliers', supplier.id),
      stripUndefined({ ...supplier, updatedAt: serverTimestamp() }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `suppliers/${supplier.id}`);
  }
}

export async function saveSettingsToFirestore(
  publicConfig: PublicStoreConfig,
  bankingConfig: BankingConfig,
  integrationsConfig: IntegrationsConfig,
): Promise<void> {
  try {
    const now = serverTimestamp();
    const batch = writeBatch(db);
    batch.set(doc(db, 'storeConfig', 'public'), stripUndefined({ ...publicConfig, id: 'public', updatedAt: now }));
    batch.set(doc(db, 'storeConfig', 'banking'), stripUndefined({ ...bankingConfig, id: 'banking', updatedAt: now }));
    batch.set(
      doc(db, 'storeConfig', 'integrations'),
      stripUndefined({ ...integrationsConfig, id: 'integrations', updatedAt: now }),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeConfig');
  }
}

export async function saveLegalPageToFirestore(page: LegalPage): Promise<void> {
  try {
    await setDoc(
      doc(db, 'legalPages', page.id),
      stripUndefined({ ...page, updatedAt: serverTimestamp() }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `legalPages/${page.id}`);
  }
}

export async function saveEmailTemplateToFirestore(tpl: EmailTemplate): Promise<void> {
  try {
    await setDoc(
      doc(db, 'emailTemplates', tpl.id),
      stripUndefined({ ...tpl, updatedAt: serverTimestamp() }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `emailTemplates/${tpl.id}`);
  }
}

export async function recordFirestoreNewsletter(id: string, email: string): Promise<void> {
  try {
    await setDoc(doc(db, 'newsletterSubscribers', id), {
      email: email.trim().toLowerCase(),
      consent: true,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Server endpoint persists regardless
  }
}

export async function recordFirestoreQuote(quote: QuoteRequest): Promise<void> {
  try {
    await setDoc(
      doc(db, 'quoteRequests', quote.id),
      stripUndefined({
        id: quote.id,
        productId: quote.productId,
        productName: quote.productName,
        customerName: quote.customerName,
        customerEmail: quote.customerEmail,
        customerPhone: quote.customerPhone,
        companyName: quote.companyName,
        quantity: quote.quantity,
        details: quote.details,
        status: 'new',
        createdAt: serverTimestamp(),
      }),
    );
  } catch {
    // Server endpoint persists regardless
  }
}

export async function saveFirestorePaymentAndOrder(
  order: OrderRecord,
  payment?: OrderPayment,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    batch.update(doc(db, 'orders', order.id), {
      status: order.status,
      amountPaid: order.amountPaid,
      balanceRemaining: order.balanceRemaining,
      refundedAmount: order.refundedAmount,
      paymentVerified: order.paymentVerified,
      supplierCost: order.supplierCost,
      actualDeliveryCost: order.actualDeliveryCost,
      supplierTracking: order.supplierTracking ?? '',
      estimatedCompletion: order.estimatedCompletion ?? '',
      internalNotes: order.internalNotes ?? '',
      publicNote: order.publicNote ?? '',
      balanceRequestedAt: order.balanceRequestedAt ?? '',
      updatedAt: now,
    });
    const lookupUpdate = {
      status: order.status,
      amountPaid: order.amountPaid,
      balanceRemaining: order.balanceRemaining,
      estimatedCompletion: order.estimatedCompletion ?? '',
      publicNote: order.publicNote ?? '',
      balanceRequestedAt: order.balanceRequestedAt ?? '',
      updatedAt: now,
    };
    batch.update(doc(db, 'orderLookups', order.lookupHash), lookupUpdate);
    if (order.trackingCodeHash) {
      batch.update(doc(db, 'orderLookups', order.trackingCodeHash), lookupUpdate);
    }
    if (payment) {
      batch.set(
        doc(db, 'orders', order.id, 'payments', payment.id),
        stripUndefined({ ...payment, createdAt: now }),
      );
    }
    await batch.commit();
  } catch {
    // Handled if order exists solely in local Node store
  }
}
