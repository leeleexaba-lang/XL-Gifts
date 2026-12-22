import { FormEvent, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Lock, Minus, Plus, Trash2 } from 'lucide-react';
import {
  AppRoute,
  CartItem,
  CustomerOrder,
  FulfillmentMethod,
  Product,
  PublicStoreConfig,
} from '../types/domain';
import {
  calculateCartTotals,
  formatPersonalisationFieldLabel,
  formatZar,
  isValidEmail,
  isValidPhone,
} from '../utils/commerce';
import { generateId } from '../utils/crypto';
import { SafeImage } from './SafeImage';

interface CheckoutPageProps {
  items: CartItem[];
  products: Product[];
  config: PublicStoreConfig;
  checkoutReadiness: { ready: boolean; message: string };
  onUpdateQuantity: (cartItemId: string, quantity: number) => void;
  onRemoveItem: (cartItemId: string) => void;
  onOrderCreated: (order: CustomerOrder) => void;
  onNavigate: (route: AppRoute) => void;
}

export function CheckoutPage({
  items,
  products,
  config,
  checkoutReadiness,
  onUpdateQuantity,
  onRemoveItem,
  onOrderCreated,
  onNavigate,
}: CheckoutPageProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillmentMethod, setFulfillmentMethod] = useState<FulfillmentMethod>('delivery');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliverySuburb, setDeliverySuburb] = useState('');
  const [deliveryCity, setDeliveryCity] = useState('Johannesburg');
  const [deliveryPostalCode, setDeliveryPostalCode] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [personalisationAccepted, setPersonalisationAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');

  // Unique idempotency key prevents accidental double-submission duplicates
  const idempotencyKeyRef = useRef<string>(generateId('idem'));

  // Collection is only selectable when the store enables it and every item
  // in the basket is eligible for scheduled collection.
  const collectionAllowed =
    config.collectionEnabled && items.every((item) => item.collectionEligible !== false);
  const effectiveFulfillment: FulfillmentMethod =
    fulfillmentMethod === 'collection' && collectionAllowed ? 'collection' : 'delivery';

  const totals = useMemo(
    () => calculateCartTotals(items, effectiveFulfillment, config),
    [items, effectiveFulfillment, config],
  );

  if (items.length === 0) {
    return (
      <main className="max-w-[960px] mx-auto px-4 sm:px-8 py-20 text-center">
        <h1 className="font-display text-[28px] font-semibold text-[#17233C] mb-3">
          Your basket is empty
        </h1>
        <p className="text-[15px] text-slate-600 mb-6">
          Add a product to your basket before proceeding to checkout.
        </p>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'shop' })}
          className="px-6 py-3 bg-[#17233C] text-white text-[14px] font-medium hover:bg-[#10192C] cursor-pointer"
        >
          Browse Collections
        </button>
      </main>
    );
  }

  if (!checkoutReadiness.ready) {
    return (
      <main className="max-w-[820px] mx-auto px-4 sm:px-8 py-16 sm:py-20">
        <div className="bg-[#F7F3EA] border border-[#C6AB74] p-6 sm:p-8 space-y-4">
          <p className="text-[12px] font-medium text-[#A9894C] tracking-[0.12em]">
            CHECKOUT TEMPORARILY UNAVAILABLE
          </p>
          <h1 className="font-display text-[28px] sm:text-[34px] font-bold text-[#17233C]">
            Online checkout is temporarily paused
          </h1>
          <p className="text-[14px] text-slate-700 leading-relaxed">
            {checkoutReadiness.message}
          </p>
          <p className="text-[13px] text-slate-600 leading-relaxed">
            Browsing the store and administrator access remain available. No order has been
            created. You can contact us at{' '}
            <span className="font-medium text-[#17233C]">{config.contactEmail}</span>
            {config.whatsappNumber ? ` or ${config.whatsappNumber}` : ''} to place an order
            directly, or return to your basket later.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'shop' })}
              className="px-6 min-h-[44px] bg-[#17233C] text-white text-[14px] font-medium hover:bg-[#10192C] cursor-pointer"
            >
              Continue browsing
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'legal', pageId: 'contact' })}
              className="px-6 min-h-[44px] border border-[#17233C] text-[#17233C] text-[14px] font-medium cursor-pointer"
            >
              Contact details
            </button>
          </div>
        </div>
      </main>
    );
  }

  const validate = () => {
    const errs: Record<string, string> = {};
    if (customerName.trim().length < 2) errs.customerName = 'Please enter your full name.';
    if (!isValidEmail(customerEmail)) errs.customerEmail = 'Please enter a valid email address.';
    if (!isValidPhone(customerPhone)) {
      errs.customerPhone = 'Please enter a valid mobile number (e.g. 082 555 1234).';
    }
    if (effectiveFulfillment === 'delivery') {
      if (deliveryAddress.trim().length < 4) {
        errs.deliveryAddress = 'Please enter your street address / complex name.';
      }
      if (deliveryCity.trim().length < 2) {
        errs.deliveryCity = 'Please enter your city or town.';
      }
    }
    if (!termsAccepted) {
      errs.terms = 'Please accept the Terms & Conditions and Delivery Policy.';
    }
    if (!personalisationAccepted) {
      errs.personalisation =
        'Please confirm your personalisation spelling and deposit policy agreement.';
    }
    return errs;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setServerError('');

    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: idempotencyKeyRef.current,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim().toLowerCase(),
          customerPhone: customerPhone.trim(),
          fulfillmentMethod: effectiveFulfillment,
          deliveryAddress: effectiveFulfillment === 'delivery' ? deliveryAddress.trim() : '',
          deliverySuburb: effectiveFulfillment === 'delivery' ? deliverySuburb.trim() : '',
          deliveryCity: effectiveFulfillment === 'delivery' ? deliveryCity.trim() : 'Collection',
          deliveryPostalCode: effectiveFulfillment === 'delivery' ? deliveryPostalCode.trim() : '',
          deliveryInstructions: deliveryInstructions.trim(),
          termsAccepted: true,
          personalisationPolicyAccepted: true,
          items: items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            selectedColour: item.selectedColour,
            selectedSize: item.selectedSize,
            personalisation: item.personalisation,
          })),
        }),
      });

      const payload = (await res.json()) as {
        order?: CustomerOrder;
        error?: string;
      };

      if (!res.ok || !payload.order) {
        throw new Error(payload.error || 'Could not place order. Please review your details.');
      }

      // Rotate key for any subsequent separate order
      idempotencyKeyRef.current = generateId('idem');
      onOrderCreated(payload.order);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to submit order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="max-w-[1200px] mx-auto px-4 sm:px-8 py-10 sm:py-14">
      <button
        type="button"
        onClick={() => onNavigate({ page: 'shop' })}
        className="inline-flex items-center gap-1.5 min-h-[44px] text-[13px] text-slate-500 hover:text-[#17233C] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Continue shopping</span>
      </button>

      <div className="pb-6 border-b border-[#E5E7EB] mb-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-medium text-[#5E7866] tracking-[0.12em] mb-1.5">
            GUEST CHECKOUT · NO ACCOUNT REQUIRED
          </p>
          <h1 className="font-display text-[28px] sm:text-[34px] font-bold text-[#17233C]">
            Complete your order
          </h1>
        </div>
        <p className="text-[12px] text-slate-500 inline-flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-[#5E7866]" aria-hidden="true" />
          <span>POPIA-conscious · No card details stored</span>
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start" noValidate>
        {/* Left: Customer & Delivery Form */}
        <div className="lg:col-span-7 space-y-10">
          {/* 1. Customer Contact */}
          <section className="space-y-4">
            <h2 className="font-display text-[17px] font-semibold text-[#17233C] pb-2 border-b border-[#ECEEF1]">
              01. Contact Details
            </h2>
            <div>
              <label htmlFor="co-name" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
                Full name *
              </label>
              <input
                id="co-name"
                type="text"
                autoComplete="name"
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  setFormErrors((p) => ({ ...p, customerName: '' }));
                }}
                placeholder="e.g. Lerato Mokoena"
                className={`w-full border px-3.5 py-2.5 text-[14px] min-h-[44px] ${
                  formErrors.customerName ? 'border-red-600' : 'border-[#D1D5DB]'
                }`}
              />
              {formErrors.customerName && (
                <p className="text-[12px] text-red-700 mt-1">{formErrors.customerName}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="co-email" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
                  Email address *
                </label>
                <input
                  id="co-email"
                  type="email"
                  autoComplete="email"
                  value={customerEmail}
                  onChange={(e) => {
                    setCustomerEmail(e.target.value);
                    setFormErrors((p) => ({ ...p, customerEmail: '' }));
                  }}
                  placeholder="you@example.co.za"
                  className={`w-full border px-3.5 py-2.5 text-[14px] min-h-[44px] ${
                    formErrors.customerEmail ? 'border-red-600' : 'border-[#D1D5DB]'
                  }`}
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Used together with your order number to securely track your order.
                </p>
                {formErrors.customerEmail && (
                  <p className="text-[12px] text-red-700 mt-1">{formErrors.customerEmail}</p>
                )}
              </div>

              <div>
                <label htmlFor="co-phone" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
                  Mobile number (WhatsApp / Call) *
                </label>
                <input
                  id="co-phone"
                  type="tel"
                  autoComplete="tel"
                  value={customerPhone}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value);
                    setFormErrors((p) => ({ ...p, customerPhone: '' }));
                  }}
                  placeholder="e.g. 082 555 1234"
                  className={`w-full border px-3.5 py-2.5 text-[14px] min-h-[44px] ${
                    formErrors.customerPhone ? 'border-red-600' : 'border-[#D1D5DB]'
                  }`}
                />
                {formErrors.customerPhone && (
                  <p className="text-[12px] text-red-700 mt-1">{formErrors.customerPhone}</p>
                )}
              </div>
            </div>
          </section>

          {/* 2. Delivery or Collection */}
          <section className="space-y-4">
            <h2 className="font-display text-[17px] font-semibold text-[#17233C] pb-2 border-b border-[#ECEEF1]">
              02. Delivery or Collection
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFulfillmentMethod('delivery')}
                aria-pressed={effectiveFulfillment === 'delivery'}
                className={`p-4 border text-left transition-colors cursor-pointer ${
                  effectiveFulfillment === 'delivery'
                    ? 'border-[#17233C] bg-[#F6F7F8]'
                    : 'border-[#D1D5DB] hover:border-[#17233C]/50'
                }`}
              >
                <span className="block text-[14px] font-semibold text-[#17233C]">
                  Courier Delivery
                </span>
                <span className="block text-[12px] text-slate-600 mt-0.5 tabular-nums">
                  {totals.subtotal >= config.freeDeliveryThreshold && config.freeDeliveryThreshold > 0
                    ? 'Free standard delivery'
                    : `${formatZar(config.standardDeliveryFee)} standard (Gauteng)`}
                </span>
              </button>

              {config.collectionEnabled && (
                <button
                  type="button"
                  disabled={!collectionAllowed}
                  onClick={() => {
                    if (collectionAllowed) setFulfillmentMethod('collection');
                  }}
                  aria-pressed={effectiveFulfillment === 'collection'}
                  className={`p-4 border text-left transition-colors ${
                    !collectionAllowed
                      ? 'border-[#E5E7EB] bg-[#FAFAFB] opacity-70 cursor-not-allowed'
                      : effectiveFulfillment === 'collection'
                        ? 'border-[#17233C] bg-[#F6F7F8] cursor-pointer'
                        : 'border-[#D1D5DB] hover:border-[#17233C]/50 cursor-pointer'
                  }`}
                >
                  <span className="block text-[14px] font-semibold text-[#17233C]">
                    Scheduled Collection
                  </span>
                  <span className="block text-[12px] text-[#5E7866] mt-0.5">
                    {collectionAllowed
                      ? 'R0 · By appointment once ready'
                      : 'Unavailable — courier-only item in basket'}
                  </span>
                </button>
              )}
            </div>

            {config.collectionEnabled && !collectionAllowed && (
              <p className="text-[12px] text-[#7A5A18] bg-[#FFF8E8] border border-[#A9894C]/30 px-3 py-2 leading-relaxed">
                One or more items in your basket are courier-delivery only, so scheduled collection
                is not available for this order.
              </p>
            )}

            {effectiveFulfillment === 'delivery' ? (
              <div className="space-y-4 pt-2">
                <div>
                  <label htmlFor="co-addr" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
                    Street address / Estate &amp; unit number *
                  </label>
                  <input
                    id="co-addr"
                    type="text"
                    autoComplete="street-address"
                    value={deliveryAddress}
                    onChange={(e) => {
                      setDeliveryAddress(e.target.value);
                      setFormErrors((p) => ({ ...p, deliveryAddress: '' }));
                    }}
                    placeholder="e.g. Unit 12, Rivonia Road"
                    className={`w-full border px-3.5 py-2.5 text-[14px] min-h-[44px] ${
                      formErrors.deliveryAddress ? 'border-red-600' : 'border-[#D1D5DB]'
                    }`}
                  />
                  {formErrors.deliveryAddress && (
                    <p className="text-[12px] text-red-700 mt-1">{formErrors.deliveryAddress}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="co-suburb" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
                      Suburb
                    </label>
                    <input
                      id="co-suburb"
                      type="text"
                      value={deliverySuburb}
                      onChange={(e) => setDeliverySuburb(e.target.value)}
                      placeholder="e.g. Sandton"
                      className="w-full border border-[#D1D5DB] px-3.5 py-2.5 text-[14px] min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label htmlFor="co-city" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
                      City / Area *
                    </label>
                    <input
                      id="co-city"
                      type="text"
                      value={deliveryCity}
                      onChange={(e) => {
                        setDeliveryCity(e.target.value);
                        setFormErrors((p) => ({ ...p, deliveryCity: '' }));
                      }}
                      className={`w-full border px-3.5 py-2.5 text-[14px] min-h-[44px] ${
                        formErrors.deliveryCity ? 'border-red-600' : 'border-[#D1D5DB]'
                      }`}
                    />
                    {formErrors.deliveryCity && (
                      <p className="text-[12px] text-red-700 mt-1">{formErrors.deliveryCity}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="co-postal" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
                      Postal code
                    </label>
                    <input
                      id="co-postal"
                      type="text"
                      maxLength={10}
                      value={deliveryPostalCode}
                      onChange={(e) => setDeliveryPostalCode(e.target.value)}
                      placeholder="e.g. 2196"
                      className="w-full border border-[#D1D5DB] px-3.5 py-2.5 text-[14px] min-h-[44px] tabular-nums"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-[#F6F7F8] border border-[#E5E7EB] p-4 text-[13px] space-y-1.5">
                <p className="font-medium text-[#17233C]">Collection Location</p>
                <p className="text-slate-600">{config.collectionLocation}</p>
                <p className="text-[12px] text-slate-500 leading-relaxed">
                  {config.collectionInstructions}
                </p>
              </div>
            )}

            <div>
              <label htmlFor="co-notes" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
                Delivery or collection instructions (optional)
              </label>
              <textarea
                id="co-notes"
                rows={2}
                maxLength={500}
                value={deliveryInstructions}
                onChange={(e) => setDeliveryInstructions(e.target.value)}
                placeholder="Estate gate code procedure, preferred delivery hours, or gift handover note…"
                className="w-full border border-[#D1D5DB] px-3.5 py-2.5 text-[14px]"
              />
            </div>
          </section>

          {/* 3. Payment Method (Phase 1: EFT Active) */}
          <section className="space-y-4">
            <h2 className="font-display text-[17px] font-semibold text-[#17233C] pb-2 border-b border-[#ECEEF1]">
              03. Payment Method
            </h2>
            <div className="border border-[#17233C] bg-[#F6F7F8] p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[15px] font-semibold text-[#17233C]">
                  Bank EFT Transfer (South Africa · ZAR)
                </span>
                <span className="text-[12px] font-medium text-[#5E7866]">Selected</span>
              </div>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                After clicking <strong>Place Order</strong>, we will generate your unique order
                number (e.g. <span className="font-mono text-[#17233C]">XL-000001</span>), calculate
                your exact deposit, and display our EFT banking details. You may also upload proof
                of payment right away or later via Order Tracking.
              </p>
              <p className="text-[12px] text-slate-500">
                Production begins only once the store administrator manually confirms cleared funds
                in the bank account.
              </p>
            </div>
          </section>

          {/* 4. Required Policies & Personalisation Consent */}
          <section className="space-y-3 pt-2">
            <h2 className="font-display text-[17px] font-semibold text-[#17233C] pb-2 border-b border-[#ECEEF1]">
              04. Confirmation &amp; Policies
            </h2>

            <label className="flex items-start gap-3 text-[13px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => {
                  setTermsAccepted(e.target.checked);
                  setFormErrors((p) => ({ ...p, terms: '' }));
                }}
                className="mt-0.5 accent-[#17233C] w-4 h-4 shrink-0"
              />
              <span>
                I accept XL Media&apos;s{' '}
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'legal', pageId: 'terms' })}
                  className="underline text-[#17233C] cursor-pointer"
                >
                  Terms &amp; Conditions
                </button>
                ,{' '}
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'legal', pageId: 'delivery' })}
                  className="underline text-[#17233C] cursor-pointer"
                >
                  Delivery Estimates
                </button>
                ,{' '}
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'legal', pageId: 'returns' })}
                  className="underline text-[#17233C] cursor-pointer"
                >
                  Returns &amp; Cancellation Policy
                </button>
                , and{' '}
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'legal', pageId: 'popia' })}
                  className="underline text-[#17233C] cursor-pointer"
                >
                  POPIA Information Notice
                </button>
                . *
              </span>
            </label>
            {formErrors.terms && <p className="text-[12px] text-red-700 pl-7">{formErrors.terms}</p>}

            <label className="flex items-start gap-3 text-[13px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={personalisationAccepted}
                onChange={(e) => {
                  setPersonalisationAccepted(e.target.checked);
                  setFormErrors((p) => ({ ...p, personalisation: '' }));
                }}
                className="mt-0.5 accent-[#17233C] w-4 h-4 shrink-0"
              />
              <span>
                I have checked all personalisation spellings, dates, and colours, and agree to the{' '}
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'legal', pageId: 'personalised-conditions' })}
                  className="underline text-[#17233C] cursor-pointer"
                >
                  Personalised Order Conditions
                </button>{' '}
                and EFT deposit verification process (uploading proof does not auto-confirm payment). *
              </span>
            </label>
            {formErrors.personalisation && (
              <p className="text-[12px] text-red-700 pl-7">{formErrors.personalisation}</p>
            )}
          </section>

          {serverError && (
            <div role="alert" className="border border-red-300 bg-red-50 px-4 py-3 text-[13px] text-red-800">
              {serverError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-4 bg-[#17233C] text-white text-[15px] font-medium hover:bg-[#10192C] transition-colors disabled:opacity-60 cursor-pointer tabular-nums"
          >
            {submitting
              ? 'Validating & creating your order…'
              : `Place Order · ${formatZar(totals.depositRequired)} EFT Deposit Due`}
          </button>
        </div>

        {/* Right: Sticky Order Summary */}
        <aside className="lg:col-span-5 lg:sticky lg:top-28 bg-[#F6F7F8] border border-[#E5E7EB] p-6 space-y-5">
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[#17233C]">
              Order Summary &amp; Review
            </h2>
            <p className="text-[12px] text-slate-500 mt-1">
              Check quantities, colours, sizes and personalisation below. You can change
              quantities or remove items here; to correct colour, size or personalisation, remove
              the item and re-add it from its product page before placing your order.
            </p>
          </div>

          <div className="divide-y divide-[#E5E7EB]">
            {totals.items.map((item, idx) => {
              const cartItem = items[idx];
              const pers = Object.entries(item.personalisation).filter(([, v]) => v);
              const labelFor = (key: string) =>
                formatPersonalisationFieldLabel(products, item.productId, key);
              return (
                <div key={cartItem?.cartItemId ?? `${item.productId}-${idx}`} className="py-4 flex gap-3.5">
                  <div className="w-16 h-14 bg-white border border-[#E5E7EB] shrink-0 overflow-hidden">
                    <SafeImage src={item.image} alt={item.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1 min-w-0 text-[13px]">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-[#17233C] leading-snug">{item.name}</p>
                      <span className="font-semibold text-[#17233C] tabular-nums shrink-0">
                        {formatZar(item.lineTotal)}
                      </span>
                    </div>
                    <p className="text-[12px] text-slate-500 mt-0.5 tabular-nums">
                      Qty {item.quantity} × {formatZar(item.unitPrice)}
                      {item.selectedColour ? ` · ${item.selectedColour}` : ''}
                      {item.selectedSize ? ` · ${item.selectedSize}` : ''}
                    </p>
                    {cartItem && (
                      <div className="mt-2 flex items-center gap-2 no-print">
                        <button
                          type="button"
                          aria-label={`Decrease quantity of ${item.name}`}
                          onClick={() => onUpdateQuantity(cartItem.cartItemId, cartItem.quantity - 1)}
                          className="inline-flex items-center justify-center w-8 h-8 border border-[#D1D5DB] bg-white text-[#17233C] cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <span className="min-w-[1.5rem] text-center font-medium tabular-nums" aria-live="polite">
                          {cartItem.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity of ${item.name}`}
                          onClick={() => onUpdateQuantity(cartItem.cartItemId, cartItem.quantity + 1)}
                          className="inline-flex items-center justify-center w-8 h-8 border border-[#D1D5DB] bg-white text-[#17233C] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${item.name} from basket`}
                          onClick={() => onRemoveItem(cartItem.cartItemId)}
                          className="inline-flex items-center gap-1 ml-2 min-h-[36px] px-2 text-[12px] text-slate-500 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate({ page: 'product', slug: cartItem.slug })}
                          className="inline-flex items-center min-h-[36px] px-2 text-[12px] text-[#17233C] underline cursor-pointer"
                        >
                          Edit options on product page
                        </button>
                      </div>
                    )}
                    {pers.length > 0 && (
                      <div className="mt-1.5 text-[11px] text-slate-600 space-y-0.5">
                        {pers.map(([k, v]) => (
                          <p key={k}>
                            <span className="text-slate-400">{labelFor(k)}:</span>{' '}
                            <span className="text-[#17233C] font-medium">{v}</span>
                          </p>
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                      Deposit: {item.depositPercentageApplied}% ({formatZar(item.lineDeposit)}) ·{' '}
                      {item.leadTimeLabel}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-[#D1D5DB] space-y-2 text-[14px] tabular-nums">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>{formatZar(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>
                {effectiveFulfillment === 'collection' ? 'Scheduled collection' : 'Courier delivery'}
              </span>
              <span>{totals.deliveryFee === 0 ? 'R0' : formatZar(totals.deliveryFee)}</span>
            </div>
            {config.vatRegistered && config.vatRate > 0 ? (
              <div className="flex justify-between text-[12px] text-slate-500">
                <span>VAT ({config.vatRate}% incl.)</span>
                <span>Included</span>
              </div>
            ) : (
              <div className="flex justify-between text-[12px] text-slate-500">
                <span>VAT</span>
                <span>Not applicable / not VAT registered</span>
              </div>
            )}
            <div className="flex justify-between text-[16px] font-bold text-[#17233C] pt-3 border-t border-[#D1D5DB]">
              <span>Total Order Value</span>
              <span>{formatZar(totals.total)}</span>
            </div>
          </div>

          <div className="bg-white border border-[#E5E7EB] p-4 space-y-2 text-[13px] tabular-nums">
            <div className="flex justify-between font-semibold text-[#17233C]">
              <span>Required EFT Deposit Now</span>
              <span className="text-[#5E7866] text-[15px]">{formatZar(totals.depositRequired)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Outstanding Balance (when ready)</span>
              <span>{formatZar(totals.balanceRemaining)}</span>
            </div>
            <p className="text-[11px] text-slate-500 pt-1 leading-relaxed">
              Prices and deposit totals are re-validated on the server when you submit your order.
            </p>
          </div>
        </aside>
      </form>
    </main>
  );
}
