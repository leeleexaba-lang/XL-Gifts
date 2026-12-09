import crypto from 'node:crypto';
import { DocumentStore, StoreError } from '../store/types.ts';
import { cleanData } from '../store/clean.ts';
import { sha256HexServer } from '../security.ts';
import {
  BankingConfig,
  Department,
  EmailTemplate,
  IntegrationsConfig,
  LegalPage,
  Product,
  ProductCost,
  PublicStoreConfig,
  QuoteRequest,
  Supplier,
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
import { computeInventoryAdjustment } from '../../src/utils/commerce.ts';

export interface StorefrontPayload {
  departments: Department[];
  products: Product[];
  publicConfig: PublicStoreConfig;
  bankingConfig: BankingConfig;
  legalPages: LegalPage[];
}

export interface AdminStatePayload extends StorefrontPayload {
  productCosts: Record<string, ProductCost>;
  suppliers: Supplier[];
  orders: Awaited<ReturnType<import('./orders.ts').OrderService['listOrders']>>;
  integrationsConfig: IntegrationsConfig;
  emailTemplates: EmailTemplate[];
  quoteRequests: QuoteRequest[];
  newsletterCount: number;
}

function merge<T extends { id: string }>(defaults: T, stored: Record<string, unknown> | null): T {
  if (!stored) return structuredClone(defaults);
  return { ...structuredClone(defaults), ...(stored as Partial<T>) } as T;
}

function bySortOrder(a: Department, b: Department): number {
  return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
}

export class CatalogueService {
  constructor(private readonly store: DocumentStore) {}

  /**
   * Seeds the catalogue exactly once on a brand-new database so a fresh
   * Firebase project has a working storefront. Existing documents are never
   * overwritten.
   */
  async ensureSeeded(): Promise<boolean> {
    const existing = await this.store.list('products', { limit: 1 });
    if (existing.length > 0) return false;

    const nowIso = new Date().toISOString();
    await this.store.runTransaction(async (tx) => {
      // Read and write the same sentinel inside the transaction so two
      // concurrent first-boot instances cannot both seed the catalogue.
      const check = await tx.get('system/catalogue-seeded');
      if (check) return;
      for (const dept of DEFAULT_DEPARTMENTS) {
        tx.set(`departments/${dept.id}`, cleanData({ ...dept, updatedAt: nowIso }));
      }
      for (const product of DEFAULT_PRODUCTS) {
        tx.set(`products/${product.id}`, cleanData({ ...product, updatedAt: nowIso }));
      }
      for (const page of DEFAULT_LEGAL_PAGES) {
        tx.set(`legalPages/${page.id}`, cleanData({ ...page, updatedAt: nowIso }));
      }
      for (const template of DEFAULT_EMAIL_TEMPLATES) {
        tx.set(`emailTemplates/${template.id}`, cleanData({ ...template, updatedAt: nowIso }));
      }
      tx.set('storeConfig/public', cleanData({ ...DEFAULT_PUBLIC_CONFIG, updatedAt: nowIso }));
      tx.set('storeConfig/banking', cleanData({ ...DEFAULT_BANKING_CONFIG, updatedAt: nowIso }));
      tx.set('storeConfig/integrations', cleanData({ ...DEFAULT_INTEGRATIONS_CONFIG, updatedAt: nowIso }));
      tx.set('system/catalogue-seeded', { seededAtIso: nowIso, source: 'defaults' });
    });
    return true;
  }

  private async readCollection<T>(name: string, limit = 500): Promise<T[]> {
    const snapshots = await this.store.list(name, { limit });
    return snapshots.map((snapshot) => snapshot.data as unknown as T);
  }

  async bootstrap(): Promise<StorefrontPayload> {
    const [departments, products, publicConfigRaw, bankingRaw, legalPages] = await Promise.all([
      this.readCollection<Department>('departments'),
      this.readCollection<Product>('products', 1000),
      this.store.get('storeConfig/public'),
      this.store.get('storeConfig/banking'),
      this.readCollection<LegalPage>('legalPages'),
    ]);

    return {
      departments: departments.filter((dept) => dept.active).sort(bySortOrder),
      products: products.filter((product) => product.availability !== 'archived'),
      publicConfig: merge(DEFAULT_PUBLIC_CONFIG, publicConfigRaw),
      bankingConfig: merge(DEFAULT_BANKING_CONFIG, bankingRaw),
      legalPages,
    };
  }

  async adminState(): Promise<{
    departments: Department[];
    products: Product[];
    productCosts: Record<string, ProductCost>;
    suppliers: Supplier[];
    publicConfig: PublicStoreConfig;
    bankingConfig: BankingConfig;
    integrationsConfig: IntegrationsConfig;
    legalPages: LegalPage[];
    emailTemplates: EmailTemplate[];
    quoteRequests: QuoteRequest[];
    newsletterCount: number;
  }> {
    const [
      departments,
      products,
      costs,
      suppliers,
      publicConfig,
      bankingConfig,
      integrationsConfig,
      legalPages,
      emailTemplates,
      quoteRequests,
      newsletter,
    ] = await Promise.all([
      this.readCollection<Department>('departments'),
      this.readCollection<Product>('products', 1000),
      this.readCollection<ProductCost>('productCosts'),
      this.readCollection<Supplier>('suppliers'),
      this.store.get('storeConfig/public'),
      this.store.get('storeConfig/banking'),
      this.store.get('storeConfig/integrations'),
      this.readCollection<LegalPage>('legalPages'),
      this.readCollection<EmailTemplate>('emailTemplates'),
      this.readCollection<QuoteRequest>('quoteRequests'),
      this.store.list('newsletterSubscribers', { limit: 5000 }),
    ]);

    const productCosts: Record<string, ProductCost> = {};
    for (const cost of costs) productCosts[cost.productId] = cost;

    return {
      departments: departments.sort(bySortOrder),
      products,
      productCosts,
      suppliers,
      publicConfig: merge(DEFAULT_PUBLIC_CONFIG, publicConfig),
      bankingConfig: merge(DEFAULT_BANKING_CONFIG, bankingConfig),
      integrationsConfig: merge(DEFAULT_INTEGRATIONS_CONFIG, integrationsConfig),
      legalPages,
      emailTemplates,
      quoteRequests: quoteRequests.sort((a, b) =>
        String(b.createdAtIso ?? '').localeCompare(String(a.createdAtIso ?? '')),
      ),
      newsletterCount: newsletter.length,
    };
  }

  async recordAdminAudit(input: {
    actor: string;
    action: string;
    entity: string;
    entityId: string;
    summary: string;
  }): Promise<void> {
    const id = `alog_${crypto.randomBytes(8).toString('hex')}`;
    await this.store.set(
      `adminAuditLogs/${id}`,
      cleanData({
        id,
        ...input,
        createdAtIso: new Date().toISOString(),
      }),
    );
  }

  async saveProduct(product: Product, cost: ProductCost | undefined, actor: string): Promise<{ product: Product; cost: ProductCost | null }> {
    if (!product || typeof product.name !== 'string' || !product.name.trim()) {
      throw new StoreError(400, 'Valid product payload required.');
    }
    const id = String(product.id);
    const clean = cleanData({ ...product, id, updatedAtIso: new Date().toISOString() });

    await this.store.runTransaction(async (tx) => {
      const existing = await tx.get(`products/${id}`);
      tx.set(`products/${id}`, clean);
      if (cost && typeof cost === 'object') {
        tx.set(
          `productCosts/${id}`,
          cleanData({
            productId: id,
            supplierId: String(cost.supplierId ?? '').slice(0, 80),
            supplierProductUrl: String(cost.supplierProductUrl ?? '').slice(0, 500),
            supplierSku: String(cost.supplierSku ?? '').slice(0, 100),
            unitCost: Math.max(0, Number(cost.unitCost) || 0),
            estimatedShippingCost: Math.max(0, Number(cost.estimatedShippingCost) || 0),
            notes: String(cost.notes ?? '').slice(0, 600),
            updatedAtIso: new Date().toISOString(),
          }),
        );
      }
      void existing;
    });

    await this.recordAdminAudit({
      actor,
      action: 'product_saved',
      entity: 'products',
      entityId: id,
      summary: `Product "${product.name}" saved.`,
    });

    const storedCost = cost ? await this.store.get(`productCosts/${id}`) : null;
    return { product: product, cost: (storedCost as unknown as ProductCost) ?? null };
  }

  async deleteProduct(productId: string, actor: string): Promise<void> {
    await this.store.runTransaction(async (tx) => {
      tx.delete(`products/${productId}`);
      tx.delete(`productCosts/${productId}`);
    });
    await this.recordAdminAudit({
      actor,
      action: 'product_deleted',
      entity: 'products',
      entityId: productId,
      summary: `Product ${productId} deleted.`,
    });
  }

  async saveDepartment(department: Department, actor: string): Promise<Department> {
    if (!department || typeof department.name !== 'string' || !department.name.trim()) {
      throw new StoreError(400, 'Department name required.');
    }
    const clean = cleanData({ ...department, updatedAtIso: new Date().toISOString() });
    await this.store.set(`departments/${department.id}`, clean);
    await this.recordAdminAudit({
      actor,
      action: 'department_saved',
      entity: 'departments',
      entityId: department.id,
      summary: `Department "${department.name}" saved.`,
    });
    return department;
  }

  async deleteDepartment(departmentId: string, actor: string): Promise<void> {
    await this.store.delete(`departments/${departmentId}`);
    await this.recordAdminAudit({
      actor,
      action: 'department_deleted',
      entity: 'departments',
      entityId: departmentId,
      summary: `Department ${departmentId} deleted.`,
    });
  }

  async saveSupplier(supplier: Supplier, actor: string): Promise<Supplier> {
    if (!supplier || typeof supplier.name !== 'string' || !supplier.name.trim()) {
      throw new StoreError(400, 'Supplier name required.');
    }
    const clean = cleanData({ ...supplier, updatedAtIso: new Date().toISOString() });
    await this.store.set(`suppliers/${supplier.id}`, clean);
    await this.recordAdminAudit({
      actor,
      action: 'supplier_saved',
      entity: 'suppliers',
      entityId: supplier.id,
      summary: `Supplier "${supplier.name}" saved.`,
    });
    return supplier;
  }

  async deleteSupplier(supplierId: string, actor: string): Promise<void> {
    await this.store.delete(`suppliers/${supplierId}`);
    await this.recordAdminAudit({
      actor,
      action: 'supplier_deleted',
      entity: 'suppliers',
      entityId: supplierId,
      summary: `Supplier ${supplierId} deleted.`,
    });
  }

  async saveSettings(
    input: {
      publicConfig?: Partial<PublicStoreConfig>;
      bankingConfig?: Partial<BankingConfig>;
      integrationsConfig?: Partial<IntegrationsConfig>;
    },
    actor: string,
  ): Promise<{
    publicConfig: PublicStoreConfig;
    bankingConfig: BankingConfig;
    integrationsConfig: IntegrationsConfig;
  }> {
    const [storedPublic, storedBanking, storedIntegrations] = await Promise.all([
      this.store.get('storeConfig/public'),
      this.store.get('storeConfig/banking'),
      this.store.get('storeConfig/integrations'),
    ]);

    const publicConfig: PublicStoreConfig = {
      ...merge(DEFAULT_PUBLIC_CONFIG, storedPublic),
      ...(input.publicConfig ?? {}),
      id: 'public',
      currency: 'ZAR',
    };
    const bankingConfig: BankingConfig = {
      ...merge(DEFAULT_BANKING_CONFIG, storedBanking),
      ...(input.bankingConfig ?? {}),
      id: 'banking',
    };
    const integrationsConfig: IntegrationsConfig = {
      ...merge(DEFAULT_INTEGRATIONS_CONFIG, storedIntegrations),
      ...(input.integrationsConfig ?? {}),
      id: 'integrations',
    };

    const nowIso = new Date().toISOString();
    await this.store.runTransaction(async (tx) => {
      tx.set('storeConfig/public', cleanData({ ...publicConfig, updatedAtIso: nowIso }));
      tx.set('storeConfig/banking', cleanData({ ...bankingConfig, updatedAtIso: nowIso }));
      tx.set('storeConfig/integrations', cleanData({ ...integrationsConfig, updatedAtIso: nowIso }));
    });

    await this.recordAdminAudit({
      actor,
      action: 'settings_saved',
      entity: 'storeConfig',
      entityId: 'public',
      summary: 'Store, banking and integration settings updated.',
    });

    return { publicConfig, bankingConfig, integrationsConfig };
  }

  async saveLegalPage(page: LegalPage, actor: string): Promise<LegalPage> {
    if (!page || typeof page.title !== 'string' || typeof page.content !== 'string') {
      throw new StoreError(400, 'Valid legal page title and content required.');
    }
    await this.store.set(
      `legalPages/${page.id}`,
      cleanData({ ...page, updatedAtIso: new Date().toISOString() }),
    );
    await this.recordAdminAudit({
      actor,
      action: 'legal_page_saved',
      entity: 'legalPages',
      entityId: page.id,
      summary: `Legal page "${page.title}" saved.`,
    });
    return page;
  }

  async saveEmailTemplate(template: EmailTemplate, actor: string): Promise<EmailTemplate> {
    if (!template || typeof template.subject !== 'string' || typeof template.body !== 'string') {
      throw new StoreError(400, 'Valid template subject and body required.');
    }
    await this.store.set(
      `emailTemplates/${template.id}`,
      cleanData({ ...template, updatedAtIso: new Date().toISOString() }),
    );
    await this.recordAdminAudit({
      actor,
      action: 'email_template_saved',
      entity: 'emailTemplates',
      entityId: template.id,
      summary: `Template "${template.name ?? template.id}" saved.`,
    });
    return template;
  }

  async addQuoteRequest(
    input: Omit<QuoteRequest, 'id' | 'status' | 'createdAtIso'>,
  ): Promise<QuoteRequest> {
    const quote: QuoteRequest = {
      ...input,
      id: `qt_${crypto.randomBytes(6).toString('hex')}`,
      status: 'new',
      createdAtIso: new Date().toISOString(),
    };
    await this.store.set(`quoteRequests/${quote.id}`, cleanData(quote));
    return quote;
  }

  async updateQuoteStatus(
    quoteId: string,
    status: QuoteRequest['status'],
    actor: string,
  ): Promise<QuoteRequest> {
    const raw = await this.store.get(`quoteRequests/${quoteId}`);
    if (!raw) throw new StoreError(404, 'Quote request not found.');
    const quote = { ...(raw as unknown as QuoteRequest), status };
    await this.store.set(`quoteRequests/${quoteId}`, cleanData(quote));
    await this.recordAdminAudit({
      actor,
      action: 'quote_status_changed',
      entity: 'quoteRequests',
      entityId: quoteId,
      summary: `Quote marked ${status}.`,
    });
    return quote;
  }

  async subscribeNewsletter(email: string): Promise<void> {
    const id = `nl_${sha256HexServer(email).slice(0, 32)}`;
    const existing = await this.store.get(`newsletterSubscribers/${id}`);
    if (existing) return;
    await this.store.set(
      `newsletterSubscribers/${id}`,
      cleanData({ email, consent: true, subscribedAtIso: new Date().toISOString() }),
    );
  }

  async bulkInventoryUpdate(
    updates: Array<{ sku: string; stockQuantity: number; lowStockThreshold?: number; price?: number }>,
    actor: string,
  ): Promise<{ updatedCount: number; products: Product[] }> {
    const products = await this.readCollection<Product>('products', 1000);
    let updatedCount = 0;

    await this.store.runTransaction(async (tx) => {
      for (const row of updates) {
        const product = products.find(
          (entry) => entry.sku.toLowerCase() === String(row.sku ?? '').trim().toLowerCase(),
        );
        if (!product) continue;

        const next = { ...product };
        if (typeof row.lowStockThreshold === 'number' && Number.isFinite(row.lowStockThreshold)) {
          next.lowStockThreshold = Math.max(0, Math.floor(row.lowStockThreshold));
        }
        if (typeof row.price === 'number' && Number.isFinite(row.price) && row.price >= 0) {
          next.price = Math.round(row.price * 100) / 100;
        }
        const delta = Math.floor(Number(row.stockQuantity)) - product.stockQuantity;
        const adjustment = computeInventoryAdjustment(product, delta);
        next.stockQuantity = adjustment.stockQuantity;
        next.availability = adjustment.availability;
        tx.set(`products/${product.id}`, cleanData({ ...next, updatedAtIso: new Date().toISOString() }));
        updatedCount += 1;
      }
    });

    if (updatedCount > 0) {
      await this.recordAdminAudit({
        actor,
        action: 'inventory_bulk_updated',
        entity: 'products',
        entityId: 'bulk',
        summary: `${updatedCount} SKU(s) updated from CSV.`,
      });
    }

    return { updatedCount, products: await this.readCollection<Product>('products', 1000) };
  }

  async applyInventoryWebhook(
    items: Array<{ sku?: unknown; stockQuantity?: unknown }>,
  ): Promise<number> {
    const products = await this.readCollection<Product>('products', 1000);
    let updated = 0;

    await this.store.runTransaction(async (tx) => {
      for (const item of items) {
        const product = products.find(
          (entry) => entry.sku.toLowerCase() === String(item?.sku ?? '').trim().toLowerCase(),
        );
        if (!product || !Number.isFinite(Number(item?.stockQuantity))) continue;
        const target = Math.max(0, Math.floor(Number(item.stockQuantity)));
        const adjustment = computeInventoryAdjustment(product, target - product.stockQuantity);
        tx.set(
          `products/${product.id}`,
          cleanData({
            ...product,
            stockQuantity: adjustment.stockQuantity,
            availability: adjustment.availability,
            updatedAtIso: new Date().toISOString(),
          }),
        );
        updated += 1;
      }
    });

    return updated;
  }

  async findEmailTemplate(templateId: string): Promise<EmailTemplate | null> {
    const raw = await this.store.get(`emailTemplates/${templateId}`);
    return raw ? (raw as unknown as EmailTemplate) : null;
  }
}
