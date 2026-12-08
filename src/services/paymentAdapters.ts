/**
 * Modular Payment Gateway Adapter Architecture.
 *
 * Phase 1 uses EFT with manual administrator bank verification (`eft`).
 * Major South African payment gateways (Yoco, PayFast, Ozow) are registered
 * behind the same interface so checkout requires zero structural rebuild when
 * server-side merchant credentials are added to `.env`.
 */

export type PaymentGatewayId = 'eft' | 'yoco' | 'payfast' | 'ozow';

export interface PaymentGatewayDescriptor {
  id: PaymentGatewayId;
  name: string;
  phase: 'active' | 'ready_for_credentials';
  description: string;
  supportsDeposits: boolean;
  supportsInstantVerification: boolean;
  requiredEnvVars: string[];
  manualVerificationRequired: boolean;
}

export const PAYMENT_GATEWAY_REGISTRY: PaymentGatewayDescriptor[] = [
  {
    id: 'eft',
    name: 'Manual Bank EFT (South Africa)',
    phase: 'active',
    description:
      'Direct bank transfer using your unique XL-XXXXXX payment reference. Verified manually against the nominated bank account before production or dispatch.',
    supportsDeposits: true,
    supportsInstantVerification: false,
    requiredEnvVars: [],
    manualVerificationRequired: true,
  },
  {
    id: 'yoco',
    name: 'Yoco Online Checkout',
    phase: 'ready_for_credentials',
    description:
      'Card & Apple/Google Pay checkout adapter for future online deposit and balance collection. Disabled in Phase 1 until YOCO_SECRET_KEY is configured on the server.',
    supportsDeposits: true,
    supportsInstantVerification: true,
    requiredEnvVars: ['YOCO_SECRET_KEY'],
    manualVerificationRequired: false,
  },
  {
    id: 'payfast',
    name: 'PayFast by Network',
    phase: 'ready_for_credentials',
    description:
      'Card, Instant EFT, and SnapScan adapter supporting ITN webhook verification. Disabled in Phase 1 until merchant credentials are configured on the server.',
    supportsDeposits: true,
    supportsInstantVerification: true,
    requiredEnvVars: ['PAYFAST_MERCHANT_ID', 'PAYFAST_MERCHANT_KEY', 'PAYFAST_PASSPHRASE'],
    manualVerificationRequired: false,
  },
  {
    id: 'ozow',
    name: 'Ozow Instant EFT',
    phase: 'ready_for_credentials',
    description:
      'Automated Instant EFT bank-to-bank settlement adapter for future reconciliation. Disabled in Phase 1 until Ozow site credentials are configured.',
    supportsDeposits: true,
    supportsInstantVerification: true,
    requiredEnvVars: ['OZOW_SITE_CODE', 'OZOW_PRIVATE_KEY'],
    manualVerificationRequired: false,
  },
];

export interface CheckoutPaymentIntent {
  gatewayId: PaymentGatewayId;
  orderNumber: string;
  amountDueNow: number;
  currency: 'ZAR';
  paymentReference: string;
  mode: 'manual_eft_instructions' | 'redirect_unavailable';
}

export function createPaymentIntent(
  gatewayId: PaymentGatewayId,
  orderNumber: string,
  amountDueNow: number,
): CheckoutPaymentIntent {
  if (gatewayId === 'eft') {
    return {
      gatewayId: 'eft',
      orderNumber,
      amountDueNow,
      currency: 'ZAR',
      paymentReference: orderNumber,
      mode: 'manual_eft_instructions',
    };
  }
  return {
    gatewayId,
    orderNumber,
    amountDueNow,
    currency: 'ZAR',
    paymentReference: orderNumber,
    mode: 'redirect_unavailable',
  };
}
