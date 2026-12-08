import { AppRoute, LegalPage, PublicStoreConfig } from '../types/domain';

interface LegalPageViewProps {
  pages: LegalPage[];
  activePageId: string;
  config: PublicStoreConfig;
  onNavigate: (route: AppRoute) => void;
}

export function LegalPageView({
  pages,
  activePageId,
  config,
  onNavigate,
}: LegalPageViewProps) {
  const current = pages.find((p) => p.id === activePageId) ?? pages[0];

  if (!current) {
    return null;
  }

  return (
    <main className="max-w-[1160px] mx-auto px-4 sm:px-8 py-12 sm:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        {/* Sidebar Policy List */}
        <aside className="lg:col-span-3 lg:sticky lg:top-28 border-b lg:border-b-0 lg:border-r border-[#E5E7EB] pb-6 lg:pb-0 lg:pr-6">
          <p className="text-[12px] font-medium text-[#A9894C] tracking-[0.12em] mb-4">
            POLICIES &amp; LEGAL
          </p>
          <nav aria-label="Legal policies" className="flex flex-col space-y-1.5 text-[14px]">
            {pages.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onNavigate({ page: 'legal', pageId: p.id })}
                className={`text-left py-2 px-3 transition-colors cursor-pointer ${
                  p.id === current.id
                    ? 'bg-[#F6F7F8] text-[#17233C] font-semibold'
                    : 'text-slate-600 hover:text-[#17233C]'
                }`}
              >
                {p.title}
              </button>
            ))}
          </nav>
        </aside>

        {/* Policy Document Body */}
        <article className="lg:col-span-9 max-w-3xl space-y-6">
          <header className="pb-6 border-b border-[#E5E7EB]">
            <p className="text-[12px] text-slate-500 mb-2">
              {config.storeName} · Last reviewed: {current.lastReviewed || 'Configurable in Admin'}
            </p>
            <h1 className="font-display text-[30px] sm:text-[36px] font-bold text-[#17233C] mb-2">
              {current.title}
            </h1>
            {current.subtitle && (
              <p className="text-[16px] text-slate-600 leading-relaxed">{current.subtitle}</p>
            )}
          </header>

          <div className="space-y-4 text-[15px] text-slate-700 leading-[1.75] whitespace-pre-line">
            {current.content}
          </div>

          {/* Live synced Seller Disclosure Box */}
          <section className="mt-10 bg-[#F6F7F8] border border-[#E5E7EB] p-6 space-y-3 text-[13px]">
            <h2 className="font-display text-[15px] font-semibold text-[#17233C]">
              Current Seller &amp; Contact Disclosure
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <dt className="text-[11px] text-slate-500">Trading Name</dt>
                <dd className="font-medium text-[#17233C]">{config.storeName}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Legal Structure</dt>
                <dd className="font-medium text-[#17233C]">{config.legalEntityType}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Legal Seller / Proprietor</dt>
                <dd className="text-slate-700">{config.legalSellerName}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Registration Status</dt>
                <dd className="text-slate-700">{config.registrationNumber}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Email</dt>
                <dd className="text-slate-700 break-all">{config.contactEmail}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">WhatsApp / Phone</dt>
                <dd className="text-slate-700">{config.whatsappNumber}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-slate-500">Operating Region</dt>
                <dd className="text-slate-700">{config.operatingArea}</dd>
              </div>
            </dl>
            <p className="text-[12px] text-slate-500 pt-2 border-t border-[#E5E7EB]">
              {config.legalDisclosure}
            </p>
          </section>
        </article>
      </div>
    </main>
  );
}
