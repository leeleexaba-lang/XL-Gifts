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

  const show = (value: string | undefined) => {
    const text = String(value ?? '').trim();
    return text || 'Not configured';
  };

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

          {/* Live synced Seller Disclosure Box (ECTA s43) */}
          <section className="mt-10 bg-[#F6F7F8] border border-[#E5E7EB] p-6 space-y-4 text-[13px]">
            <div>
              <h2 className="font-display text-[15px] font-semibold text-[#17233C]">
                Seller, Contact &amp; Disclosure Information (ECTA s43)
              </h2>
              <p className="text-[12px] text-slate-500 mt-1">
                This live information is controlled by the store owner in Admin → Settings and
                forms part of the website disclosure.
              </p>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <dt className="text-[11px] text-slate-500">Trading Name</dt>
                <dd className="font-medium text-[#17233C]">
                  {show(config.tradingName || config.storeName)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Seller Type</dt>
                <dd className="font-medium text-[#17233C]">
                  {config.sellerType === 'registered_entity'
                    ? 'Registered entity'
                    : config.sellerType === 'sole_proprietor'
                      ? 'Sole proprietor / trading name'
                      : config.sellerType === 'individual'
                        ? 'Individual / natural person'
                        : 'Not configured'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Legal Structure</dt>
                <dd className="font-medium text-[#17233C]">{show(config.legalEntityType)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Legal Seller / Proprietor</dt>
                <dd className="text-slate-700">{show(config.legalSellerName)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Registration Status</dt>
                <dd className="text-slate-700">{show(config.registrationNumber)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-slate-500">Physical Business Address</dt>
                <dd className="text-slate-700">{show(config.physicalAddress)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Address for Legal Service</dt>
                <dd className="text-slate-700">{show(config.legalServiceAddress)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Collection Address</dt>
                <dd className="text-slate-700">
                  {config.collectionEnabled ? show(config.collectionAddress) : 'Collection not offered'}
                </dd>
              </div>
              {config.courierReturnsAddress && (
                <div className="sm:col-span-2">
                  <dt className="text-[11px] text-slate-500">Courier / Returns Address (optional)</dt>
                  <dd className="text-slate-700">{config.courierReturnsAddress}</dd>
                </div>
              )}
              <div>
                <dt className="text-[11px] text-slate-500">Support Email</dt>
                <dd className="text-slate-700 break-all">{show(config.contactEmail)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Business Telephone</dt>
                <dd className="text-slate-700">{show(config.businessPhone)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">WhatsApp / Contact Number</dt>
                <dd className="text-slate-700">{show(config.whatsappNumber)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Website</dt>
                <dd className="text-slate-700 break-all">{show(config.websiteUrl)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Operating Region</dt>
                <dd className="text-slate-700">{show(config.operatingArea)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">VAT / Tax Status</dt>
                <dd className="text-slate-700">
                  {config.vatRegistered
                    ? `VAT registered (${config.vatRate}%${config.vatNumber ? ` · ${config.vatNumber}` : ''})`
                    : config.vatNumber || 'Not VAT registered (unless updated by the owner)'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Support Hours</dt>
                <dd className="text-slate-700">{show(config.supportHours)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Support Response Time</dt>
                <dd className="text-slate-700">{show(config.supportResponseTime)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-slate-500">Collection Instructions</dt>
                <dd className="text-slate-700">
                  {config.collectionEnabled
                    ? show(config.collectionInstructions)
                    : 'Collection not offered'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-slate-500">Delivery Charges &amp; Calculation</dt>
                <dd className="text-slate-700">{show(config.deliveryChargesInfo)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-slate-500">
                  Order Processing &amp; Dispatch Information
                </dt>
                <dd className="text-slate-700">{show(config.orderProcessingInfo)}</dd>
              </div>
            </dl>
            <p className="text-[12px] text-slate-600 pt-2 border-t border-[#E5E7EB] leading-relaxed">
              {show(config.legalDisclosure)}
            </p>
            <div className="pt-3 border-t border-[#E5E7EB] space-y-4">
              <div>
                <h3 className="font-display text-[14px] font-semibold text-[#17233C] mb-2">
                  POPIA Information Officer (public details)
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <dt className="text-[11px] text-slate-500">Information Officer</dt>
                    <dd className="text-slate-700">{show(config.popiaInformationOfficerName)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Position</dt>
                    <dd className="text-slate-700">
                      {show(config.popiaInformationOfficerPosition)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Email</dt>
                    <dd className="text-slate-700 break-all">
                      {show(config.popiaInformationOfficerEmail)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Telephone</dt>
                    <dd className="text-slate-700">
                      {show(config.popiaInformationOfficerPhone)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Registration Status</dt>
                    <dd className="text-slate-700">
                      {show(config.popiaInformationOfficerRegistrationStatus)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Privacy Contact</dt>
                    <dd className="text-slate-700 break-all">{show(config.privacyContact)}</dd>
                  </div>
                </dl>
              </div>
              <div className="border-t border-[#E5E7EB] pt-3">
                <h3 className="font-display text-[14px] font-semibold text-[#17233C] mb-2">
                  Privacy Administration (POPIA)
                </h3>
                <dl className="grid grid-cols-1 gap-3">
                  <div>
                    <dt className="text-[11px] text-slate-500">
                      How to submit a privacy request
                    </dt>
                    <dd className="text-slate-700">{show(config.privacyRequestMethod)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">
                      Categories of personal information processed
                    </dt>
                    <dd className="text-slate-700">{show(config.privacyDataCategories)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Purposes of processing</dt>
                    <dd className="text-slate-700">{show(config.privacyProcessingPurposes)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">
                      Operators / third-party processors
                    </dt>
                    <dd className="text-slate-700">{show(config.privacyOperators)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Retention &amp; destruction</dt>
                    <dd className="text-slate-700">{show(config.privacyRetention)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Security safeguards contact</dt>
                    <dd className="text-slate-700 break-all">
                      {show(config.privacySecurityContact)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500">Information Regulator</dt>
                    <dd className="text-slate-700 whitespace-pre-line">
                      {show(config.informationRegulatorContact)}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
            <div className="pt-3 border-t border-[#E5E7EB] flex flex-wrap gap-x-5 gap-y-2 text-[12px]">
              <a
                href="/api/legal/paia-manual"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#17233C] underline"
              >
                View PAIA manual (private body)
              </a>
              <a
                href="/api/legal/paia-manual?download=1"
                className="text-[#17233C] underline"
              >
                Download PAIA manual
              </a>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'unsubscribe' })}
                className="text-slate-600 underline cursor-pointer"
              >
                Unsubscribe from marketing updates
              </button>
            </div>
          </section>
        </article>
      </div>
    </main>
  );
}
