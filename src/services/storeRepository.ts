import type {
  BankingConfig,
  Department,
  LegalPage,
  Product,
  PublicStoreConfig,
} from '../types/domain';
import {
  DEFAULT_BANKING_CONFIG,
  DEFAULT_DEPARTMENTS,
  DEFAULT_LEGAL_PAGES,
  DEFAULT_PRODUCTS,
  DEFAULT_PUBLIC_CONFIG,
} from '../data/seedData';

export interface StoreBootstrapPayload {
  departments: Department[];
  products: Product[];
  publicConfig: PublicStoreConfig;
  bankingConfig: BankingConfig;
  legalPages: LegalPage[];
  source: 'server' | 'defaults';
}

/**
 * The browser never reads or writes Firestore directly. Orders, catalogue
 * changes, payments and settings are owned by the Express API, which uses the
 * Firebase Admin SDK. Firestore rules deny all client writes (and all private
 * reads) so a compromised browser session cannot forge an order or a payment.
 */
export async function loadPublicStorefront(): Promise<StoreBootstrapPayload> {
  try {
    const res = await fetch('/api/store/bootstrap');
    if (res.ok) {
      const data = (await res.json()) as Partial<StoreBootstrapPayload>;
      if (Array.isArray(data.products) && Array.isArray(data.departments)) {
        return {
          departments: data.departments,
          products: data.products,
          publicConfig: data.publicConfig ?? DEFAULT_PUBLIC_CONFIG,
          bankingConfig: data.bankingConfig ?? DEFAULT_BANKING_CONFIG,
          legalPages: data.legalPages ?? DEFAULT_LEGAL_PAGES,
          source: 'server',
        };
      }
    }
  } catch {
    // Offline or server unavailable — fall back to the bundled catalogue.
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
