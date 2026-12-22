import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  FileText,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Package,
  Plug,
  Send,
  Settings,
  ShoppingCart,
  Truck,
  X,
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
import {
  computeOrderMetrics,
  formatZar,
  isProductVisibleOnStorefront,
} from '../../utils/commerce';
import { getCheckoutReadiness, readinessAdminMessage } from '../../utils/readiness';
import { auth } from '../../services/firebase';
import { AdminAuthGate } from './AdminAuthGate';
import { AdminOrdersTab } from './AdminOrdersTab';
import { AdminCatalogTab } from './AdminCatalogTab';
import { AdminSettingsTab } from './AdminSettingsTab';
import { AdminBackupTab } from './AdminBackupTab';
import {
  AdminNewsletterTab,
  type NewsletterSubscriberSummary,
} from './AdminNewsletterTab';

type AdminTab =
  | 'overview'
  | 'orders'
  | 'quotes'
  | 'products'
  | 'departments'
  | 'suppliers'
  | 'templates'
  | 'newsletter'
  | 'legal'
  | 'integrations'
  | 'settings'
  | 'backup';

interface AdminDashboardProps {
  firebaseUser: User | null;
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
  newsletterSubscribers: NewsletterSubscriberSummary[];
  envStatus: {
    emailConfigured: boolean;
    whatsappConfigured: boolean;
    gateways: Record<string, { configured: boolean; active: boolean }>;
    inventoryWebhookConfigured: boolean;
  };
}

export function AdminDashboard({
  firebaseUser,
  adminToken,
  adminActor,
  onSetAdminSession,
  onRefreshPublicStore,
  onBackToStore,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [data, setData] = useState<AdminStatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchAdminState = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    setError('');
    try {
      // Firebase ID tokens expire after an hour; always send a fresh one.
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : adminToken;
      const res = await fetch('/api/admin/state', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401 || res.status === 403) {
        onSetAdminSession(null, null);
        return;
      }
      if (!res.ok) throw new Error('Unable to load administrator data.');
      const payload = (await res.json()) as AdminStatePayload;
      setData(payload);
      if (auth.currentUser && token !== adminToken) {
        onSetAdminSession(token, auth.currentUser.email ?? 'admin');
      }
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
  const readiness = useMemo(
    () => getCheckoutReadiness(data?.publicConfig, data?.bankingConfig, data?.legalPages),
    [data?.publicConfig, data?.bankingConfig, data?.legalPages],
  );

  if (!adminToken) {
    return (
      <AdminAuthGate
        firebaseUser={firebaseUser}
        onServerAuthenticated={(token, actor) => onSetAdminSession(token, actor)}
        onBackToStore={onBackToStore}
      />
    );
  }

  const handleLogout = async () => {
    // Administrator sessions are Firebase ID tokens; signing out of Firebase
    // ends the session everywhere.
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
    {
      id: 'newsletter',
      label: 'Newsletter',
      icon: Send,
      count: data?.newsletterCount,
    },
    { id: 'legal', label: 'Legal Pages', icon: FileText },
    { id: 'integrations', label: 'Integrations', icon: Plug },
    { id: 'settings', label: 'Store Settings', icon: Settings },
    { id: 'backup', label: 'Backup & Restore', icon: Archive },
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
      {/* Sidebar (248px desktop) + collapsible mobile navigation */}
      <aside className="lg:w-[248px] lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto bg-[#17233C] text-white shrink-0 flex flex-col">
        <div className="px-4 py-3 lg:px-6 lg:py-5 border-b border-white/15 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-[15px] font-bold tracking-[0.14em]">XL MEDIA</p>
            <p className="text-[11px] text-white/60 mt-0.5">Store Administration</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onBackToStore}
              aria-label="Back to storefront"
              className="text-white/70 hover:text-white inline-flex items-center justify-center min-w-[44px] min-h-[44px] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'Close administrator menu' : 'Open administrator menu'}
              aria-expanded={mobileNavOpen}
              aria-controls="admin-mobile-nav"
              className="lg:hidden inline-flex items-center gap-1.5 px-3 min-h-[44px] border border-white/25 text-[12px] font-medium text-white hover:bg-white/10 cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Menu className="w-4 h-4" aria-hidden="true" />}
              <span>Menu</span>
            </button>
          </div>
        </div>

        <nav
          id="admin-mobile-nav"
          aria-label="Administrator navigation"
          className={`${
            mobileNavOpen ? 'grid grid-cols-2 gap-1 p-3' : 'hidden'
          } lg:flex lg:flex-col lg:gap-1 lg:p-3 flex-1`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`flex items-center justify-between gap-2.5 px-3 min-h-[44px] lg:py-2.5 text-[13px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[#17233C] font-semibold'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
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
          <div className="col-span-2 lg:hidden mt-2 pt-3 border-t border-white/15 flex items-center justify-between gap-3 text-[12px]">
            <span className="text-white/60 truncate">Signed in: {adminActor}</span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 border border-white/25 text-white/85 hover:text-white cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-white/15 text-[12px] space-y-2 hidden lg:block">
          <p className="text-white/60 truncate">Signed in: {adminActor}</p>
          <p className="text-[11px] text-[#C6AB74]">Verified administrator session</p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 min-h-[44px] text-white/80 hover:text-white cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-[#E5E7EB] px-4 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-3">
          <div className="text-[13px] text-slate-500 min-w-0 truncate">
            <span className="hidden sm:inline">Admin</span>
            <span className="hidden sm:inline mx-2">/</span>
            <span className="text-[#17233C] font-semibold capitalize">
              {navItems.find((n) => n.id === tab)?.label}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToStore}
              className="px-3 min-h-[44px] border border-[#D1D5DB] text-[12px] font-medium text-[#17233C] hover:border-[#17233C] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Storefront
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="lg:hidden px-2 min-h-[44px] text-[12px] text-slate-600 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 flex-1 overflow-x-hidden min-w-0">
          {error && (
            <div role="alert" className="mb-6 bg-red-50 border border-red-200 px-4 py-3 text-[13px] text-red-800">
              {error}
            </div>
          )}

          {data && !readiness.ready && (
            <div className="mb-6 bg-[#F7F3EA] border border-[#C6AB74] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[13px]">
              <div className="leading-relaxed">
                <strong className="text-[#17233C]">Checkout temporarily unavailable:</strong>{' '}
                {readinessAdminMessage(readiness)}
              </div>
              {tab !== 'settings' && (
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className="px-4 py-2 bg-[#17233C] text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
                >
                  Open Store Settings
                </button>
              )}
            </div>
          )}

          {loading && !data ? (
            <p className="text-[14px] text-slate-500">Loading administrator workspace…</p>
          ) : data ? (
            <>
              {tab === 'overview' && (
                <div className="space-y-8">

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
                        {data.products.filter((p) => isProductVisibleOnStorefront(p)).length}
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
                  products={data.products}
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
                  orders={data.orders}
                  defaultDepositPercentage={data.publicConfig.defaultDepositPercentage}
                  adminToken={adminToken}
                  onSaveProduct={async (product, cost) => {
                    await adminRequest(`/api/admin/products/${encodeURIComponent(product.id)}`, {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify({ product, cost }),
                    });
                    await fetchAdminState();
                    await onRefreshPublicStore();
                  }}
                  onDeleteProduct={async (productId) => {
                    await adminRequest(`/api/admin/products/${encodeURIComponent(productId)}`, {
                      method: 'DELETE',
                      headers: authHeaders,
                    });
                    await fetchAdminState();
                    await onRefreshPublicStore();
                  }}
                  onSaveDepartment={async (dept) => {
                    await adminRequest(`/api/admin/departments/${encodeURIComponent(dept.id)}`, {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify(dept),
                    });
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
                  envStatus={data.envStatus}
                  onSaveSettings={async (pub, bank, integ) => {
                    const res = await adminRequest('/api/admin/settings', {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify({
                        publicConfig: pub,
                        bankingConfig: bank,
                        integrationsConfig: integ,
                      }),
                    });
                    const saved = (await res.json()) as {
                      publicConfig?: PublicStoreConfig;
                      bankingConfig?: BankingConfig;
                      integrationsConfig?: IntegrationsConfig;
                      bankingChanged?: boolean;
                      bankingVerificationReset?: boolean;
                      outstandingBalanceOrderCount?: number;
                      bankingChangeWarning?: string;
                    };
                    await fetchAdminState();
                    await onRefreshPublicStore();
                    return saved;
                  }}
                  onSaveLegal={async (page) => {
                    await adminRequest(`/api/admin/legal/${encodeURIComponent(page.id)}`, {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify(page),
                    });
                    await fetchAdminState();
                    await onRefreshPublicStore();
                  }}
                  onSaveTemplate={async (tpl) => {
                    await adminRequest(`/api/admin/templates/${encodeURIComponent(tpl.id)}`, {
                      method: 'PUT',
                      headers: authHeaders,
                      body: JSON.stringify(tpl),
                    });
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
                />
              )}
              {tab === 'newsletter' && (
                <AdminNewsletterTab subscribers={data.newsletterSubscribers ?? []} />
              )}
              {tab === 'backup' && (
                <AdminBackupTab
                  adminToken={adminToken}
                  onRestored={async () => {
                    await fetchAdminState();
                    await onRefreshPublicStore();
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
