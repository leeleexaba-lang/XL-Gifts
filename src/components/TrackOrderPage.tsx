import { ChangeEvent, FormEvent, useState } from 'react';
import { Check, Copy, Search, Upload } from 'lucide-react';
import {
  BankingConfig,
  OrderLookupRecord,
  OrderProof,
  OrderStatus,
  PublicStoreConfig,
} from '../types/domain';
import {
  buildCustomerTrackingStage,
  formatZar,
  isOrderNumberFormat,
} from '../utils/commerce';
import { lookupOrderInFirestore, syncProofToFirestore } from '../services/storeRepository';

interface TrackOrderPageProps {
  initialOrderNumber?: string;
  config: PublicStoreConfig;
  defaultBanking: BankingConfig;
}

const MILESTONES = [
  'Order Placed',
  'Deposit Verified',
  'In Production',
  'In Transit',
  'Ready / Balance',
  'Dispatched',
  'Completed',
];

export function TrackOrderPage({
  initialOrderNumber,
  config,
  defaultBanking,
}: TrackOrderPageProps) {
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber ?? '');
  const [verifier, setVerifier] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [result, setResult] = useState<{
    lookup: OrderLookupRecord;
    lookupHash: string;
    proofs: Array<{ id: string; fileName: string; kind: string; uploadedAtIso: string }>;
    banking: BankingConfig;
  } | null>(null);

  const [copied, setCopied] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofNote, setProofNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setUploadNotice(null);

    const cleanOrder = orderNumber.trim().toUpperCase();
    const cleanVerifier = verifier.trim();
    if (!isOrderNumberFormat(cleanOrder)) {
      setError('Please enter your full order number in format XL-000001.');
      return;
    }
    if (cleanVerifier.length < 4) {
      setError('Please enter the email address used at checkout or your private tracking code.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: cleanOrder, verifier: cleanVerifier }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          lookup: OrderLookupRecord;
          lookupHash: string;
          proofs: Array<{ id: string; fileName: string; kind: string; uploadedAtIso: string }>;
          banking: BankingConfig;
        };
        setResult(data);
        return;
      }

      // Secondary lookup directly in Cloud Firestore non-enumerable `orderLookups/{sha256}`
      const cloud = await lookupOrderInFirestore(cleanOrder, cleanVerifier);
      if (cloud) {
        setResult({
          lookup: cloud.lookup,
          lookupHash: cloud.lookupHash,
          proofs: [],
          banking: defaultBanking,
        });
        return;
      }

      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      setResult(null);
      setError(
        errBody.error ||
          'No matching order found. Please verify both your order number and email address or tracking code.',
      );
    } catch {
      setError('Unable to check order status right now. Please try again shortly.');
    } finally {
      setLoading(false);
    }
  };

  const handleProofSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setUploadNotice(null);
    if (!f) {
      setProofFile(null);
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setUploadNotice({ tone: 'err', text: 'File must be 5MB or smaller.' });
      setProofFile(null);
      return;
    }
    if (!['image/png', 'image/jpeg', 'application/pdf'].includes(f.type)) {
      setUploadNotice({ tone: 'err', text: 'Only PNG, JPG, or PDF files are accepted.' });
      setProofFile(null);
      return;
    }
    setProofFile(f);
  };

  const handleProofUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!result || !proofFile || uploading) return;

    const kind: 'deposit' | 'balance' =
      result.lookup.amountPaid >= result.lookup.depositRequired ||
      result.lookup.status === 'Balance Due' ||
      result.lookup.status === 'Balance Verification'
        ? 'balance'
        : 'deposit';

    setUploading(true);
    setUploadNotice(null);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(proofFile);
      });

      const res = await fetch('/api/uploads/proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: result.lookup.orderNumber,
          lookupHash: result.lookupHash,
          kind,
          fileName: proofFile.name,
          dataBase64,
          note: proofNote.trim(),
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        orderStatus?: OrderStatus;
        proof?: OrderProof;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not upload proof.');
      }

      const nextStatus: OrderStatus =
        data.orderStatus ||
        (kind === 'balance' ? 'Balance Verification' : 'Awaiting Deposit Verification');
      if (data.proof) {
        await syncProofToFirestore(data.proof, nextStatus);
      }

      setResult((prev) =>
        prev
          ? {
              ...prev,
              lookup: {
                ...prev.lookup,
                status: nextStatus,
                proofCount: prev.lookup.proofCount + 1,
              },
              proofs: data.proof
                ? [
                    ...prev.proofs,
                    {
                      id: data.proof.id,
                      fileName: data.proof.fileName,
                      kind: data.proof.kind,
                      uploadedAtIso: data.proof.uploadedAtIso,
                    },
                  ]
                : prev.proofs,
            }
          : prev,
      );
      setProofFile(null);
      setProofNote('');
      setUploadNotice({
        tone: 'ok',
        text: `Uploaded successfully. Status is now "${nextStatus}". Payments are confirmed manually after verifying funds in our bank account.`,
      });
    } catch (err) {
      setUploadNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload proof.',
      });
    } finally {
      setUploading(false);
    }
  };

  const stage = result ? buildCustomerTrackingStage(result.lookup.status) : null;
  const needsPaymentAction =
    result &&
    result.lookup.balanceRemaining > 0 &&
    !['Cancelled', 'Refund Pending', 'Refunded', 'Completed', 'Paid in Full'].includes(
      result.lookup.status,
    );
  const amountDueNow =
    result && result.lookup.amountPaid < result.lookup.depositRequired
      ? result.lookup.depositRequired - result.lookup.amountPaid
      : result?.lookup.balanceRemaining ?? 0;

  return (
    <main className="max-w-[960px] mx-auto px-4 sm:px-8 py-12 sm:py-16 space-y-10">
      <div className="max-w-2xl">
        <p className="text-[12px] font-medium text-[#5E7866] tracking-[0.12em] mb-2">
          SECURE ORDER LOOKUP
        </p>
        <h1 className="font-display text-[30px] sm:text-[38px] font-bold tracking-[-0.02em] text-[#17233C] mb-3">
          Track your order
        </h1>
        <p className="text-[15px] text-slate-600 leading-relaxed">
          To protect your privacy under POPIA, order tracking requires both your unique order number
          and the matching email address used at checkout (or your private tracking code).
        </p>
      </div>

      {/* Lookup Form */}
      <form
        onSubmit={handleLookup}
        className="bg-[#F6F7F8] border border-[#E5E7EB] p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        noValidate
      >
        <div className="md:col-span-4">
          <label htmlFor="trk-order" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
            Order number
          </label>
          <input
            id="trk-order"
            type="text"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
            placeholder="XL-000001"
            className="w-full bg-white border border-[#D1D5DB] px-3.5 py-2.5 text-[14px] font-mono text-[#17233C] min-h-[44px]"
          />
        </div>
        <div className="md:col-span-5">
          <label htmlFor="trk-verifier" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
            Checkout email or tracking code
          </label>
          <input
            id="trk-verifier"
            type="text"
            value={verifier}
            onChange={(e) => setVerifier(e.target.value)}
            placeholder="you@example.co.za or XXXX-XXXX"
            className="w-full bg-white border border-[#D1D5DB] px-3.5 py-2.5 text-[14px] text-[#17233C] min-h-[44px]"
          />
        </div>
        <div className="md:col-span-3">
          <button
            type="submit"
            disabled={loading}
            className="w-full px-5 py-2.5 bg-[#17233C] text-white text-[14px] font-medium hover:bg-[#10192C] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>{loading ? 'Checking…' : 'Check Status'}</span>
          </button>
        </div>

        {error && (
          <p role="alert" className="md:col-span-12 text-[13px] text-red-700 pt-1">
            {error}
          </p>
        )}
      </form>

      {/* Tracking Result */}
      {result && stage && (
        <div className="space-y-8">
          <section className="border border-[#E5E7EB] p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#ECEEF1]">
              <div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-500 mb-1">
                  <span className="font-mono font-medium text-[#17233C]">
                    {result.lookup.orderNumber}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Placed {new Date(result.lookup.orderDateIso).toLocaleDateString('en-ZA', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </span>
                  {result.lookup.maskedEmail && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{result.lookup.maskedEmail}</span>
                    </>
                  )}
                </div>
                <h2 className="font-display text-[24px] font-bold text-[#17233C]">
                  {result.lookup.status}
                </h2>
                <p className="text-[14px] text-slate-600 mt-1">{stage.summary}</p>
              </div>

              <div className="text-left sm:text-right text-[13px] tabular-nums shrink-0">
                <p className="text-slate-500 text-[12px]">Verified Paid</p>
                <p className="font-semibold text-[#5E7866] text-[16px]">
                  {formatZar(result.lookup.amountPaid)}
                </p>
                <p className="text-slate-600 text-[12px] mt-0.5">
                  Balance remaining: <strong className="text-[#17233C]">{formatZar(result.lookup.balanceRemaining)}</strong>
                </p>
              </div>
            </div>

            {/* Clean Milestone Progress Bar */}
            {stage.stepIndex >= 0 && (
              <div className="overflow-x-auto pb-2">
                <ol className="grid grid-cols-7 gap-2 min-w-[600px]">
                  {MILESTONES.map((label, idx) => {
                    const done = idx < stage.stepIndex;
                    const active = idx === stage.stepIndex;
                    return (
                      <li key={label} className="space-y-2">
                        <div
                          className={`h-1.5 w-full ${
                            done
                              ? 'bg-[#5E7866]'
                              : active
                                ? 'bg-[#17233C]'
                                : 'bg-[#E5E7EB]'
                          }`}
                        />
                        <p
                          className={`text-[11px] leading-tight ${
                            active
                              ? 'font-semibold text-[#17233C]'
                              : done
                                ? 'text-[#5E7866]'
                                : 'text-slate-400'
                          }`}
                        >
                          {label}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-[13px]">
              <div className="bg-[#F6F7F8] p-4">
                <p className="text-[11px] text-slate-500">Deposit Status</p>
                <p className="font-medium text-[#17233C] mt-0.5 tabular-nums">
                  {result.lookup.amountPaid >= result.lookup.depositRequired
                    ? `Confirmed (${formatZar(result.lookup.depositRequired)})`
                    : `${formatZar(result.lookup.depositRequired)} required`}
                </p>
              </div>
              <div className="bg-[#F6F7F8] p-4">
                <p className="text-[11px] text-slate-500">Fulfillment</p>
                <p className="font-medium text-[#17233C] mt-0.5">
                  {result.lookup.fulfillmentMethod === 'collection'
                    ? 'Scheduled Collection'
                    : `Courier Delivery${result.lookup.deliveryCity ? ` · ${result.lookup.deliveryCity}` : ''}`}
                </p>
              </div>
              <div className="bg-[#F6F7F8] p-4">
                <p className="text-[11px] text-slate-500">Estimated Completion</p>
                <p className="font-medium text-[#17233C] mt-0.5">
                  {result.lookup.estimatedCompletion || 'Confirmed after deposit verification'}
                </p>
              </div>
            </div>

            {result.lookup.publicNote && (
              <div className="bg-[#F7F3EA] border border-[#C6AB74]/60 px-4 py-3 text-[13px] text-[#17233C]">
                <strong className="font-semibold">Store update:</strong> {result.lookup.publicNote}
              </div>
            )}

            {result.lookup.fulfillmentMethod === 'collection' && (
              <div className="text-[12px] text-slate-600 pt-1">
                <span className="font-medium text-[#17233C]">Collection location:</span>{' '}
                {config.collectionLocation}. {config.collectionInstructions}
              </div>
            )}
          </section>

          {/* Deposit or Outstanding Balance Payment & Proof Upload */}
          {needsPaymentAction && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-[#17233C] text-white p-6 space-y-4">
                <p className="text-[11px] tracking-[0.14em] text-[#C6AB74] font-medium">
                  {result.lookup.amountPaid >= result.lookup.depositRequired
                    ? 'OUTSTANDING BALANCE PAYMENT (EFT)'
                    : 'DEPOSIT PAYMENT INSTRUCTIONS (EFT)'}
                </p>
                <p className="font-display text-[28px] font-bold tabular-nums">
                  {formatZar(amountDueNow)}
                </p>
                <div className="bg-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-[10px] text-white/60">Payment Reference</span>
                    <span className="font-mono text-[16px] font-medium">
                      {result.lookup.orderNumber}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(result.lookup.orderNumber).catch(() => {});
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-[#17233C] text-[12px] font-medium cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <dl className="grid grid-cols-2 gap-3 text-[12px]">
                  <div>
                    <dt className="text-white/55">Bank</dt>
                    <dd>{result.banking.bankName}</dd>
                  </div>
                  <div>
                    <dt className="text-white/55">Account Holder</dt>
                    <dd>{result.banking.accountHolder}</dd>
                  </div>
                  <div>
                    <dt className="text-white/55">Account Number</dt>
                    <dd className="font-mono">{result.banking.accountNumber}</dd>
                  </div>
                  <div>
                    <dt className="text-white/55">Branch Code</dt>
                    <dd className="font-mono">{result.banking.branchCode}</dd>
                  </div>
                </dl>
              </div>

              <form
                onSubmit={handleProofUpload}
                className="lg:col-span-6 border border-[#E5E7EB] bg-[#F6F7F8] p-6 space-y-4"
              >
                <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
                  Upload{' '}
                  {result.lookup.amountPaid >= result.lookup.depositRequired
                    ? 'Balance'
                    : 'Deposit'}{' '}
                  Proof of Payment
                </h3>
                <p className="text-[12px] text-slate-600 leading-relaxed">
                  PDF, PNG, or JPG up to 5MB. Uploaded files are manually reviewed against bank
                  statements before status updates to Confirmed or Paid in Full.
                </p>
                <input
                  type="file"
                  aria-label="Proof of payment file"
                  accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                  onChange={handleProofSelect}
                  className="w-full text-[13px] bg-white border border-[#D1D5DB] p-2 file:mr-3 file:py-1 file:px-3 file:border-0 file:bg-[#17233C] file:text-white file:text-[12px]"
                />
                <input
                  type="text"
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder="Optional reference note…"
                  className="w-full bg-white border border-[#D1D5DB] px-3 py-2 text-[13px]"
                />
                <button
                  type="submit"
                  disabled={!proofFile || uploading}
                  className="w-full py-2.5 bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>{uploading ? 'Uploading…' : 'Upload Proof'}</span>
                </button>
                {uploadNotice && (
                  <p
                    role="status"
                    className={`text-[12px] ${
                      uploadNotice.tone === 'ok' ? 'text-[#5E7866]' : 'text-red-700'
                    }`}
                  >
                    {uploadNotice.text}
                  </p>
                )}
                {result.proofs.length > 0 && (
                  <div className="pt-2 border-t border-[#E5E7EB] text-[12px] text-slate-600 space-y-1">
                    <p className="font-medium text-[#17233C]">Received proofs:</p>
                    {result.proofs.map((p) => (
                      <p key={p.id} className="truncate">
                        {p.fileName} ({p.kind})
                      </p>
                    ))}
                  </div>
                )}
              </form>
            </section>
          )}

          {/* Items & Personalisation */}
          <section className="border border-[#E5E7EB] p-6 sm:p-8 space-y-4">
            <h3 className="font-display text-[17px] font-semibold text-[#17233C]">
              Items &amp; Personalisation
            </h3>
            <div className="divide-y divide-[#ECEEF1]">
              {result.lookup.items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`} className="py-3.5 flex justify-between gap-4 text-[13px]">
                  <div>
                    <p className="font-medium text-[#17233C]">
                      {item.name} × {item.quantity}
                    </p>
                    <p className="text-[12px] text-slate-500">
                      {[item.selectedColour, item.selectedSize].filter(Boolean).join(' · ')}
                    </p>
                    {Object.entries(item.personalisation).map(([k, v]) => (
                      <p key={k} className="text-[12px] text-slate-600">
                        <span className="text-slate-400">{k.replace(/_/g, ' ')}:</span>{' '}
                        <span className="text-[#17233C] font-medium">{v}</span>
                      </p>
                    ))}
                  </div>
                  <p className="font-semibold text-[#17233C] tabular-nums shrink-0">
                    {formatZar(item.lineTotal)}
                  </p>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-[#E5E7EB] flex justify-end">
              <div className="w-64 space-y-1 text-[13px] tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatZar(result.lookup.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Delivery</span>
                  <span>{formatZar(result.lookup.deliveryFee)}</span>
                </div>
                <div className="flex justify-between font-semibold text-[#17233C] pt-1 border-t border-[#ECEEF1]">
                  <span>Total</span>
                  <span>{formatZar(result.lookup.total)}</span>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
