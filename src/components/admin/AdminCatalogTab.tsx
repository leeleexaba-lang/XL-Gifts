import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Plus,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Department,
  OrderRecord,
  PersonalisationField,
  Product,
  ProductColourOption,
  ProductCost,
  Supplier,
} from '../../types/domain';
import { STANDARD_THREAD_COLOURS } from '../../data/seedData';
import {
  formatZar,
  getEffectivePrice,
  getProductPricingSummary,
  isProductPublished,
  roundCurrency,
} from '../../utils/commerce';
import { generateId } from '../../utils/crypto';
import { optimiseImageFile } from '../../utils/imageProcessing';
import { cloneData } from '../../utils/browserCompat';
import { SafeImage } from '../SafeImage';

interface AdminCatalogTabProps {
  mode: 'products' | 'departments' | 'suppliers';
  products: Product[];
  productCosts: Record<string, ProductCost>;
  departments: Department[];
  suppliers: Supplier[];
  orders?: OrderRecord[];
  defaultDepositPercentage?: number;
  adminToken: string;
  onSaveProduct: (product: Product, cost?: ProductCost) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onSaveDepartment: (dept: Department) => Promise<void>;
  onDeleteDepartment: (deptId: string) => Promise<void>;
  onSaveSupplier: (supplier: Supplier) => Promise<void>;
  onDeleteSupplier: (supplierId: string) => Promise<void>;
}

type ProductStatusFilter = 'all' | 'published' | 'draft' | 'out_of_stock' | 'archived';

interface ConfirmModalState {
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'danger' | 'primary';
  onConfirm: () => Promise<void> | void;
}

const inputCls =
  'w-full border border-[#D1D5DB] bg-white px-3 py-2.5 text-[13px] text-[#17233C] min-h-[44px] focus:outline-none focus:ring-2 focus:ring-[#17233C]/30';
const labelCls = 'block text-[12px] font-medium text-[#17233C] mb-1';
const sectionCls = 'border border-[#E5E7EB] bg-white p-4 sm:p-5 space-y-4';
const sectionHeadingCls = 'font-display text-[14px] font-semibold text-[#17233C]';

function splitCsv(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of input.split(',')) {
    const value = part.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

function maxUploadsLabel(count: number): string {
  return `${count}/12 photos`;
}

function lifecycleStatus(product: Product): string {
  if (product.availability === 'archived') return 'Archived';
  if (!isProductPublished(product)) return 'Draft';
  if (product.availability === 'out_of_stock') return 'Out of stock';
  if (product.availability === 'low_stock') return 'Low stock';
  return 'Published';
}

function statusBadgeClasses(status: string): string {
  if (status === 'Published') return 'bg-[#EFF3F0] text-[#3F5A49] border-[#5E7866]/40';
  if (status === 'Draft') return 'bg-[#FFF8E8] text-[#7A5A18] border-[#A9894C]/40';
  if (status === 'Archived') return 'bg-[#F3F4F6] text-slate-500 border-[#D1D5DB]';
  return 'bg-[#FDF1F1] text-[#8B2E2E] border-[#B45353]/30';
}

export function AdminCatalogTab({
  mode,
  products,
  productCosts,
  departments,
  suppliers,
  orders = [],
  defaultDepositPercentage = 50,
  adminToken,
  onSaveProduct,
  onDeleteProduct,
  onSaveDepartment,
  onDeleteDepartment,
  onSaveSupplier,
  onDeleteSupplier,
}: AdminCatalogTabProps) {
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);

  // Product editor state
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [editingCost, setEditingCost] = useState<ProductCost>({ productId: '', unitCost: 0 });
  const [sizesText, setSizesText] = useState('');
  const [optionDrafts, setOptionDrafts] = useState<Record<string, string>>({});
  const [uploadingLabel, setUploadingLabel] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProductStatusFilter>('all');

  // Department editor state
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [subcatText, setSubcatText] = useState('');

  // Supplier editor state
  const [editingSup, setEditingSup] = useState<Supplier | null>(null);

  const referencedProductIds = useMemo(() => {
    const ids = new Set<string>();
    for (const order of orders) {
      for (const item of order.items ?? []) {
        if (item?.productId) ids.add(item.productId);
      }
    }
    return ids;
  }, [orders]);

  const emptyThreadOptions = () => STANDARD_THREAD_COLOURS.map((t) => ({ ...t }));

  const primeOptionDrafts = (fields: PersonalisationField[]) => {
    const drafts: Record<string, string> = {};
    for (const field of fields) {
      if (field.type === 'select') drafts[field.key] = (field.options ?? []).join(', ');
    }
    setOptionDrafts(drafts);
  };

  const openNewProduct = () => {
    const id = generateId('prod');
    const fields: PersonalisationField[] = [
      {
        key: 'name',
        label: 'Name / Initials',
        type: 'text',
        required: true,
        maxLength: 16,
        placeholder: 'Enter name',
      },
      {
        key: 'thread_colour',
        label: 'Thread Colour',
        type: 'thread_colour',
        required: true,
        threadOptions: emptyThreadOptions(),
      },
    ];
    setEditingProd({
      id,
      slug: '',
      sku: `XL-NEW-${id.slice(-4).toUpperCase()}`,
      name: '',
      departmentId: departments[0]?.id ?? 'dept-couples',
      subcategory: departments[0]?.subcategories[0] ?? '',
      shortDescription: '',
      description: '',
      price: 0,
      orderMode: 'personalised_preorder',
      depositPercentage: 50,
      status: 'draft',
      images: [],
      colours: [{ name: 'XL Navy', hex: '#17233C', fabricTone: 'dark' }],
      sizes: ['Standard'],
      personalisationEnabled: true,
      personalisationFields: fields,
      leadTimeLabel: '7–12 working days (made to order)',
      processingTime: '',
      deliveryTimeEstimate: '',
      availability: 'preorder',
      stockQuantity: 10,
      lowStockThreshold: 3,
      trackInventory: false,
      featured: false,
      bestSeller: false,
      readyToShip: false,
      collectionEligible: true,
      isSample: false,
      monogramPreviewStyle: 'classic',
    });
    setEditingCost({ productId: id, unitCost: 0, estimatedShippingCost: 0 });
    setSizesText('Standard');
    primeOptionDrafts(fields);
    setSaveError('');
    setNotice('');
    setActionError('');
  };

  const openEditProduct = (product: Product) => {
    const cloned = cloneData(product);
    if (!cloned.status) cloned.status = 'published';
    if (cloned.collectionEligible === undefined) cloned.collectionEligible = true;
    setEditingProd(cloned);
    setEditingCost(
      productCosts[product.id]
        ? cloneData(productCosts[product.id])
        : { productId: product.id, unitCost: 0, estimatedShippingCost: 0 },
    );
    setSizesText((cloned.sizes ?? []).join(', '));
    primeOptionDrafts(cloned.personalisationFields ?? []);
    setSaveError('');
    setNotice('');
    setActionError('');
  };

  const updateEditing = (patch: Partial<Product>) => {
    setEditingProd((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const updateField = (idx: number, patch: Partial<PersonalisationField>) => {
    setEditingProd((prev) => {
      if (!prev) return prev;
      const list = [...prev.personalisationFields];
      list[idx] = { ...list[idx], ...patch };
      return { ...prev, personalisationFields: list };
    });
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!fileList.length || !editingProd) return;
    setActionError('');
    setNotice('');

    const remaining = 12 - editingProd.images.length;
    if (remaining <= 0) {
      setActionError('A product can have at most 12 photographs. Remove a photo before uploading more.');
      return;
    }
    const batch = fileList.slice(0, remaining);
    if (fileList.length > remaining) {
      setActionError(
        `Only ${remaining} more photo${remaining === 1 ? '' : 's'} could be added (12 maximum). Extra files were skipped.`,
      );
    }

    let uploadedCount = 0;
    for (let i = 0; i < batch.length; i += 1) {
      const file = batch[i];
      try {
        setUploadingLabel(
          `Optimising photo ${i + 1} of ${batch.length}${batch.length > 1 ? ` — ${file.name}` : ''}…`,
        );
        const prepared = await optimiseImageFile(file);
        setUploadingLabel(`Uploading photo ${i + 1} of ${batch.length}…`);
        const res = await fetch('/api/uploads/product-image', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ dataBase64: prepared.dataUrl }),
        });
        const data = (await res.json()) as { url?: string; error?: string };
        if (!res.ok || !data.url) throw new Error(data.error || 'Upload failed.');
        const uploadedUrl = data.url;
        uploadedCount += 1;
        setEditingProd((prev) =>
          prev
            ? {
                ...prev,
                images: prev.images.length < 12 ? [...prev.images, uploadedUrl] : prev.images,
              }
            : prev,
        );
      } catch (err) {
        setActionError(
          `Photo ${i + 1} (${file.name || 'file'}): ${err instanceof Error ? err.message : 'Upload failed.'}`,
        );
      }
    }
    if (uploadedCount > 0) {
      setNotice(
        `${uploadedCount} photograph${uploadedCount === 1 ? '' : 's'} uploaded. Click Save to keep the changes.`,
      );
    }
    setUploadingLabel(null);
  };

  const moveImage = (idx: number, direction: -1 | 1) => {
    if (!editingProd) return;
    const target = idx + direction;
    if (target < 0 || target >= editingProd.images.length) return;
    const next = [...editingProd.images];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateEditing({ images: next });
  };

  const setMainImage = (idx: number) => {
    if (!editingProd || idx === 0) return;
    const next = [...editingProd.images];
    const [chosen] = next.splice(idx, 1);
    next.unshift(chosen);
    updateEditing({ images: next });
  };

  const removeImage = (idx: number) => {
    if (!editingProd) return;
    updateEditing({ images: editingProd.images.filter((_, i) => i !== idx) });
  };

  const updateColour = (idx: number, patch: Partial<ProductColourOption>) => {
    if (!editingProd) return;
    const list = [...editingProd.colours];
    list[idx] = { ...list[idx], ...patch };
    updateEditing({ colours: list });
  };

  const updateThread = (
    fieldIdx: number,
    threadIdx: number,
    patch: Partial<{ name: string; hex: string }>,
  ) => {
    if (!editingProd) return;
    const list = [...editingProd.personalisationFields];
    const field = list[fieldIdx];
    const threads = [...(field.threadOptions ?? [])];
    threads[threadIdx] = { ...threads[threadIdx], ...patch };
    list[fieldIdx] = { ...field, threadOptions: threads };
    updateEditing({ personalisationFields: list });
  };

  const runCatalogAction = async (action: () => Promise<void>): Promise<boolean> => {
    setActionError('');
    try {
      await action();
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'The catalogue change could not be saved.');
      return false;
    }
  };

  const validateProductForStatus = (status: 'draft' | 'published'): string | null => {
    if (!editingProd) return 'No product is open.';
    if (!editingProd.name.trim()) return 'Product name is required.';
    if (!editingProd.sku.trim()) return 'SKU is required.';
    if (!Number.isFinite(editingProd.price) || editingProd.price < 0) {
      return 'Retail price must be a valid amount of R0 or more.';
    }
    if (
      status === 'published' &&
      editingProd.orderMode !== 'custom_quote' &&
      roundCurrency(editingProd.price) <= 0
    ) {
      return 'A published product needs a retail price greater than R0. Save it as a draft until pricing is ready.';
    }
    if (editingProd.promotionalPrice !== undefined) {
      if (editingProd.orderMode === 'custom_quote') {
        return 'Promotional pricing cannot be used on custom quotation products.';
      }
      if (!Number.isFinite(editingProd.promotionalPrice) || editingProd.promotionalPrice <= 0) {
        return 'Promotional price must be greater than R0.';
      }
      if (roundCurrency(editingProd.promotionalPrice) >= roundCurrency(editingProd.price)) {
        return 'Promotional price must be lower than the retail price.';
      }
    }
    if (
      editingProd.depositPercentage !== undefined &&
      (!Number.isFinite(editingProd.depositPercentage) ||
        editingProd.depositPercentage < 0 ||
        editingProd.depositPercentage > 100)
    ) {
      return 'Deposit percentage must be between 0 and 100.';
    }
    if (editingProd.images.length > 12) return 'A product can have at most 12 photographs.';
    return null;
  };

  const persistProduct = async (status: 'draft' | 'published') => {
    if (!editingProd) return;
    const validationError = validateProductForStatus(status);
    if (validationError) {
      setSaveError(validationError);
      return;
    }
    setSavingProduct(true);
    setSaveError('');
    try {
      const slug = editingProd.slug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
      const cleanedFields = editingProd.personalisationFields.map((field) => {
        const base: PersonalisationField = {
          ...field,
          key: field.key.trim() || `field_${Math.random().toString(36).slice(2, 6)}`,
          label: field.label.trim(),
        };
        if (base.type === 'select') {
          base.options = splitCsv(optionDrafts[field.key] ?? (field.options ?? []).join(', '));
        } else {
          delete base.options;
        }
        if (base.type !== 'thread_colour') {
          delete base.threadOptions;
        }
        return base;
      });
      const productToSave: Product = {
        ...editingProd,
        name: editingProd.name.trim(),
        sku: editingProd.sku.trim(),
        slug: slug || editingProd.id,
        status,
        sizes: splitCsv(sizesText),
        images: editingProd.images.slice(0, 12),
        personalisationFields: cleanedFields,
      };
      await onSaveProduct(
        productToSave,
        { ...editingCost, productId: editingProd.id },
      );
      setEditingProd(null);
      setNotice(
        status === 'published'
          ? `Published "${productToSave.name}" to the storefront.`
          : `Saved "${productToSave.name}" as a draft.`,
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const saveProductForm = async (e: FormEvent) => {
    e.preventDefault();
    const isExisting = Boolean(editingProd && products.some((p) => p.id === editingProd.id));
    const currentStatus = editingProd?.status === 'draft' ? 'draft' : 'published';
    await persistProduct(isExisting ? currentStatus : 'draft');
  };

  const quickUpdateProduct = async (product: Product, patch: Partial<Product>, message: string) => {
    const ok = await runCatalogAction(async () => {
      const cloned = cloneData(product);
      Object.assign(cloned, patch);
      const cost = productCosts[product.id] ? cloneData(productCosts[product.id]) : undefined;
      await onSaveProduct(cloned, cost);
    });
    if (ok) setNotice(message);
  };

  const requestArchiveProduct = (product: Product) => {
    setConfirmModal({
      title: `Archive "${product.name}"?`,
      message:
        'Archived products are hidden from the storefront and cannot be ordered. Existing customer orders are untouched and you can restore the product at any time.',
      confirmLabel: 'Archive Product',
      tone: 'primary',
      onConfirm: async () => {
        await quickUpdateProduct(
          product,
          { availability: 'archived' },
          `Archived "${product.name}". It is now hidden from the storefront.`,
        );
      },
    });
  };

  const requestDeleteProduct = (product: Product) => {
    if (referencedProductIds.has(product.id)) {
      const alreadyArchived = product.availability === 'archived';
      setConfirmModal({
        title: 'This product is in existing customer orders',
        message:
          'Products referenced by customer orders cannot be permanently deleted, because order history must be preserved. Archive the product instead to hide it from the storefront while keeping historical orders intact.',
        confirmLabel: alreadyArchived ? 'Close' : 'Archive Instead',
        tone: 'primary',
        onConfirm: async () => {
          if (!alreadyArchived) {
            await quickUpdateProduct(
              product,
              { availability: 'archived' },
              `Archived "${product.name}" instead of deleting it. Existing orders remain intact.`,
            );
          }
        },
      });
      return;
    }
    setConfirmModal({
      title: `Delete "${product.name}" permanently?`,
      message:
        'This cannot be undone. The product and its private supplier cost will be removed. No existing customer orders reference this product.',
      confirmLabel: 'Delete Permanently',
      tone: 'danger',
      onConfirm: async () => {
        const ok = await runCatalogAction(() => onDeleteProduct(product.id));
        if (ok) {
          setNotice(`Deleted "${product.name}".`);
          if (editingProd?.id === product.id) setEditingProd(null);
        }
      },
    });
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      if (statusFilter === 'published' && lifecycleStatus(product) !== 'Published') return false;
      if (statusFilter === 'draft' && lifecycleStatus(product) !== 'Draft') return false;
      if (statusFilter === 'out_of_stock' && lifecycleStatus(product) !== 'Out of stock') return false;
      if (statusFilter === 'archived' && lifecycleStatus(product) !== 'Archived') return false;
      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q) ||
        product.subcategory.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, statusFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<ProductStatusFilter, number> = {
      all: products.length,
      published: 0,
      draft: 0,
      out_of_stock: 0,
      archived: 0,
    };
    for (const product of products) {
      const status = lifecycleStatus(product);
      if (status === 'Published') counts.published += 1;
      else if (status === 'Draft') counts.draft += 1;
      else if (status === 'Out of stock') counts.out_of_stock += 1;
      else if (status === 'Archived') counts.archived += 1;
    }
    return counts;
  }, [products]);

  const pricingPreview = useMemo(() => {
    if (!editingProd) return null;
    return getProductPricingSummary(
      {
        price: Number.isFinite(editingProd.price) ? editingProd.price : 0,
        promotionalPrice: editingProd.promotionalPrice,
        orderMode: editingProd.orderMode,
        depositPercentage: editingProd.depositPercentage,
      },
      defaultDepositPercentage,
    );
  }, [editingProd, defaultDepositPercentage]);

  const productActions = (product: Product, compact: boolean) => {
    const status = lifecycleStatus(product);
    const btnCls = compact
      ? 'inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] border text-[12px] font-medium cursor-pointer transition-colors'
      : 'inline-flex items-center gap-1 text-[12px] font-medium hover:underline cursor-pointer py-1';
    return (
      <div className={compact ? 'grid grid-cols-2 gap-2' : 'flex flex-wrap items-center gap-x-3 gap-y-1'}>
        <button
          type="button"
          onClick={() => openEditProduct(product)}
          className={
            compact
              ? `${btnCls} border-[#17233C] text-[#17233C] hover:bg-[#17233C] hover:text-white`
              : btnCls
          }
        >
          Edit
        </button>
        {status === 'Draft' && (
          <button
            type="button"
            onClick={() =>
              void quickUpdateProduct(
                product,
                {
                  status: 'published',
                  availability:
                    product.availability === 'archived' ? 'available' : product.availability,
                },
                `Published "${product.name}" to the storefront.`,
              )
            }
            className={
              compact
                ? `${btnCls} border-[#5E7866] text-[#3F5A49] hover:bg-[#5E7866] hover:text-white`
                : `${btnCls} text-[#3F5A49]`
            }
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            Publish
          </button>
        )}
        {status === 'Published' && (
          <button
            type="button"
            onClick={() =>
              void quickUpdateProduct(
                product,
                { status: 'draft' },
                `Unpublished "${product.name}". It is now saved as a draft and hidden.`,
              )
            }
            className={
              compact
                ? `${btnCls} border-[#A9894C] text-[#7A5A18] hover:bg-[#A9894C] hover:text-white`
                : `${btnCls} text-[#7A5A18]`
            }
          >
            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            Unpublish
          </button>
        )}
        {status === 'Archived' ? (
          <button
            type="button"
            onClick={() =>
              void quickUpdateProduct(
                product,
                {
                  availability:
                    product.orderMode === 'personalised_preorder' ? 'preorder' : 'available',
                },
                `Restored "${product.name}"${product.status === 'draft' ? ' as a draft' : ''}.`,
              )
            }
            className={
              compact
                ? `${btnCls} border-[#5E7866] text-[#3F5A49] hover:bg-[#5E7866] hover:text-white`
                : `${btnCls} text-[#3F5A49]`
            }
          >
            <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
            Restore
          </button>
        ) : (
          <button
            type="button"
            onClick={() => requestArchiveProduct(product)}
            className={
              compact
                ? `${btnCls} border-[#D1D5DB] text-slate-700 hover:border-[#17233C]`
                : btnCls
            }
          >
            <Archive className="w-3.5 h-3.5" aria-hidden="true" />
            Archive
          </button>
        )}
        <button
          type="button"
          onClick={() => requestDeleteProduct(product)}
          className={
            compact
              ? `${btnCls} border-red-200 text-red-700 hover:bg-red-700 hover:text-white`
              : `${btnCls} text-red-700`
          }
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          Delete
        </button>
      </div>
    );
  };

  const confirmDialog = confirmModal && (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="bg-white border border-[#17233C] w-full sm:max-w-md p-5 space-y-4 shadow-xl">
        <h3 id="confirm-modal-title" className="font-display text-[17px] font-semibold text-[#17233C]">
          {confirmModal.title}
        </h3>
        <p className="text-[13px] text-slate-600 leading-relaxed">{confirmModal.message}</p>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => setConfirmModal(null)}
            className="px-4 min-h-[44px] border border-[#D1D5DB] text-[13px] font-medium text-slate-700 hover:border-[#17233C] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const action = confirmModal.onConfirm;
              setConfirmModal(null);
              void action();
            }}
            className={`px-4 min-h-[44px] text-white text-[13px] font-medium cursor-pointer ${
              confirmModal.tone === 'danger'
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-[#17233C] hover:bg-[#10192C]'
            }`}
          >
            {confirmModal.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );

  if (mode === 'products') {
    const editingIsExisting = Boolean(editingProd && products.some((p) => p.id === editingProd.id));
    const editingStatus = editingProd?.status === 'draft' ? 'draft' : 'published';
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[13px] text-slate-600">
            Manage storefront products, photographs, options and isolated admin-only supplier costs.
          </p>
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Product</span>
          </button>
        </div>

        {notice && (
          <p role="status" className="text-[12px] bg-[#EFF3F0] border border-[#5E7866]/40 px-3 py-2 text-[#17233C]">
            {notice}
          </p>
        )}
        {actionError && (
          <p role="alert" className="text-[12px] bg-red-50 border border-red-200 px-3 py-2 text-red-800">
            {actionError}
          </p>
        )}

        {editingProd && (
          <form
            onSubmit={saveProductForm}
            className="bg-white border border-[#17233C] p-4 sm:p-6 space-y-5"
            noValidate
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#ECEEF1]">
              <div>
                <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
                  {editingIsExisting ? 'Edit Product' : 'New Product'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Current status:{' '}
                  <span className="font-medium text-[#17233C]">
                    {editingProd.availability === 'archived'
                      ? 'Archived'
                      : editingStatus === 'draft'
                        ? 'Draft (hidden)'
                        : 'Published'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProd(null)}
                className="px-3 min-h-[44px] text-[12px] text-slate-600 hover:text-[#17233C] cursor-pointer"
              >
                Cancel
              </button>
            </div>

            {saveError && (
              <p role="alert" className="text-[12px] bg-red-50 border border-red-200 px-3 py-2 text-red-800">
                {saveError}
              </p>
            )}

            {/* A. Basic Details */}
            <section className={sectionCls}>
              <h4 className={sectionHeadingCls}>A. Basic Details</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className={labelCls} htmlFor="prod-name">
                    Product Name *
                  </label>
                  <input
                    id="prod-name"
                    required
                    value={editingProd.name}
                    onChange={(e) => updateEditing({ name: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-sku">
                    SKU *
                  </label>
                  <input
                    id="prod-sku"
                    required
                    value={editingProd.sku}
                    onChange={(e) => updateEditing({ sku: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-slug">
                    URL Slug
                  </label>
                  <input
                    id="prod-slug"
                    value={editingProd.slug}
                    onChange={(e) => updateEditing({ slug: e.target.value })}
                    placeholder="auto-generated from name if left blank"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-dept">
                    Department
                  </label>
                  <select
                    id="prod-dept"
                    value={editingProd.departmentId}
                    onChange={(e) => updateEditing({ departmentId: e.target.value })}
                    className={inputCls}
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-subcategory">
                    Subcategory
                  </label>
                  <input
                    id="prod-subcategory"
                    value={editingProd.subcategory}
                    onChange={(e) => updateEditing({ subcategory: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-order-mode">
                    Order Mode
                  </label>
                  <select
                    id="prod-order-mode"
                    value={editingProd.orderMode}
                    onChange={(e) =>
                      updateEditing({ orderMode: e.target.value as Product['orderMode'] })
                    }
                    className={inputCls}
                  >
                    <option value="personalised_preorder">Personalised Pre-Order</option>
                    <option value="standard">Standard Purchase</option>
                    <option value="custom_quote">Custom Quotation Required</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls} htmlFor="prod-short">
                    Short Summary
                  </label>
                  <textarea
                    id="prod-short"
                    rows={2}
                    value={editingProd.shortDescription}
                    onChange={(e) => updateEditing({ shortDescription: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className={labelCls} htmlFor="prod-desc">
                    Full Description
                  </label>
                  <textarea
                    id="prod-desc"
                    rows={4}
                    value={editingProd.description}
                    onChange={(e) => updateEditing({ description: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
            </section>

            {/* B. Pricing & Deposit */}
            <section className={sectionCls}>
              <h4 className={sectionHeadingCls}>B. Pricing &amp; Deposit</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls} htmlFor="prod-price">
                    Retail Price (ZAR) *
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingProd.price}
                    onChange={(e) =>
                      updateEditing({ price: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-promo">
                    Promotional Price (ZAR, optional)
                  </label>
                  <input
                    id="prod-promo"
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingProd.promotionalPrice ?? ''}
                    disabled={editingProd.orderMode === 'custom_quote'}
                    onChange={(e) =>
                      updateEditing({
                        promotionalPrice: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className={`${inputCls} tabular-nums disabled:bg-slate-100`}
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Must be lower than the retail price. Leave blank for no promotion.
                  </p>
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-deposit">
                    Deposit Override (%)
                  </label>
                  <input
                    id="prod-deposit"
                    type="number"
                    min={0}
                    max={100}
                    value={editingProd.depositPercentage ?? defaultDepositPercentage}
                    onChange={(e) =>
                      updateEditing({
                        depositPercentage: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                      })
                    }
                    className={`${inputCls} tabular-nums`}
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Store default is {defaultDepositPercentage}%. Set 100 for full payment upfront.
                  </p>
                </div>
              </div>
              {pricingPreview && editingProd.orderMode !== 'custom_quote' && (
                <div className="bg-[#F6F7F8] border border-[#E5E7EB] px-4 py-3 text-[12px] grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                  <div>
                    <p className="text-slate-500">Customer pays</p>
                    <p className="font-semibold text-[#17233C]">
                      {formatZar(pricingPreview.effectivePrice)}
                    </p>
                    {pricingPreview.hasPromotion && (
                      <p className="text-slate-500 line-through">{formatZar(pricingPreview.listPrice)}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-slate-500">Deposit ({pricingPreview.depositPercentage}%)</p>
                    <p className="font-semibold text-[#17233C]">
                      {formatZar(pricingPreview.depositAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Balance</p>
                    <p className="font-semibold text-[#17233C]">
                      {formatZar(pricingPreview.balanceAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Promotion saving</p>
                    <p className="font-semibold text-[#5E7866]">
                      {pricingPreview.hasPromotion ? formatZar(pricingPreview.discountAmount) : '—'}
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* C. Photographs */}
            <section className={sectionCls}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className={sectionHeadingCls}>C. Product Photographs</h4>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {maxUploadsLabel(editingProd.images.length)} · first photo is the main image
                </span>
              </div>
              <p className="text-[12px] text-slate-600 leading-relaxed">
                Upload photos from your phone or computer. JPG, PNG and WebP are accepted; large phone
                photos are automatically resized and optimised before upload.
              </p>
              {editingProd.images.length === 0 ? (
                <div className="border border-dashed border-[#D1D5DB] bg-[#F9FAFB] p-5 text-center text-[12px] text-slate-500">
                  No photographs yet. Add at least one photo before publishing.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {editingProd.images.map((url, idx) => (
                    <div key={`${url}-${idx}`} className="border border-[#E5E7EB] bg-[#F9FAFB] p-2 space-y-2">
                      <div className="relative aspect-[4/3] bg-[#EEF0F3] overflow-hidden">
                        <SafeImage src={url} alt={`Product photo ${idx + 1}`} className="w-full h-full object-cover" />
                        {idx === 0 && (
                          <span className="absolute top-1.5 left-1.5 bg-[#17233C] text-white text-[10px] px-1.5 py-0.5">
                            Main
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        {idx !== 0 ? (
                          <button
                            type="button"
                            onClick={() => setMainImage(idx)}
                            title="Set as main image"
                            aria-label={`Set photo ${idx + 1} as main image`}
                            className="inline-flex items-center gap-1 px-2 min-h-[36px] border border-[#D1D5DB] bg-white text-[11px] text-[#17233C] hover:border-[#17233C] cursor-pointer"
                          >
                            <Star className="w-3 h-3" aria-hidden="true" />
                            Main
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#5E7866] font-medium px-2">Main image</span>
                        )}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveImage(idx, -1)}
                            disabled={idx === 0}
                            aria-label={`Move photo ${idx + 1} earlier`}
                            className="inline-flex items-center justify-center w-9 h-9 border border-[#D1D5DB] bg-white text-[#17233C] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveImage(idx, 1)}
                            disabled={idx === editingProd.images.length - 1}
                            aria-label={`Move photo ${idx + 1} later`}
                            className="inline-flex items-center justify-center w-9 h-9 border border-[#D1D5DB] bg-white text-[#17233C] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeImage(idx)}
                            aria-label={`Remove photo ${idx + 1}`}
                            className="inline-flex items-center justify-center w-9 h-9 border border-red-200 bg-white text-red-700 hover:bg-red-700 hover:text-white cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <label
                  className={`inline-flex items-center gap-2 px-4 min-h-[44px] border border-dashed border-[#9CA3AF] text-[12px] font-medium text-[#17233C] hover:border-[#17233C] cursor-pointer ${
                    uploadingLabel || editingProd.images.length >= 12
                      ? 'opacity-50 pointer-events-none'
                      : ''
                  }`}
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {uploadingLabel
                      ? uploadingLabel
                      : editingProd.images.length >= 12
                        ? 'Photo limit reached (12)'
                        : 'Upload Photos (phone or computer)'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    disabled={uploadingLabel !== null || editingProd.images.length >= 12}
                    onChange={(e) => void handleImageUpload(e)}
                    className="hidden"
                  />
                </label>
              </div>
            </section>

            {/* D. Options & Personalisation */}
            <section className={sectionCls}>
              <h4 className={sectionHeadingCls}>D. Options &amp; Personalisation</h4>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12px] font-medium text-[#17233C]">Colour Options</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const existing = new Set(
                          editingProd.colours.map((c) => c.name.toLowerCase()),
                        );
                        const additions = STANDARD_THREAD_COLOURS.filter(
                          (c) => !existing.has(c.name.toLowerCase()),
                        ).map((c) => ({
                          name: c.name,
                          hex: c.hex,
                          fabricTone:
                            c.name === 'XL Navy' || c.name === 'Charcoal Slate'
                              ? ('dark' as const)
                              : c.name === 'Crisp Ivory'
                                ? ('light' as const)
                                : ('neutral' as const),
                        }));
                        updateEditing({ colours: [...editingProd.colours, ...additions] });
                      }}
                      className="px-3 min-h-[40px] border border-[#D1D5DB] text-[12px] text-[#17233C] hover:border-[#17233C] cursor-pointer"
                    >
                      Add XL palette colours
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateEditing({
                          colours: [
                            ...editingProd.colours,
                            { name: '', hex: '#17233C', fabricTone: 'neutral' },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 min-h-[40px] border border-[#17233C] text-[12px] font-medium text-[#17233C] hover:bg-[#17233C] hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      Add Colour
                    </button>
                  </div>
                </div>
                {editingProd.colours.length === 0 ? (
                  <p className="text-[12px] text-slate-500">No colour options configured.</p>
                ) : (
                  <div className="space-y-2">
                    {editingProd.colours.map((colour, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-center border border-[#ECEEF1] p-2"
                      >
                        <input
                          value={colour.name}
                          onChange={(e) => updateColour(idx, { name: e.target.value })}
                          placeholder="Colour name"
                          aria-label={`Colour ${idx + 1} name`}
                          className="col-span-5 border border-[#D1D5DB] px-2.5 min-h-[44px] text-[13px]"
                        />
                        <div className="col-span-4 flex items-center gap-1.5">
                          <input
                            type="color"
                            value={/^#[0-9a-fA-F]{6}$/.test(colour.hex) ? colour.hex : '#17233C'}
                            onChange={(e) => updateColour(idx, { hex: e.target.value.toUpperCase() })}
                            aria-label={`Colour ${idx + 1} swatch`}
                            className="w-9 h-11 border border-[#D1D5DB] cursor-pointer shrink-0"
                          />
                          <input
                            value={colour.hex}
                            onChange={(e) => updateColour(idx, { hex: e.target.value })}
                            aria-label={`Colour ${idx + 1} hex value`}
                            className="w-full border border-[#D1D5DB] px-2 min-h-[44px] text-[12px] font-mono"
                          />
                        </div>
                        <select
                          value={colour.fabricTone ?? 'neutral'}
                          onChange={(e) =>
                            updateColour(idx, {
                              fabricTone: e.target.value as ProductColourOption['fabricTone'],
                            })
                          }
                          aria-label={`Colour ${idx + 1} fabric tone`}
                          className="col-span-2 border border-[#D1D5DB] bg-white px-1 min-h-[44px] text-[12px]"
                        >
                          <option value="neutral">Neutral</option>
                          <option value="light">Light</option>
                          <option value="dark">Dark</option>
                        </select>
                        <button
                          type="button"
                          aria-label={`Remove colour ${idx + 1}`}
                          onClick={() =>
                            updateEditing({
                              colours: editingProd.colours.filter((_, i) => i !== idx),
                            })
                          }
                          className="col-span-1 inline-flex items-center justify-center min-h-[44px] text-slate-400 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className={labelCls} htmlFor="prod-sizes">
                  Sizes / Formats (comma-separated)
                </label>
                <input
                  id="prod-sizes"
                  value={sizesText}
                  onChange={(e) => setSizesText(e.target.value)}
                  placeholder="Standard, Large, Gift Set"
                  className={inputCls}
                />
              </div>

              <label className="inline-flex items-center gap-2 min-h-[44px] text-[13px] text-[#17233C] cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4"
                  checked={editingProd.personalisationEnabled}
                  onChange={(e) => updateEditing({ personalisationEnabled: e.target.checked })}
                />
                <span>Personalisation enabled</span>
              </label>

              {editingProd.personalisationEnabled && (
                <div className="space-y-3 pt-2 border-t border-[#ECEEF1]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] font-medium text-[#17233C]">Personalisation Fields</p>
                    <button
                      type="button"
                      onClick={() => {
                        const key = `field_${Date.now().toString(36)}_${editingProd.personalisationFields.length + 1}`;
                        const nextField: PersonalisationField = {
                          key,
                          label: 'Custom Text',
                          type: 'text',
                          required: false,
                          maxLength: 20,
                        };
                        updateEditing({
                          personalisationFields: [...editingProd.personalisationFields, nextField],
                        });
                      }}
                      className="inline-flex items-center gap-1 px-3 min-h-[40px] border border-[#17233C] text-[12px] font-medium text-[#17233C] hover:bg-[#17233C] hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      Add Field
                    </button>
                  </div>
                  {editingProd.personalisationFields.length === 0 && (
                    <p className="text-[12px] text-slate-500">
                      No personalisation fields yet. Add fields such as Name, Date or Thread Colour.
                    </p>
                  )}
                  {editingProd.personalisationFields.map((field, idx) => (
                    <div key={`${field.key}-${idx}`} className="border border-[#E5E7EB] p-3 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] text-slate-500 mb-1">Field label</label>
                          <input
                            value={field.label}
                            onChange={(e) => updateField(idx, { label: e.target.value })}
                            placeholder="Field label"
                            className={`${inputCls} min-h-[40px] py-1.5`}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] text-slate-500 mb-1">Type</label>
                          <select
                            value={field.type}
                            onChange={(e) => {
                              const nextType = e.target.value as PersonalisationField['type'];
                              const patch: Partial<PersonalisationField> = { type: nextType };
                              if (nextType === 'thread_colour') {
                                patch.threadOptions =
                                  field.threadOptions?.length
                                    ? field.threadOptions
                                    : emptyThreadOptions();
                              }
                              if (nextType === 'select') {
                                setOptionDrafts((prev) =>
                                  field.key in prev
                                    ? prev
                                    : { ...prev, [field.key]: (field.options ?? []).join(', ') },
                                );
                              }
                              updateField(idx, patch);
                            }}
                            className={`${inputCls} min-h-[40px] py-1.5`}
                          >
                            <option value="text">Text</option>
                            <option value="date">Date</option>
                            <option value="textarea">Short Message</option>
                            <option value="select">Dropdown</option>
                            <option value="thread_colour">Thread Colour</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] text-slate-500 mb-1">Max chars</label>
                          <input
                            type="number"
                            min={1}
                            max={300}
                            disabled={
                              field.type === 'thread_colour' || field.type === 'select'
                            }
                            value={field.maxLength ?? 20}
                            onChange={(e) =>
                              updateField(idx, { maxLength: Number(e.target.value) || 20 })
                            }
                            className={`${inputCls} min-h-[40px] py-1.5 tabular-nums disabled:bg-slate-100`}
                          />
                        </div>
                        <label className="sm:col-span-2 inline-flex items-center gap-1.5 min-h-[40px] text-[12px] cursor-pointer">
                          <input
                            type="checkbox"
                            className="w-4 h-4"
                            checked={field.required}
                            onChange={(e) => updateField(idx, { required: e.target.checked })}
                          />
                          Required
                        </label>
                        <button
                          type="button"
                          aria-label={`Remove ${field.label || 'field'}`}
                          onClick={() =>
                            updateEditing({
                              personalisationFields: editingProd.personalisationFields.filter(
                                (_, i) => i !== idx,
                              ),
                            })
                          }
                          className="sm:col-span-1 inline-flex items-center justify-center min-h-[40px] text-slate-400 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      {(field.type === 'text' || field.type === 'textarea' || field.type === 'date') && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Placeholder shown to customer
                            </label>
                            <input
                              value={field.placeholder ?? ''}
                              onChange={(e) => updateField(idx, { placeholder: e.target.value })}
                              className={`${inputCls} min-h-[40px] py-1.5`}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Helper text (optional)
                            </label>
                            <input
                              value={field.helperText ?? ''}
                              onChange={(e) => updateField(idx, { helperText: e.target.value })}
                              className={`${inputCls} min-h-[40px] py-1.5`}
                            />
                          </div>
                        </div>
                      )}

                      {field.type === 'select' && (
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            Dropdown options (comma-separated)
                          </label>
                          <input
                            value={optionDrafts[field.key] ?? (field.options ?? []).join(', ')}
                            onChange={(e) => {
                              const text = e.target.value;
                              setOptionDrafts((prev) => ({ ...prev, [field.key]: text }));
                              updateField(idx, { options: splitCsv(text) });
                            }}
                            placeholder="Option 1, Option 2, Option 3"
                            className={`${inputCls} min-h-[40px] py-1.5`}
                          />
                        </div>
                      )}

                      {field.type === 'thread_colour' && (
                        <div className="space-y-2 bg-[#F9FAFB] border border-[#ECEEF1] p-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-medium text-slate-600">Thread colour choices</p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  updateField(idx, { threadOptions: emptyThreadOptions() })
                                }
                                className="px-2.5 min-h-[36px] border border-[#D1D5DB] text-[11px] text-[#17233C] hover:border-[#17233C] cursor-pointer"
                              >
                                Reset standard colours
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateField(idx, {
                                    threadOptions: [
                                      ...(field.threadOptions ?? []),
                                      { name: '', hex: '#A9894C' },
                                    ],
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 min-h-[36px] border border-[#17233C] text-[11px] font-medium text-[#17233C] cursor-pointer"
                              >
                                <Plus className="w-3 h-3" aria-hidden="true" />
                                Add thread colour
                              </button>
                            </div>
                          </div>
                          {(field.threadOptions ?? []).map((thread, tIdx) => (
                            <div key={tIdx} className="flex items-center gap-2">
                              <input
                                value={thread.name}
                                onChange={(e) => updateThread(idx, tIdx, { name: e.target.value })}
                                placeholder="Colour name"
                                aria-label={`Thread colour ${tIdx + 1} name`}
                                className="flex-1 min-w-0 border border-[#D1D5DB] bg-white px-2 min-h-[40px] text-[12px]"
                              />
                              <input
                                value={thread.hex}
                                onChange={(e) => updateThread(idx, tIdx, { hex: e.target.value })}
                                aria-label={`Thread colour ${tIdx + 1} hex`}
                                className="w-20 shrink-0 border border-[#D1D5DB] bg-white px-2 min-h-[40px] text-[12px] font-mono"
                              />
                              <button
                                type="button"
                                aria-label={`Remove thread colour ${tIdx + 1}`}
                                onClick={() =>
                                  updateField(idx, {
                                    threadOptions: (field.threadOptions ?? []).filter(
                                      (_, i) => i !== tIdx,
                                    ),
                                  })
                                }
                                className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] text-slate-400 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* E. Stock & Fulfilment */}
            <section className={sectionCls}>
              <h4 className={sectionHeadingCls}>E. Stock &amp; Fulfilment</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls} htmlFor="prod-availability">
                    Availability
                  </label>
                  <select
                    id="prod-availability"
                    value={editingProd.availability}
                    onChange={(e) =>
                      updateEditing({ availability: e.target.value as Product['availability'] })
                    }
                    className={inputCls}
                  >
                    <option value="preorder">Open for Pre-Order</option>
                    <option value="available">In Stock / Available</option>
                    <option value="low_stock">Low Stock</option>
                    <option value="out_of_stock">Out of Stock</option>
                    <option value="archived">Archived (Hidden)</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-stock-qty">
                    Stock Quantity
                  </label>
                  <input
                    id="prod-stock-qty"
                    type="number"
                    min={0}
                    value={editingProd.stockQuantity}
                    onChange={(e) =>
                      updateEditing({
                        stockQuantity: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      })
                    }
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-low-stock">
                    Low Stock Threshold
                  </label>
                  <input
                    id="prod-low-stock"
                    type="number"
                    min={0}
                    value={editingProd.lowStockThreshold}
                    onChange={(e) =>
                      updateEditing({
                        lowStockThreshold: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      })
                    }
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className={labelCls} htmlFor="prod-lead-time">
                    Lead Time Label
                  </label>
                  <input
                    id="prod-lead-time"
                    value={editingProd.leadTimeLabel}
                    onChange={(e) => updateEditing({ leadTimeLabel: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-processing">
                    Processing Time (optional)
                  </label>
                  <input
                    id="prod-processing"
                    value={editingProd.processingTime ?? ''}
                    onChange={(e) => updateEditing({ processingTime: e.target.value })}
                    placeholder="e.g. 3–5 working days"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-delivery-est">
                    Delivery Time Estimate (optional)
                  </label>
                  <input
                    id="prod-delivery-est"
                    value={editingProd.deliveryTimeEstimate ?? ''}
                    onChange={(e) => updateEditing({ deliveryTimeEstimate: e.target.value })}
                    placeholder="e.g. 2–4 business days after dispatch"
                    className={inputCls}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {(
                  [
                    ['trackInventory', 'Track stock automatically'],
                    ['readyToShip', 'Ready to ship'],
                    ['collectionEligible', 'Eligible for scheduled collection'],
                    ['featured', 'Featured on homepage'],
                    ['bestSeller', 'Best seller'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="inline-flex items-center gap-2 min-h-[44px] text-[13px] text-[#17233C] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      className="w-4 h-4"
                      checked={
                        key === 'collectionEligible'
                          ? editingProd.collectionEligible !== false
                          : Boolean(editingProd[key])
                      }
                      onChange={(e) => updateEditing({ [key]: e.target.checked })}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </section>

            {/* F. Private Supplier Cost */}
            <section className="bg-[#F6F7F8] border border-[#E5E7EB] p-4 sm:p-5 space-y-3">
              <h4 className={sectionHeadingCls}>
                F. Private Supplier Cost &amp; Internal Notes (Admin-only — never shown publicly)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls} htmlFor="prod-cost-unit">
                    Unit Cost (ZAR)
                  </label>
                  <input
                    id="prod-cost-unit"
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingCost.unitCost}
                    onChange={(e) =>
                      setEditingCost({
                        ...editingCost,
                        unitCost: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-cost-shipping">
                    Estimated Shipping Cost (ZAR)
                  </label>
                  <input
                    id="prod-cost-shipping"
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingCost.estimatedShippingCost ?? 0}
                    onChange={(e) =>
                      setEditingCost({
                        ...editingCost,
                        estimatedShippingCost: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-cost-supplier">
                    Supplier
                  </label>
                  <select
                    id="prod-cost-supplier"
                    value={editingCost.supplierId ?? ''}
                    onChange={(e) => setEditingCost({ ...editingCost, supplierId: e.target.value })}
                    className={inputCls}
                  >
                    <option value="">Not assigned</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-cost-sku">
                    Supplier Ref / SKU
                  </label>
                  <input
                    id="prod-cost-sku"
                    value={editingCost.supplierSku ?? ''}
                    onChange={(e) => setEditingCost({ ...editingCost, supplierSku: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls} htmlFor="prod-cost-url">
                    Supplier Product URL
                  </label>
                  <input
                    id="prod-cost-url"
                    value={editingCost.supplierProductUrl ?? ''}
                    onChange={(e) =>
                      setEditingCost({ ...editingCost, supplierProductUrl: e.target.value })
                    }
                    placeholder="https://…"
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className={labelCls} htmlFor="prod-cost-notes">
                    Internal Notes
                  </label>
                  <textarea
                    id="prod-cost-notes"
                    rows={2}
                    value={editingCost.notes ?? ''}
                    onChange={(e) => setEditingCost({ ...editingCost, notes: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 min-h-[44px] text-[13px] text-[#17233C] cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4"
                  checked={editingProd.isSample}
                  onChange={(e) => updateEditing({ isSample: e.target.checked })}
                />
                <span>Mark as sample catalogue item</span>
              </label>
            </section>

            {/* Save Controls */}
            <div className="flex flex-col sm:flex-row flex-wrap gap-2 pt-2 border-t border-[#ECEEF1]">
              {!editingIsExisting && (
                <>
                  <button
                    type="submit"
                    disabled={savingProduct}
                    className="px-5 min-h-[44px] border border-[#17233C] text-[#17233C] text-[13px] font-medium hover:bg-[#17233C] hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    {savingProduct ? 'Saving…' : 'Save as Draft'}
                  </button>
                  <button
                    type="button"
                    disabled={savingProduct || uploadingLabel !== null}
                    onClick={() => void persistProduct('published')}
                    className="px-5 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] disabled:opacity-50 cursor-pointer"
                  >
                    {savingProduct ? 'Saving…' : 'Save & Publish'}
                  </button>
                </>
              )}
              {editingIsExisting && editingStatus === 'draft' && (
                <>
                  <button
                    type="submit"
                    disabled={savingProduct}
                    className="px-5 min-h-[44px] border border-[#17233C] text-[#17233C] text-[13px] font-medium hover:bg-[#17233C] hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    {savingProduct ? 'Saving…' : 'Save Draft'}
                  </button>
                  <button
                    type="button"
                    disabled={savingProduct || uploadingLabel !== null}
                    onClick={() => void persistProduct('published')}
                    className="px-5 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] disabled:opacity-50 cursor-pointer"
                  >
                    {savingProduct ? 'Saving…' : 'Save & Publish'}
                  </button>
                </>
              )}
              {editingIsExisting && editingStatus === 'published' && (
                <>
                  <button
                    type="submit"
                    disabled={savingProduct}
                    className="px-5 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] disabled:opacity-50 cursor-pointer"
                  >
                    {savingProduct ? 'Saving…' : 'Save Changes'}
                  </button>
                  {editingProd.availability !== 'archived' && (
                    <button
                      type="button"
                      disabled={savingProduct}
                      onClick={() =>
                        void persistProduct('draft')
                      }
                      className="px-5 min-h-[44px] border border-[#A9894C] text-[#7A5A18] text-[13px] font-medium hover:bg-[#A9894C] hover:text-white disabled:opacity-50 cursor-pointer"
                    >
                      Save as Draft (Unpublish)
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => setEditingProd(null)}
                className="px-5 min-h-[44px] border border-[#D1D5DB] text-[13px] text-slate-700 hover:border-[#17233C] cursor-pointer"
              >
                Close Editor
              </button>
            </div>
          </form>
        )}

        {/* Product List Toolbar */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <label htmlFor="admin-prod-search" className="sr-only">
                Search products
              </label>
              <input
                id="admin-prod-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products by name, SKU or subcategory…"
                className={inputCls}
              />
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter products by status">
              {(
                [
                  ['all', 'All'],
                  ['published', 'Published'],
                  ['draft', 'Drafts'],
                  ['out_of_stock', 'Out of stock'],
                  ['archived', 'Archived'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={statusFilter === key}
                  onClick={() => setStatusFilter(key)}
                  className={`px-3 min-h-[40px] border text-[12px] font-medium cursor-pointer whitespace-nowrap ${
                    statusFilter === key
                      ? 'bg-[#17233C] border-[#17233C] text-white'
                      : 'bg-white border-[#D1D5DB] text-[#17233C] hover:border-[#17233C]'
                  }`}
                >
                  {label} <span className="tabular-nums opacity-75">({statusCounts[key]})</span>
                </button>
              ))}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] p-8 text-center text-[13px] text-slate-500">
              No products match this view.
            </div>
          ) : (
            <>
              {/* Mobile / tablet cards */}
              <div className="md:hidden space-y-3">
                {filteredProducts.map((p) => {
                  const cost = productCosts[p.id];
                  const status = lifecycleStatus(p);
                  const effective = getEffectivePrice(p);
                  return (
                    <div key={p.id} className="bg-white border border-[#E5E7EB] p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="w-16 h-14 shrink-0 bg-[#F4F5F7] overflow-hidden border border-[#ECEEF1]">
                          <SafeImage
                            src={p.images[0]}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[14px] text-[#17233C] leading-snug">
                            {p.name}
                            {p.isSample && (
                              <span className="ml-1.5 text-[10px] text-[#A9894C] font-normal">
                                (Sample)
                              </span>
                            )}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 mt-0.5">{p.sku}</p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            <span
                              className={`inline-block border px-1.5 py-0.5 text-[10px] font-medium ${statusBadgeClasses(status)}`}
                            >
                              {status}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {p.orderMode.replace(/_/g, ' ')}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[12px] border-t border-[#ECEEF1] pt-2 tabular-nums">
                        <div>
                          <p className="text-slate-500 text-[11px]">Retail</p>
                          <p className="font-medium text-[#17233C]">
                            {p.orderMode === 'custom_quote' ? 'Quote' : formatZar(effective)}
                          </p>
                          {p.promotionalPrice !== undefined && effective < p.price && (
                            <p className="text-[11px] text-slate-400 line-through">
                              {formatZar(p.price)}
                            </p>
                          )}
                        </div>
                        <div>
                          <p className="text-slate-500 text-[11px]">Cost (private)</p>
                          <p className="text-slate-600">{cost?.unitCost ? formatZar(cost.unitCost) : '—'}</p>
                        </div>
                        <div>
                          <p className="text-slate-500 text-[11px]">Stock</p>
                          <p className="text-slate-600">
                            {p.trackInventory ? p.stockQuantity : 'Made to order'}
                          </p>
                        </div>
                      </div>
                      {productActions(p, true)}
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block bg-white border border-[#E5E7EB] overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="bg-[#F6F7F8] border-b border-[#E5E7EB] text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Product</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium">Mode</th>
                      <th className="py-2.5 px-3 font-medium text-right">Retail</th>
                      <th className="py-2.5 px-3 font-medium text-right">Cost (private)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Stock</th>
                      <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEEF1]">
                    {filteredProducts.map((p) => {
                      const cost = productCosts[p.id];
                      const status = lifecycleStatus(p);
                      const effective = getEffectivePrice(p);
                      return (
                        <tr key={p.id} className="hover:bg-[#FAFAFB] align-top">
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-11 h-9 shrink-0 bg-[#F4F5F7] overflow-hidden border border-[#ECEEF1]">
                                <SafeImage
                                  src={p.images[0]}
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div>
                                <p className="font-medium text-[#17233C]">
                                  {p.name}
                                  {p.isSample && (
                                    <span className="ml-1.5 text-[10px] text-[#A9894C] font-normal">
                                      (Sample)
                                    </span>
                                  )}
                                </p>
                                <p className="font-mono text-[11px] text-slate-500">{p.sku}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-block border px-1.5 py-0.5 text-[10px] font-medium ${statusBadgeClasses(status)}`}
                            >
                              {status}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600">{p.orderMode.replace(/_/g, ' ')}</td>
                          <td className="py-3 px-3 text-right tabular-nums font-medium text-[#17233C]">
                            {p.orderMode === 'custom_quote' ? (
                              'Quote'
                            ) : effective < p.price ? (
                              <>
                                <span>{formatZar(effective)}</span>
                                <span className="block text-[11px] font-normal text-slate-400 line-through">
                                  {formatZar(p.price)}
                                </span>
                              </>
                            ) : (
                              formatZar(p.price)
                            )}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-slate-500">
                            {cost?.unitCost ? formatZar(cost.unitCost) : '—'}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                            {p.trackInventory ? p.stockQuantity : 'Made to order'}
                          </td>
                          <td className="py-3 px-3 text-right">{productActions(p, false)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {confirmDialog}
      </div>
    );
  }

  if (mode === 'departments') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[13px] text-slate-600">
            Add or reorder storefront departments and subcategories without touching code.
          </p>
          <button
            type="button"
            onClick={() => {
              const id = generateId('dept');
              setEditingDept({
                id,
                slug: `department-${id.slice(-4)}`,
                name: '',
                description: '',
                editorialNote: '',
                subcategories: [],
                sortOrder: departments.length + 1,
                active: true,
              });
              setSubcatText('');
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Department</span>
          </button>
        </div>

        {notice && (
          <p role="status" className="text-[12px] bg-[#EFF3F0] border border-[#5E7866]/40 px-3 py-2 text-[#17233C]">
            {notice}
          </p>
        )}
        {actionError && (
          <p role="alert" className="text-[12px] bg-red-50 border border-red-200 px-3 py-2 text-red-800">
            {actionError}
          </p>
        )}

        {editingDept && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editingDept.name.trim()) return;
              const ok = await runCatalogAction(async () => {
                const subs = subcatText
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                await onSaveDepartment({ ...editingDept, subcategories: subs });
              });
              if (ok) {
                setEditingDept(null);
                setNotice(`Saved department "${editingDept.name}".`);
              }
            }}
            className="bg-white border border-[#17233C] p-4 sm:p-5 space-y-3 text-[12px]"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelCls} htmlFor="dept-name">
                  Name *
                </label>
                <input
                  id="dept-name"
                  required
                  value={editingDept.name}
                  onChange={(e) => setEditingDept({ ...editingDept, name: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="dept-slug">
                  URL Slug *
                </label>
                <input
                  id="dept-slug"
                  required
                  value={editingDept.slug}
                  onChange={(e) => setEditingDept({ ...editingDept, slug: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="dept-order">
                  Sort Order
                </label>
                <input
                  id="dept-order"
                  type="number"
                  value={editingDept.sortOrder}
                  onChange={(e) =>
                    setEditingDept({ ...editingDept, sortOrder: Number(e.target.value) || 0 })
                  }
                  className={`${inputCls} tabular-nums`}
                />
              </div>
            </div>
            <div>
              <label className={labelCls} htmlFor="dept-desc">
                Description
              </label>
              <textarea
                id="dept-desc"
                rows={2}
                value={editingDept.description}
                onChange={(e) => setEditingDept({ ...editingDept, description: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="dept-subs">
                Subcategories (comma-separated)
              </label>
              <input
                id="dept-subs"
                value={subcatText}
                onChange={(e) => setSubcatText(e.target.value)}
                placeholder="Gift sets, Monogram towels, Keepsakes"
                className={inputCls}
              />
            </div>
            <label className="inline-flex items-center gap-2 min-h-[44px] text-[13px] cursor-pointer">
              <input
                type="checkbox"
                className="w-4 h-4"
                checked={editingDept.active}
                onChange={(e) => setEditingDept({ ...editingDept, active: e.target.checked })}
              />
              <span>Visible in navigation</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="submit"
                className="px-4 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium cursor-pointer"
              >
                Save Department
              </button>
              <button
                type="button"
                onClick={() => setEditingDept(null)}
                className="px-4 min-h-[44px] border border-[#D1D5DB] text-[13px] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#ECEEF1]">
          {departments.map((d) => (
            <div
              key={d.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px]"
            >
              <div className="min-w-0">
                <p className="font-semibold text-[#17233C]">
                  {d.sortOrder}. {d.name}{' '}
                  {!d.active && <span className="text-[11px] text-slate-400">(Hidden)</span>}
                </p>
                <p className="text-[12px] text-slate-500 mt-0.5 break-words">
                  {d.subcategories.join(' · ') || 'No subcategories'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-[12px] shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingDept(cloneData(d));
                    setSubcatText(d.subcategories.join(', '));
                  }}
                  className="inline-flex items-center justify-center px-3 min-h-[44px] border border-[#17233C] text-[#17233C] font-medium hover:bg-[#17233C] hover:text-white cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmModal({
                      title: `Delete department "${d.name}"?`,
                      message:
                        'Departments are removed from storefront navigation. Products assigned to this department remain in the catalogue and can be reassigned.',
                      confirmLabel: 'Delete Department',
                      tone: 'danger',
                      onConfirm: async () => {
                        const ok = await runCatalogAction(() => onDeleteDepartment(d.id));
                        if (ok) {
                          setNotice(`Deleted department "${d.name}".`);
                          if (editingDept?.id === d.id) setEditingDept(null);
                        }
                      },
                    })
                  }
                  className="inline-flex items-center justify-center px-3 min-h-[44px] border border-red-200 text-red-700 font-medium hover:bg-red-700 hover:text-white cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
        {confirmDialog}
      </div>
    );
  }

  // Suppliers Directory
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-[13px] text-slate-600">
          Private supplier directory (never exposed to customers). No supplier details are invented.
        </p>
        <button
          type="button"
          onClick={() =>
            setEditingSup({
              id: generateId('sup'),
              name: '',
              website: '',
              productUrl: '',
              productReference: '',
              purchasePrice: 0,
              shippingCost: 0,
              expectedLeadTime: '',
              trackingNotes: '',
            })
          }
          className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add Supplier</span>
        </button>
      </div>

      {notice && (
        <p role="status" className="text-[12px] bg-[#EFF3F0] border border-[#5E7866]/40 px-3 py-2 text-[#17233C]">
          {notice}
        </p>
      )}
      {actionError && (
        <p role="alert" className="text-[12px] bg-red-50 border border-red-200 px-3 py-2 text-red-800">
          {actionError}
        </p>
      )}

      {editingSup && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!editingSup.name.trim()) return;
            const ok = await runCatalogAction(() => onSaveSupplier(editingSup));
            if (ok) {
              setEditingSup(null);
              setNotice(`Saved supplier "${editingSup.name}".`);
            }
          }}
          className="bg-white border border-[#17233C] p-4 sm:p-5 space-y-3 text-[12px]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="sup-name">
                Supplier Name *
              </label>
              <input
                id="sup-name"
                required
                value={editingSup.name}
                onChange={(e) => setEditingSup({ ...editingSup, name: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="sup-website">
                Website URL
              </label>
              <input
                id="sup-website"
                value={editingSup.website ?? ''}
                onChange={(e) => setEditingSup({ ...editingSup, website: e.target.value })}
                placeholder="https://…"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="sup-product-url">
                Product URL
              </label>
              <input
                id="sup-product-url"
                value={editingSup.productUrl ?? ''}
                onChange={(e) => setEditingSup({ ...editingSup, productUrl: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="sup-ref">
                Product Reference / Code
              </label>
              <input
                id="sup-ref"
                value={editingSup.productReference ?? ''}
                onChange={(e) => setEditingSup({ ...editingSup, productReference: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="sup-price">
                Purchase Price (ZAR)
              </label>
              <input
                id="sup-price"
                type="number"
                min={0}
                step="0.01"
                value={editingSup.purchasePrice ?? 0}
                onChange={(e) =>
                  setEditingSup({ ...editingSup, purchasePrice: Number(e.target.value) || 0 })
                }
                className={`${inputCls} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="sup-shipping">
                Shipping Cost (ZAR)
              </label>
              <input
                id="sup-shipping"
                type="number"
                min={0}
                step="0.01"
                value={editingSup.shippingCost ?? 0}
                onChange={(e) =>
                  setEditingSup({ ...editingSup, shippingCost: Number(e.target.value) || 0 })
                }
                className={`${inputCls} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="sup-lead">
                Expected Delivery Time
              </label>
              <input
                id="sup-lead"
                value={editingSup.expectedLeadTime ?? ''}
                onChange={(e) =>
                  setEditingSup({ ...editingSup, expectedLeadTime: e.target.value })
                }
                placeholder="e.g. 5–7 business days"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="sup-notes">
                Tracking / Contact Notes
              </label>
              <input
                id="sup-notes"
                value={editingSup.trackingNotes ?? ''}
                onChange={(e) => setEditingSup({ ...editingSup, trackingNotes: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="submit"
              className="px-4 min-h-[44px] bg-[#17233C] text-white text-[13px] font-medium cursor-pointer"
            >
              Save Supplier
            </button>
            <button
              type="button"
              onClick={() => setEditingSup(null)}
              className="px-4 min-h-[44px] border border-[#D1D5DB] text-[13px] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {suppliers.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] p-10 text-center text-[13px] text-slate-500">
          No suppliers added yet. Click <strong>Add Supplier</strong> to record real vendor links,
          unit purchase prices, and shipping estimates.
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#ECEEF1]">
          {suppliers.map((s) => (
            <div
              key={s.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px]"
            >
              <div className="min-w-0">
                <p className="font-semibold text-[#17233C]">{s.name}</p>
                <p className="text-[12px] text-slate-500 tabular-nums break-words">
                  Ref: {s.productReference || '—'} · Unit: {formatZar(s.purchasePrice ?? 0)} · Shipping:{' '}
                  {formatZar(s.shippingCost ?? 0)} · Lead: {s.expectedLeadTime || '—'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-[12px] shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingSup(cloneData(s))}
                  className="inline-flex items-center justify-center px-3 min-h-[44px] border border-[#17233C] text-[#17233C] font-medium hover:bg-[#17233C] hover:text-white cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmModal({
                      title: `Delete supplier "${s.name}"?`,
                      message:
                        'The supplier will be removed from your private directory. Existing product cost records are not automatically changed.',
                      confirmLabel: 'Delete Supplier',
                      tone: 'danger',
                      onConfirm: async () => {
                        const ok = await runCatalogAction(() => onDeleteSupplier(s.id));
                        if (ok) {
                          setNotice(`Deleted supplier "${s.name}".`);
                          if (editingSup?.id === s.id) setEditingSup(null);
                        }
                      },
                    })
                  }
                  className="inline-flex items-center justify-center px-3 min-h-[44px] border border-red-200 text-red-700 font-medium hover:bg-red-700 hover:text-white cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {confirmDialog}
    </div>
  );
}
