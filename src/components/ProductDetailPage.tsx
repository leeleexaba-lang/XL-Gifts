import { FormEvent, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Minus, Plus, ShieldCheck, Truck } from 'lucide-react';
import {
  AppRoute,
  CartItem,
  Department,
  Product,
  PublicStoreConfig,
  QuoteRequest,
} from '../types/domain';
import {
  calculateLineDeposit,
  formatZar,
  getEffectivePrice,
  isValidEmail,
  validatePersonalisation,
} from '../utils/commerce';
import { generateId } from '../utils/crypto';
import { SafeImage } from './SafeImage';
import { MonogramPreview } from './MonogramPreview';
import { ProductCard } from './ProductCard';

interface ProductDetailPageProps {
  product: Product;
  department?: Department;
  relatedProducts: Product[];
  departments: Department[];
  config: PublicStoreConfig;
  onAddToCart: (item: CartItem) => void;
  onNavigate: (route: AppRoute) => void;
}

export function ProductDetailPage({
  product,
  department,
  relatedProducts,
  departments,
  config,
  onAddToCart,
  onNavigate,
}: ProductDetailPageProps) {
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [selectedColour, setSelectedColour] = useState(product.colours[0]?.name ?? '');
  const [selectedSize, setSelectedSize] = useState(product.sizes[0] ?? '');
  const [quantity, setQuantity] = useState(1);
  const [personalisation, setPersonalisation] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of product.personalisationFields) {
      if (f.type === 'thread_colour' && f.threadOptions?.[0]) {
        init[f.key] = f.threadOptions[0].name;
      } else if (f.type === 'select' && f.options?.[0]) {
        init[f.key] = f.options[0];
      } else {
        init[f.key] = '';
      }
    }
    return init;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [addedFeedback, setAddedFeedback] = useState(false);

  // Custom quote request state
  const [quoteName, setQuoteName] = useState('');
  const [quoteEmail, setQuoteEmail] = useState('');
  const [quotePhone, setQuotePhone] = useState('');
  const [quoteCompany, setQuoteCompany] = useState('');
  const [quoteQty, setQuoteQty] = useState(15);
  const [quoteDetails, setQuoteDetails] = useState('');
  const [quoteStatus, setQuoteStatus] = useState<'idle' | 'submitting' | 'done' | 'error'>('idle');
  const [quoteMessage, setQuoteMessage] = useState('');

  useEffect(() => {
    setActiveMediaIdx(0);
    setSelectedColour(product.colours[0]?.name ?? '');
    setSelectedSize(product.sizes[0] ?? '');
    setQuantity(1);
    const init: Record<string, string> = {};
    for (const f of product.personalisationFields) {
      if (f.type === 'thread_colour' && f.threadOptions?.[0]) {
        init[f.key] = f.threadOptions[0].name;
      } else if (f.type === 'select' && f.options?.[0]) {
        init[f.key] = f.options[0];
      } else {
        init[f.key] = '';
      }
    }
    setPersonalisation(init);
    setErrors({});
    setAddedFeedback(false);
  }, [product.id]);

  const showPreviewSlide =
    product.personalisationEnabled &&
    product.monogramPreviewStyle &&
    product.monogramPreviewStyle !== 'none';

  const mediaCount = product.images.length + (showPreviewSlide ? 1 : 0);

  const selectedColourObj = useMemo(
    () => product.colours.find((c) => c.name === selectedColour) ?? product.colours[0],
    [product.colours, selectedColour],
  );

  const threadField = product.personalisationFields.find((f) => f.type === 'thread_colour');
  const selectedThreadObj = useMemo(() => {
    const name = threadField ? personalisation[threadField.key] : '';
    return (
      threadField?.threadOptions?.find((t) => t.name === name) ??
      threadField?.threadOptions?.[0] ?? { name: 'Warm Gold', hex: '#A9894C' }
    );
  }, [threadField, personalisation]);

  const previewPrimaryText =
    personalisation.first_name ||
    personalisation.robe_one_text ||
    personalisation.baby_name ||
    personalisation.initials ||
    personalisation.pet_name ||
    personalisation.monogram_initials ||
    personalisation.name ||
    '';
  const previewSecondaryText = personalisation.second_name || personalisation.robe_two_text || '';
  const previewDateText =
    personalisation.special_date || personalisation.wedding_date || personalisation.birth_date || '';
  const previewPlacement = personalisation.placement || '';

  const unitPrice = getEffectivePrice(product);
  const pricing = useMemo(
    () =>
      calculateLineDeposit(
        unitPrice,
        quantity,
        product.orderMode,
        product.depositPercentage,
        config.defaultDepositPercentage,
      ),
    [unitPrice, quantity, product.orderMode, product.depositPercentage, config.defaultDepositPercentage],
  );

  const maxOrderQty =
    product.trackInventory && product.orderMode === 'standard'
      ? Math.max(0, product.stockQuantity)
      : 50;
  const isUnavailable =
    product.availability === 'out_of_stock' ||
    product.availability === 'archived' ||
    (product.trackInventory && product.orderMode === 'standard' && product.stockQuantity <= 0);

  const handleFieldChange = (key: string, value: string) => {
    setPersonalisation((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleAddToBasket = () => {
    if (isUnavailable || product.orderMode === 'custom_quote') return;
    const validationErrors = validatePersonalisation(
      product,
      personalisation,
      selectedColour,
      selectedSize,
    );
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const cleanedPersonalisation: Record<string, string> = {};
    for (const field of product.personalisationFields) {
      const val = (personalisation[field.key] ?? '').trim();
      if (val) cleanedPersonalisation[field.key] = val;
    }

    onAddToCart({
      cartItemId: generateId('ci'),
      productId: product.id,
      sku: product.sku,
      name: product.name,
      slug: product.slug,
      image: product.images[0] || '',
      unitPrice,
      quantity,
      orderMode: product.orderMode,
      depositPercentage: product.depositPercentage,
      selectedColour: selectedColour || undefined,
      selectedSize: selectedSize || undefined,
      personalisation: cleanedPersonalisation,
      leadTimeLabel: product.leadTimeLabel,
      collectionEligible: product.collectionEligible !== false,
    });

    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 2200);
  };

  const handleQuoteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (quoteName.trim().length < 2 || !isValidEmail(quoteEmail) || quoteQty < 1) {
      setQuoteStatus('error');
      setQuoteMessage('Please provide your name, a valid email address, and quantity.');
      return;
    }
    setQuoteStatus('submitting');
    setQuoteMessage('');
    try {
      const res = await fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          productName: product.name,
          customerName: quoteName.trim(),
          customerEmail: quoteEmail.trim().toLowerCase(),
          customerPhone: quotePhone.trim(),
          companyName: quoteCompany.trim(),
          quantity: quoteQty,
          details: quoteDetails.trim(),
        }),
      });
      const data = (await res.json()) as { quote?: QuoteRequest; error?: string };
      if (!res.ok || !data.quote) {
        throw new Error(data.error || 'Could not submit quotation enquiry.');
      }
      setQuoteStatus('done');
      setQuoteMessage(
        'Quotation enquiry recorded. The XL Media store owner will review your requirements and respond directly.',
      );
      setQuoteDetails('');
    } catch (err) {
      setQuoteStatus('error');
      setQuoteMessage(err instanceof Error ? err.message : 'Unable to submit enquiry.');
    }
  };

  const deptById = Object.fromEntries(departments.map((d) => [d.id, d]));

  return (
    <main className="max-w-[1280px] mx-auto px-4 sm:px-8 py-8 sm:py-12 pb-28 lg:pb-16">
      <div className="mb-6 flex items-center justify-between gap-4 text-[13px] text-slate-500">
        <button
          type="button"
          onClick={() =>
            department
              ? onNavigate({ page: 'shop', departmentSlug: department.slug })
              : onNavigate({ page: 'shop' })
          }
          className="inline-flex items-center gap-1.5 min-h-[44px] hover:text-[#17233C] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to {department?.name ?? 'Collections'}</span>
        </button>
        <span className="font-mono text-[12px] text-slate-400">SKU {product.sku}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        {/* Left Sticky Gallery */}
        <div className="lg:col-span-7 lg:sticky lg:top-28 space-y-4">
          {showPreviewSlide && activeMediaIdx === product.images.length ? (
            <MonogramPreview
              primaryText={previewPrimaryText}
              secondaryText={previewSecondaryText}
              dateText={previewDateText}
              threadHex={selectedThreadObj.hex}
              threadName={selectedThreadObj.name}
              fabricHex={selectedColourObj?.hex || '#F3F0EA'}
              fabricTone={selectedColourObj?.fabricTone || 'light'}
              styleVariant={product.monogramPreviewStyle}
              placement={previewPlacement}
            />
          ) : (
            <div className="w-full aspect-[4/3] bg-[#F4F5F7] overflow-hidden border border-[#ECEEF1]">
              <SafeImage
                src={product.images[activeMediaIdx] || product.images[0]}
                alt={product.name}
                fallbackTitle={product.name}
                loading="eager"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {mediaCount > 1 && (
            <div className="flex items-center gap-3 overflow-x-auto pb-1">
              {product.images.map((img, i) => (
                <button
                  key={`${img}-${i}`}
                  type="button"
                  onClick={() => setActiveMediaIdx(i)}
                  aria-label={`View product image ${i + 1}`}
                  className={`w-24 aspect-[4/3] shrink-0 overflow-hidden border transition-colors cursor-pointer ${
                    activeMediaIdx === i
                      ? 'border-[#17233C] ring-1 ring-[#17233C]'
                      : 'border-[#E5E7EB] opacity-75 hover:opacity-100'
                  }`}
                >
                  <SafeImage src={img} alt={`${product.name} view ${i + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
              {showPreviewSlide && (
                <button
                  type="button"
                  onClick={() => setActiveMediaIdx(product.images.length)}
                  className={`w-28 aspect-[4/3] shrink-0 border flex flex-col items-center justify-center p-2 text-center bg-[#F6F7F8] transition-colors cursor-pointer ${
                    activeMediaIdx === product.images.length
                      ? 'border-[#17233C] ring-1 ring-[#17233C]'
                      : 'border-[#E5E7EB] hover:border-[#17233C]/50'
                  }`}
                >
                  <span className="font-serif text-[14px] text-[#A9894C]">
                    {previewPrimaryText.slice(0, 6) || 'T.M.'}
                  </span>
                  <span className="text-[10px] text-slate-600 mt-0.5">Live Stitch Preview</span>
                </button>
              )}
            </div>
          )}

          {/* Product Story Description (Desktop placement below gallery) */}
          <div className="hidden lg:block pt-8 mt-6 border-t border-[#ECEEF1] space-y-4">
            <h2 className="font-display text-[17px] font-semibold text-[#17233C]">
              Product Details
            </h2>
            <p className="text-[15px] text-slate-600 leading-relaxed max-w-prose">
              {product.description}
            </p>
            <div className="grid grid-cols-2 gap-6 pt-4 text-[13px] text-slate-600">
              <div className="flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-[#17233C] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium text-[#17233C]">Delivery &amp; Collection</p>
                  <p className="mt-0.5 leading-relaxed">
                    Standard courier {formatZar(config.standardDeliveryFee)} across Johannesburg,
                    Sandton &amp; Greater Gauteng (free over {formatZar(config.freeDeliveryThreshold)}).
                    {product.collectionEligible === false
                      ? ' Courier delivery only — this item is not eligible for scheduled collection.'
                      : config.collectionEnabled
                        ? ' Local collection available.'
                        : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#5E7866] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium text-[#17233C]">Verified EFT Ordering</p>
                  <p className="mt-0.5 leading-relaxed">
                    {product.orderMode === 'personalised_preorder'
                      ? `Pay ${pricing.depositPercentageApplied}% deposit via bank EFT now; settle the remaining balance once inspected and ready.`
                      : product.orderMode === 'custom_quote'
                        ? 'No upfront payment required until your custom artwork and quotation are approved.'
                        : 'Paid via bank EFT using your unique order reference before dispatch.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Contiguous Purchase Module */}
        <div className="lg:col-span-5 space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-500 mb-2">
              <span>{department?.name ?? 'XL Media'}</span>
              <span aria-hidden="true">·</span>
              <span>{product.subcategory}</span>
              {product.isSample && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#A9894C]">Sample catalogue item</span>
                </>
              )}
            </div>

            <h1 className="font-display text-[28px] sm:text-[32px] font-bold tracking-[-0.02em] text-[#17233C] leading-tight mb-3">
              {product.name}
            </h1>

            <p className="text-[14px] text-slate-600 leading-relaxed mb-4">
              {product.shortDescription}
            </p>

            {product.orderMode === 'custom_quote' ? (
              <div className="py-3 border-y border-[#ECEEF1] flex items-center justify-between text-[14px]">
                <span className="font-semibold text-[#17233C]">Custom Quotation Required</span>
                <span className="text-slate-500">{product.leadTimeLabel}</span>
              </div>
            ) : (
              <div className="py-4 border-y border-[#ECEEF1] space-y-2">
                <div className="flex items-baseline justify-between gap-3 flex-wrap">
                  <span className="inline-flex flex-wrap items-baseline gap-2">
                    <span className="font-display text-[26px] font-bold text-[#17233C] tabular-nums">
                      {formatZar(unitPrice)}
                    </span>
                    {unitPrice < product.price && (
                      <span className="text-[14px] text-slate-400 line-through tabular-nums">
                        {formatZar(product.price)}
                      </span>
                    )}
                    {unitPrice < product.price && (
                      <span className="bg-[#A9894C] text-white text-[11px] font-medium tracking-wide px-2 py-0.5">
                        Promotional Price
                      </span>
                    )}
                  </span>
                  <span className="text-[12px] text-[#5E7866] font-medium">
                    {product.availability === 'out_of_stock'
                      ? 'Out of stock'
                      : product.availability === 'low_stock'
                        ? `Low stock (${product.stockQuantity} left)`
                        : product.orderMode === 'personalised_preorder'
                          ? 'Open for pre-order'
                          : 'In stock'}
                  </span>
                </div>

                {product.orderMode === 'personalised_preorder' && pricing.depositPercentageApplied < 100 && (
                  <div className="bg-[#F6F7F8] px-4 py-3 text-[13px] flex items-center justify-between gap-4">
                    <div>
                      <p className="font-medium text-[#17233C] tabular-nums">
                        {formatZar(pricing.lineDeposit)} EFT deposit now ({pricing.depositPercentageApplied}%)
                      </p>
                      <p className="text-[12px] text-slate-500 tabular-nums">
                        {formatZar(pricing.lineTotal - pricing.lineDeposit)} remaining balance when ready
                        {quantity > 1 ? ` · for ${quantity} units` : ''}
                      </p>
                    </div>
                  </div>
                )}

                <p className="text-[12px] text-slate-500 leading-relaxed">
                  Estimated production &amp; delivery:{' '}
                  <strong className="text-[#17233C] font-medium">{product.leadTimeLabel}</strong>
                  {product.processingTime ? ` · Processing: ${product.processingTime}` : ''}
                  {product.deliveryTimeEstimate ? ` · Delivery: ${product.deliveryTimeEstimate}` : ''}
                  {product.readyToShip ? ' · Ready to ship' : ''}
                </p>
              </div>
            )}
          </div>

          {/* Standard & Personalised Pre-Order Purchase Form */}
          {product.orderMode !== 'custom_quote' ? (
            <div className="space-y-5">
              {/* Colours */}
              {product.colours.length > 0 && (
                <div>
                  <div className="flex items-center justify-between text-[13px] mb-2.5">
                    <span className="font-medium text-[#17233C]">Colour</span>
                    <span className="text-slate-600">{selectedColour}</span>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    {product.colours.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setSelectedColour(c.name)}
                        aria-pressed={selectedColour === c.name}
                        className={`inline-flex items-center gap-2 px-3 py-2 border text-[13px] transition-colors cursor-pointer min-h-[44px] ${
                          selectedColour === c.name
                            ? 'border-[#17233C] bg-[#F6F7F8] text-[#17233C] font-medium'
                            : 'border-[#D1D5DB] text-slate-700 hover:border-[#17233C]/60'
                        }`}
                      >
                        <span
                          className="w-4 h-4 border border-black/15 shrink-0"
                          style={{ backgroundColor: c.hex }}
                          aria-hidden="true"
                        />
                        <span>{c.name}</span>
                      </button>
                    ))}
                  </div>
                  {errors._colour && (
                    <p className="text-[12px] text-red-700 mt-1.5">{errors._colour}</p>
                  )}
                </div>
              )}

              {/* Sizes */}
              {product.sizes.length > 0 && (
                <div>
                  <div className="flex items-center justify-between text-[13px] mb-2.5">
                    <span className="font-medium text-[#17233C]">Size / Format</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {product.sizes.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setSelectedSize(size)}
                        aria-pressed={selectedSize === size}
                        className={`px-3.5 py-2 border text-[13px] transition-colors cursor-pointer min-h-[44px] ${
                          selectedSize === size
                            ? 'border-[#17233C] bg-[#17233C] text-white font-medium'
                            : 'border-[#D1D5DB] text-[#17233C] hover:border-[#17233C]'
                        }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                  {errors._size && (
                    <p className="text-[12px] text-red-700 mt-1.5">{errors._size}</p>
                  )}
                </div>
              )}

              {/* Configurable Personalisation Fields */}
              {product.personalisationEnabled && product.personalisationFields.length > 0 && (
                <div className="pt-4 border-t border-[#ECEEF1] space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-[15px] font-semibold text-[#17233C]">
                      Personalisation Details
                    </h2>
                    {showPreviewSlide && (
                      <button
                        type="button"
                        onClick={() => setActiveMediaIdx(product.images.length)}
                        className="inline-flex items-center min-h-[44px] text-[12px] font-medium text-[#A9894C] hover:underline cursor-pointer"
                      >
                        Preview embroidery
                      </button>
                    )}
                  </div>

                  {product.personalisationFields.map((field) => {
                    const val = personalisation[field.key] ?? '';
                    const err = errors[field.key];
                    const inputId = `pers-${field.key}`;

                    if (field.type === 'thread_colour' && field.threadOptions) {
                      return (
                        <div key={field.key}>
                          <div className="flex items-center justify-between text-[13px] mb-2">
                            <span className="font-medium text-[#17233C]">
                              {field.label}
                              {field.required && <span className="text-[#A9894C] ml-0.5">*</span>}
                            </span>
                            <span className="text-slate-600">{val}</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {field.threadOptions.map((t) => (
                              <button
                                key={t.name}
                                type="button"
                                onClick={() => handleFieldChange(field.key, t.name)}
                                aria-pressed={val === t.name}
                                className={`inline-flex items-center gap-2 px-3 py-1.5 border text-[12px] cursor-pointer min-h-[44px] ${
                                  val === t.name
                                    ? 'border-[#17233C] bg-[#F6F7F8] font-medium text-[#17233C]'
                                    : 'border-[#D1D5DB] text-slate-600 hover:border-[#17233C]/60'
                                }`}
                              >
                                <span
                                  className="w-3.5 h-3.5 rounded-full border border-black/15"
                                  style={{ backgroundColor: t.hex }}
                                  aria-hidden="true"
                                />
                                <span>{t.name}</span>
                              </button>
                            ))}
                          </div>
                          {err && <p className="text-[12px] text-red-700 mt-1">{err}</p>}
                        </div>
                      );
                    }

                    if (field.type === 'select' && field.options) {
                      return (
                        <div key={field.key}>
                          <label
                            htmlFor={inputId}
                            className="block text-[13px] font-medium text-[#17233C] mb-1.5"
                          >
                            {field.label}
                            {field.required && <span className="text-[#A9894C] ml-0.5">*</span>}
                          </label>
                          <select
                            id={inputId}
                            value={val}
                            onChange={(e) => handleFieldChange(field.key, e.target.value)}
                            className="w-full border border-[#D1D5DB] bg-white px-3.5 py-2.5 text-[14px] text-[#17233C] min-h-[44px]"
                          >
                            {field.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                          {err && <p className="text-[12px] text-red-700 mt-1">{err}</p>}
                        </div>
                      );
                    }

                    if (field.type === 'textarea') {
                      return (
                        <div key={field.key}>
                          <div className="flex items-center justify-between mb-1.5">
                            <label
                              htmlFor={inputId}
                              className="text-[13px] font-medium text-[#17233C]"
                            >
                              {field.label}
                              {field.required && <span className="text-[#A9894C] ml-0.5">*</span>}
                            </label>
                            {field.maxLength && (
                              <span className="text-[11px] text-slate-400 tabular-nums">
                                {val.length}/{field.maxLength}
                              </span>
                            )}
                          </div>
                          <textarea
                            id={inputId}
                            rows={2}
                            maxLength={field.maxLength}
                            value={val}
                            placeholder={field.placeholder}
                            onChange={(e) => handleFieldChange(field.key, e.target.value)}
                            className={`w-full border px-3.5 py-2.5 text-[14px] text-[#17233C] bg-white ${
                              err ? 'border-red-600' : 'border-[#D1D5DB]'
                            }`}
                          />
                          {err && <p className="text-[12px] text-red-700 mt-1">{err}</p>}
                        </div>
                      );
                    }

                    return (
                      <div key={field.key}>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor={inputId}
                            className="text-[13px] font-medium text-[#17233C]"
                          >
                            {field.label}
                            {field.required && <span className="text-[#A9894C] ml-0.5">*</span>}
                          </label>
                          {field.maxLength && (
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {val.length}/{field.maxLength}
                            </span>
                          )}
                        </div>
                        <input
                          id={inputId}
                          type={field.type === 'date' ? 'date' : 'text'}
                          maxLength={field.maxLength}
                          value={val}
                          placeholder={field.placeholder}
                          onChange={(e) => handleFieldChange(field.key, e.target.value)}
                          className={`w-full border px-3.5 py-2.5 text-[14px] text-[#17233C] bg-white min-h-[44px] ${
                            err ? 'border-red-600' : 'border-[#D1D5DB]'
                          }`}
                        />
                        {field.helperText && !err && (
                          <p className="text-[12px] text-slate-500 mt-1">{field.helperText}</p>
                        )}
                        {err && <p className="text-[12px] text-red-700 mt-1">{err}</p>}
                      </div>
                    );
                  })}

                  <p className="text-[12px] text-slate-500 leading-relaxed">
                    Embroidery is stitched exactly as entered above. Please verify spelling and
                    capitalisation carefully before adding to your basket.
                  </p>
                </div>
              )}

              {/* Quantity & Primary Add to Basket CTA */}
              <div className="pt-2 flex items-stretch gap-3">
                <div className="inline-flex items-center border border-[#D1D5DB] bg-white shrink-0">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-11 h-12 flex items-center justify-center text-[#17233C] hover:bg-[#F6F7F8] cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center text-[14px] font-medium tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => Math.min(Math.max(1, maxOrderQty), q + 1))}
                    className="w-11 h-12 flex items-center justify-center text-[#17233C] hover:bg-[#F6F7F8] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={isUnavailable}
                  onClick={handleAddToBasket}
                  className="flex-1 px-6 h-12 bg-[#17233C] text-white text-[14px] font-medium hover:bg-[#10192C] transition-colors disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  {isUnavailable ? (
                    <span>Currently Out of Stock</span>
                  ) : addedFeedback ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Added to Basket</span>
                    </>
                  ) : (
                    <span className="tabular-nums">
                      Add to Basket · {formatZar(pricing.lineTotal)}
                    </span>
                  )}
                </button>
              </div>

              {Object.keys(errors).length > 0 && (
                <p role="alert" className="text-[13px] text-red-700">
                  Please complete the highlighted required field(s) above before adding to your
                  basket.
                </p>
              )}
            </div>
          ) : (
            /* Custom Quotation Form for Corporate / Bulk items */
            <form onSubmit={handleQuoteSubmit} className="space-y-4 bg-[#F6F7F8] border border-[#E5E7EB] p-6" noValidate>
              <h2 className="font-display text-[17px] font-semibold text-[#17233C]">
                Request a Tailored Quotation
              </h2>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                Share your estimated quantity, preferred colours, and event date. We will prepare a
                written ZAR quotation before any EFT deposit is requested.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="qt-name" className="block text-[12px] font-medium text-[#17233C] mb-1">
                    Full name *
                  </label>
                  <input
                    id="qt-name"
                    type="text"
                    value={quoteName}
                    onChange={(e) => setQuoteName(e.target.value)}
                    className="w-full border border-[#D1D5DB] bg-white px-3 py-2 text-[14px]"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="qt-company" className="block text-[12px] font-medium text-[#17233C] mb-1">
                    Company / Event (optional)
                  </label>
                  <input
                    id="qt-company"
                    type="text"
                    value={quoteCompany}
                    onChange={(e) => setQuoteCompany(e.target.value)}
                    className="w-full border border-[#D1D5DB] bg-white px-3 py-2 text-[14px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="qt-email" className="block text-[12px] font-medium text-[#17233C] mb-1">
                    Email address *
                  </label>
                  <input
                    id="qt-email"
                    type="email"
                    value={quoteEmail}
                    onChange={(e) => setQuoteEmail(e.target.value)}
                    className="w-full border border-[#D1D5DB] bg-white px-3 py-2 text-[14px]"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="qt-phone" className="block text-[12px] font-medium text-[#17233C] mb-1">
                    Mobile / WhatsApp
                  </label>
                  <input
                    id="qt-phone"
                    type="tel"
                    value={quotePhone}
                    onChange={(e) => setQuotePhone(e.target.value)}
                    className="w-full border border-[#D1D5DB] bg-white px-3 py-2 text-[14px]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="qt-qty" className="block text-[12px] font-medium text-[#17233C] mb-1">
                  Estimated Quantity *
                </label>
                <input
                  id="qt-qty"
                  type="number"
                  min={1}
                  max={10000}
                  value={quoteQty}
                  onChange={(e) => setQuoteQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-32 border border-[#D1D5DB] bg-white px-3 py-2 text-[14px] tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="qt-details" className="block text-[12px] font-medium text-[#17233C] mb-1">
                  Branding, colours &amp; deadline notes
                </label>
                <textarea
                  id="qt-details"
                  rows={3}
                  value={quoteDetails}
                  onChange={(e) => setQuoteDetails(e.target.value)}
                  placeholder="Describe items, logo/name embroidery needs, and target delivery date in Gauteng…"
                  className="w-full border border-[#D1D5DB] bg-white px-3 py-2 text-[14px]"
                />
              </div>

              <button
                type="submit"
                disabled={quoteStatus === 'submitting'}
                className="w-full py-3 bg-[#17233C] text-white text-[14px] font-medium hover:bg-[#10192C] disabled:opacity-60 cursor-pointer"
              >
                {quoteStatus === 'submitting' ? 'Sending enquiry…' : 'Submit Quotation Request'}
              </button>

              {quoteMessage && (
                <p
                  role="status"
                  className={`text-[13px] ${
                    quoteStatus === 'done' ? 'text-[#5E7866]' : 'text-red-700'
                  }`}
                >
                  {quoteMessage}
                </p>
              )}
            </form>
          )}

          {/* Mobile product description */}
          <div className="lg:hidden pt-6 border-t border-[#ECEEF1] space-y-3">
            <h2 className="font-display text-[16px] font-semibold text-[#17233C]">
              Product Details
            </h2>
            <p className="text-[14px] text-slate-600 leading-relaxed">{product.description}</p>
            <p className="text-[13px] text-slate-600">
              Courier delivery: {formatZar(config.standardDeliveryFee)} (free over{' '}
              {formatZar(config.freeDeliveryThreshold)}).
              {product.processingTime ? ` Processing: ${product.processingTime}.` : ''}
              {product.deliveryTimeEstimate ? ` Delivery: ${product.deliveryTimeEstimate}.` : ''}
              {product.collectionEligible === false
                ? ' Courier delivery only (not eligible for scheduled collection).'
                : config.collectionEnabled
                  ? ' Scheduled collection available.'
                  : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="mt-20 pt-12 border-t border-[#E5E7EB]">
          <h2 className="font-display text-[22px] font-semibold text-[#17233C] mb-8">
            You may also consider
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {relatedProducts.slice(0, 3).map((rel) => (
              <ProductCard
                key={rel.id}
                product={rel}
                department={deptById[rel.departmentId]}
                defaultDepositPercentage={config.defaultDepositPercentage}
                onSelect={(slug) => onNavigate({ page: 'product', slug })}
              />
            ))}
          </div>
        </section>
      )}

      {/* Compact Sticky Mobile Buy Bar (under 15% viewport height cap combined with header) */}
      {product.orderMode !== 'custom_quote' && !isUnavailable && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-[#E5E7EB] px-4 py-2.5 flex items-center justify-between gap-3 no-print">
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-[#17233C] tabular-nums">
              {formatZar(pricing.lineTotal)}
            </p>
            {pricing.depositPercentageApplied < 100 && (
              <p className="text-[11px] text-slate-500 tabular-nums truncate">
                {formatZar(pricing.lineDeposit)} deposit now
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleAddToBasket}
            className="px-5 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            Add to Basket
          </button>
        </div>
      )}
    </main>
  );
}
