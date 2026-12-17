import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { AppRoute, Department, Product, PublicStoreConfig } from '../types/domain';
import { getEffectivePrice, isProductVisibleOnStorefront } from '../utils/commerce';
import { ProductCard } from './ProductCard';

interface ShopPageProps {
  config: PublicStoreConfig;
  departments: Department[];
  products: Product[];
  departmentSlug?: string;
  initialFilter?: string;
  initialSearch?: string;
  onNavigate: (route: AppRoute) => void;
}

type SortKey = 'featured' | 'price_asc' | 'price_desc' | 'name_asc';
type ModeFilter = 'all' | 'personalised' | 'standard' | 'custom_quote';

export function ShopPage({
  config,
  departments,
  products,
  departmentSlug,
  initialFilter,
  initialSearch,
  onNavigate,
}: ShopPageProps) {
  const [search, setSearch] = useState(initialSearch ?? '');
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<ModeFilter>(
    initialFilter === 'personalised' ? 'personalised' : 'all',
  );
  const [sortBy, setSortBy] = useState<SortKey>('featured');

  const activeDepartments = useMemo(
    () => departments.filter((d) => d.active).sort((a, b) => a.sortOrder - b.sortOrder),
    [departments],
  );
  const deptById = useMemo(
    () => Object.fromEntries(departments.map((d) => [d.id, d])),
    [departments],
  );

  const currentDepartment = departmentSlug
    ? activeDepartments.find((d) => d.slug === departmentSlug)
    : undefined;

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => isProductVisibleOnStorefront(p))
      .filter((p) => (!currentDepartment ? true : p.departmentId === currentDepartment.id))
      .filter((p) =>
        selectedSubcategory === 'all'
          ? true
          : p.subcategory.toLowerCase() === selectedSubcategory.toLowerCase(),
      )
      .filter((p) => {
        if (modeFilter === 'personalised') return p.personalisationEnabled;
        if (modeFilter === 'standard') return p.orderMode === 'standard';
        if (modeFilter === 'custom_quote') return p.orderMode === 'custom_quote';
        return true;
      })
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.subcategory.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'price_asc') return getEffectivePrice(a) - getEffectivePrice(b);
        if (sortBy === 'price_desc') return getEffectivePrice(b) - getEffectivePrice(a);
        if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
        return Number(b.featured) - Number(a.featured) || Number(b.bestSeller) - Number(a.bestSeller);
      });
  }, [products, currentDepartment, selectedSubcategory, modeFilter, search, sortBy]);

  const resetFilters = () => {
    setSearch('');
    setSelectedSubcategory('all');
    setModeFilter('all');
    setSortBy('featured');
  };

  return (
    <main className="max-w-[1280px] mx-auto px-4 sm:px-8 py-10 sm:py-14">
      {/* Breadcrumb & Department Intro */}
      <nav aria-label="Breadcrumb" className="text-[12px] text-slate-500 mb-6 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onNavigate({ page: 'home' })}
          className="hover:text-[#17233C] cursor-pointer"
        >
          Home
        </button>
        <span aria-hidden="true">/</span>
        <button
          type="button"
          onClick={() => {
            setSelectedSubcategory('all');
            onNavigate({ page: 'shop' });
          }}
          className="hover:text-[#17233C] cursor-pointer"
        >
          Collections
        </button>
        {currentDepartment && (
          <>
            <span aria-hidden="true">/</span>
            <span className="text-[#17233C] font-medium">{currentDepartment.name}</span>
          </>
        )}
      </nav>

      <div className="pb-8 border-b border-[#E5E7EB] max-w-3xl">
        <h1 className="font-display text-[30px] sm:text-[38px] font-bold tracking-[-0.02em] text-[#17233C] mb-3">
          {currentDepartment
            ? currentDepartment.name
            : modeFilter === 'personalised'
              ? 'Personalised Gifts'
              : 'All Collections'}
        </h1>
        <p className="text-[15px] sm:text-[16px] text-slate-600 leading-relaxed">
          {currentDepartment
            ? currentDepartment.description
            : 'Browse curated cotton towels, morning robes, organic baby blankets, home textiles, pet keepsakes, everyday finds, and bespoke corporate gift suites.'}
        </p>
      </div>

      {/* Department Navigation Strip (scrollable on mobile, interactive buttons) */}
      <div className="py-5 border-b border-[#ECEEF1] flex items-center gap-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => {
            setSelectedSubcategory('all');
            onNavigate({ page: 'shop' });
          }}
          className={`px-3.5 min-h-[44px] inline-flex items-center text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            !currentDepartment
              ? 'bg-[#17233C] text-white'
              : 'bg-[#F3F4F6] text-[#17233C] hover:bg-[#E5E7EB]'
          }`}
        >
          All Departments
        </button>
        {activeDepartments.map((dept) => (
          <button
            key={dept.id}
            type="button"
            onClick={() => {
              setSelectedSubcategory('all');
              onNavigate({ page: 'shop', departmentSlug: dept.slug });
            }}
            className={`px-3.5 min-h-[44px] inline-flex items-center text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              currentDepartment?.id === dept.id
                ? 'bg-[#17233C] text-white'
                : 'bg-[#F3F4F6] text-[#17233C] hover:bg-[#E5E7EB]'
            }`}
          >
            {dept.name}
          </button>
        ))}
      </div>

      {/* Subcategories when inside a specific department */}
      {currentDepartment && currentDepartment.subcategories.length > 0 && (
        <div className="pt-4 pb-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
          <span className="text-slate-400 text-[12px]">Subcategories:</span>
          <button
            type="button"
            onClick={() => setSelectedSubcategory('all')}
            className={`inline-flex items-center min-h-[40px] cursor-pointer ${
              selectedSubcategory === 'all'
                ? 'text-[#17233C] font-semibold underline underline-offset-4 decoration-[#A9894C]'
                : 'text-slate-600 hover:text-[#17233C]'
            }`}
          >
            All
          </button>
          {currentDepartment.subcategories.map((sub) => (
            <button
              key={sub}
              type="button"
              onClick={() => setSelectedSubcategory(sub)}
              className={`inline-flex items-center min-h-[40px] cursor-pointer ${
                selectedSubcategory === sub
                  ? 'text-[#17233C] font-semibold underline underline-offset-4 decoration-[#A9894C]'
                  : 'text-slate-600 hover:text-[#17233C]'
              }`}
            >
              {sub}
            </button>
          ))}
        </div>
      )}

      {/* Search, Filter & Sort Toolbar */}
      <div className="py-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="shop-search" className="sr-only">
              Search products
            </label>
            <input
              id="shop-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search towels, robes, SKU…"
              className="w-full pl-10 pr-10 py-2.5 bg-white border border-[#D1D5DB] text-[14px] text-[#17233C] min-h-[44px]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-10 h-10 text-slate-400 hover:text-[#17233C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="inline-flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            <label htmlFor="shop-mode-filter" className="sr-only">
              Filter by order type
            </label>
            <select
              id="shop-mode-filter"
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as ModeFilter)}
              className="border border-[#D1D5DB] bg-white px-3 py-2.5 text-[13px] text-[#17233C] min-h-[44px]"
            >
              <option value="all">All product types</option>
              <option value="personalised">Personalisable (Pre-order)</option>
              <option value="standard">Standard ready-to-ship</option>
              <option value="custom_quote">Custom quotation</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-4">
          <span className="text-[13px] text-slate-500 tabular-nums">
            {filteredProducts.length} {filteredProducts.length === 1 ? 'item' : 'items'}
          </span>
          <div className="flex items-center gap-2">
            <label htmlFor="shop-sort" className="text-[13px] text-slate-500 whitespace-nowrap">
              Sort
            </label>
            <select
              id="shop-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="border border-[#D1D5DB] bg-white px-3 py-2.5 text-[13px] text-[#17233C] min-h-[44px]"
            >
              <option value="featured">Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="name_asc">Name: A to Z</option>
            </select>
          </div>
        </div>
      </div>

      {/* Product Grid or Empty State */}
      {filteredProducts.length === 0 ? (
        <div className="border border-[#E5E7EB] bg-[#F6F7F8] p-12 text-center my-6">
          <h2 className="font-display text-[20px] font-semibold text-[#17233C] mb-2">
            No products match your current filter
          </h2>
          <p className="text-[14px] text-slate-600 mb-6 max-w-md mx-auto">
            Try clearing your search or switching subcategories. New products can also be added to
            any department from the Administrator Portal.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="px-5 py-2.5 bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12 pt-2">
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              department={deptById[product.departmentId]}
              defaultDepositPercentage={config.defaultDepositPercentage}
              onSelect={(slug) => onNavigate({ page: 'product', slug })}
            />
          ))}
        </div>
      )}
    </main>
  );
}
