import { FormEvent, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { AppRoute, Department, Product, PublicStoreConfig } from '../types/domain';
import { STORE_IMAGES } from '../constants/images';
import { isProductVisibleOnStorefront, isValidEmail } from '../utils/commerce';
import { generateId } from '../utils/crypto';
import { SafeImage } from './SafeImage';
import { ProductCard } from './ProductCard';

interface HomePageProps {
  config: PublicStoreConfig;
  departments: Department[];
  products: Product[];
  onNavigate: (route: AppRoute) => void;
}

export function HomePage({ config, departments, products, onNavigate }: HomePageProps) {
  const [showcaseTab, setShowcaseTab] = useState<'featured' | 'bestsellers' | 'standard'>('featured');
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [newsletterState, setNewsletterState] = useState<'idle' | 'submitting' | 'done' | 'error'>('idle');
  const [newsletterMsg, setNewsletterMsg] = useState('');

  const deptById = Object.fromEntries(departments.map((d) => [d.id, d]));
  const activeDepartments = departments
    .filter((d) => d.active)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const storefrontProducts = products.filter((p) => isProductVisibleOnStorefront(p));
  const visibleProducts = storefrontProducts
    .filter((p) => {
      if (showcaseTab === 'featured') return p.featured;
      if (showcaseTab === 'bestsellers') return p.bestSeller;
      return p.orderMode === 'standard';
    })
    .slice(0, 6);

  const handleNewsletter = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidEmail(email)) {
      setNewsletterState('error');
      setNewsletterMsg('Please enter a valid email address.');
      return;
    }
    if (!consent) {
      setNewsletterState('error');
      setNewsletterMsg('Please confirm your POPIA consent to subscribe.');
      return;
    }
    setNewsletterState('submitting');
    setNewsletterMsg('');
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          consent: true,
          source: 'homepage_newsletter_form',
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || 'Could not subscribe right now.');
      }
      setNewsletterState('done');
      setNewsletterMsg(
        'Thank you — XL Media has saved your email for occasional seasonal updates. You can unsubscribe at any time using the link in each email or the unsubscribe page.',
      );
      setEmail('');
      setConsent(false);
    } catch (err) {
      setNewsletterState('error');
      setNewsletterMsg(err instanceof Error ? err.message : 'Unable to save subscription.');
    }
  };

  return (
    <main>
      {/* 1. Editorial Split Hero */}
      <section className="bg-[#F6F7F8] border-b border-[#E5E7EB]">
        <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch min-h-[540px] lg:min-h-[600px]">
          <div className="lg:col-span-5 px-5 sm:px-10 lg:px-12 py-12 lg:py-16 flex flex-col justify-center">
            <p className="text-[12px] font-medium tracking-[0.16em] text-[#5E7866] mb-4">
              XL MEDIA · JOHANNESBURG &amp; GAUTENG
            </p>
            <h1 className="font-display text-[clamp(2.35rem,4.1vw,3.65rem)] font-bold tracking-[-0.01em] [word-spacing:0.06em] leading-[1.08] text-[#17233C] mb-5">
              MAKE IT PERSONAL.
            </h1>
            <p className="text-[16px] sm:text-[17px] text-slate-600 leading-relaxed max-w-md mb-8">
              {config.tagline || 'Thoughtful gifts. Beautiful details. Made to mean more.'} Curated
              cotton linen, embroidered bath towels, wedding morning robes, and timeless keepsakes
              crafted to order.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate({ page: 'shop', filter: 'personalised' })}
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#17233C] text-white text-[13.5px] font-medium hover:bg-[#10192C] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                <span>Explore Personalised Gifts</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'shop' })}
                className="inline-flex items-center px-5 py-3 bg-white text-[#17233C] border border-[#17233C]/25 text-[13.5px] font-medium hover:border-[#17233C] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                Shop All Collections
              </button>
            </div>
            <div className="mt-10 pt-6 border-t border-[#E1E4E8] flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-500">
              <span>{config.defaultDepositPercentage}% EFT deposit</span>
              <span aria-hidden="true">·</span>
              <span>Guest checkout</span>
              <span aria-hidden="true">·</span>
              <span>Prices in ZAR</span>
            </div>
          </div>

          <div className="lg:col-span-7 relative min-h-[300px] sm:min-h-[400px] lg:min-h-full overflow-hidden bg-[#EAECEB]">
            <SafeImage
              src={STORE_IMAGES.heroLinen}
              alt="Folded ivory and deep navy embroidered cotton bath towels tied with woven cotton ribbon on travertine stone"
              fallbackTitle="XL Media Personalised Linen"
              loading="eager"
              className="w-full h-full lg:absolute lg:inset-0 object-cover object-center"
            />
          </div>
        </div>
      </section>

      {/* 2. Featured Personalised Products & Best Sellers */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-8 py-16 sm:py-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-[12px] font-medium text-[#A9894C] tracking-[0.12em] mb-2">
              CURATED CATALOGUE
            </p>
            <h2 className="font-display text-[26px] sm:text-[32px] font-semibold tracking-[-0.015em] text-[#17233C]">
              Crafted pieces, tailored to your order
            </h2>
          </div>

          {/* Interactive segmented filter control */}
          <div
            role="tablist"
            aria-label="Product showcase views"
            className="flex flex-wrap sm:inline-flex items-center gap-1 p-1 bg-[#F3F4F6] self-start md:self-auto max-w-full"
          >
            {[
              { id: 'featured', label: 'Featured Personalised' },
              { id: 'bestsellers', label: 'Best Sellers' },
              { id: 'standard', label: 'Ready to Ship' },
            ].map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={showcaseTab === tab.id}
                onClick={() => setShowcaseTab(tab.id as typeof showcaseTab)}
                className={`px-2.5 sm:px-3.5 min-h-[44px] text-[12px] sm:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showcaseTab === tab.id
                    ? 'bg-white text-[#17233C] shadow-xs'
                    : 'text-slate-600 hover:text-[#17233C]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
          {visibleProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              department={deptById[product.departmentId]}
              defaultDepositPercentage={config.defaultDepositPercentage}
              onSelect={(slug) => onNavigate({ page: 'product', slug })}
            />
          ))}
        </div>

        <div className="mt-12 pt-8 border-t border-[#ECEEF1] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-[13px] text-slate-500">
            Items marked <span className="text-[#17233C] font-medium">Sample</span> are starter
            catalogue entries editable or removable in the store administrator dashboard.
          </p>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'shop' })}
            className="inline-flex items-center gap-2 text-[14px] font-medium text-[#17233C] hover:text-[#5E7866] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Browse all {storefrontProducts.length} items</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* 3. Featured Departments (All 8 dynamic departments accessible) */}
      <section className="bg-[#F6F7F8] border-y border-[#E5E7EB] py-16 sm:py-20">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
          <div className="max-w-2xl mb-10">
            <p className="text-[12px] font-medium text-[#5E7866] tracking-[0.12em] mb-2">
              DEPARTMENTS
            </p>
            <h2 className="font-display text-[26px] sm:text-[32px] font-semibold tracking-[-0.015em] text-[#17233C] mb-3">
              Gift inspiration for every milestone
            </h2>
            <p className="text-[15px] text-slate-600 leading-relaxed">
              From wedding mornings and newborn welcomes to everyday home essentials and bespoke
              corporate suites across Johannesburg and Gauteng.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {activeDepartments.map((dept, idx) => (
              <button
                key={dept.id}
                type="button"
                onClick={() => onNavigate({ page: 'shop', departmentSlug: dept.slug })}
                className="group bg-white border border-[#E5E7EB] text-left flex flex-col h-full hover:border-[#17233C]/40 transition-colors cursor-pointer"
              >
                {idx < 4 && dept.heroImage ? (
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#ECEEF1]">
                    <SafeImage
                      src={dept.heroImage}
                      alt={dept.name}
                      fallbackTitle={dept.name}
                      className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                    />
                  </div>
                ) : (
                  <div className="px-5 pt-5 pb-0 flex items-center justify-between text-[12px] font-mono text-[#A9894C]">
                    <span>0{idx + 1}.</span>
                    <ArrowRight
                      className="w-3.5 h-3.5 text-[#17233C]/40 group-hover:text-[#17233C] group-hover:translate-x-0.5 transition-all"
                      aria-hidden="true"
                    />
                  </div>
                )}
                <div className="p-5 flex-1 flex flex-col">
                  <h3 className="font-display text-[16px] font-semibold text-[#17233C] group-hover:underline underline-offset-4 decoration-[#A9894C] mb-1.5">
                    {dept.name}
                  </h3>
                  <p className="text-[13px] text-slate-600 leading-relaxed flex-1">
                    {dept.editorialNote || dept.description}
                  </p>
                  <p className="mt-4 pt-3 border-t border-[#F0F1F3] text-[12px] text-slate-500">
                    {dept.subcategories.slice(0, 2).join(' · ')}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Personalisation Craft & How EFT Deposit Ordering Works */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-8 py-16 sm:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-[12px] font-medium text-[#A9894C] tracking-[0.12em]">
              HOW ORDERING WORKS
            </p>
            <h2 className="font-display text-[26px] sm:text-[32px] font-semibold tracking-[-0.015em] text-[#17233C]">
              Transparent made-to-order gifting with simple EFT deposits
            </h2>
            <p className="text-[15px] text-slate-600 leading-relaxed">
              Because our signature linen and keepsakes are embroidered specifically to your names,
              dates, and thread tones, you pay only a{' '}
              <span className="font-medium text-[#17233C]">
                {config.defaultDepositPercentage}% EFT deposit
              </span>{' '}
              upfront to confirm your order. The remaining balance is payable only once your pieces
              are inspected and ready for delivery or collection.
            </p>
            <div className="pt-2 space-y-2.5 text-[14px] text-[#17233C]">
              <div className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#5E7866] shrink-0 mt-1" aria-hidden="true" />
                <span>Every EFT payment is verified directly against our bank account — never auto-assumed.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#5E7866] shrink-0 mt-1" aria-hidden="true" />
                <span>No account creation required — track your order securely with your order number and email.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#5E7866] shrink-0 mt-1" aria-hidden="true" />
                <span>POPIA-conscious data minimisation with zero payment card storage.</span>
              </div>
            </div>
            <div className="pt-4">
              <button
                type="button"
                onClick={() => onNavigate({ page: 'legal', pageId: 'personalised-conditions' })}
                className="text-[14px] font-medium text-[#17233C] underline underline-offset-4 hover:text-[#5E7866] cursor-pointer"
              >
                Read our personalised order conditions
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
            {[
              {
                num: '01.',
                title: 'Select & Personalise',
                body: 'Choose your textile colour, size, thread tone, placement, and exact names or dates. Preview your monogram layout directly on the product page.',
              },
              {
                num: '02.',
                title: `Pay ${config.defaultDepositPercentage}% Deposit via EFT`,
                body: 'Complete guest checkout to receive a unique XL-XXXXXX reference. Transfer your deposit via bank EFT and optionally upload proof of payment.',
              },
              {
                num: '03.',
                title: 'Verified & Crafted',
                body: 'Once our store confirms funds have reflected, we place your order into production and update your live tracking milestones.',
              },
              {
                num: '04.',
                title: 'Balance & Handover',
                body: 'When your pieces arrive and pass quality inspection, settle the remaining balance via EFT for Gauteng courier delivery or scheduled collection.',
              },
            ].map((step) => (
              <div key={step.num} className="border border-[#E5E7EB] p-6 bg-white">
                <p className="font-mono text-[13px] font-medium text-[#A9894C] mb-3">
                  {step.num}
                </p>
                <h3 className="font-display text-[17px] font-semibold text-[#17233C] mb-2">
                  {step.title}
                </h3>
                <p className="text-[14px] text-slate-600 leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Newsletter with explicit POPIA Consent */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-8">
        <div className="bg-[#F6F7F8] border border-[#E5E7EB] px-6 py-12 sm:px-12 sm:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6">
            <p className="text-[12px] font-medium text-[#5E7866] tracking-[0.12em] mb-2">
              SEASONAL RELEASES
            </p>
            <h2 className="font-display text-[24px] sm:text-[28px] font-semibold text-[#17233C] mb-2">
              Hear about new gifting collections first
            </h2>
            <p className="text-[14px] text-slate-600 leading-relaxed">
              Occasional notes ahead of Valentine’s Day, Mother’s Day, weddings, and festive cut-off
              dates. No spam; unsubscribe anytime.
            </p>
          </div>

          <form onSubmit={handleNewsletter} className="lg:col-span-6 space-y-3" noValidate>
            <div className="flex flex-col sm:flex-row gap-3">
              <label htmlFor="newsletter-email" className="sr-only">
                Email address
              </label>
              <input
                id="newsletter-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.co.za"
                className="flex-1 bg-white border border-[#D1D5DB] px-4 py-3 text-[14px] text-[#17233C] placeholder:text-slate-400 min-h-[44px]"
              />
              <button
                type="submit"
                disabled={newsletterState === 'submitting'}
                className="px-6 py-3 bg-[#17233C] text-white text-[14px] font-medium hover:bg-[#10192C] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                {newsletterState === 'submitting' ? 'Saving…' : 'Subscribe'}
              </button>
            </div>
            <label className="flex items-start gap-2.5 text-[12px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 accent-[#17233C]"
              />
              <span>
                I consent to XL Media storing my email address and sending occasional seasonal
                release and cut-off updates. This is optional, not required to place an order, and
                I can unsubscribe at any time. See the{' '}
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'legal', pageId: 'popia' })}
                  className="underline text-[#17233C] cursor-pointer"
                >
                  POPIA Information Notice
                </button>
                .
              </span>
            </label>
            {newsletterMsg && (
              <p
                role="status"
                className={`text-[13px] ${
                  newsletterState === 'done' ? 'text-[#5E7866]' : 'text-red-700'
                }`}
              >
                {newsletterMsg}
              </p>
            )}
            <p className="text-[12px] text-slate-500">
              Already subscribed and want to opt out?{' '}
              <button
                type="button"
                onClick={() => onNavigate({ page: 'unsubscribe' })}
                className="underline text-[#17233C] cursor-pointer"
              >
                Unsubscribe from XL Media updates
              </button>
              .
            </p>
          </form>
        </div>
      </section>
    </main>
  );
}
