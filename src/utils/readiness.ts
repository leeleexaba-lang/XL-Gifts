import type { BankingConfig, PublicStoreConfig } from '../types/domain';

/**
 * Shared checkout-readiness rules used by the API (authoritative gate) and the
 * storefront/admin UI (explanatory messaging). Partial seller/contact/banking
 * details must never be presented as ready for real customer payments.
 */

const CONFIGURE_PLACEHOLDER = /\[\s*configure[^\]]*\]/i;
const GENERIC_PLACEHOLDER = /^(?:tbd|todo|to be confirmed|placeholder|update before launch)$/i;

export function isPlaceholderValue(value: unknown): boolean {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return true;
  if (CONFIGURE_PLACEHOLDER.test(text)) return true;
  if (GENERIC_PLACEHOLDER.test(text)) return true;
  if (/^\[(?:insert|add|update|configure)[^\]]*\]$/i.test(text)) return true;
  return false;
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

export interface CheckoutReadiness {
  ready: boolean;
  issues: string[];
}

export const CHECKOUT_UNAVAILABLE_MESSAGE =
  'Online checkout is temporarily unavailable while the store owner verifies mandatory seller, contact and banking details. No order has been created. Please contact us directly to place an order.';

export function getCheckoutReadiness(
  publicConfig: Partial<PublicStoreConfig> | null | undefined,
  bankingConfig: Partial<BankingConfig> | null | undefined,
): CheckoutReadiness {
  const issues: string[] = [];
  const config = publicConfig ?? {};
  const banking = bankingConfig ?? {};

  if (isPlaceholderValue(config.legalSellerName)) issues.push('Legal seller / proprietor full name');
  if (isPlaceholderValue(config.legalEntityType)) issues.push('Legal entity structure');
  if (isPlaceholderValue(config.physicalAddress)) issues.push('Physical business address');
  if (isPlaceholderValue(config.legalServiceAddress)) issues.push('Legal service address');
  if (!isUsableEmail(config.contactEmail)) issues.push('Valid support email address');
  if (!isUsableBusinessPhone(config.businessPhone)) issues.push('Valid business telephone number');
  if (!isUsableWebsiteUrl(config.websiteUrl)) issues.push('Valid website URL (https://...)');

  if (config.collectionEnabled) {
    if (isPlaceholderValue(config.collectionAddress)) issues.push('Collection address');
    if (isPlaceholderValue(config.collectionLocation)) issues.push('Collection location name');
  }

  if (isPlaceholderValue(banking.bankName)) issues.push('Bank name');
  if (isPlaceholderValue(banking.accountHolder)) issues.push('Account holder');
  if (isPlaceholderValue(banking.accountType)) issues.push('Account type');
  if (isPlaceholderValue(banking.accountNumber)) issues.push('Account number');
  if (isPlaceholderValue(banking.branchCode)) issues.push('Branch code');
  if (isPlaceholderValue(banking.paymentInstructions)) issues.push('Customer payment instructions');
  if (banking.isConfigured !== true) issues.push('Banking details owner verification');

  return { ready: issues.length === 0, issues };
}

export function readinessAdminMessage(readiness: CheckoutReadiness): string {
  if (readiness.ready) return 'Checkout is ready for live orders.';
  return `Checkout is temporarily unavailable. Complete and verify: ${readiness.issues.join(', ')}.`;
}
