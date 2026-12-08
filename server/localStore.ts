import fs from 'node:fs';
import path from 'node:path';
import {
  BankingConfig,
  Department,
  EmailTemplate,
  IntegrationsConfig,
  LegalPage,
  OrderLookupRecord,
  OrderRecord,
  Product,
  ProductCost,
  PublicStoreConfig,
  QuoteRequest,
  Supplier,
} from '../src/types/domain';
import {
  DEFAULT_BANKING_CONFIG,
  DEFAULT_DEPARTMENTS,
  DEFAULT_EMAIL_TEMPLATES,
  DEFAULT_INTEGRATIONS_CONFIG,
  DEFAULT_LEGAL_PAGES,
  DEFAULT_PRODUCTS,
  DEFAULT_PUBLIC_CONFIG,
} from '../src/data/seedData';

export interface ProofAccessRecord {
  fileId: string;
  orderNumber: string;
  lookupHash: string;
  trackingCodeHash?: string;
  mimeType: string;
  fileName: string;
  uploadedAtIso: string;
}

export interface PersistedServerState {
  orderSequence: number;
  adminPasswordHash: string | null;
  adminClaimedEmail: string | null;
  idempotencyMap: Record<string, { orderId: string; orderNumber: string; createdAt: number }>;
  paymentIdempotencySet: string[];
  proofAccess: Record<string, ProofAccessRecord>;
  departments: Department[];
  products: Product[];
  productCosts: Record<string, ProductCost>;
  suppliers: Supplier[];
  orders: OrderRecord[];
  lookups: Record<string, OrderLookupRecord>;
  publicConfig: PublicStoreConfig;
  bankingConfig: BankingConfig;
  integrationsConfig: IntegrationsConfig;
  legalPages: LegalPage[];
  emailTemplates: EmailTemplate[];
  quoteRequests: QuoteRequest[];
  newsletterEmails: Array<{ email: string; subscribedAtIso: string }>;
}

const DATA_ROOT = path.resolve(process.cwd(), 'server-data');
export const PROOFS_DIR = path.resolve(DATA_ROOT, 'uploads', 'proofs');
export const PRODUCT_IMAGES_DIR = path.resolve(DATA_ROOT, 'uploads', 'products');
const STATE_FILE = path.resolve(DATA_ROOT, 'store.json');

function ensureDirs(): void {
  fs.mkdirSync(PROOFS_DIR, { recursive: true });
  fs.mkdirSync(PRODUCT_IMAGES_DIR, { recursive: true });
}

function createInitialState(): PersistedServerState {
  return {
    orderSequence: 0,
    adminPasswordHash: null,
    adminClaimedEmail: null,
    idempotencyMap: {},
    paymentIdempotencySet: [],
    proofAccess: {},
    departments: structuredClone(DEFAULT_DEPARTMENTS),
    products: structuredClone(DEFAULT_PRODUCTS),
    productCosts: {},
    suppliers: [],
    orders: [],
    lookups: {},
    publicConfig: structuredClone(DEFAULT_PUBLIC_CONFIG),
    bankingConfig: structuredClone(DEFAULT_BANKING_CONFIG),
    integrationsConfig: structuredClone(DEFAULT_INTEGRATIONS_CONFIG),
    legalPages: structuredClone(DEFAULT_LEGAL_PAGES),
    emailTemplates: structuredClone(DEFAULT_EMAIL_TEMPLATES),
    quoteRequests: [],
    newsletterEmails: [],
  };
}

let cachedState: PersistedServerState | null = null;

export function readServerState(): PersistedServerState {
  ensureDirs();
  if (cachedState) return cachedState;

  if (fs.existsSync(STATE_FILE)) {
    try {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedServerState>;
      const initial = createInitialState();
      cachedState = {
        ...initial,
        ...parsed,
        publicConfig: { ...initial.publicConfig, ...(parsed.publicConfig ?? {}) },
        bankingConfig: { ...initial.bankingConfig, ...(parsed.bankingConfig ?? {}) },
        integrationsConfig: { ...initial.integrationsConfig, ...(parsed.integrationsConfig ?? {}) },
      };
      return cachedState;
    } catch {
      cachedState = createInitialState();
      return cachedState;
    }
  }

  cachedState = createInitialState();
  writeServerState(cachedState);
  return cachedState;
}

export function writeServerState(state: PersistedServerState): void {
  ensureDirs();
  cachedState = state;
  const tmpFile = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, STATE_FILE);
}

export function allocateNextOrderNumber(state: PersistedServerState): string {
  state.orderSequence = (state.orderSequence || 0) + 1;
  return `XL-${String(state.orderSequence).padStart(6, '0')}`;
}
