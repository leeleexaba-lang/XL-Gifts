import { ChangeEvent, FormEvent, useRef, useState } from 'react';
import { Check, Copy, Download, Printer, Upload } from 'lucide-react';
import {
  AppRoute,
  CustomerOrder,
  OrderStatus,
  Product,
  PublicOrderProof,
  PublicStoreConfig,
} from '../types/domain';
import { formatPersonalisationFieldLabel, formatZar } from '../utils/commerce';
import { copyText as copyTextToClipboard } from '../utils/browserCompat';

interface OrderConfirmationPageProps {
  order: CustomerOrder;
  products: Product[];
  config: PublicStoreConfig;
  onStatusUpdated: (status: OrderStatus, proof?: PublicOrderProof) => void;
  onNavigate: (route: AppRoute) => void;
}

export function OrderConfirmationPage({
  order,
  products,
  config,
  onStatusUpdated,
  onNavigate,
}: OrderConfirmationPageProps) {
  const banking = order.bankingSnapshot;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [uploadNote, setUploadNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const copyText = async (label: string, value: string) => {
    await copyTextToClipboard(value);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null;
    setUploadMsg(null);
    if (!selected) {
      setFile(null);
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      setUploadMsg({ tone: 'err', text: 'File exceeds the 5MB maximum limit.' });
      setFile(null);
      return;
    }
    const allowed = ['image/png', 'image/jpeg', 'application/pdf'];
    if (!allowed.includes(selected.type)) {
      setUploadMsg({ tone: 'err', text: 'Please select a PNG, JPG, or PDF file.' });
      setFile(null);
      return;
    }
    setFile(selected);
  };

  const handleUploadProof = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || uploading) {
      setUploadMsg({ tone: 'err', text: 'Please select a PNG, JPG, or PDF file first.' });
      return;
    }

    setUploading(true);
    setUploadMsg(null);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/uploads/proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: order.orderNumber,
          verifier: order.customerEmail,
          kind: 'deposit',
          fileName: file.name,
          dataBase64,
          note: uploadNote.trim(),
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        orderStatus?: OrderStatus;
        proof?: PublicOrderProof;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Proof upload failed.');
      }

      const nextStatus: OrderStatus = data.orderStatus || 'Awaiting Deposit Verification';
      onStatusUpdated(nextStatus, data.proof);
      setFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setUploadNote('');
      setUploadMsg({
        tone: 'ok',
        text: 'Proof of payment uploaded safely. Your order is now marked "Awaiting Deposit Verification" until the administrator manually confirms cleared funds in our bank account.',
      });
    } catch (err) {
      setUploadMsg({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload proof of payment.',
      });
    } finally {
      setUploading(false);
    }
  };

  const downloadConfirmationTxt = () => {
    const lines = [
      `${config.storeName.toUpperCase()} — ORDER CONFIRMATION`,
      `Legal Seller: ${config.legalSellerName} (${config.legalEntityType})`,
      `============================================================`,
      `Order Number / EFT Reference: ${order.orderNumber}`,
      order.trackingCodePlain ? `Private Tracking Code: ${order.trackingCodePlain}` : '',
      `Order Date: ${new Date(order.createdAtIso).toLocaleString('en-ZA')}`,
      `Current Status: ${order.status}`,
      ``,
      `CUSTOMER DETAILS`,
      `Name: ${order.customerName}`,
      `Email: ${order.customerEmail}`,
      `Phone: ${order.customerPhone}`,
      `Fulfillment: ${order.fulfillmentMethod === 'collection' ? 'Scheduled Collection' : `Courier Delivery — ${order.deliveryAddress}, ${order.deliverySuburb || ''} ${order.deliveryCity || ''} ${order.deliveryPostalCode || ''}`}`,
      ``,
      `ITEMS ORDERED`,
      ...order.items.flatMap((it) => [
        `- ${it.name} (Qty ${it.quantity}) — ${formatZar(it.lineTotal)} [Deposit ${it.depositPercentageApplied}%: ${formatZar(it.lineDeposit)}]`,
        it.selectedColour || it.selectedSize
          ? `  Variant: ${[it.selectedColour, it.selectedSize].filter(Boolean).join(' / ')}`
          : '',
        ...Object.entries(it.personalisation).map(
          ([k, v]) =>
            `  ${formatPersonalisationFieldLabel(products, it.productId, k)}: ${v}`,
        ),
      ]),
      ``,
      `TOTALS (ZAR)`,
      `Subtotal: ${formatZar(order.subtotal)}`,
      `Delivery: ${formatZar(order.deliveryFee)}`,
      `Total Order Value: ${formatZar(order.total)}`,
      `Required EFT Deposit Now: ${formatZar(order.depositRequired)}`,
      `Outstanding Balance (when ready): ${formatZar(
        // Until the required deposit is settled, the amount payable when the order
        // is ready is the total minus the deposit — not the full outstanding total.
        order.amountPaid === 0
          ? Math.max(0, order.total - order.depositRequired)
          : order.balanceRemaining,
      )}`,
      ``,
      `EFT BANKING INSTRUCTIONS`,
      `Bank: ${banking.bankName}`,
      `Account Holder: ${banking.accountHolder}`,
      `Account Type: ${banking.accountType}`,
      `Account Number: ${banking.accountNumber}`,
      `Branch Code: ${banking.branchCode}`,
      `Exact Payment Reference: ${order.orderNumber}`,
      ``,
      `IMPORTANT: Uploading proof of payment does not automatically confirm receipt of funds.`,
      `Production begins only after the store owner verifies cleared funds in the bank account.`,
      ...(order.acceptedPolicies?.length
        ? [
            ``,
            `POLICY VERSIONS ACCEPTED AT CHECKOUT`,
            ...order.acceptedPolicies.map(
              (p) => `- ${p.title}: ${p.version} (${p.acceptedAtIso})`,
            ),
          ]
        : []),
    ]
      .filter((l) => l !== '')
      .join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${order.orderNumber}-confirmation.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="max-w-[980px] mx-auto px-4 sm:px-8 py-10 sm:py-14 space-y-8">
      {/* Header Banner */}
      <div className="border-b border-[#E5E7EB] pb-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <p className="text-[12px] font-medium text-[#5E7866] tracking-[0.12em] mb-2">
            ORDER RECEIVED · {order.status.toUpperCase()}
          </p>
          <h1 className="font-display text-[28px] sm:text-[36px] font-bold text-[#17233C] leading-tight">
            Thank you, {order.customerName.split(' ')[0]}
          </h1>
          <p className="text-[15px] text-slate-600 mt-2 max-w-xl leading-relaxed">
            Your order <span className="font-mono font-semibold text-[#17233C]">{order.orderNumber}</span>{' '}
            has been saved. Complete your EFT deposit transfer below to move your order into
            verification.
          </p>
          <p className="text-[12px] text-slate-500 mt-2">
            Automated email sending is not yet configured — please download or print this
            confirmation for your records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 no-print shrink-0">
          <button
            type="button"
            onClick={downloadConfirmationTxt}
            className="inline-flex items-center gap-2 px-4 min-h-[44px] border border-[#17233C]/25 text-[13px] font-medium text-[#17233C] hover:border-[#17233C] cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download Receipt</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 min-h-[44px] border border-[#17233C]/25 text-[13px] font-medium text-[#17233C] hover:border-[#17233C] cursor-pointer"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Warning if banking placeholders haven't been updated yet */}
      {!banking.isConfigured && (
        <div className="bg-[#F7F3EA] border border-[#C6AB74] px-5 py-4 text-[13px] text-[#17233C]">
          <strong className="font-semibold">Development / Pre-Launch Banking Placeholders:</strong>{' '}
          Actual bank account details have not yet been configured by the store owner in{' '}
          <span className="font-medium">Admin → Settings</span>. Do not transfer real funds until
          official banking details are displayed.
        </div>
      )}

      {/* EFT Payment Instructions Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 bg-[#17233C] text-white p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-white/15 pb-5">
            <div>
              <p className="text-[11px] tracking-[0.14em] text-[#C6AB74] font-medium mb-1">
                EFT DEPOSIT DUE NOW
              </p>
              <p className="font-display text-[32px] font-bold tabular-nums">
                {formatZar(order.depositRequired)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText('amount', String(order.depositRequired))}
              className="no-print inline-flex items-center gap-1.5 px-3 min-h-[44px] bg-white/10 hover:bg-white/20 text-[12px] text-white cursor-pointer"
            >
              {copiedField === 'amount' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedField === 'amount' ? 'Copied' : 'Copy amount'}</span>
            </button>
          </div>

          <div className="bg-white/10 px-4 py-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-white/65">Mandatory Payment Reference</p>
              <p className="font-mono text-[20px] font-medium tracking-wider text-white">
                {order.orderNumber}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText('ref', order.orderNumber)}
              className="no-print inline-flex items-center gap-1.5 px-3.5 min-h-[44px] bg-white text-[#17233C] text-[12px] font-semibold hover:bg-[#F6F7F8] cursor-pointer shrink-0"
            >
              {copiedField === 'ref' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedField === 'ref' ? 'Reference Copied' : 'Copy Reference'}</span>
            </button>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-[13px]">
            <div>
              <dt className="text-white/55 text-[11px]">Bank Name</dt>
              <dd className="font-medium mt-0.5">{banking.bankName}</dd>
            </div>
            <div>
              <dt className="text-white/55 text-[11px]">Account Holder</dt>
              <dd className="font-medium mt-0.5">{banking.accountHolder}</dd>
            </div>
            <div>
              <dt className="text-white/55 text-[11px]">Account Type</dt>
              <dd className="font-medium mt-0.5">{banking.accountType}</dd>
            </div>
            <div>
              <dt className="text-white/55 text-[11px]">Branch Code</dt>
              <dd className="font-mono mt-0.5">{banking.branchCode}</dd>
            </div>
            <div className="sm:col-span-2 flex items-center justify-between gap-3 pt-2 border-t border-white/10">
              <div>
                <dt className="text-white/55 text-[11px]">Account Number</dt>
                <dd className="font-mono text-[15px] mt-0.5">{banking.accountNumber}</dd>
              </div>
              {banking.isConfigured && (
                <button
                  type="button"
                  onClick={() => copyText('acc', banking.accountNumber)}
                  className="no-print inline-flex items-center min-h-[44px] px-2 text-[12px] text-[#C6AB74] hover:underline cursor-pointer"
                >
                  {copiedField === 'acc' ? 'Copied' : 'Copy account'}
                </button>
              )}
            </div>
          </dl>

          <p className="text-[12px] text-white/75 leading-relaxed pt-2 border-t border-white/15">
            {banking.paymentInstructions}
          </p>
        </div>

        {/* Optional Proof of Payment Upload */}
        <div className="lg:col-span-5 border border-[#E5E7EB] bg-[#F6F7F8] p-6 space-y-5 no-print">
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[#17233C]">
              Upload Proof of Payment (Optional)
            </h2>
            <p className="text-[13px] text-slate-600 mt-1 leading-relaxed">
              Attach your bank EFT confirmation PDF or screenshot (PNG/JPG, max 5MB). Uploading
              notifies us to verify your deposit — your order remains{' '}
              <strong className="text-[#17233C]">Awaiting Deposit Verification</strong> until funds
              are confirmed in our bank account.
            </p>
          </div>

          <form onSubmit={handleUploadProof} className="space-y-4">
            <div>
              <label
                htmlFor="pop-file"
                className="block text-[12px] font-medium text-[#17233C] mb-1.5"
              >
                Proof document (PDF, PNG, or JPG)
              </label>
              <input
                ref={fileInputRef}
                id="pop-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                onChange={handleFileChange}
                className="w-full text-[13px] bg-white border border-[#D1D5DB] p-2 file:mr-3 file:py-1.5 file:px-3 file:border-0 file:bg-[#17233C] file:text-white file:text-[12px] file:font-medium file:cursor-pointer"
              />
            </div>

            <div>
              <label
                htmlFor="pop-note"
                className="block text-[12px] font-medium text-[#17233C] mb-1.5"
              >
                Optional payer note
              </label>
              <input
                id="pop-note"
                type="text"
                maxLength={240}
                value={uploadNote}
                onChange={(e) => setUploadNote(e.target.value)}
                placeholder="e.g. Paid via FNB Instant EFT"
                className="w-full bg-white border border-[#D1D5DB] px-3 min-h-[44px] text-[13px]"
              />
            </div>

            <button
              type="submit"
              disabled={!file || uploading}
              className="w-full min-h-[44px] px-4 bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>{uploading ? 'Uploading securely…' : 'Submit Proof of Payment'}</span>
            </button>

            {uploadMsg && (
              <p
                role="status"
                className={`text-[12px] leading-relaxed p-3 border ${
                  uploadMsg.tone === 'ok'
                    ? 'bg-[#EFF3F0] border-[#5E7866]/40 text-[#17233C]'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {uploadMsg.text}
              </p>
            )}
          </form>

          {order.proofs && order.proofs.length > 0 && (
            <div className="pt-4 border-t border-[#E5E7EB] space-y-1.5 text-[12px]">
              <p className="font-medium text-[#17233C]">Uploaded files ({order.proofs.length})</p>
              {order.proofs.map((p) => (
                <p key={p.id} className="text-slate-600 truncate">
                  {p.fileName} · <span className="text-slate-400">{p.kind}</span>
                </p>
              ))}
            </div>
          )}

          {order.trackingCodePlain && (
            <div className="pt-4 border-t border-[#E5E7EB] text-[12px]">
              <p className="text-slate-500">Private Tracking Code (save safely):</p>
              <div className="mt-1 flex items-center justify-between bg-white border border-[#E5E7EB] px-3 py-2">
                <span className="font-mono font-semibold text-[#17233C] tracking-wider">
                  {order.trackingCodePlain}
                </span>
                <button
                  type="button"
                  onClick={() => copyText('code', order.trackingCodePlain || '')}
                  className="inline-flex items-center min-h-[44px] px-2 text-[12px] font-medium text-[#17233C] hover:underline cursor-pointer"
                >
                  {copiedField === 'code' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Track anytime using your order number plus either your email address or this code.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Itemised Order Summary */}
      <section className="border border-[#E5E7EB] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#ECEEF1]">
          <h2 className="font-display text-[18px] font-semibold text-[#17233C]">
            Order Details
          </h2>
          <p className="text-[13px] text-slate-500">
            Status: <strong className="text-[#17233C]">{order.status}</strong>
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-[13px]">
          <div>
            <p className="text-[11px] text-slate-400 mb-1">Customer</p>
            <p className="font-medium text-[#17233C]">{order.customerName}</p>
            <p className="text-slate-600">{order.customerEmail}</p>
            <p className="text-slate-600">{order.customerPhone}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400 mb-1">
              {order.fulfillmentMethod === 'collection' ? 'Collection' : 'Delivery Address'}
            </p>
            {order.fulfillmentMethod === 'collection' ? (
              <p className="text-slate-600">{config.collectionLocation}</p>
            ) : (
              <p className="text-slate-600">
                {[
                  order.deliveryAddress,
                  order.deliverySuburb,
                  order.deliveryCity,
                  order.deliveryPostalCode,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            )}
            {order.deliveryInstructions && (
              <p className="text-[12px] text-slate-500 mt-1">
                Note: {order.deliveryInstructions}
              </p>
            )}
          </div>
        </div>

        <div className="divide-y divide-[#ECEEF1] border-t border-[#ECEEF1]">
          {order.items.map((item, idx) => (
            <div key={`${item.productId}-${idx}`} className="py-4 flex justify-between gap-4 text-[13px]">
              <div>
                <p className="font-medium text-[#17233C]">
                  {item.name} × {item.quantity}
                </p>
                <p className="text-[12px] text-slate-500">
                  {[item.selectedColour, item.selectedSize].filter(Boolean).join(' · ')}
                </p>
                {Object.entries(item.personalisation).length > 0 && (
                  <div className="mt-1 text-[12px] text-slate-600 space-y-0.5">
                    {Object.entries(item.personalisation).map(([k, v]) => (
                      <p key={k}>
                        <span className="text-slate-400">
                          {formatPersonalisationFieldLabel(products, item.productId, k)}:
                        </span>{' '}
                        <span className="text-[#17233C] font-medium">{v}</span>
                      </p>
                    ))}
                  </div>
                )}
              </div>
              <div className="text-right tabular-nums shrink-0">
                <p className="font-semibold text-[#17233C]">{formatZar(item.lineTotal)}</p>
                <p className="text-[11px] text-slate-500">
                  Deposit {item.depositPercentageApplied}%: {formatZar(item.lineDeposit)}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-[#E5E7EB] max-w-sm ml-auto space-y-1.5 text-[14px] tabular-nums">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span>{formatZar(order.subtotal)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Delivery</span>
            <span>{formatZar(order.deliveryFee)}</span>
          </div>
          <div className="flex justify-between font-bold text-[#17233C] pt-2 border-t border-[#ECEEF1]">
            <span>Total</span>
            <span>{formatZar(order.total)}</span>
          </div>
          <div className="flex justify-between text-[#5E7866] font-semibold">
            <span>Deposit Required Now</span>
            <span>{formatZar(order.depositRequired)}</span>
          </div>
          {order.amountPaid > 0 && (
            <div className="flex justify-between text-slate-700 text-[13px]">
              <span>Verified Paid</span>
              <span>{formatZar(order.amountPaid)}</span>
            </div>
          )}
          <div className="flex justify-between text-slate-600 text-[13px]">
            <span>Balance Remaining (after deposit)</span>
            <span>
              {formatZar(Math.max(0, order.total - Math.max(order.amountPaid, order.depositRequired)))}
            </span>
          </div>
        </div>

        {order.acceptedPolicies && order.acceptedPolicies.length > 0 && (
          <div className="pt-4 border-t border-[#ECEEF1] text-[12px] text-slate-600 space-y-1">
            <p className="font-medium text-[#17233C]">Policies accepted when this order was placed</p>
            {order.acceptedPolicies.map((policy) => (
              <p key={policy.pageId}>
                {policy.title}: <span className="font-mono">{policy.version}</span> ·{' '}
                {new Date(policy.acceptedAtIso).toLocaleString('en-ZA')}
              </p>
            ))}
            <p className="text-[11px] text-slate-500">
              Later policy edits do not change the versions recorded against this historical order.
            </p>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <button
          type="button"
          onClick={() => onNavigate({ page: 'track', orderNumber: order.orderNumber })}
          className="px-6 min-h-[48px] bg-[#17233C] text-white text-[14px] font-medium hover:bg-[#10192C] cursor-pointer"
        >
          Go to Order Tracking
        </button>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'shop' })}
          className="inline-flex items-center min-h-[44px] text-[14px] font-medium text-[#17233C] hover:underline cursor-pointer"
        >
          Continue browsing store
        </button>
      </div>
    </main>
  );
}
