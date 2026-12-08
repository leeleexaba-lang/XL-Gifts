import { ChangeEvent, FormEvent, useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import {
  Department,
  PersonalisationField,
  Product,
  ProductCost,
  Supplier,
} from '../../types/domain';
import { STANDARD_THREAD_COLOURS } from '../../data/seedData';
import { formatZar } from '../../utils/commerce';
import { generateId } from '../../utils/crypto';
import { SafeImage } from '../SafeImage';

interface AdminCatalogTabProps {
  mode: 'products' | 'departments' | 'suppliers';
  products: Product[];
  productCosts: Record<string, ProductCost>;
  departments: Department[];
  suppliers: Supplier[];
  adminToken: string;
  onSaveProduct: (product: Product, cost: ProductCost) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onSaveDepartment: (dept: Department) => Promise<void>;
  onDeleteDepartment: (deptId: string) => Promise<void>;
  onSaveSupplier: (supplier: Supplier) => Promise<void>;
  onDeleteSupplier: (supplierId: string) => Promise<void>;
}

export function AdminCatalogTab({
  mode,
  products,
  productCosts,
  departments,
  suppliers,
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

  // Product editor state
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [editingCost, setEditingCost] = useState<ProductCost>({ productId: '', unitCost: 0 });
  const [uploadingImg, setUploadingImg] = useState(false);

  // Department editor state
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [subcatText, setSubcatText] = useState('');

  // Supplier editor state
  const [editingSup, setEditingSup] = useState<Supplier | null>(null);

  const openNewProduct = () => {
    const id = generateId('prod');
    setEditingProd({
      id,
      slug: `new-product-${id.slice(-4)}`,
      sku: `XL-NEW-${id.slice(-4).toUpperCase()}`,
      name: '',
      departmentId: departments[0]?.id ?? 'dept-couples',
      subcategory: departments[0]?.subcategories[0] ?? '',
      shortDescription: '',
      description: '',
      price: 500,
      orderMode: 'personalised_preorder',
      depositPercentage: 50,
      images: [],
      colours: [{ name: 'XL Navy', hex: '#17233C', fabricTone: 'dark' }],
      sizes: ['Standard'],
      personalisationEnabled: true,
      personalisationFields: [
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
          threadOptions: STANDARD_THREAD_COLOURS,
        },
      ],
      leadTimeLabel: '7–12 working days (made to order)',
      availability: 'preorder',
      stockQuantity: 10,
      lowStockThreshold: 3,
      trackInventory: false,
      featured: false,
      bestSeller: false,
      isSample: false,
      monogramPreviewStyle: 'classic',
    });
    setEditingCost({ productId: id, unitCost: 0, estimatedShippingCost: 0 });
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f || !editingProd) return;
    setUploadingImg(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => reject(new Error('Could not read image.'));
        r.readAsDataURL(f);
      });
      const res = await fetch('/api/uploads/product-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ dataBase64 }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || 'Upload failed.');
      setEditingProd({ ...editingProd, images: [...editingProd.images, data.url] });
      setNotice('Product photograph uploaded.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingImg(false);
    }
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

  const saveProductForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingProd || !editingProd.name.trim()) return;
    const slug = editingProd.slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '');
    setNotice('');
    setActionError('');
    try {
      await onSaveProduct(
        { ...editingProd, slug: slug || editingProd.id },
        { ...editingCost, productId: editingProd.id },
      );
      setEditingProd(null);
      setNotice(`Saved "${editingProd.name}".`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save the product.');
    }
  };

  if (mode === 'products') {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          <p className="text-[13px] text-slate-600">
            Manage public catalogue items and isolated admin-only supplier costs.
          </p>
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#17233C] text-white text-[12px] font-medium hover:bg-[#10192C] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Product</span>
          </button>
        </div>

        {notice && <p className="text-[12px] text-[#5E7866]">{notice}</p>}
        {actionError && <p className="text-[12px] text-red-700">{actionError}</p>}

        {editingProd && (
          <form
            onSubmit={saveProductForm}
            className="bg-white border border-[#17233C] p-6 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#ECEEF1]">
              <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
                {products.some((p) => p.id === editingProd.id) ? 'Edit Product' : 'New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProd(null)}
                className="text-[12px] text-slate-500 hover:text-[#17233C] cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#17233C] mb-1">Product Name *</label>
                <input
                  required
                  value={editingProd.name}
                  onChange={(e) => setEditingProd({ ...editingProd, name: e.target.value })}
                  className="w-full border border-[#D1D5DB] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">SKU *</label>
                <input
                  required
                  value={editingProd.sku}
                  onChange={(e) => setEditingProd({ ...editingProd, sku: e.target.value })}
                  className="w-full border border-[#D1D5DB] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">URL Slug *</label>
                <input
                  required
                  value={editingProd.slug}
                  onChange={(e) => setEditingProd({ ...editingProd, slug: e.target.value })}
                  className="w-full border border-[#D1D5DB] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">Department</label>
                <select
                  value={editingProd.departmentId}
                  onChange={(e) => setEditingProd({ ...editingProd, departmentId: e.target.value })}
                  className="w-full border border-[#D1D5DB] bg-white px-3 py-2"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">Subcategory</label>
                <input
                  value={editingProd.subcategory}
                  onChange={(e) => setEditingProd({ ...editingProd, subcategory: e.target.value })}
                  className="w-full border border-[#D1D5DB] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">Order Mode</label>
                <select
                  value={editingProd.orderMode}
                  onChange={(e) =>
                    setEditingProd({
                      ...editingProd,
                      orderMode: e.target.value as Product['orderMode'],
                    })
                  }
                  className="w-full border border-[#D1D5DB] bg-white px-3 py-2"
                >
                  <option value="personalised_preorder">Personalised Pre-Order</option>
                  <option value="standard">Standard Purchase</option>
                  <option value="custom_quote">Custom Quotation Required</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">Retail Price (ZAR)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editingProd.price}
                  onChange={(e) =>
                    setEditingProd({ ...editingProd, price: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full border border-[#D1D5DB] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">Deposit Override (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editingProd.depositPercentage ?? 50}
                  onChange={(e) =>
                    setEditingProd({
                      ...editingProd,
                      depositPercentage: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full border border-[#D1D5DB] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">Availability</label>
                <select
                  value={editingProd.availability}
                  onChange={(e) =>
                    setEditingProd({
                      ...editingProd,
                      availability: e.target.value as Product['availability'],
                    })
                  }
                  className="w-full border border-[#D1D5DB] bg-white px-3 py-2"
                >
                  <option value="preorder">Open for Pre-Order</option>
                  <option value="available">In Stock / Available</option>
                  <option value="low_stock">Low Stock</option>
                  <option value="out_of_stock">Out of Stock</option>
                  <option value="archived">Archived (Hidden)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">Stock Quantity</label>
                <input
                  type="number"
                  min={0}
                  value={editingProd.stockQuantity}
                  onChange={(e) =>
                    setEditingProd({
                      ...editingProd,
                      stockQuantity: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full border border-[#D1D5DB] px-3 py-2 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">Lead Time Label</label>
                <input
                  value={editingProd.leadTimeLabel}
                  onChange={(e) =>
                    setEditingProd({ ...editingProd, leadTimeLabel: e.target.value })
                  }
                  className="w-full border border-[#D1D5DB] px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
              <div>
                <label className="block font-medium text-[#17233C] mb-1">Short Summary</label>
                <textarea
                  rows={2}
                  value={editingProd.shortDescription}
                  onChange={(e) =>
                    setEditingProd({ ...editingProd, shortDescription: e.target.value })
                  }
                  className="w-full border border-[#D1D5DB] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17233C] mb-1">Full Description</label>
                <textarea
                  rows={2}
                  value={editingProd.description}
                  onChange={(e) => setEditingProd({ ...editingProd, description: e.target.value })}
                  className="w-full border border-[#D1D5DB] px-3 py-2"
                />
              </div>
            </div>

            {/* Sizes CSV & Flags */}
            <div className="flex flex-wrap items-center gap-5 text-[12px]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProd.personalisationEnabled}
                  onChange={(e) =>
                    setEditingProd({ ...editingProd, personalisationEnabled: e.target.checked })
                  }
                />
                <span>Personalisation enabled</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProd.trackInventory}
                  onChange={(e) =>
                    setEditingProd({ ...editingProd, trackInventory: e.target.checked })
                  }
                />
                <span>Track stock automatically</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProd.featured}
                  onChange={(e) => setEditingProd({ ...editingProd, featured: e.target.checked })}
                />
                <span>Featured on homepage</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProd.bestSeller}
                  onChange={(e) =>
                    setEditingProd({ ...editingProd, bestSeller: e.target.checked })
                  }
                />
                <span>Best seller</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProd.isSample}
                  onChange={(e) => setEditingProd({ ...editingProd, isSample: e.target.checked })}
                />
                <span>Mark as sample item</span>
              </label>
            </div>

            {/* Product Photographs Upload */}
            <div className="space-y-2 text-[12px]">
              <p className="font-medium text-[#17233C]">Product Photographs</p>
              <div className="flex flex-wrap items-center gap-3">
                {editingProd.images.map((url, idx) => (
                  <div key={idx} className="relative w-20 h-16 border border-[#E5E7EB]">
                    <SafeImage src={url} alt="Product" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      aria-label="Remove image"
                      onClick={() =>
                        setEditingProd({
                          ...editingProd,
                          images: editingProd.images.filter((_, i) => i !== idx),
                        })
                      }
                      className="absolute -top-2 -right-2 w-5 h-5 bg-[#17233C] text-white text-[10px] cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
                <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-dashed border-[#9CA3AF] text-slate-600 hover:border-[#17233C] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingImg ? 'Uploading…' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Configurable Personalisation Fields */}
            {editingProd.personalisationEnabled && (
              <div className="space-y-2 border-t border-[#ECEEF1] pt-4 text-[12px]">
                <div className="flex items-center justify-between">
                  <p className="font-medium text-[#17233C]">Personalisation Fields</p>
                  <button
                    type="button"
                    onClick={() => {
                      const nextField: PersonalisationField = {
                        key: `field_${editingProd.personalisationFields.length + 1}`,
                        label: 'Custom Text',
                        type: 'text',
                        required: false,
                        maxLength: 20,
                      };
                      setEditingProd({
                        ...editingProd,
                        personalisationFields: [...editingProd.personalisationFields, nextField],
                      });
                    }}
                    className="text-[11px] font-medium text-[#17233C] underline cursor-pointer"
                  >
                    + Add field
                  </button>
                </div>
                {editingProd.personalisationFields.map((f, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      value={f.label}
                      onChange={(e) => {
                        const list = [...editingProd.personalisationFields];
                        list[idx] = { ...f, label: e.target.value };
                        setEditingProd({ ...editingProd, personalisationFields: list });
                      }}
                      placeholder="Field label"
                      className="col-span-4 border border-[#D1D5DB] px-2 py-1"
                    />
                    <select
                      value={f.type}
                      onChange={(e) => {
                        const list = [...editingProd.personalisationFields];
                        list[idx] = {
                          ...f,
                          type: e.target.value as PersonalisationField['type'],
                          threadOptions:
                            e.target.value === 'thread_colour' ? STANDARD_THREAD_COLOURS : f.threadOptions,
                        };
                        setEditingProd({ ...editingProd, personalisationFields: list });
                      }}
                      className="col-span-3 border border-[#D1D5DB] bg-white px-2 py-1"
                    >
                      <option value="text">Text</option>
                      <option value="date">Date</option>
                      <option value="textarea">Short Message</option>
                      <option value="select">Dropdown</option>
                      <option value="thread_colour">Thread Colour</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      value={f.maxLength ?? 20}
                      onChange={(e) => {
                        const list = [...editingProd.personalisationFields];
                        list[idx] = { ...f, maxLength: Number(e.target.value) || 20 };
                        setEditingProd({ ...editingProd, personalisationFields: list });
                      }}
                      className="col-span-2 border border-[#D1D5DB] px-2 py-1 tabular-nums"
                      title="Max characters"
                    />
                    <label className="col-span-2 inline-flex items-center gap-1 text-[11px]">
                      <input
                        type="checkbox"
                        checked={f.required}
                        onChange={(e) => {
                          const list = [...editingProd.personalisationFields];
                          list[idx] = { ...f, required: e.target.checked };
                          setEditingProd({ ...editingProd, personalisationFields: list });
                        }}
                      />
                      Req
                    </label>
                    <button
                      type="button"
                      aria-label={`Remove ${f.label}`}
                      onClick={() =>
                        setEditingProd({
                          ...editingProd,
                          personalisationFields: editingProd.personalisationFields.filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                      className="col-span-1 text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Isolated Admin-Only Supplier Cost */}
            <div className="bg-[#F6F7F8] border border-[#E5E7EB] p-4 space-y-2 text-[12px]">
              <p className="font-semibold text-[#17233C]">
                Private Supplier Cost (Never exposed publicly)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Unit Cost (ZAR)</label>
                  <input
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
                    className="w-full bg-white border border-[#D1D5DB] px-2.5 py-1.5 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Supplier Ref / SKU</label>
                  <input
                    value={editingCost.supplierSku ?? ''}
                    onChange={(e) =>
                      setEditingCost({ ...editingCost, supplierSku: e.target.value })
                    }
                    className="w-full bg-white border border-[#D1D5DB] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Supplier</label>
                  <select
                    value={editingCost.supplierId ?? ''}
                    onChange={(e) =>
                      setEditingCost({ ...editingCost, supplierId: e.target.value })
                    }
                    className="w-full bg-white border border-[#D1D5DB] px-2.5 py-1.5"
                  >
                    <option value="">Not assigned</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="px-6 py-2.5 bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] cursor-pointer"
            >
              Save Product
            </button>
          </form>
        )}

        <div className="bg-white border border-[#E5E7EB] overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[#F6F7F8] border-b border-[#E5E7EB] text-slate-500">
              <tr>
                <th className="py-2.5 px-3 font-medium">Product</th>
                <th className="py-2.5 px-3 font-medium">SKU</th>
                <th className="py-2.5 px-3 font-medium">Mode / Status</th>
                <th className="py-2.5 px-3 font-medium text-right">Retail</th>
                <th className="py-2.5 px-3 font-medium text-right">Cost</th>
                <th className="py-2.5 px-3 font-medium text-right">Stock</th>
                <th className="py-2.5 px-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF1]">
              {products.map((p) => {
                const cost = productCosts[p.id];
                return (
                  <tr key={p.id} className="hover:bg-[#FAFAFB]">
                    <td className="py-2.5 px-3 font-medium text-[#17233C]">
                      {p.name}
                      {p.isSample && (
                        <span className="ml-1.5 text-[10px] text-[#A9894C] font-normal">
                          (Sample)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">{p.sku}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {p.orderMode.replace('_', ' ')} · {p.availability}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-medium">
                      {p.orderMode === 'custom_quote' ? 'Quote' : formatZar(p.price)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-500">
                      {cost?.unitCost ? formatZar(cost.unitCost) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {p.trackInventory ? p.stockQuantity : 'Made to order'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProd(structuredClone(p));
                          setEditingCost(
                            productCosts[p.id] ?? { productId: p.id, unitCost: 0 },
                          );
                        }}
                        className="text-[#17233C] font-medium hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void runCatalogAction(() => onDeleteProduct(p.id))}
                        className="text-red-700 hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (mode === 'departments') {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-4">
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
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#17233C] text-white text-[12px] font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Department</span>
          </button>
        </div>

        {actionError && <p className="text-[12px] text-red-700">{actionError}</p>}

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
              if (ok) setEditingDept(null);
            }}
            className="bg-white border border-[#17233C] p-5 space-y-3 text-[12px]"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium mb-1">Name *</label>
                <input
                  required
                  value={editingDept.name}
                  onChange={(e) => setEditingDept({ ...editingDept, name: e.target.value })}
                  className="w-full border border-[#D1D5DB] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">URL Slug *</label>
                <input
                  required
                  value={editingDept.slug}
                  onChange={(e) => setEditingDept({ ...editingDept, slug: e.target.value })}
                  className="w-full border border-[#D1D5DB] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Sort Order</label>
                <input
                  type="number"
                  value={editingDept.sortOrder}
                  onChange={(e) =>
                    setEditingDept({ ...editingDept, sortOrder: Number(e.target.value) || 0 })
                  }
                  className="w-full border border-[#D1D5DB] px-3 py-2 tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Description</label>
              <textarea
                rows={2}
                value={editingDept.description}
                onChange={(e) => setEditingDept({ ...editingDept, description: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Subcategories (comma-separated)</label>
              <input
                value={subcatText}
                onChange={(e) => setSubcatText(e.target.value)}
                placeholder="Gift sets, Monogram towels, Keepsakes"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={editingDept.active}
                onChange={(e) => setEditingDept({ ...editingDept, active: e.target.checked })}
              />
              <span>Visible in navigation</span>
            </label>
            <div className="flex gap-2">
              <button type="submit" className="px-4 py-2 bg-[#17233C] text-white cursor-pointer">
                Save Department
              </button>
              <button
                type="button"
                onClick={() => setEditingDept(null)}
                className="px-4 py-2 border border-[#D1D5DB] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#ECEEF1]">
          {departments.map((d) => (
            <div key={d.id} className="p-4 flex items-center justify-between gap-4 text-[13px]">
              <div>
                <p className="font-semibold text-[#17233C]">
                  {d.sortOrder}. {d.name}{' '}
                  {!d.active && <span className="text-[11px] text-slate-400">(Hidden)</span>}
                </p>
                <p className="text-[12px] text-slate-500 mt-0.5">
                  {d.subcategories.join(' · ') || 'No subcategories'}
                </p>
              </div>
              <div className="space-x-3 text-[12px] shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingDept(structuredClone(d));
                    setSubcatText(d.subcategories.join(', '));
                  }}
                  className="text-[#17233C] font-medium hover:underline cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void runCatalogAction(() => onDeleteDepartment(d.id))}
                  className="text-red-700 hover:underline cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Suppliers Directory
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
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
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#17233C] text-white text-[12px] font-medium cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Supplier</span>
        </button>
      </div>

      {actionError && <p className="text-[12px] text-red-700">{actionError}</p>}

      {editingSup && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!editingSup.name.trim()) return;
            const ok = await runCatalogAction(() => onSaveSupplier(editingSup));
            if (ok) setEditingSup(null);
          }}
          className="bg-white border border-[#17233C] p-5 space-y-3 text-[12px]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Supplier Name *</label>
              <input
                required
                value={editingSup.name}
                onChange={(e) => setEditingSup({ ...editingSup, name: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Website URL</label>
              <input
                value={editingSup.website ?? ''}
                onChange={(e) => setEditingSup({ ...editingSup, website: e.target.value })}
                placeholder="https://…"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Product URL</label>
              <input
                value={editingSup.productUrl ?? ''}
                onChange={(e) => setEditingSup({ ...editingSup, productUrl: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Product Reference / Code</label>
              <input
                value={editingSup.productReference ?? ''}
                onChange={(e) =>
                  setEditingSup({ ...editingSup, productReference: e.target.value })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Purchase Price (ZAR)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={editingSup.purchasePrice ?? 0}
                onChange={(e) =>
                  setEditingSup({ ...editingSup, purchasePrice: Number(e.target.value) || 0 })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Shipping Cost (ZAR)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={editingSup.shippingCost ?? 0}
                onChange={(e) =>
                  setEditingSup({ ...editingSup, shippingCost: Number(e.target.value) || 0 })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Expected Delivery Time</label>
              <input
                value={editingSup.expectedLeadTime ?? ''}
                onChange={(e) =>
                  setEditingSup({ ...editingSup, expectedLeadTime: e.target.value })
                }
                placeholder="e.g. 5–7 business days"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Tracking / Contact Notes</label>
              <input
                value={editingSup.trackingNotes ?? ''}
                onChange={(e) => setEditingSup({ ...editingSup, trackingNotes: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 bg-[#17233C] text-white cursor-pointer">
              Save Supplier
            </button>
            <button
              type="button"
              onClick={() => setEditingSup(null)}
              className="px-4 py-2 border border-[#D1D5DB] cursor-pointer"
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
            <div key={s.id} className="p-4 flex items-center justify-between gap-4 text-[13px]">
              <div>
                <p className="font-semibold text-[#17233C]">{s.name}</p>
                <p className="text-[12px] text-slate-500 tabular-nums">
                  Ref: {s.productReference || '—'} · Unit: {formatZar(s.purchasePrice ?? 0)} ·
                  Shipping: {formatZar(s.shippingCost ?? 0)} · Lead: {s.expectedLeadTime || '—'}
                </p>
              </div>
              <div className="space-x-3 text-[12px]">
                <button
                  type="button"
                  onClick={() => setEditingSup(structuredClone(s))}
                  className="text-[#17233C] font-medium hover:underline cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void runCatalogAction(() => onDeleteSupplier(s.id))}
                  className="text-red-700 hover:underline cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
