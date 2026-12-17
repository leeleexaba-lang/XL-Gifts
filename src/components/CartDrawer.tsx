import { useState } from 'react';
import { Minus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { AppRoute, CartItem, Product, PublicStoreConfig } from '../types/domain';
import { calculateCartTotals, formatZar } from '../utils/commerce';
import { SafeImage } from './SafeImage';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  products: Product[];
  config: PublicStoreConfig;
  onClose: () => void;
  onUpdateQuantity: (cartItemId: string, quantity: number) => void;
  onUpdatePersonalisation: (cartItemId: string, next: Record<string, string>) => void;
  onRemoveItem: (cartItemId: string) => void;
  onNavigate: (route: AppRoute) => void;
}

export function CartDrawer({
  open,
  items,
  products,
  config,
  onClose,
  onUpdateQuantity,
  onUpdatePersonalisation,
  onRemoveItem,
  onNavigate,
}: CartDrawerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});

  if (!open) return null;

  const totals = calculateCartTotals(items, 'delivery', config);
  const productById = Object.fromEntries(products.map((p) => [p.id, p]));

  const startEdit = (item: CartItem) => {
    setEditingId(item.cartItemId);
    setDraftValues({ ...item.personalisation });
  };

  const saveEdit = (item: CartItem) => {
    const prod = productById[item.productId];
    if (prod) {
      for (const f of prod.personalisationFields) {
        if (f.required && !(draftValues[f.key] ?? '').trim()) {
          return;
        }
      }
    }
    onUpdatePersonalisation(item.cartItemId, draftValues);
    setEditingId(null);
  };

  const formatFieldLabel = (productId: string, key: string) => {
    const prod = productById[productId];
    const field = prod?.personalisationFields.find((f) => f.key === key);
    if (field) return field.label;
    return key.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping basket"
    >
      <div
        className="fixed inset-0 bg-[#17233C]/40 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full max-w-md bg-white h-full flex flex-col border-l border-[#E5E7EB] shadow-2xl">
        <div className="px-6 py-5 border-b border-[#E5E7EB] flex items-center justify-between">
          <div>
            <h2 className="font-display text-[18px] font-semibold text-[#17233C]">
              Your Basket
            </h2>
            <p className="text-[12px] text-slate-500 tabular-nums">
              {totals.totalItemCount} {totals.totalItemCount === 1 ? 'item' : 'items'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close basket"
            className="inline-flex items-center justify-center w-11 h-11 text-slate-500 hover:text-[#17233C] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <p className="font-display text-[18px] font-semibold text-[#17233C] mb-2">
              Your basket is empty
            </p>
            <p className="text-[14px] text-slate-500 max-w-xs mb-6 leading-relaxed">
              Explore our personalised towels, robes, baby blankets, and everyday finds made to
              order in South Africa.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigate({ page: 'shop', filter: 'personalised' });
              }}
              className="px-6 py-3 bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] cursor-pointer"
            >
              Explore Personalised Gifts
            </button>
          </div>
        ) : (
          <>
            {config.freeDeliveryThreshold > 0 && (
              <div className="px-6 py-2.5 bg-[#F6F7F8] border-b border-[#ECEEF1] text-[12px] text-[#17233C]">
                {totals.freeDeliveryQualified ? (
                  <span className="text-[#5E7866] font-medium">
                    Your order qualifies for free standard Gauteng courier delivery.
                  </span>
                ) : (
                  <span className="tabular-nums">
                    Add <strong>{formatZar(totals.amountToFreeDelivery)}</strong> more for free
                    standard Gauteng delivery.
                  </span>
                )}
                {config.collectionEnabled &&
                  items.some((item) => item.collectionEligible === false) && (
                    <span className="block mt-1 text-[#7A5A18]">
                      Some items are courier-delivery only — scheduled collection is unavailable.
                    </span>
                  )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-[#ECEEF1]">
              {items.map((item, idx) => {
                const summary = totals.items[idx];
                const prod = productById[item.productId];
                const isEditing = editingId === item.cartItemId;
                const persEntries = Object.entries(item.personalisation).filter(
                  ([, v]) => v && v.trim(),
                );

                return (
                  <div key={item.cartItemId} className="py-5 flex gap-4">
                    <div className="w-20 h-16 bg-[#F4F5F7] shrink-0 overflow-hidden border border-[#ECEEF1]">
                      <SafeImage
                        src={item.image}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigate({ page: 'product', slug: item.slug });
                          }}
                          className="font-display text-[14px] font-semibold text-[#17233C] text-left hover:underline cursor-pointer"
                        >
                          {item.name}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${item.name} from basket`}
                          onClick={() => onRemoveItem(item.cartItemId)}
                          className="inline-flex items-center justify-center w-11 h-11 -m-2 text-slate-400 hover:text-red-700 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <p className="text-[12px] text-slate-500 mt-0.5">
                        {[item.selectedColour, item.selectedSize].filter(Boolean).join(' · ')}
                      </p>

                      {/* Personalisation Display / Inline Editor */}
                      {!isEditing && persEntries.length > 0 && (
                        <div className="mt-2 bg-[#F6F7F8] px-3 py-2 text-[12px] space-y-0.5">
                          {persEntries.map(([k, v]) => (
                            <p key={k} className="text-slate-600 break-words">
                              <span className="text-slate-400">{formatFieldLabel(item.productId, k)}:</span>{' '}
                              <span className="text-[#17233C] font-medium">{v}</span>
                            </p>
                          ))}
                          {prod?.personalisationEnabled && (
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              className="mt-1 inline-flex items-center gap-1 min-h-[40px] text-[12px] font-medium text-[#17233C] hover:underline cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                              <span>Edit personalisation</span>
                            </button>
                          )}
                        </div>
                      )}

                      {isEditing && prod && (
                        <div className="mt-2 bg-[#F6F7F8] border border-[#D1D5DB] p-3 space-y-2.5">
                          {prod.personalisationFields.map((f) => (
                            <div key={f.key}>
                              <label className="block text-[11px] font-medium text-[#17233C] mb-1">
                                {f.label} {f.required ? '*' : ''}
                              </label>
                              {f.type === 'select' && f.options ? (
                                <select
                                  value={draftValues[f.key] ?? ''}
                                  onChange={(e) =>
                                    setDraftValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                                  }
                                  className="w-full bg-white border border-[#D1D5DB] px-2 py-1 text-[12px]"
                                >
                                  {f.options.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : f.type === 'thread_colour' && f.threadOptions ? (
                                <select
                                  value={draftValues[f.key] ?? ''}
                                  onChange={(e) =>
                                    setDraftValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                                  }
                                  className="w-full bg-white border border-[#D1D5DB] px-2 py-1 text-[12px]"
                                >
                                  {f.threadOptions.map((opt) => (
                                    <option key={opt.name} value={opt.name}>
                                      {opt.name}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type={f.type === 'date' ? 'date' : 'text'}
                                  maxLength={f.maxLength}
                                  value={draftValues[f.key] ?? ''}
                                  onChange={(e) =>
                                    setDraftValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                                  }
                                  className="w-full bg-white border border-[#D1D5DB] px-2 py-1 text-[12px]"
                                />
                              )}
                            </div>
                          ))}
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => saveEdit(item)}
                              className="px-4 min-h-[44px] bg-[#17233C] text-white text-[12px] font-medium cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-4 min-h-[44px] text-[12px] text-slate-600 hover:text-[#17233C] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center border border-[#D1D5DB]">
                          <button
                            type="button"
                            aria-label={`Decrease quantity of ${item.name}`}
                            onClick={() => onUpdateQuantity(item.cartItemId, item.quantity - 1)}
                            className="w-11 h-11 flex items-center justify-center text-[#17233C] hover:bg-[#F6F7F8] cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="w-8 text-center text-[13px] font-medium tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase quantity of ${item.name}`}
                            onClick={() => onUpdateQuantity(item.cartItemId, item.quantity + 1)}
                            className="w-11 h-11 flex items-center justify-center text-[#17233C] hover:bg-[#F6F7F8] cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="text-right tabular-nums">
                          <p className="text-[14px] font-semibold text-[#17233C]">
                            {formatZar(summary.lineTotal)}
                          </p>
                          {summary.depositPercentageApplied < 100 && (
                            <p className="text-[11px] text-slate-500">
                              {formatZar(summary.lineDeposit)} deposit
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-[#E5E7EB] px-6 py-5 bg-[#FAFAFB] space-y-3">
              <div className="space-y-1.5 text-[13px] tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatZar(totals.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Estimated delivery</span>
                  <span>
                    {totals.deliveryFee === 0 ? 'Free (or Collection)' : formatZar(totals.deliveryFee)}
                  </span>
                </div>
                <div className="flex justify-between text-[#17233C] font-semibold pt-2 border-t border-[#E5E7EB]">
                  <span>Total Order Value</span>
                  <span>{formatZar(totals.total)}</span>
                </div>
                <div className="flex justify-between text-[#17233C] font-semibold">
                  <span>Deposit Due Now (EFT)</span>
                  <span className="text-[#5E7866]">{formatZar(totals.depositRequired)}</span>
                </div>
                {totals.balanceRemaining > 0 && (
                  <div className="flex justify-between text-[12px] text-slate-500">
                    <span>Remaining Balance (when ready)</span>
                    <span>{formatZar(totals.balanceRemaining)}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate({ page: 'checkout' });
                }}
                className="w-full min-h-[48px] px-4 bg-[#17233C] text-white text-[14px] font-medium hover:bg-[#10192C] transition-colors cursor-pointer"
              >
                Proceed to Guest Checkout
              </button>
              <p className="text-[11px] text-slate-500 text-center">
                No account required · Verified EFT banking instructions shown after ordering
              </p>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
