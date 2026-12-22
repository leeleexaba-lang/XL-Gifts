import { FormEvent, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, Search, X } from 'lucide-react';
import {
  BankingConfig,
  EmailTemplate,
  ORDER_STATUSES,
  OrderPayment,
  OrderRecord,
  OrderStatus,
  Product,
} from '../../types/domain';
import {
  formatPersonalisationFieldLabel,
  formatZar,
  renderTemplateText,
} from '../../utils/commerce';
import { generateId } from '../../utils/crypto';
import { copyText as copyTextToClipboard } from '../../utils/browserCompat';

interface AdminOrdersTabProps {
  orders: OrderRecord[];
  products: Product[];
  templates: EmailTemplate[];
  banking: BankingConfig;
  adminToken: string;
  onUpdateOrder: (
    orderId: string,
    patch: Partial<OrderRecord> & { requestBalance?: boolean },
  ) => Promise<void>;
  onRecordPayment: (
    orderId: string,
    payload: {
      type: 'deposit' | 'balance' | 'partial' | 'refund';
      amount: number;
      method: string;
      bankReference: string;
      paymentDate: string;
      note: string;
      idempotencyKey: string;
    },
  ) => Promise<OrderPayment | void>;
}

export function AdminOrdersTab({
  orders,
  products,
  templates,
  banking,
  adminToken,
  onUpdateOrder,
  onRecordPayment,
}: AdminOrdersTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(orders[0]?.id ?? null);

  // Payment confirmation form state
  const [payType, setPayType] = useState<'deposit' | 'balance' | 'partial' | 'refund'>('deposit');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('EFT Bank Transfer');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payNote, setPayNote] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Order metadata edit drafts
  const [metaBusy, setMetaBusy] = useState(false);
  const [selectedTplId, setSelectedTplId] = useState<string>(templates[0]?.id ?? 'order_received');
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  // Authenticated Proof Preview blob modal
  const [proofPreview, setProofPreview] = useState<{
    fileName: string;
    mimeType: string;
    blobUrl: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const selected = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId],
  );

  const openOrder = (order: OrderRecord) => {
    setSelectedOrderId(order.id);
    setFeedback(null);
    const remainingDeposit = Math.max(0, order.depositRequired - order.amountPaid);
    if (remainingDeposit > 0) {
      setPayType('deposit');
      setPayAmount(String(remainingDeposit));
    } else if (order.balanceRemaining > 0) {
      setPayType('balance');
      setPayAmount(String(order.balanceRemaining));
    } else {
      setPayType('refund');
      setPayAmount(String(Math.max(0, order.amountPaid - order.refundedAmount)));
    }
    setPayRef(order.orderNumber);
  };

  const handleConfirmPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected || payBusy) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ tone: 'err', text: 'Enter a valid payment amount in ZAR.' });
      return;
    }
    setPayBusy(true);
    setFeedback(null);
    try {
      await onRecordPayment(selected.id, {
        type: payType,
        amount: amt,
        method: payMethod.trim() || 'EFT Bank Transfer',
        bankReference: payRef.trim() || selected.orderNumber,
        paymentDate: payDate,
        note: payNote.trim(),
        idempotencyKey: generateId('payidem'),
      });
      setPayNote('');
      setFeedback({
        tone: 'ok',
        text:
          payType === 'refund'
            ? `Refund of ${formatZar(amt)} recorded in audit trail.`
            : `${payType.toUpperCase()} payment of ${formatZar(amt)} manually confirmed.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to record payment.',
      });
    } finally {
      setPayBusy(false);
    }
  };

  const handleSaveMeta = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selected || metaBusy) return;
    const form = new FormData(e.currentTarget);
    setMetaBusy(true);
    setFeedback(null);
    try {
      await onUpdateOrder(selected.id, {
        status: String(form.get('status')) as OrderStatus,
        supplierCost: Math.max(0, Number(form.get('supplierCost')) || 0),
        actualDeliveryCost: Math.max(0, Number(form.get('actualDeliveryCost')) || 0),
        supplierTracking: String(form.get('supplierTracking') ?? ''),
        estimatedCompletion: String(form.get('estimatedCompletion') ?? ''),
        publicNote: String(form.get('publicNote') ?? ''),
        internalNotes: String(form.get('internalNotes') ?? ''),
      });
      setFeedback({ tone: 'ok', text: 'Order updated and logged to audit trail.' });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to save order changes.',
      });
    } finally {
      setMetaBusy(false);
    }
  };

  const handleIssueBalanceRequest = async () => {
    if (!selected || metaBusy) return;
    setMetaBusy(true);
    setFeedback(null);
    try {
      await onUpdateOrder(selected.id, { requestBalance: true });
      setSelectedTplId('balance_requested');
      setFeedback({
        tone: 'ok',
        text: 'Order marked "Balance Due". Copy the rendered Balance Payment Request message below to notify the customer.',
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to issue balance request.',
      });
    } finally {
      setMetaBusy(false);
    }
  };

  const viewProofAuthenticated = async (
    orderId: string,
    proofId: string,
    fileName: string,
    mimeType: string,
  ) => {
    try {
      const res = await fetch('/api/admin/proofs/download', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ orderId, proofId }),
      });
      if (!res.ok) {
        let message = 'Unable to load proof file.';
        try {
          const body = (await res.json()) as { error?: string };
          if (body?.error) message = body.error;
        } catch {
          // Keep the generic message if the error response is not JSON.
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      setProofPreview({ fileName, mimeType, blobUrl });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to view proof document.',
      });
    }
  };

  const renderedTemplate = useMemo(() => {
    if (!selected) return null;
    const tpl = templates.find((t) => t.id === selectedTplId) ?? templates[0];
    if (!tpl) return null;
    const itemsSummary = selected.items
      .map((i) => `- ${i.name} × ${i.quantity} (${formatZar(i.lineTotal)})`)
      .join('\n');
    const effectiveBalance =
      (tpl.id === 'order_received' || tpl.id === 'deposit_reminder') && selected.amountPaid === 0
        ? Math.max(0, selected.total - selected.depositRequired)
        : selected.balanceRemaining;
    // Always render bank details from the order's own snapshot so historical
    // orders keep the banking details the customer was originally given.
    const bankingForOrder = selected.bankingSnapshot ?? banking;
    const vars: Record<string, string> = {
      orderNumber: selected.orderNumber,
      customerName: selected.customerName,
      itemsSummary,
      subtotal: formatZar(selected.subtotal),
      deliveryFee: formatZar(selected.deliveryFee),
      total: formatZar(selected.total),
      depositRequired: formatZar(selected.depositRequired),
      amountPaid: formatZar(selected.amountPaid),
      balanceRemaining: formatZar(effectiveBalance),
      status: selected.status,
      estimatedCompletion: selected.estimatedCompletion || 'To be confirmed',
      fulfillmentMethod:
        selected.fulfillmentMethod === 'collection' ? 'scheduled collection' : 'courier delivery',
      publicNote: selected.publicNote || 'No additional notes.',
      bankName: bankingForOrder.bankName,
      accountHolder: bankingForOrder.accountHolder,
      accountType: bankingForOrder.accountType,
      accountNumber: bankingForOrder.accountNumber,
      branchCode: bankingForOrder.branchCode,
    };
    return {
      subject: renderTemplateText(tpl.subject, vars),
      body: renderTemplateText(tpl.body, vars),
      whatsappBody: renderTemplateText(tpl.whatsappBody, vars),
    };
  }, [selected, templates, selectedTplId, banking]);

  const copyStr = async (key: string, value: string) => {
    await copyTextToClipboard(value);
    setCopiedMsg(key);
    setTimeout(() => setCopiedMsg(null), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search orders"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search XL-000001, customer name, email…"
            className="w-full pl-9 pr-3 bg-white border border-[#D1D5DB] text-[13px] min-h-[44px]"
          />
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="ord-status-filter" className="text-[12px] text-slate-500">
            Status
          </label>
          <select
            id="ord-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] min-h-[44px]"
          >
            <option value="all">All ({orders.length})</option>
            {ORDER_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st} ({orders.filter((o) => o.status === st).length})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Empty State */}
      {orders.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] p-12 text-center">
          <h3 className="font-display text-[17px] font-semibold text-[#17233C] mb-1">
            No customer orders recorded yet
          </h3>
          <p className="text-[13px] text-slate-500 max-w-md mx-auto">
            Sample payment records are never fabricated. Orders placed through guest checkout will
            appear here immediately for manual EFT deposit verification.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Orders List (responsive cards — no horizontal overflow) */}
          <div className="xl:col-span-5 bg-white border border-[#E5E7EB] divide-y divide-[#ECEEF1] max-h-[70vh] xl:max-h-[80vh] overflow-y-auto">
            {filtered.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => openOrder(order)}
                aria-pressed={selected?.id === order.id}
                className={`w-full text-left px-3 py-3 min-h-[64px] cursor-pointer transition-colors ${
                  selected?.id === order.id ? 'bg-[#EFF3F0]' : 'hover:bg-[#FAFAFB]'
                }`}
              >
                <div className="flex items-start justify-between gap-3 text-[12px]">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-[13px] text-[#17233C]">
                      {order.orderNumber}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{order.status}</p>
                    {order.isSample && (
                      <p className="text-[10px] text-[#A9894C]">Pre-launch / Sample bank</p>
                    )}
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <p className="font-semibold text-[#17233C]">{formatZar(order.total)}</p>
                    <p className="text-[11px] text-[#5E7866]">
                      Paid {formatZar(order.amountPaid)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px] text-slate-500">
                  <span className="truncate">{order.customerName}</span>
                  <span className="shrink-0">{new Date(order.createdAtIso).toLocaleDateString('en-ZA')}</span>
                </div>
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="py-8 px-4 text-center text-[12px] text-slate-500">
                No orders match your filter.
              </p>
            )}
          </div>

          {/* Selected Order Full Management Workspace */}
          <div className="xl:col-span-7 space-y-5">
            {!selected ? (
              <div className="bg-white border border-[#E5E7EB] p-8 text-center text-[13px] text-slate-500">
                Select an order from the list to inspect personalisation, verify EFT proofs, or
                update status.
              </div>
            ) : (
              <div className="bg-white border border-[#E5E7EB] p-4 sm:p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#ECEEF1]">
                  <div className="min-w-0">
                    <p className="font-mono text-[18px] font-bold text-[#17233C]">
                      {selected.orderNumber}
                    </p>
                    <p className="text-[13px] text-slate-600 mt-0.5 break-words">
                      {selected.customerName} · {selected.customerEmail} · {selected.customerPhone}
                    </p>
                    <p className="text-[12px] text-slate-500 mt-0.5">
                      {selected.fulfillmentMethod === 'collection'
                        ? 'Scheduled Collection'
                        : `Delivery: ${[selected.deliveryAddress, selected.deliverySuburb, selected.deliveryCity, selected.deliveryPostalCode].filter(Boolean).join(', ')}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {selected.balanceRemaining > 0 && selected.amountPaid > 0 && (
                      <button
                        type="button"
                        onClick={handleIssueBalanceRequest}
                        disabled={metaBusy}
                        className="px-4 min-h-[44px] bg-[#A9894C] text-white text-[12px] font-medium hover:opacity-90 cursor-pointer"
                      >
                        Request Final Balance
                      </button>
                    )}
                  </div>
                </div>

                {feedback && (
                  <p
                    role="status"
                    className={`text-[12px] px-3.5 py-2.5 border ${
                      feedback.tone === 'ok'
                        ? 'bg-[#EFF3F0] border-[#5E7866]/40 text-[#17233C]'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {feedback.text}
                  </p>
                )}

                {/* Financial Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px] tabular-nums">
                  <div className="bg-[#F6F7F8] p-3">
                    <span className="text-slate-500 block">Order Total</span>
                    <strong className="text-[15px] text-[#17233C]">{formatZar(selected.total)}</strong>
                  </div>
                  <div className="bg-[#F6F7F8] p-3">
                    <span className="text-slate-500 block">Deposit Required</span>
                    <strong className="text-[15px] text-[#17233C]">
                      {formatZar(selected.depositRequired)}
                    </strong>
                  </div>
                  <div className="bg-[#F6F7F8] p-3">
                    <span className="text-slate-500 block">Verified Paid</span>
                    <strong className="text-[15px] text-[#5E7866]">
                      {formatZar(selected.amountPaid)}
                    </strong>
                  </div>
                  <div className="bg-[#F6F7F8] p-3">
                    <span className="text-slate-500 block">Balance Due</span>
                    <strong className="text-[15px] text-[#17233C]">
                      {formatZar(selected.balanceRemaining)}
                    </strong>
                  </div>
                </div>

                {/* Items & Personalisation */}
                <div className="space-y-2">
                  <h4 className="font-display text-[13px] font-semibold text-[#17233C]">
                    Items &amp; Personalisation
                  </h4>
                  <div className="divide-y divide-[#ECEEF1] border border-[#ECEEF1]">
                    {selected.items.map((it, idx) => (
                      <div key={idx} className="p-3 text-[12px] flex justify-between gap-3">
                        <div>
                          <p className="font-medium text-[#17233C]">
                            {it.name} × {it.quantity}{' '}
                            <span className="font-mono text-slate-400">({it.sku})</span>
                          </p>
                          <p className="text-slate-500">
                            {[it.selectedColour, it.selectedSize].filter(Boolean).join(' · ')}
                          </p>
                          {Object.entries(it.personalisation).map(([k, v]) => (
                            <p key={k} className="text-slate-700">
                              <span className="text-slate-400">
                                {formatPersonalisationFieldLabel(products, it.productId, k)}:
                              </span>{' '}
                              <strong>{v}</strong>
                            </p>
                          ))}
                        </div>
                        <span className="font-semibold tabular-nums shrink-0">
                          {formatZar(it.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {(selected.bankingSnapshot || (selected.acceptedPolicies && selected.acceptedPolicies.length > 0)) && (
                  <div className="bg-[#F6F7F8] border border-[#E5E7EB] p-4 space-y-2 text-[12px]">
                    {selected.bankingSnapshot && (
                      <div>
                        <p className="font-semibold text-[#17233C]">Banking snapshot shown to customer</p>
                        <p className="text-slate-600">
                          {selected.bankingSnapshot.bankName} · {selected.bankingSnapshot.accountHolder} ·{' '}
                          {selected.bankingSnapshot.accountType} · {selected.bankingSnapshot.accountNumber} ·{' '}
                          branch {selected.bankingSnapshot.branchCode}
                        </p>
                      </div>
                    )}
                    {selected.acceptedPolicies && selected.acceptedPolicies.length > 0 && (
                      <div>
                        <p className="font-semibold text-[#17233C]">
                          Policy versions accepted at checkout
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                          {selected.acceptedPolicies.map((policy) => (
                            <span key={policy.pageId}>
                              {policy.title}: <span className="font-mono">{policy.version}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Uploaded Proof of Payment Files */}
                <div className="space-y-2">
                  <h4 className="font-display text-[13px] font-semibold text-[#17233C]">
                    Uploaded Proof of Payment ({selected.proofs?.length ?? 0})
                  </h4>
                  {!selected.proofs || selected.proofs.length === 0 ? (
                    <p className="text-[12px] text-slate-500">No proof uploaded by customer yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {selected.proofs.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-3 border border-[#E5E7EB] px-3 py-2 text-[12px]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 text-[#17233C] shrink-0" />
                            <span className="truncate font-medium">{p.fileName}</span>
                            <span className="text-slate-400 shrink-0">({p.kind})</span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void viewProofAuthenticated(
                                selected.id,
                                p.id,
                                p.fileName,
                                p.mimeType ?? 'application/octet-stream',
                              )
                            }
                            className="inline-flex items-center min-h-[44px] px-2 text-[#17233C] font-medium hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            View File
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Manual Bank Payment Confirmation / Refund Form */}
                <form
                  onSubmit={handleConfirmPayment}
                  className="bg-[#F6F7F8] border border-[#E5E7EB] p-4 space-y-3"
                >
                  <h4 className="font-display text-[13px] font-semibold text-[#17233C]">
                    Confirm Bank Payment or Record Refund
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Confirm only after verifying actual cleared funds in your bank account.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Type</label>
                      <select
                        value={payType}
                        onChange={(e) => setPayType(e.target.value as typeof payType)}
                        className="w-full bg-white border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px]"
                      >
                        <option value="deposit">Deposit</option>
                        <option value="balance">Final Balance</option>
                        <option value="partial">Partial Payment</option>
                        <option value="refund">Refund</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Amount (ZAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        className="w-full bg-white border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Date</label>
                      <input
                        type="date"
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="w-full bg-white border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Method</label>
                      <input
                        type="text"
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value)}
                        className="w-full bg-white border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      placeholder="Bank statement reference"
                      className="bg-white border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px]"
                    />
                    <input
                      type="text"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="Optional verification note"
                      className="bg-white border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={payBusy}
                    className="px-5 min-h-[44px] bg-[#17233C] text-white text-[12px] font-medium hover:bg-[#10192C] disabled:opacity-60 cursor-pointer"
                  >
                    {payBusy
                      ? 'Saving…'
                      : payType === 'refund'
                        ? 'Record Refund'
                        : 'Confirm Funds Received'}
                  </button>
                </form>

                {/* Status, Costs & Tracking Update Form */}
                <form
                  key={selected.id + selected.updatedAtIso}
                  onSubmit={handleSaveMeta}
                  className="space-y-3 pt-2 border-t border-[#ECEEF1]"
                >
                  <h4 className="font-display text-[13px] font-semibold text-[#17233C]">
                    Status, Supplier Tracking &amp; Costs
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Order Status</label>
                      <select
                        name="status"
                        defaultValue={selected.status}
                        className="w-full bg-white border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px]"
                      >
                        {ORDER_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Supplier Cost (ZAR)
                      </label>
                      <input
                        name="supplierCost"
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue={selected.supplierCost}
                        className="w-full border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Courier Cost (ZAR)
                      </label>
                      <input
                        name="actualDeliveryCost"
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue={selected.actualDeliveryCost}
                        className="w-full border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px] tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Supplier Tracking Ref (Internal)
                      </label>
                      <input
                        name="supplierTracking"
                        type="text"
                        defaultValue={selected.supplierTracking || ''}
                        className="w-full border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Estimated Completion (Customer-visible)
                      </label>
                      <input
                        name="estimatedCompletion"
                        type="text"
                        defaultValue={selected.estimatedCompletion || ''}
                        className="w-full border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Customer Tracking Note (Public)
                      </label>
                      <textarea
                        name="publicNote"
                        rows={2}
                        defaultValue={selected.publicNote || ''}
                        className="w-full border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Internal Admin Notes (Private)
                      </label>
                      <textarea
                        name="internalNotes"
                        rows={2}
                        defaultValue={selected.internalNotes || ''}
                        className="w-full border border-[#D1D5DB] px-2.5 min-h-[44px] text-[12px]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={metaBusy}
                    className="px-5 min-h-[44px] border border-[#17233C] text-[#17233C] text-[12px] font-medium hover:bg-[#17233C] hover:text-white transition-colors cursor-pointer"
                  >
                    {metaBusy ? 'Saving…' : 'Save Order Changes'}
                  </button>
                </form>

                {/* Customer Communication Template Renderer (Honest Draft Mode) */}
                {renderedTemplate && (
                  <div className="pt-4 border-t border-[#ECEEF1] space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h4 className="font-display text-[13px] font-semibold text-[#17233C]">
                        Customer Notification Draft
                      </h4>
                      <select
                        value={selectedTplId}
                        onChange={(e) => setSelectedTplId(e.target.value)}
                        aria-label="Select notification template"
                        className="border border-[#D1D5DB] bg-white px-2.5 min-h-[44px] text-[12px]"
                      >
                        {templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Automated email/WhatsApp sending is inactive until API keys are configured in{' '}
                      <span className="font-mono">.env</span>. Copy or launch a draft below.
                    </p>
                    <pre className="bg-[#F6F7F8] border border-[#E5E7EB] p-3 text-[11px] text-slate-700 whitespace-pre-wrap font-sans max-h-40 overflow-y-auto">
                      Subject: {renderedTemplate.subject}
                      {'\n\n'}
                      {renderedTemplate.body}
                    </pre>
                    <div className="flex flex-wrap gap-2 text-[12px]">
                      <button
                        type="button"
                        onClick={() =>
                          void copyStr(
                            'email',
                            `Subject: ${renderedTemplate.subject}\n\n${renderedTemplate.body}`,
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] border border-[#D1D5DB] hover:border-[#17233C] cursor-pointer"
                      >
                        {copiedMsg === 'email' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedMsg === 'email' ? 'Copied Email' : 'Copy Email'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyStr('wa', renderedTemplate.whatsappBody)}
                        className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] border border-[#D1D5DB] hover:border-[#17233C] cursor-pointer"
                      >
                        {copiedMsg === 'wa' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedMsg === 'wa' ? 'Copied WhatsApp' : 'Copy WhatsApp'}</span>
                      </button>
                      <a
                        href={`mailto:${encodeURIComponent(selected.customerEmail)}?subject=${encodeURIComponent(renderedTemplate.subject)}&body=${encodeURIComponent(renderedTemplate.body)}`}
                        className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] border border-[#D1D5DB] hover:border-[#17233C] text-[#17233C]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Mail Draft</span>
                      </a>
                    </div>
                  </div>
                )}

                {/* Audit Trail */}
                <div className="pt-4 border-t border-[#ECEEF1] space-y-2">
                  <h4 className="font-display text-[13px] font-semibold text-[#17233C]">
                    Audit Trail &amp; Payment History
                  </h4>
                  <div className="space-y-1.5 text-[12px] max-h-48 overflow-y-auto">
                    {[...(selected.auditLogs ?? [])].reverse().map((log) => (
                      <div key={log.id} className="border-b border-[#F0F1F3] pb-1.5">
                        <p className="text-[#17233C]">{log.summary}</p>
                        <p className="text-[11px] text-slate-400 font-mono">
                          {new Date(log.createdAtIso).toLocaleString('en-ZA')} · {log.actor}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Authenticated Proof Viewer Modal */}
      {proofPreview && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white max-w-2xl w-full max-h-[85vh] flex flex-col border border-[#E5E7EB]">
            <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
              <p className="text-[13px] font-semibold text-[#17233C] truncate">
                {proofPreview.fileName}
              </p>
              <button
                type="button"
                aria-label="Close proof preview"
                onClick={() => {
                  URL.revokeObjectURL(proofPreview.blobUrl);
                  setProofPreview(null);
                }}
                className="inline-flex items-center justify-center w-11 h-11 text-slate-500 hover:text-[#17233C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex-1 flex items-center justify-center bg-[#F6F7F8]">
              {proofPreview.mimeType === 'application/pdf' ? (
                <iframe
                  src={proofPreview.blobUrl}
                  title={proofPreview.fileName}
                  className="w-full h-[65vh] border-0"
                />
              ) : (
                <img
                  src={proofPreview.blobUrl}
                  alt={proofPreview.fileName}
                  className="max-w-full max-h-[65vh] object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
