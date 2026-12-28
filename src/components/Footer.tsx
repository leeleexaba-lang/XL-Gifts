import { AppRoute, Department, LegalPage, PublicStoreConfig } from '../types/domain';
import { isSafeUrl } from '../utils/commerce';
import { StoreLogo } from './StoreLogo';

interface FooterProps {
  config: PublicStoreConfig;
  departments: Department[];
  legalPages: LegalPage[];
  onNavigate: (route: AppRoute) => void;
}

export function Footer({ config, departments, legalPages, onNavigate }: FooterProps) {
  const activeDepartments = departments
    .filter((d) => d.active)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <footer className="bg-[#17233C] text-white mt-20 no-print">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-12">
          {/* Column 1: Brand & Honest Sole-Proprietor Disclosure */}
          <div className="space-y-4">
            <StoreLogo
              src={config.logoLightUrl || '/brand/xl-footer-logo-horizontal.webp'}
              alt={`${config.storeName || 'XL Media'} logo`}
              fallbackText={config.logoText || 'XL MEDIA'}
              imgClassName="h-16 sm:h-20 w-auto max-w-[240px] object-contain"
              textClassName="font-display text-[19px] font-bold tracking-[0.14em] text-white"
            />
            <p className="text-[14px] text-white/75 leading-relaxed">
              {config.tagline}
            </p>
            <div className="pt-2 space-y-1 text-[12px] text-white/60 leading-relaxed">
              <p>{config.operatingArea}</p>
              <p>Trading structure: {config.legalEntityType}</p>
              <p>Seller: {config.legalSellerName}</p>
              {config.physicalAddress && <p>Physical address: {config.physicalAddress}</p>}
              {config.legalServiceAddress && (
                <p>Address for legal service: {config.legalServiceAddress}</p>
              )}
            </div>
          </div>

          {/* Column 2: Dynamic Departments */}
          <div>
            <h2 className="font-display text-[13px] font-semibold text-[#C6AB74] tracking-wide mb-4">
              Departments
            </h2>
            <ul className="space-y-2.5 text-[13px] text-white/75">
              {activeDepartments.map((dept) => (
                <li key={dept.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'shop', departmentSlug: dept.slug })}
                    className="hover:text-white transition-colors text-left cursor-pointer"
                  >
                    {dept.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Policies & POPIA */}
          <div>
            <h2 className="font-display text-[13px] font-semibold text-[#C6AB74] tracking-wide mb-4">
              Policies &amp; Legal
            </h2>
            <ul className="space-y-2.5 text-[13px] text-white/75">
              {legalPages.map((page) => (
                <li key={page.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'legal', pageId: page.id })}
                    className="hover:text-white transition-colors text-left cursor-pointer"
                  >
                    {page.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: Customer Support & Admin */}
          <div className="space-y-4">
            <h2 className="font-display text-[13px] font-semibold text-[#C6AB74] tracking-wide">
              Customer Care
            </h2>
            <div className="space-y-2 text-[13px] text-white/75">
              <p>
                <span className="text-white/50 block text-[11px]">Email</span>
                <span className="break-all">{config.contactEmail}</span>
              </p>
              <p>
                <span className="text-white/50 block text-[11px]">Business Telephone</span>
                <span>{config.businessPhone}</span>
              </p>
              <p>
                <span className="text-white/50 block text-[11px]">WhatsApp / Phone</span>
                <span>{config.whatsappNumber}</span>
              </p>
              {config.websiteUrl && (
                <p>
                  <span className="text-white/50 block text-[11px]">Website</span>
                  <span className="break-all">{config.websiteUrl}</span>
                </p>
              )}
              <p>
                <span className="text-white/50 block text-[11px]">Payment Method</span>
                <span>Bank EFT (ZAR · Manual verification)</span>
              </p>
            </div>

            <div className="pt-2 flex flex-col items-start gap-2 text-[13px]">
              <button
                type="button"
                onClick={() => onNavigate({ page: 'track' })}
                className="text-white hover:text-[#C6AB74] underline underline-offset-4 cursor-pointer"
              >
                Track an Existing Order
              </button>
              <a
                href="/api/legal/paia-manual?download=1"
                className="text-white/80 hover:text-white underline underline-offset-4"
              >
                Download PAIA Manual
              </a>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'unsubscribe' })}
                className="text-white/80 hover:text-white underline underline-offset-4 cursor-pointer"
              >
                Unsubscribe from updates
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'admin' })}
                className="text-white/60 hover:text-white text-[12px] cursor-pointer"
              >
                Store Administrator Portal
              </button>
            </div>

            {(isSafeUrl(config.socialInstagram) ||
              isSafeUrl(config.socialFacebook) ||
              isSafeUrl(config.socialTikTok)) && (
              <div className="pt-2 flex items-center gap-4 text-[12px] text-white/70">
                {isSafeUrl(config.socialInstagram) && (
                  <a href={config.socialInstagram} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                    Instagram
                  </a>
                )}
                {isSafeUrl(config.socialFacebook) && (
                  <a href={config.socialFacebook} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                    Facebook
                  </a>
                )}
                {isSafeUrl(config.socialTikTok) && (
                  <a href={config.socialTikTok} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                    TikTok
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mt-14 pt-6 border-t border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[12px] text-white/55">
          <p>
            © {new Date().getFullYear()} {config.storeName}. All rights reserved. Prices in South African Rand (ZAR).
          </p>
          <p className="max-w-xl sm:text-right">
            Unincorporated sole proprietorship trading identity — no CIPC registration implied unless updated in store disclosures.
          </p>
        </div>
      </div>
    </footer>
  );
}
