import type { BankingConfig, LegalPage, PublicStoreConfig, SellerType } from '../types/domain';

/**
 * Shared checkout-readiness rules used by the API (authoritative gate) and the
 * storefront/admin UI (explanatory messaging). Partial seller/contact/banking,
 * operational, legal-page or POPIA details must never be presented as ready for
 * real customer payments.
 */

const CONFIGURE_PLACEHOLDER = /\[\s*configure[^\]]*\]/i;
const GENERIC_PLACEHOLDER = /^(?:tbd|todo|to be confirmed|placeholder|update before launch)$/i;
const SELLER_TYPES: readonly SellerType[] = ['individual', 'sole_proprietor', 'registered_entity'];

export function isPlaceholderValue(value: unknown): boolean {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return true;
  if (CONFIGURE_PLACEHOLDER.test(text)) return true;
  if (GENERIC_PLACEHOLDER.test(text)) return true;
  if (/^\[(?:insert|add|update|configure|confirm)[^\]]*\]$/i.test(text)) return true;
  return false;
}

export function isUsableText(value: unknown, minLength = 2): boolean {
  if (isPlaceholderValue(value)) return false;
  return String(value).trim().length >= minLength;
}

export function isUsableEmail(value: unknown): boolean {
  const text = typeof value === 'string' ? value.trim() : '';
  if (isPlaceholderValue(text)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text) && text.length <= 254;
}

export function isUsableBusinessPhone(value: unknown): boolean {
  const text = typeof value === 'string' ? value.trim() : '';
  if (isPlaceholderValue(text)) return false;
  const digits = text.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function isUsableWebsiteUrl(value: unknown): boolean {
  const text = typeof value === 'string' ? value.trim() : '';
  if (isPlaceholderValue(text)) return false;
  try {
    const parsed = new URL(text);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      Boolean(parsed.hostname) &&
      parsed.hostname.includes('.')
    );
  } catch {
    return false;
  }
}

export function isValidSellerType(value: unknown): value is SellerType {
  return typeof value === 'string' && (SELLER_TYPES as readonly string[]).includes(value);
}

/**
 * A status that claims the Information Officer is registered must be backed by
 * an explicit confirmation reference. Wording such as "not yet registered" or
 * "registration pending" does not make that claim.
 */
export function claimsInformationOfficerRegistered(status: unknown): boolean {
  const text = String(status ?? '').trim();
  if (!text || isPlaceholderValue(text)) return false;
  if (/\b(?:not|not yet|un|never|pending|awaiting|in progress|to be)\b/i.test(text)) return false;
  return /\bregistered\b/i.test(text);
}

export const REQUIRED_LEGAL_PAGE_IDS = [
  'terms',
  'privacy',
  'popia',
  'returns',
  'eft-payment',
  'complaints',
] as const;

export const LEGAL_PAGE_LABELS: Record<string, string> = {
  terms: 'Terms & Conditions page',
  privacy: 'Privacy Policy page',
  popia: 'POPIA / Personal Information Notice page',
  returns: 'Returns & Refunds Policy page',
  'eft-payment': 'EFT & Payment page',
  complaints: 'Customer Complaints page',
};

function isUsableLegalPage(page: LegalPage | undefined): boolean {
  if (!page) return false;
  if (isPlaceholderValue(page.title)) return false;
  const content = String(page.content ?? '').trim();
  if (content.length < 200) return false;
  if (isPlaceholderValue(content)) return false;
  return true;
}

export interface CheckoutReadiness {
  ready: boolean;
  issues: string[];
}

export const CHECKOUT_UNAVAILABLE_MESSAGE =
  'Online checkout is temporarily unavailable while the store owner verifies mandatory seller, contact, banking and policy details. No order has been created. Please contact us directly to place an order.';

export function getCheckoutReadiness(
  publicConfig: Partial<PublicStoreConfig> | null | undefined,
  bankingConfig: Partial<BankingConfig> | null | undefined,
  legalPages?: Array<Pick<LegalPage, 'id' | 'title' | 'content'>> | null,
): CheckoutReadiness {
  const issues: string[] = [];
  const config = publicConfig ?? {};
  const banking = bankingConfig ?? {};

  if (isPlaceholderValue(config.legalSellerName)) issues.push('Legal seller / proprietor full name');
  if (!isValidSellerType(config.sellerType)) {
    issues.push('Seller type (individual, sole proprietor or registered entity)');
  } else if (config.sellerType !== 'individual' && isPlaceholderValue(config.tradingName)) {
    issues.push('Trading name');
  }
  if (isPlaceholderValue(config.legalEntityType)) issues.push('Legal entity structure');
  if (config.sellerType === 'registered_entity' && isPlaceholderValue(config.registrationNumber)) {
    issues.push('Registered entity registration number');
  }
  if (isPlaceholderValue(config.physicalAddress)) issues.push('Physical business address');
  if (isPlaceholderValue(config.legalServiceAddress)) issues.push('Legal service address');
  if (!isUsableEmail(config.contactEmail)) issues.push('Valid support email address');
  if (!isUsableBusinessPhone(config.businessPhone)) issues.push('Valid business telephone number');
  if (!isUsableWebsiteUrl(config.websiteUrl)) issues.push('Valid website URL (https://...)');
  if (isPlaceholderValue(config.supportHours)) issues.push('Support hours');

  if (config.collectionEnabled) {
    if (isPlaceholderValue(config.collectionAddress)) issues.push('Collection address');
    if (isPlaceholderValue(config.collectionLocation)) issues.push('Collection location name');
    if (isPlaceholderValue(config.collectionInstructions)) issues.push('Collection instructions');
  }

  if (isPlaceholderValue(config.deliveryChargesInfo)) issues.push('Delivery charges information');
  if (isPlaceholderValue(config.deliveryPolicySummary)) issues.push('Delivery policy summary');
  if (isPlaceholderValue(config.orderProcessingInfo)) issues.push('Order processing & dispatch information');

  if (isPlaceholderValue(banking.bankName)) issues.push('Bank name');
  if (isPlaceholderValue(banking.accountHolder)) issues.push('Account holder');
  if (isPlaceholderValue(banking.accountType)) issues.push('Account type');
  if (isPlaceholderValue(banking.accountNumber)) issues.push('Account number');
  if (isPlaceholderValue(banking.branchCode)) issues.push('Branch code');
  if (isPlaceholderValue(banking.paymentInstructions)) issues.push('Customer payment instructions');
  if (banking.isConfigured !== true) issues.push('Banking details owner verification');

  // POPIA / PAIA Information Officer and privacy administration
  if (isPlaceholderValue(config.popiaInformationOfficerName)) {
    issues.push('Information Officer name');
  }
  if (isPlaceholderValue(config.popiaInformationOfficerPosition)) {
    issues.push('Information Officer position');
  }
  if (!isUsableEmail(config.popiaInformationOfficerEmail)) {
    issues.push('Valid Information Officer email address');
  }
  if (!isUsableBusinessPhone(config.popiaInformationOfficerPhone)) {
    issues.push('Valid Information Officer telephone number');
  }
  if (isPlaceholderValue(config.popiaInformationOfficerRegistrationStatus)) {
    issues.push('Information Officer registration status');
  } else if (
    claimsInformationOfficerRegistered(config.popiaInformationOfficerRegistrationStatus) &&
    isPlaceholderValue(config.popiaInformationOfficerRegistrationReference)
  ) {
    issues.push('Information Officer registration confirmation reference');
  }
  if (isPlaceholderValue(config.privacyContact)) issues.push('Privacy contact');
  if (isPlaceholderValue(config.privacyRequestMethod)) {
    issues.push('Data-subject privacy request method');
  }
  if (isPlaceholderValue(config.privacyDataCategories)) {
    issues.push('Personal information categories');
  }
  if (isPlaceholderValue(config.privacyProcessingPurposes)) {
    issues.push('Personal information processing purposes');
  }
  if (isPlaceholderValue(config.privacyOperators)) issues.push('Operators / processors');
  if (isPlaceholderValue(config.privacyRetention)) issues.push('Data retention periods');
  if (isPlaceholderValue(config.privacySecurityContact)) {
    issues.push('Privacy security contact');
  }
  if (isPlaceholderValue(config.securityIncidentEscalation)) {
    issues.push('Security incident escalation procedure');
  }

  if (Array.isArray(legalPages)) {
    const byId = new Map(legalPages.map((page) => [page.id, page]));
    for (const pageId of REQUIRED_LEGAL_PAGE_IDS) {
      if (!isUsableLegalPage(byId.get(pageId) as LegalPage | undefined)) {
        issues.push(LEGAL_PAGE_LABELS[pageId] ?? `${pageId} legal page`);
      }
    }
  }

  return { ready: issues.length === 0, issues };
}

export function readinessAdminMessage(readiness: CheckoutReadiness): string {
  if (readiness.ready) return 'Checkout is ready for live orders.';
  return `Checkout is temporarily unavailable. Complete and verify: ${readiness.issues.join(', ')}.`;
}
