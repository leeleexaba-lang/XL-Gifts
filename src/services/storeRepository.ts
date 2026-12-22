import type {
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
import {
  CHECKOUT_UNAVAILABLE_MESSAGE,
  getCheckoutReadiness,
} from '../utils/readiness';

export interface StorefrontReadiness {
  ready: boolean;
  message: string;
}

export interface StoreBootstrapPayload {
  departments: Department[];
  products: Product[];
  publicConfig: PublicStoreConfig;
  legalPages: LegalPage[];
  checkoutReadiness: StorefrontReadiness;
  source: 'server' | 'defaults';
}

function normaliseReadiness(input: unknown): StorefrontReadiness {
  const raw = (input && typeof input === 'object' ? input : {}) as {
    ready?: unknown;
    message?: unknown;
  };
  const ready = raw.ready === true;
  return {
    ready,
    message:
      typeof raw.message === 'string' && raw.message.trim()
        ? raw.message.trim()
        : ready
          ? 'Checkout is available.'
          : CHECKOUT_UNAVAILABLE_MESSAGE,
  };
}

/**
 * The browser never reads or writes Firestore directly. Orders, catalogue
 * changes, payments and settings are owned by the Express API, which uses the
 * Firebase Admin SDK. Firestore rules deny all client writes (and all private
 * reads) so a compromised browser session cannot forge an order or a payment.
 * Banking details are never included in the public bootstrap response.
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
          legalPages: data.legalPages ?? DEFAULT_LEGAL_PAGES,
          checkoutReadiness: normaliseReadiness(data.checkoutReadiness),
          source: 'server',
        };
      }
    }
  } catch {
    // Offline or server unavailable — fall back to the bundled catalogue.
  }

  const fallbackReadiness = getCheckoutReadiness(DEFAULT_PUBLIC_CONFIG, DEFAULT_BANKING_CONFIG);
  return {
    departments: DEFAULT_DEPARTMENTS,
    products: DEFAULT_PRODUCTS,
    publicConfig: DEFAULT_PUBLIC_CONFIG,
    legalPages: DEFAULT_LEGAL_PAGES,
    checkoutReadiness: {
      ready: fallbackReadiness.ready,
      message: fallbackReadiness.ready ? 'Checkout is available.' : CHECKOUT_UNAVAILABLE_MESSAGE,
    },
    source: 'defaults',
  };
}
