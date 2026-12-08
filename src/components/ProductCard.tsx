import { Department, Product } from '../types/domain';
import { formatZar, resolveDepositPercentage } from '../utils/commerce';
import { SafeImage } from './SafeImage';

interface ProductCardProps {
  product: Product;
  department?: Department;
  defaultDepositPercentage: number;
  onSelect: (slug: string) => void;
}

export function ProductCard({
  product,
  department,
  defaultDepositPercentage,
  onSelect,
}: ProductCardProps) {
  const depositPct = resolveDepositPercentage(
    product.orderMode,
    product.depositPercentage,
    defaultDepositPercentage,
  );
  const depositAmount = Math.round(product.price * (depositPct / 100));

  const modeLabel =
    product.orderMode === 'custom_quote'
      ? 'Custom quote'
      : product.personalisationEnabled
        ? 'Personalisable'
        : 'Standard';

  const availabilityText =
    product.availability === 'out_of_stock'
      ? 'Unavailable'
      : product.availability === 'low_stock'
        ? `Low stock (${product.stockQuantity})`
        : product.orderMode === 'custom_quote'
          ? 'Min. 10 sets'
          : product.leadTimeLabel;

  return (
    <article className="group flex flex-col h-full">
      <button
        type="button"
        onClick={() => onSelect(product.slug)}
        className="text-left flex flex-col h-full w-full cursor-pointer focus-visible:outline-2 focus-visible:outline-[#17233C]"
      >
        <div className="relative w-full aspect-[4/3] bg-[#F4F5F7] overflow-hidden mb-4">
          <SafeImage
            src={product.images[0]}
            alt={product.name}
            fallbackTitle={product.name}
            className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
          {product.availability === 'out_of_stock' && (
            <div className="absolute inset-0 bg-white/65 flex items-center justify-center">
              <span className="text-xs font-medium tracking-wide text-[#17233C] bg-white px-3 py-1.5 border border-[#E5E7EB]">
                Currently Out of Stock
              </span>
            </div>
          )}
        </div>

        {/* Clean unboxed metadata — zero pill badges */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-slate-500 mb-1.5">
          <span>{department?.name ?? 'XL Media'}</span>
          <span aria-hidden="true">·</span>
          <span className={product.personalisationEnabled ? 'text-[#5E7866] font-medium' : ''}>
            {modeLabel}
          </span>
          {product.isSample && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-slate-400">Sample</span>
            </>
          )}
        </div>

        <h3 className="font-display text-[16px] font-semibold text-[#17233C] leading-snug group-hover:underline underline-offset-4 decoration-[#A9894C] mb-1.5">
          {product.name}
        </h3>

        <p className="text-[13px] text-slate-600 line-clamp-2 leading-relaxed mb-3 flex-1">
          {product.shortDescription}
        </p>

        <div className="pt-2.5 border-t border-[#ECEEF1] flex flex-col gap-1 w-full">
          {product.orderMode === 'custom_quote' ? (
            <span className="text-[14px] font-semibold text-[#17233C]">
              Request Quotation
            </span>
          ) : (
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <span className="text-[15px] font-semibold text-[#17233C] tabular-nums">
                {formatZar(product.price)}
              </span>
              {product.orderMode === 'personalised_preorder' && depositPct < 100 && (
                <span className="text-[12px] text-[#5E7866] font-medium tabular-nums">
                  {formatZar(depositAmount)} deposit ({depositPct}%)
                </span>
              )}
            </div>
          )}
          <span className="text-[11.5px] text-slate-500">
            {availabilityText}
          </span>
        </div>
      </button>
    </article>
  );
}
