import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  FileText,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageSquare,
  Package,
  Plug,
  Settings,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import { User, signOut } from 'firebase/auth';
import {
  BankingConfig,
  Department,
  EmailTemplate,
  IntegrationsConfig,
  LegalPage,
  OrderRecord,
  Product,
  ProductCost,
  PublicStoreConfig,
  QuoteRequest,
  Supplier,
} from '../../types/domain';
import { computeOrderMetrics, formatZar } from '../../utils/commerce';
import { auth } from '../../services/firebase';
import {
  deleteProductFromFirestore,
  saveDepartmentToFirestore,
  saveEmailTemplateToFirestore,
  saveFirestorePaymentAndOrder,
  saveLegalPageToFirestore,
  saveProductToFirestore,
  saveSettingsToFirestore,
  saveSupplierToFirestore,
  seedCatalogueToFirestore,
} from '../../services/storeRepository';
import { AdminAuthGate } from './AdminAuthGate';
import { AdminOrdersTab } from './AdminOrdersTab';
import { AdminCatalogTab } from './AdminCatalogTab';
import { AdminSettingsTab } from './AdminSettingsTab';

type AdminTab =
  | 'overview'
  | 'orders'
  | 'quotes'
  | 'products'
  | 'departments'
  | 'suppliers'
  | 'templates'
  | 'legal'
  | 'integrations'
  | 'settings';

interface AdminDashboardProps {
  firebaseUser: User | null;
  firebaseIsAdmin: boolean;
  adminToken: string | null;
  adminActor: string | null;
  onSetAdminSession: (token: string | null, actor: string | null) => void;
  onRefreshPublicStore: () => Promise<void>;
  onBackToStore: () => void;
}

interface AdminStatePayload {
  departments: Department[];
  products: Product[];
  productCosts: Record<string, ProductCost>;
  suppliers: Supplier[];
  orders: OrderRecord[];
  publicConfig: PublicStoreConfig;
  bankingConfig: BankingConfig;
  integrationsConfig: IntegrationsConfig;
  legalPages: LegalPage[];
  emailTemplates: EmailTemplate[];
  quoteRequests: QuoteRequest[];
  newsletterCount: number;
  envStatus: {
    emailConfigured: boolean;
    whatsappConfigured: boolean;
    gateways: Record<string, { configured: boolean; active: boolean }>;
    inventoryWebhookConfigured: boolean;
  };
}

export function AdminDashboard({
  firebaseUser,
  firebaseIsAdmin,
  adminToken,
  adminActor,
  onSetAdminSession,
  onRefreshPublicStore,
  onBackToStore,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminStatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchAdminState = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/state', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) {
        onSetAdminSession(null, null);
        return;
      }
      if (!res.ok) throw new Error('Unable to load administrator data.');
      const payload = (await res.json()) as AdminStatePayload;
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onSetAdminSession]);

  useEffect(() => {
    void fetchAdminState();
  }, [fetchAdminState]);

  const metrics = useMemo(() => computeOrderMetrics(data?.orders ?? []), [data?.orders]);

  if (!adminToken) {
    return (
      <AdminAuthGate
        firebaseUser={firebaseUser}
        firebaseIsAdmin={firebaseIsAdmin}
        onServerAuthenticated={(token, actor) => onSetAdminSession(token, actor)}
        onBackToStore={onBackToStore}
      />
    );
  }

  const handleLogout = async () => {
    await fetch('/api/admin/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    }).catch(() => {});
    if (firebaseUser) await signOut(auth).catch(() => {});
    onSetAdminSession(null, null);
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'orders', label: 'Orders', icon: ShoppingCart, count: data?.orders.length },
    {
      id: 'quotes',
      label: 'Quotes',
      icon: MessageSquare,
      count: data?.quoteRequests.filter((q) => q.status === 'new').length,
    },
    { id: 'products', label: 'Products', icon: Package, count: data?.products.length },
    { id: 'departments', label: 'Departments', icon: FolderTree },
    { id: 'suppliers', label: 'Suppliers', icon: Truck },
    { id: 'templates', label: 'Templates', icon: Mail },
    { id: 'legal', label: 'Legal Pages', icon: FileText },
    { id: 'integrations', label: 'Integrations', icon: Plug },
    { id: 'settings', label: 'Store Settings', icon: Settings },
  ];

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminToken}`,
  };

  // Admin mutations must surface server-side failures instead of silently
  // pretending a save succeeded.
  const adminRequest = async (input: string, init?: RequestInit): Promise<Response> => {
    const res = await fetch(input, init);
    if (!res.ok) {
      let message = 'The administrator request could not be completed.';
      try {
        const body = (await res.json()) as { error?: string };
        if (body?.error) message = body.error;
      } catch {
        // Keep the generic message when the server did not return JSON.
      }
      throw new Error(message);
    }
    return res;
  };

  return (
    <div className="min-h-screen bg-[#F6F7F8] flex flex-col lg:flex-row">
      {/* Sidebar (248px desktop) */}
      <aside className="lg:w-[248px] lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto bg-[#17233C] text-white shrink-0 flex flex-col">
        <div className="px-6 py-5 border-b border-white/15 flex items-center justify-between">
          <div>
            <p className="font-display text-[15px] font-bold tracking-[0.14em]">XL MEDIA</p>
            <p className="text-[11px] text-white/60 mt-0.5">Store Administration</p>
          </div>
          <button
            type="button"
            onClick={onBackToStore}
            aria-label="Back to storefront"
            className="text-white/70 hover:text-white p-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>

        <nav
          aria-label="Administrator navigation"
          className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible flex-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center justify-between gap-2.5 px-3 py-2.5 text-[13px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[#17233C] font-semibold'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-[#5E7866]' : 'text-white/60'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/15 text-[12px] space-y-2 hidden lg:block">
          <p className="text-white/60 truncate">Signed in: {adminActor}</p>
          <p className="text-[11px] text-[#C6AB74]">
            {firebaseIsAdmin ? 'Cloud Firestore synced' : 'Server session active'}
          </p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 text-white/80 hover:text-white pt-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-[#E5E7EB] px-6 h-16 flex items-center justify-between gap-4">
          <div className="text-[13px] text-slate-500">
            <span>Admin</span>
            <span className="mx-2">/</span>
            <span className="text-[#17233C] font-semibold capitalize">
              {navItems.find((n) => n.id === tab)?.label}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToStore}
              className="px-3.5 py-1.5 border border-[#D1D5DB] text-[12px] font-medium text-[#17233C] hover:border-[#17233C] whitespace-nowrap shrink-0 cursor-pointer"
            >
              View Storefront
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="lg:hidden px-3 py-1.5 text-[12px] text-slate-600 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="p-6 sm:p-8 flex-1 overflow-x-hidden">
          {error && (
            <div role="alert" className="mb-6 bg-red-50 border border-red-200 px-4 py-3 text-[13px] text-red-800">
              {error}
            </div>
          )}

          {loading && !data ? (
            <p className="text-[14px] text-slate-500">Loading administrator workspace…</p>
          ) : data ? (
            <>
              {tab === 'overview' && (
                <div className="space-y-8">
                  {!data.bankingConfig.isConfigured && (
                    <div className="bg-[#F7F3EA] border border-[#C6AB74] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[13px]">
                      <div>
                        <strong className="text-[#17233C]">Launch Checklist:</strong> EFT banking
                        instructions and legal seller details are still using pre-launch
                        placeholders.
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('settings')}
                        className="px-4 py-2 bg-[#17233C] text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Configure Now
                      </button>
                    </div>
                  )}

                  {/* Financial KPIs (Real figures only — zero invented stats) */}
                  <section className="space-y-3">
                    <h2 className="font-display text-[15px] font-semibold text-[#17233C]">
                      Financial Summary (ZAR · Verified Actuals)
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                      {[
                        { label: 'Revenue Received (Net)', value: formatZar(metrics.revenueReceived), accent: 'text-[#5E7866]' },
                        { label: 'Outstanding Balances', value: formatZar(metrics.outstandingCustomerBalances), accent: 'text-[#17233C]' },
                        { label: 'Product / Supplier Costs', value: formatZar(metrics.productCosts), accent: 'text-[#17233C]' },
                        { label: 'Estimated Gross Profit', value: formatZar(metrics.estimatedGrossProfit), accent: metrics.estimatedGrossProfit >= 0 ? 'text-[#5E7866]' : 'text-red-700' },
                      ].map((kpi) => (
                        <div key={kpi.label} className="bg-white border border-[#E5E7EB] p-5">
                          <p className="text-[12px] text-slate-500 mb-2">{kpi.label}</p>
                          <p className={`font-display text-[26px] font-bold tabular-nums ${kpi.accent}`}>
                            {kpi.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* 8 Operational Order KPIs */}
                  <section className="space-y-3">
                    <h2 className="font-display text-[15px] font-semibold text-[#17233C]">
                      Order Pipeline
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      {[
                        { label: 'Total Orders', value: metrics.totalOrders },
                        { label: 'New (Awaiting Deposit)', value: metrics.newOrders },
                        { label: 'Deposits to Verify', value: metrics.depositsAwaitingVerification },
                        { label: 'Confirmed Deposits', value: metrics.confirmedDeposits },
                        { label: 'Supplier Orders Pending', value: metrics.supplierOrdersPending },
                        { label: 'In Transit / Dispatched', value: metrics.ordersInTransit },
                        { label: 'Balances Outstanding', value: metrics.balancesOutstandingCount },
                        { label: 'Completed Orders', value: metrics.completedOrders },
                      ].map((kpi) => (
                        <button
                          key={kpi.label}
                          type="button"
                          onClick={() => setTab('orders')}
                          className="bg-white border border-[#E5E7EB] p-4 text-left hover:border-[#17233C]/40 transition-colors cursor-pointer"
                        >
                          <p className="text-[12px] text-slate-500">{kpi.label}</p>
                          <p className="font-mono text-[22px] font-medium text-[#17233C] tabular-nums mt-1">
                            {kpi.value}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13px]">
                    <div className="bg-white border border-[#E5E7EB] p-5">
                      <p className="text-[12px] text-slate-500">Active Products</p>
                      <p className="font-mono text-[20px] text-[#17233C] mt-1 tabular-nums">
                        {data.products.filter((p) => p.availability !== 'archived').length}
                      </p>
                    </div>
                    <div className="bg-white border border-[#E5E7EB] p-5">
                      <p className="text-[12px] text-slate-500">Open Quotation Enquiries</p>
                      <p className="font-mono text-[20px] text-[#17233C] mt-1 tabular-nums">
                        {data.quoteRequests.filter((q) => q.status === 'new').length}
                      </p>
                    </div>
                    <div className="bg-white border border-[#E5E7EB] p-5">
                      <p className="text-[12px] text-slate-500">Newsletter Subscribers (POPIA)</p>
                      <p className="font-mono text-[20px] text-[#17233C] mt-1 tabular-nums">
                        {data.newsletterCount}
                      </p>
                    </div>
                  </section>
                </div>
              )}

              {tab === 'orders' && (
                <AdminOrdersTab
                  orders={data.orders}
                  templates={data.emailTemplates}
                  banking={data.bankingConfig}
                  adminToken={adminToken}
                  onUpdateOrder={async (orderId, patch) => {
                    const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
                      method: 'PATCH',
                      headers: authHeaders,
                      body: JSON.stringify(patch),
                    });
                    const body = (await res.json()) as { order?: OrderRecord; error?: string };
                    if (!res.ok || !body.order) throw new Error(body.error || 'Update failed.');
                    if (firebaseIsAdmin) await saveFirestorePaymentAndOrder(body.order);
                    await fetchAdminState();
                  }}
                  onRecordPayment={async (orderId, payload) => {
                    const res = await fetch(
                      `/api/admin/orders/${encodeURIComponent(orderId)}/payments`,
                      {
                        method: 'POST',
                        headers: authHeaders,
                        body: JSON.stringify(payload),
                      },
                    );
                    const body = (await res.json()) as {
                      order?: OrderRecord;
                      payment?: any;
                      error?: string;
                    };
                    if (!res.ok || !body.order) throw new Error(body.error || 'Payment failed.');
                    if (firebaseIsAdmin) {
                      await saveFirestorePaymentAndOrder(body.order, body.payment);
                    }
                    await fetchAdminState();
                    await onRefreshPublicStore();
                    return body.payment;
                  }}
                />
              )}

              {tab === 'quotes' && (
                <div className="space-y-4">
                  <p className="text-[13px] text-slate-600">
                    Corporate and bespoke bulk quotation requests submitted from custom-quote
                    product pages.
                  </p>
                  {data.quoteRequests.length === 0 ? (
                    <div className="bg-white border border-[#E5E7EB] p-10 text-center text-[13px] text-slate-500">
                      No quotation enquiries yet.
                    </div>
                  ) : (
                    <div className="bg-white border border-[#E5E7EB] divide-y divide-[#ECEEF1]">
                      {data.quoteRequests.map((q) => (
                        <div
                          key={q.id}
                          className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 text-[13px]"
                        >
                          <div className="space-y-1">
                            <p className="font-semibold text-[#17233C]">
                              {q.productName} · Qty {q.quantity}
                            </p>
                            <p className="text-[12px] text-slate-600">
                              {q.customerName}
                              {q.companyName ? ` (${q.companyName})` : ''} · {q.customerEmail}
                              {q.customerPhone ? ` · ${q.customerPhone}` : ''}
                            </p>
                            {q.details && <p className="text-[12px] text-slate-600 pt-1">{q.details}</p>}
                          </div>
                          <select
                            value={q.status}
                            aria-label={`Status for quote from ${q.customerName}`}
                            onChange={async (e) => {
                              try {
                                await adminRequest(
                                  `/api/admin/quotes/${encodeURIComponent(q.id)}`,
                                  {
                                    method: 'PATCH',
                                    headers: authHeaders,
                                    body: JSON.stringify({ status: e.target.value }),
                                  },
                                );
                                await fetchAdminState();
                              } catch (err) {
                                setError(
                                  err instanceof Error ? err.message : 'Unable to update quote status.',
                                );
                              }
                            }}
                            className="border border-[#D1D5DB] bg-white px-3 py-1.5 text-[12px] shrink-0"
                          >
                            <option value="new">New</option>
                            <option value="quoted">Quoted</option>
                            <option value="closed">Closed</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {(tab === 'products' || tab === 'departments' || tab === 'suppliers') && (
                <AdminCatalogTab
                  mode={tab}
                  products={data.products}
                  productCosts={data.productCosts}
                  departments={data.departments}
                  suppliers={data.suppliers}
                  adminToken={adminToken}
                  onSaveProduct={async (product, cost) => {
                    await adminRequest(`/api/admin/products/${encodeURIComponent(product.id)}`, {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify({ product, cost }),
                    });
                    if (firebaseIsAdmin) await saveProductToFirestore(product, cost);
                    await fetchAdminState();
                    await onRefreshPublicStore();
                  }}
                  onDeleteProduct={async (productId) => {
                    await adminRequest(`/api/admin/products/${encodeURIComponent(productId)}`, {
                      method: 'DELETE',
                      headers: authHeaders,
                    });
                    if (firebaseIsAdmin) await deleteProductFromFirestore(productId);
                    await fetchAdminState();
                    await onRefreshPublicStore();
                  }}
                  onSaveDepartment={async (dept) => {
                    await adminRequest(`/api/admin/departments/${encodeURIComponent(dept.id)}`, {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify(dept),
                    });
                    if (firebaseIsAdmin) await saveDepartmentToFirestore(dept);
                    await fetchAdminState();
                    await onRefreshPublicStore();
                  }}
                  onDeleteDepartment={async (deptId) => {
                    await adminRequest(`/api/admin/departments/${encodeURIComponent(deptId)}`, {
                      method: 'DELETE',
                      headers: authHeaders,
                    });
                    await fetchAdminState();
                    await onRefreshPublicStore();
                  }}
                  onSaveSupplier={async (sup) => {
                    await adminRequest(`/api/admin/suppliers/${encodeURIComponent(sup.id)}`, {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify(sup),
                    });
                    if (firebaseIsAdmin) await saveSupplierToFirestore(sup);
                    await fetchAdminState();
                  }}
                  onDeleteSupplier={async (supId) => {
                    await adminRequest(`/api/admin/suppliers/${encodeURIComponent(supId)}`, {
                      method: 'DELETE',
                      headers: authHeaders,
                    });
                    await fetchAdminState();
                  }}
                />
              )}

              {(tab === 'settings' ||
                tab === 'legal' ||
                tab === 'templates' ||
                tab === 'integrations') && (
                <AdminSettingsTab
                  mode={tab}
                  publicConfig={data.publicConfig}
                  bankingConfig={data.bankingConfig}
                  integrationsConfig={data.integrationsConfig}
                  legalPages={data.legalPages}
                  emailTemplates={data.emailTemplates}
                  products={data.products}
                  adminToken={adminToken}
                  firebaseIsAdmin={firebaseIsAdmin}
                  envStatus={data.envStatus}
                  onSaveSettings={async (pub, bank, integ) => {
                    await adminRequest('/api/admin/settings', {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify({
                        publicConfig: pub,
                        bankingConfig: bank,
                        integrationsConfig: integ,
                      }),
                    });
                    if (firebaseIsAdmin) await saveSettingsToFirestore(pub, bank, integ);
                    await fetchAdminState();
                    await onRefreshPublicStore();
                  }}
                  onSaveLegal={async (page) => {
                    await adminRequest(`/api/admin/legal/${encodeURIComponent(page.id)}`, {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify(page),
                    });
                    if (firebaseIsAdmin) await saveLegalPageToFirestore(page);
                    await fetchAdminState();
                    await onRefreshPublicStore();
                  }}
                  onSaveTemplate={async (tpl) => {
                    await adminRequest(`/api/admin/templates/${encodeURIComponent(tpl.id)}`, {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify(tpl),
                    });
                    if (firebaseIsAdmin) await saveEmailTemplateToFirestore(tpl);
                    await fetchAdminState();
                  }}
                  onBulkInventoryUpdate={async (updates) => {
                    const res = await adminRequest('/api/admin/inventory/bulk-update', {
                      method: 'POST',
                      headers: authHeaders,
                      body: JSON.stringify({ updates }),
                    });
                    const body = (await res.json()) as { updatedCount?: number };
                    await fetchAdminState();
                    await onRefreshPublicStore();
                    return body.updatedCount ?? 0;
                  }}
                  onSeedFirestore={async () => {
                    await seedCatalogueToFirestore();
                  }}
                />
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
