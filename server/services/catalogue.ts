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
import {
  isProductVisibleOnStorefront,
  isSafeUrl,
  computeInventoryAdjustment,
} from '../../src/utils/commerce.ts';

const ORDER_MODES = new Set(['personalised_preorder', 'standard', 'custom_quote']);
const AVAILABILITIES = new Set(['available', 'preorder', 'low_stock', 'out_of_stock', 'archived']);
const FIELD_TYPES = new Set(['text', 'select', 'date', 'textarea', 'thread_colour']);
const MONOGRAM_STYLES = new Set(['laurel', 'classic', 'script', 'minimal', 'none']);
const HEX_COLOUR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const PRODUCT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;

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

function cleanString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function readOptionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
}

function sanitiseStringList(input: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const raw of input) {
    if (out.length >= maxItems) break;
    const value = cleanString(raw, maxLength);
    if (value && !out.includes(value)) out.push(value);
  }
  return out;
}

function sanitiseColours(input: unknown): Product["colours"] {
  if (!Array.isArray(input)) return [];
  const out: Product["colours"] = [];
  for (const raw of input.slice(0, 30)) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Record<string, unknown>;
    const name = cleanString(entry.name, 80);
    if (!name) continue;
    const hexRaw = cleanString(entry.hex, 20);
    const hex = HEX_COLOUR.test(hexRaw) ? hexRaw : '#17233C';
    const toneRaw = cleanString(entry.fabricTone, 20);
    const fabricTone =
      toneRaw === 'dark' || toneRaw === 'light' || toneRaw === 'neutral' ? toneRaw : undefined;
    out.push({ name, hex, ...(fabricTone ? { fabricTone } : {}) });
  }
  return out;
}

function sanitisePersonalisationFields(input: unknown): Product['personalisationFields'] {
  if (!Array.isArray(input)) return [];
  const out: Product['personalisationFields'] = [];
  const seenKeys = new Set<string>();
  for (const raw of input.slice(0, 40)) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Record<string, unknown>;
    const label = cleanString(entry.label, 100);
    if (!label) continue;

    const baseKey =
      cleanString(entry.key, 60)
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '') || `field_${out.length + 1}`;
    let key = baseKey;
    let suffix = 2;
    while (seenKeys.has(key)) {
      key = `${baseKey}_${suffix}`;
      suffix += 1;
    }
    seenKeys.add(key);

    const typeRaw = cleanString(entry.type, 30);
    const type = (FIELD_TYPES.has(typeRaw) ? typeRaw : 'text') as Product['personalisationFields'][number]['type'];
    const field: Product['personalisationFields'][number] = {
      key,
      label,
      type,
      required: entry.required === true,
    };

    if (type === 'text' || type === 'textarea' || type === 'date') {
      const maxLength = readOptionalNumber(entry.maxLength);
      if (maxLength !== undefined && Number.isFinite(maxLength)) {
        field.maxLength = Math.min(300, Math.max(1, Math.floor(maxLength)));
      }
      const placeholder = cleanString(entry.placeholder, 200);
      if (placeholder) field.placeholder = placeholder;
    }

    const helperText = cleanString(entry.helperText, 200);
    if (helperText) field.helperText = helperText;

    if (type === 'select') {
      field.options = sanitiseStringList(entry.options, 50, 100);
    }
    if (type === 'thread_colour') {
      const options = Array.isArray(entry.threadOptions) ? entry.threadOptions : [];
      const threads: Array<{ name: string; hex: string }> = [];
      for (const rawThread of options.slice(0, 30)) {
        if (!rawThread || typeof rawThread !== 'object') continue;
        const threadEntry = rawThread as Record<string, unknown>;
        const name = cleanString(threadEntry.name, 80);
        if (!name) continue;
        const hexRaw = cleanString(threadEntry.hex, 20);
        threads.push({ name, hex: HEX_COLOUR.test(hexRaw) ? hexRaw : '#A9894C' });
      }
      field.threadOptions = threads;
    }

    out.push(field);
  }
  return out;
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
      products: products.filter((product) => isProductVisibleOnStorefront(product)),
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

  async saveProduct(
    product: Product,
    cost: ProductCost | undefined,
    actor: string,
  ): Promise<{ product: Product; cost: ProductCost | null }> {
    if (!product || typeof product !== 'object') {
      throw new StoreError(400, 'Valid product payload required.');
    }
    const id = String(product.id ?? '').trim();
    if (!PRODUCT_ID_PATTERN.test(id)) {
      throw new StoreError(400, 'Valid product identifier required.');
    }

    const name = cleanString(product.name, 140);
    if (!name) throw new StoreError(400, 'Product name is required.');

    const orderModeRaw = cleanString(product.orderMode, 40);
    if (!ORDER_MODES.has(orderModeRaw)) {
      throw new StoreError(400, 'Product order mode is invalid.');
    }
    const orderMode = orderModeRaw as Product['orderMode'];

    const availabilityRaw = cleanString(product.availability, 40);
    if (!AVAILABILITIES.has(availabilityRaw)) {
      throw new StoreError(400, 'Product availability value is invalid.');
    }
    const availability = availabilityRaw as Product['availability'];

    const existingRaw = await this.store.get(`products/${id}`);
    const existing = (existingRaw as unknown as Product) ?? null;

    const statusInput = product.status;
    if (statusInput !== undefined && statusInput !== 'draft' && statusInput !== 'published') {
      throw new StoreError(400, 'Product status must be draft or published.');
    }
    const status: 'draft' | 'published' =
      statusInput ?? (existing?.status === 'draft' ? 'draft' : 'published');

    const priceRaw = product.price;
    const priceNumber = Number(priceRaw);
    if (
      priceRaw === undefined ||
      priceRaw === null ||
      !Number.isFinite(priceNumber) ||
      priceNumber < 0
    ) {
      throw new StoreError(400, 'Retail price must be a valid amount of R0 or more.');
    }
    const price = roundMoney(priceNumber);
    if (status === 'published' && orderMode !== 'custom_quote' && price <= 0) {
      throw new StoreError(
        400,
        'Published products need a retail price greater than R0. Save the product as a draft until pricing is ready.',
      );
    }

    let promotionalPrice: number | undefined;
    const promoNumber = readOptionalNumber(product.promotionalPrice);
    if (promoNumber !== undefined) {
      if (orderMode === 'custom_quote') {
        throw new StoreError(400, 'Promotional pricing is not available on custom quotation products.');
      }
      if (!Number.isFinite(promoNumber) || promoNumber <= 0) {
        throw new StoreError(400, 'Promotional price must be greater than R0.');
      }
      const roundedPromo = roundMoney(promoNumber);
      if (roundedPromo >= price) {
        throw new StoreError(400, 'Promotional price must be lower than the retail price.');
      }
      promotionalPrice = roundedPromo;
    }

    let depositPercentage: number | undefined;
    const depositNumber = readOptionalNumber(product.depositPercentage);
    if (depositNumber !== undefined) {
      if (!Number.isFinite(depositNumber) || depositNumber < 0 || depositNumber > 100) {
        throw new StoreError(400, 'Deposit percentage must be between 0 and 100.');
      }
      depositPercentage = roundMoney(depositNumber);
    }

    const rawImages = Array.isArray(product.images) ? product.images : [];
    if (rawImages.length > 12) {
      throw new StoreError(400, 'A product can have at most 12 photographs.');
    }
    const images: string[] = [];
    for (const rawImage of rawImages) {
      const image = cleanString(rawImage, 1000);
      if (!image) continue;
      if (!isSafeUrl(image)) {
        throw new StoreError(
          400,
          'Product photographs must use https://, http://, or a site-relative image path.',
        );
      }
      if (!images.includes(image)) images.push(image);
    }

    const monogramRaw = cleanString(product.monogramPreviewStyle, 20);
    const monogramPreviewStyle = MONOGRAM_STYLES.has(monogramRaw)
      ? (monogramRaw as Product['monogramPreviewStyle'])
      : 'classic';

    const nowIso = new Date().toISOString();
    const createdAtIso =
      typeof existing?.createdAtIso === 'string' && !Number.isNaN(Date.parse(existing.createdAtIso))
        ? existing.createdAtIso
        : typeof product.createdAtIso === 'string' && !Number.isNaN(Date.parse(product.createdAtIso))
          ? product.createdAtIso
          : nowIso;

    const slugSource = cleanString(product.slug, 120) || name;
    const slug =
      slugSource
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '') || id.toLowerCase();

    const skuFallback = id.toUpperCase().slice(0, 60);
    const cleanProduct: Product = {
      id,
      slug: slug.slice(0, 120),
      sku: cleanString(product.sku, 60) || skuFallback,
      name,
      departmentId: cleanString(product.departmentId, 80),
      subcategory: cleanString(product.subcategory, 120),
      shortDescription: cleanString(product.shortDescription, 400),
      description: cleanString(product.description, 8000),
      price,
      ...(promotionalPrice !== undefined ? { promotionalPrice } : {}),
      orderMode,
      ...(depositPercentage !== undefined ? { depositPercentage } : {}),
      status,
      images,
      colours: sanitiseColours(product.colours),
      sizes: sanitiseStringList(product.sizes, 30, 60),
      personalisationEnabled: product.personalisationEnabled === true,
      personalisationFields: sanitisePersonalisationFields(product.personalisationFields),
      leadTimeLabel: cleanString(product.leadTimeLabel, 160) || 'Lead time confirmed on order',
      ...(cleanString(product.processingTime, 120)
        ? { processingTime: cleanString(product.processingTime, 120) }
        : {}),
      ...(cleanString(product.deliveryTimeEstimate, 120)
        ? { deliveryTimeEstimate: cleanString(product.deliveryTimeEstimate, 120) }
        : {}),
      availability,
      stockQuantity: Math.max(0, Math.floor(Number(product.stockQuantity) || 0)),
      lowStockThreshold: Math.max(0, Math.floor(Number(product.lowStockThreshold) || 0)),
      trackInventory: product.trackInventory === true,
      featured: product.featured === true,
      bestSeller: product.bestSeller === true,
      readyToShip: product.readyToShip === true,
      collectionEligible: product.collectionEligible !== false,
      isSample: product.isSample === true,
      monogramPreviewStyle,
      createdAtIso,
      updatedAtIso: nowIso,
    };

    let cleanCost: Record<string, unknown> | null = null;
    if (cost && typeof cost === 'object') {
      const costEntry = cost as unknown as Record<string, unknown>;
      const supplierProductUrl = cleanString(costEntry.supplierProductUrl, 500);
      if (supplierProductUrl && !isSafeUrl(supplierProductUrl)) {
        throw new StoreError(400, 'Supplier product URL must be a valid URL.');
      }
      const unitCostRaw = Number(costEntry.unitCost);
      const shippingRaw = Number(costEntry.estimatedShippingCost);
      cleanCost = cleanData({
        productId: id,
        supplierId: cleanString(costEntry.supplierId, 80),
        supplierProductUrl,
        supplierSku: cleanString(costEntry.supplierSku, 100),
        unitCost: Number.isFinite(unitCostRaw) ? roundMoney(Math.max(0, unitCostRaw)) : 0,
        estimatedShippingCost: Number.isFinite(shippingRaw)
          ? roundMoney(Math.max(0, shippingRaw))
          : 0,
        notes: cleanString(costEntry.notes, 600),
        updatedAtIso: nowIso,
      }) as Record<string, unknown>;
    }

    await this.store.runTransaction(async (tx) => {
      tx.set(`products/${id}`, cleanData(cleanProduct));
      if (cleanCost) tx.set(`productCosts/${id}`, cleanCost);
    });

    await this.recordAdminAudit({
      actor,
      action: 'product_saved',
      entity: 'products',
      entityId: id,
      summary: `Product "${cleanProduct.name}" saved as ${status}.`,
    });

    const storedCost = cost ? await this.store.get(`productCosts/${id}`) : null;
    return {
      product: cleanProduct,
      cost: (storedCost as unknown as ProductCost) ?? null,
    };
  }

  async deleteProduct(productId: string, actor: string): Promise<void> {
    const orders = await this.store.list('orders', { limit: 5000 });
    for (const snapshot of orders) {
      const items = Array.isArray(snapshot.data.items) ? snapshot.data.items : [];
      const referenced = items.some(
        (item) =>
          item &&
          typeof item === 'object' &&
          String((item as Record<string, unknown>).productId ?? '') === productId,
      );
      if (referenced) {
        throw new StoreError(
          409,
          'This product appears in existing customer orders and cannot be permanently deleted. Archive it instead to preserve order history.',
        );
      }
    }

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

    const safePublicInput: Partial<PublicStoreConfig> = { ...(input.publicConfig ?? {}) };
    const logoFields: Array<[keyof PublicStoreConfig, string]> = [
      ['logoUrl', 'Header logo'],
      ['logoLightUrl', 'Footer light logo'],
      ['faviconUrl', 'Browser favicon'],
    ];
    for (const [key, label] of logoFields) {
      if (!(key in safePublicInput)) continue;
      const rawValue = safePublicInput[key];
      const text = typeof rawValue === 'string' ? rawValue.trim() : '';
      if (!text) {
        (safePublicInput as Record<string, unknown>)[key] = '';
        continue;
      }
      if (typeof rawValue !== 'string' || text.length > 1000 || !isSafeUrl(text)) {
        throw new StoreError(
          400,
          `${label} must be a valid https://, http://, or site-relative image URL.`,
        );
      }
      (safePublicInput as Record<string, unknown>)[key] = text;
    }

    const publicConfig: PublicStoreConfig = {
      ...merge(DEFAULT_PUBLIC_CONFIG, storedPublic),
      ...safePublicInput,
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
