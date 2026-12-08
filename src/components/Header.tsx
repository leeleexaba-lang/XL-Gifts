import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, ShoppingBag, X } from 'lucide-react';
import { AppRoute, Department, PublicStoreConfig } from '../types/domain';

interface HeaderProps {
  config: PublicStoreConfig;
  departments: Department[];
  cartCount: number;
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenCart: () => void;
}

export function Header({
  config,
  departments,
  cartCount,
  currentRoute,
  onNavigate,
  onOpenCart,
}: HeaderProps) {
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setCollectionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeDepartments = departments
    .filter((d) => d.active)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const go = (route: AppRoute) => {
    setMobileOpen(false);
    setCollectionsOpen(false);
    onNavigate(route);
  };

  return (
    <div className="sticky top-0 z-40 no-print bg-white border-b border-[#E5E7EB]">
      {!bannerDismissed && config.announcementBanner?.trim() && (
        <div className="bg-[#17233C] text-white text-[12px] px-4 h-8 flex items-center justify-center relative">
          <p className="truncate pr-6 tracking-wide text-white/90">
            {config.announcementBanner}
          </p>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss announcement"
            className="absolute right-3 p-1 text-white/70 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="max-w-[1280px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden p-2 -ml-2 text-[#17233C] hover:bg-[#F6F7F8] cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              go({ page: 'home' });
            }}
            className="font-display text-[19px] font-bold tracking-[0.14em] text-[#17233C] whitespace-nowrap shrink-0"
          >
            {config.logoText || 'XL MEDIA'}
          </a>
        </div>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-[14px] font-medium text-[#17233C]/80"
        >
          <a
            href="#/shop"
            onClick={(e) => {
              e.preventDefault();
              go({ page: 'shop' });
            }}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#17233C] ${
              currentRoute.page === 'shop' && !currentRoute.departmentSlug && !currentRoute.filter
                ? 'text-[#17233C] border-b border-[#17233C]'
                : ''
            }`}
          >
            Shop All
          </a>

          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setCollectionsOpen((prev) => !prev)}
              aria-expanded={collectionsOpen}
              className={`flex items-center gap-1 whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#17233C] cursor-pointer ${
                currentRoute.page === 'shop' && currentRoute.departmentSlug
                  ? 'text-[#17233C] border-b border-[#17233C]'
                  : ''
              }`}
            >
              <span>Departments</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  collectionsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {collectionsOpen && (
              <div className="absolute left-1/2 -translate-x-1/2 top-full mt-4 w-[620px] bg-white border border-[#E5E7EB] shadow-lg p-6 grid grid-cols-2 gap-x-8 gap-y-4">
                {activeDepartments.map((dept) => (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => go({ page: 'shop', departmentSlug: dept.slug })}
                    className="text-left group py-1 cursor-pointer"
                  >
                    <span className="block font-display text-[14px] font-semibold text-[#17233C] group-hover:underline underline-offset-4 decoration-[#A9894C]">
                      {dept.name}
                    </span>
                    <span className="block text-[12px] text-slate-500 mt-0.5 line-clamp-1">
                      {dept.editorialNote || dept.description}
                    </span>
                  </button>
                ))}
                <div className="col-span-2 pt-3 mt-1 border-t border-[#ECEEF1] flex items-center justify-between text-[12px]">
                  <span className="text-slate-500">
                    {activeDepartments.length} curated departments
                  </span>
                  <button
                    type="button"
                    onClick={() => go({ page: 'shop' })}
                    className="font-medium text-[#17233C] hover:underline cursor-pointer"
                  >
                    View entire catalogue
                  </button>
                </div>
              </div>
            )}
          </div>

          <a
            href="#/shop?filter=personalised"
            onClick={(e) => {
              e.preventDefault();
              go({ page: 'shop', filter: 'personalised' });
            }}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#17233C] ${
              currentRoute.page === 'shop' && currentRoute.filter === 'personalised'
                ? 'text-[#17233C] border-b border-[#17233C]'
                : ''
            }`}
          >
            Personalised
          </a>

          <a
            href="#/shop/corporate-custom-orders"
            onClick={(e) => {
              e.preventDefault();
              go({ page: 'shop', departmentSlug: 'corporate-custom-orders' });
            }}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#17233C] ${
              currentRoute.page === 'shop' &&
              currentRoute.departmentSlug === 'corporate-custom-orders'
                ? 'text-[#17233C] border-b border-[#17233C]'
                : ''
            }`}
          >
            Corporate
          </a>

          <a
            href="#/track"
            onClick={(e) => {
              e.preventDefault();
              go({ page: 'track' });
            }}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#17233C] ${
              currentRoute.page === 'track' ? 'text-[#17233C] border-b border-[#17233C]' : ''
            }`}
          >
            Track Order
          </a>
        </nav>

        {/* Zone 3: Single primary action button */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open shopping basket, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
          >
            <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            <span className="tabular-nums">Basket ({cartCount})</span>
          </button>
        </div>
      </header>

      {/* Mobile Drawer Menu */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden bg-white border-t border-[#E5E7EB] max-h-[78vh] overflow-y-auto px-5 py-6 space-y-6"
        >
          <div className="flex flex-col space-y-3 text-[15px] font-medium text-[#17233C]">
            <button
              type="button"
              onClick={() => go({ page: 'home' })}
              className="text-left py-1.5 cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => go({ page: 'shop' })}
              className="text-left py-1.5 cursor-pointer"
            >
              Shop All Collections
            </button>
            <button
              type="button"
              onClick={() => go({ page: 'shop', filter: 'personalised' })}
              className="text-left py-1.5 cursor-pointer"
            >
              Personalised Gifts
            </button>
            <button
              type="button"
              onClick={() => go({ page: 'track' })}
              className="text-left py-1.5 cursor-pointer"
            >
              Track Order
            </button>
          </div>

          <div className="pt-4 border-t border-[#ECEEF1]">
            <p className="text-[12px] font-medium text-slate-500 mb-3">Departments</p>
            <div className="grid grid-cols-1 gap-2">
              {activeDepartments.map((dept) => (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => go({ page: 'shop', departmentSlug: dept.slug })}
                  className="text-left py-1.5 text-[14px] text-[#17233C] hover:text-[#5E7866] cursor-pointer"
                >
                  {dept.name}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#ECEEF1] flex flex-col gap-2 text-[13px] text-slate-600">
            <button
              type="button"
              onClick={() => go({ page: 'legal', pageId: 'contact' })}
              className="text-left py-1 cursor-pointer"
            >
              Contact &amp; Legal Disclosure
            </button>
            <button
              type="button"
              onClick={() => go({ page: 'admin' })}
              className="text-left py-1 cursor-pointer"
            >
              Administrator Portal
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
