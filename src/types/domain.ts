export const ORDER_STATUSES = [
  'Awaiting Deposit',
  'Awaiting Deposit Verification',
  'Deposit Confirmed',
  'Supplier Order Pending',
  'Ordered from Supplier',
  'Supplier Processing',
  'In Transit',
  'Received by Store',
  'Ready for Collection/Dispatch',
  'Balance Due',
  'Balance Verification',
  'Paid in Full',
  'Dispatched',
  'Completed',
  'Cancelled',
  'Refund Pending',
  'Refunded',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type ProductOrderMode = 'personalised_preorder' | 'standard' | 'custom_quote';

export type ProductAvailability =
  | 'available'
  | 'preorder'
  | 'low_stock'
  | 'out_of_stock'
  | 'archived';

export type FulfillmentMethod = 'delivery' | 'collection';

export type PersonalisationFieldType = 'text' | 'select' | 'date' | 'textarea' | 'thread_colour';

export interface ThreadColourOption {
  name: string;
  hex: string;
}

export interface ProductColourOption {
  name: string;
  hex: string;
  fabricTone?: 'dark' | 'light' | 'neutral';
}

export interface PersonalisationField {
  key: string;
  label: string;
  type: PersonalisationFieldType;
  required: boolean;
  maxLength?: number;
  placeholder?: string;
  helperText?: string;
  options?: string[];
  threadOptions?: ThreadColourOption[];
}

export interface Department {
  id: string;
  slug: string;
  name: string;
  description: string;
  editorialNote?: string;
  heroImage?: string;
  subcategories: string[];
  sortOrder: number;
  active: boolean;
  featured?: boolean;
}

export interface Product {
  id: string;
  slug: string;
  sku: string;
  name: string;
  departmentId: string;
  subcategory: string;
  shortDescription: string;
  description: string;
  price: number;
  /** Optional promotional selling price. When valid (< price) it is the price charged. */
  promotionalPrice?: number;
  orderMode: ProductOrderMode;
  /** Optional product-specific deposit override (0–100). Undefined uses store defaultDepositPercentage. */
  depositPercentage?: number;
  /** Draft products are hidden from the storefront until published. Missing = published (legacy). */
  status?: 'draft' | 'published';
  images: string[];
  colours: ProductColourOption[];
  sizes: string[];
  personalisationEnabled: boolean;
  personalisationFields: PersonalisationField[];
  leadTimeLabel: string;
  processingTime?: string;
  deliveryTimeEstimate?: string;
  availability: ProductAvailability;
  stockQuantity: number;
  lowStockThreshold: number;
  trackInventory: boolean;
  featured: boolean;
  bestSeller: boolean;
  readyToShip?: boolean;
  collectionEligible?: boolean;
  isSample: boolean;
  monogramPreviewStyle?: 'laurel' | 'classic' | 'script' | 'minimal' | 'none';
  createdAtIso?: string;
  updatedAtIso?: string;
}

export interface ProductCost {
  productId: string;
  supplierId?: string;
  supplierProductUrl?: string;
  supplierSku?: string;
  unitCost: number;
  estimatedShippingCost?: number;
  notes?: string;
}

export interface Supplier {
  id: string;
  name: string;
  website?: string;
  productUrl?: string;
  productReference?: string;
  purchasePrice?: number;
  shippingCost?: number;
  expectedLeadTime?: string;
  trackingNotes?: string;
}

export interface CartItem {
  cartItemId: string;
  productId: string;
  sku: string;
  name: string;
  slug: string;
  image: string;
  unitPrice: number;
  quantity: number;
  orderMode: ProductOrderMode;
  depositPercentage?: number;
  selectedColour?: string;
  selectedSize?: string;
  personalisation: Record<string, string>;
  leadTimeLabel: string;
  collectionEligible?: boolean;
}

export interface OrderItemSummary {
  productId: string;
  sku: string;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  lineDeposit: number;
  depositPercentageApplied: number;
  orderMode: ProductOrderMode;
  selectedColour?: string;
  selectedSize?: string;
  personalisation: Record<string, string>;
  leadTimeLabel: string;
}

export interface OrderProof {
  id: string;
  orderId: string;
  fileId: string;
  fileName: string;
  mimeType: 'image/png' | 'image/jpeg' | 'application/pdf';
  sizeBytes: number;
  kind: 'deposit' | 'balance' | 'additional';
  note?: string;
  /** Internal lookup/verifier hash. Never returned in customer/public responses. */
  lookupHash?: string;
  uploadedAtIso: string;
}

/** Customer-safe proof metadata (no lookup/verifier hashes). */
export interface PublicOrderProof {
  id: string;
  orderId?: string;
  fileId?: string;
  fileName: string;
  mimeType?: 'image/png' | 'image/jpeg' | 'application/pdf';
  sizeBytes?: number;
  kind: 'deposit' | 'balance' | 'additional' | string;
  note?: string;
  uploadedAtIso: string;
}

export interface OrderBankingSnapshot {
  bankName: string;
  accountHolder: string;
  accountType: string;
  accountNumber: string;
  branchCode: string;
  paymentInstructions: string;
  isConfigured: boolean;
}

export interface AcceptedPolicySnapshot {
  pageId: string;
  title: string;
  version: string;
  contentHash: string;
  acceptedAtIso: string;
}

export interface OrderPayment {
  id: string;
  orderId: string;
  type: 'deposit' | 'balance' | 'partial' | 'refund';
  amount: number;
  method: string;
  bankReference?: string;
  paymentDate: string;
  confirmedBy: string;
  idempotencyKey?: string;
  note?: string;
  createdAtIso?: string;
}

export interface AuditLogEntry {
  id: string;
  orderId: string;
  action: string;
  summary: string;
  actor: string;
  fromStatus?: string;
  toStatus?: string;
  createdAtIso: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  lookupHash: string;
  trackingCodeHash?: string;
  trackingCodePlain?: string; // Shown once on creation confirmation; NOT stored in Firestore orders doc
  idempotencyKey?: string;
  status: OrderStatus;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  fulfillmentMethod: FulfillmentMethod;
  deliveryAddress?: string;
  deliverySuburb?: string;
  deliveryCity?: string;
  deliveryPostalCode?: string;
  deliveryInstructions?: string;
  items: OrderItemSummary[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  depositRequired: number;
  amountPaid: number;
  balanceRemaining: number;
  paymentMethod: string;
  paymentVerified: boolean;
  termsAccepted: boolean;
  personalisationPolicyAccepted: boolean;
  supplierCost: number;
  actualDeliveryCost: number;
  refundedAmount: number;
  supplierTracking?: string;
  estimatedCompletion?: string;
  internalNotes?: string;
  publicNote?: string;
  balanceRequestedAt?: string;
  isSample?: boolean;
  /** Per-order banking snapshot captured at order creation; later bank edits never rewrite it. */
  bankingSnapshot?: OrderBankingSnapshot;
  /** Policy versions accepted at checkout; later legal edits never rewrite historical orders. */
  acceptedPolicies?: AcceptedPolicySnapshot[];
  policyAcceptedAtIso?: string;
  createdAtIso: string;
  updatedAtIso: string;
  proofs?: OrderProof[];
  payments?: OrderPayment[];
  auditLogs?: AuditLogEntry[];
}

/**
 * Customer-safe order DTO returned to the placing customer (order creation
 * response and confirmation screen). Deliberately excludes supplier costs,
 * internal notes, delivery/supplier costs, supplier tracking, lookup/tracking
 * hashes, idempotency key and audit logs.
 */
export type CustomerOrder = Omit<
  OrderRecord,
  | 'lookupHash'
  | 'trackingCodeHash'
  | 'idempotencyKey'
  | 'supplierCost'
  | 'actualDeliveryCost'
  | 'internalNotes'
  | 'supplierTracking'
  | 'proofs'
  | 'payments'
  | 'auditLogs'
  | 'bankingSnapshot'
> & {
  proofs: PublicOrderProof[];
  bankingSnapshot: OrderBankingSnapshot;
  acceptedPolicies: AcceptedPolicySnapshot[];
  trackingCodePlain?: string;
};

export interface OrderLookupRecord {
  orderId: string;
  orderNumber: string;
  maskedEmail: string;
  status: OrderStatus;
  items: OrderItemSummary[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  depositRequired: number;
  amountPaid: number;
  balanceRemaining: number;
  fulfillmentMethod: FulfillmentMethod;
  deliveryCity?: string;
  estimatedCompletion?: string;
  publicNote?: string;
  balanceRequestedAt?: string;
  proofCount: number;
  orderDateIso: string;
  updatedAtIso: string;
}

export type SellerType = 'individual' | 'sole_proprietor' | 'registered_entity';

export interface PublicStoreConfig {
  id: 'public';
  storeName: string;
  logoText: string;
  logoUrl?: string;
  /** Light/white logo variant used on the dark footer. */
  logoLightUrl?: string;
  /** Square icon used as browser favicon. */
  faviconUrl?: string;
  tagline: string;
  contactEmail: string;
  whatsappNumber: string;
  operatingArea: string;
  legalEntityType: string;
  legalSellerName: string;
  tradingName: string;
  sellerType: SellerType;
  legalDisclosure: string;
  registrationNumber: string;
  /** Physical business address (ECTA s43). */
  physicalAddress: string;
  /** Address for legal service / notices (ECTA s43). */
  legalServiceAddress: string;
  /** Collection point address when collection is offered. */
  collectionAddress: string;
  /** Optional courier / returns address. */
  courierReturnsAddress: string;
  businessPhone: string;
  websiteUrl: string;
  supportHours: string;
  supportResponseTime: string;
  deliveryTimeframe: string;
  returnsPolicySummary: string;
  accreditationDetails: string;
  popiaInformationOfficerName: string;
  popiaInformationOfficerPosition: string;
  popiaInformationOfficerEmail: string;
  popiaInformationOfficerPhone: string;
  /** Owner-confirmed registration status (public); never claim registered unless confirmed. */
  popiaInformationOfficerRegistrationStatus: string;
  /** Private compliance reference — admin/server only, stripped from public responses. */
  popiaInformationOfficerRegistrationReference?: string;
  /** Private registration/designation date — admin/server only, stripped from public responses. */
  popiaInformationOfficerRegisteredDate?: string;
  informationRegulatorContact: string;
  privacyContact: string;
  privacyRequestMethod: string;
  privacyDataCategories: string;
  privacyProcessingPurposes: string;
  privacyOperators: string;
  privacyRetention: string;
  privacySecurityContact: string;
  /** Private incident escalation procedure — admin/server only, stripped from public responses. */
  securityIncidentEscalation?: string;
  deliveryPolicySummary: string;
  deliveryChargesInfo: string;
  orderProcessingInfo: string;
  standardDeliveryFee: number;
  freeDeliveryThreshold: number;
  collectionEnabled: boolean;
  collectionLocation: string;
  collectionInstructions: string;
  defaultDepositPercentage: number;
  currency: 'ZAR';
  vatRegistered: boolean;
  vatRate: number;
  vatNumber: string;
  socialInstagram: string;
  socialFacebook: string;
  socialTikTok: string;
  announcementBanner: string;
}

/** Fields safe to return from public storefront endpoints. */
export type PublicStoreConfigDto = Omit<
  PublicStoreConfig,
  | 'popiaInformationOfficerRegistrationReference'
  | 'popiaInformationOfficerRegisteredDate'
  | 'securityIncidentEscalation'
>;

export interface BankingConfig {
  id: 'banking';
  bankName: string;
  accountHolder: string;
  accountType: string;
  accountNumber: string;
  branchCode: string;
  paymentInstructions: string;
  isConfigured: boolean;
  lastVerifiedAtIso?: string;
  lastVerifiedBy?: string;
  lastChangedAtIso?: string;
  lastChangedBy?: string;
}

export interface IntegrationsConfig {
  id: 'integrations';
  activePaymentMethod: 'eft';
  enabledGateways: string[];
  autoDeductStockOnConfirm: boolean;
  lowStockAlertsEnabled: boolean;
  inventorySyncMode: 'manual' | 'csv_scheduled' | 'webhook';
  inventoryWebhookUrl: string;
  emailMode: 'draft_only' | 'configured';
  whatsappMode: 'draft_only' | 'configured';
}

export interface LegalPage {
  id: string;
  title: string;
  subtitle: string;
  content: string;
  lastReviewed: string;
  version?: string;
  contentHash?: string;
  updatedAtIso?: string;
}

export interface EmailTemplate {
  id: string;
  name: string;
  triggerStatus: string;
  subject: string;
  body: string;
  whatsappBody: string;
}

export interface QuoteRequest {
  id: string;
  productId?: string;
  productName: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  companyName?: string;
  quantity: number;
  details?: string;
  status: 'new' | 'quoted' | 'closed';
  createdAtIso: string;
}

export interface OrderMetrics {
  totalOrders: number;
  newOrders: number;
  depositsAwaitingVerification: number;
  confirmedDeposits: number;
  supplierOrdersPending: number;
  ordersInTransit: number;
  balancesOutstandingCount: number;
  completedOrders: number;
  revenueReceived: number;
  outstandingCustomerBalances: number;
  productCosts: number;
  deliveryCosts: number;
  refundedTotal: number;
  estimatedGrossProfit: number;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export type AppRoute =
  | { page: 'home' }
  | { page: 'shop'; departmentSlug?: string; filter?: string; search?: string }
  | { page: 'product'; slug: string }
  | { page: 'checkout' }
  | { page: 'order-confirmation'; orderNumber: string }
  | { page: 'track'; orderNumber?: string }
  | { page: 'unsubscribe'; token?: string }
  | { page: 'legal'; pageId: string }
  | { page: 'admin'; tab?: string };
