import { ChangeEvent, FormEvent, useState } from 'react';
import { CloudUpload, Download, Upload } from 'lucide-react';
import {
  BankingConfig,
  EmailTemplate,
  IntegrationsConfig,
  LegalPage,
  Product,
  PublicStoreConfig,
} from '../../types/domain';
import { PAYMENT_GATEWAY_REGISTRY } from '../../services/paymentAdapters';
import { getLowStockProducts, parseInventoryCsv } from '../../services/inventoryAdapters';
import { isSafeUrl } from '../../utils/commerce';
import { optimiseImageFile } from '../../utils/imageProcessing';

export interface SaveSettingsResult {
  publicConfig?: PublicStoreConfig;
  bankingConfig?: BankingConfig;
  integrationsConfig?: IntegrationsConfig;
  bankingChanged?: boolean;
  bankingVerificationReset?: boolean;
  outstandingBalanceOrderCount?: number;
  bankingChangeWarning?: string;
}

interface AdminSettingsTabProps {
  mode: 'settings' | 'legal' | 'templates' | 'integrations';
  publicConfig: PublicStoreConfig;
  bankingConfig: BankingConfig;
  integrationsConfig: IntegrationsConfig;
  legalPages: LegalPage[];
  emailTemplates: EmailTemplate[];
  products: Product[];
  adminToken: string;
  envStatus?: {
    emailConfigured: boolean;
    whatsappConfigured: boolean;
    gateways: Record<string, { configured: boolean; active: boolean }>;
    inventoryWebhookConfigured: boolean;
  };
  onSaveSettings: (
    pub: PublicStoreConfig,
    bank: BankingConfig,
    integ: IntegrationsConfig,
  ) => Promise<SaveSettingsResult>;
  onSaveLegal: (page: LegalPage) => Promise<void>;
  onSaveTemplate: (tpl: EmailTemplate) => Promise<void>;
  onBulkInventoryUpdate: (
    updates: Array<{ sku: string; stockQuantity: number; lowStockThreshold?: number; price?: number }>,
  ) => Promise<number>;
}

export function AdminSettingsTab({
  mode,
  publicConfig,
  bankingConfig,
  integrationsConfig,
  legalPages,
  emailTemplates,
  products,
  adminToken,
  envStatus,
  onSaveSettings,
  onSaveLegal,
  onSaveTemplate,
  onBulkInventoryUpdate,
}: AdminSettingsTabProps) {
  const [pub, setPub] = useState(publicConfig);
  const [bank, setBank] = useState(bankingConfig);
  const [integ, setInteg] = useState(integrationsConfig);
  const [activeLegalId, setActiveLegalId] = useState(legalPages[0]?.id ?? 'terms');
  const [activeTplId, setActiveTplId] = useState(emailTemplates[0]?.id ?? 'order_received');
  const [statusMsg, setStatusMsg] = useState('');
  const [statusTone, setStatusTone] = useState<'ok' | 'warn'>('ok');
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState<'logoUrl' | 'logoLightUrl' | 'faviconUrl' | null>(
    null,
  );
  const [logoMessage, setLogoMessage] = useState('');

  const uploadLogoVariant = async (
    key: 'logoUrl' | 'logoLightUrl' | 'faviconUrl',
    file: File | undefined,
    maxDimension: number,
  ) => {
    if (!file) return;
    setLogoMessage('');
    setLogoBusy(key);
    try {
      const prepared = await optimiseImageFile(file, { maxDimension, quality: 0.9 });
      const res = await fetch('/api/uploads/product-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ dataBase64: prepared.dataUrl }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || 'Image upload failed.');
      setPub((prev) => ({ ...prev, [key]: data.url }));
      setLogoMessage(
        'Image uploaded. Click “Save Store & Banking Settings” at the bottom of the form to apply it to the storefront.',
      );
    } catch (err) {
      setLogoMessage(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setLogoBusy(null);
    }
  };

  const updateBankField = (field: keyof BankingConfig, value: string | boolean) => {
    setBank((prev) => {
      const next = { ...prev, [field]: value };
      const identityFields: Array<keyof BankingConfig> = [
        'bankName',
        'accountHolder',
        'accountType',
        'accountNumber',
        'branchCode',
      ];
      if (
        typeof value === 'string' &&
        identityFields.includes(field) &&
        value !== bankingConfig[field]
      ) {
        next.isConfigured = false;
      }
      return next;
    });
  };

  const handleSaveAll = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg('');
    try {
      const saved = await onSaveSettings(pub, bank, integ);
      if (saved.publicConfig) setPub(saved.publicConfig);
      if (saved.bankingConfig) setBank(saved.bankingConfig);
      if (saved.integrationsConfig) setInteg(saved.integrationsConfig);
      if (saved.bankingChangeWarning) {
        setStatusTone('warn');
        setStatusMsg(saved.bankingChangeWarning);
      } else if (saved.bankingVerificationReset) {
        setStatusTone('warn');
        setStatusMsg(
          'Banking identity details changed, so verification was reset. New orders are paused until you review the new details and verify them in a separate save.',
        );
      } else {
        setStatusTone('ok');
        setStatusMsg('Store settings and banking instructions saved.');
      }
    } catch (err) {
      setStatusTone('warn');
      setStatusMsg(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsv = async () => {
    const res = await fetch('/api/admin/inventory/export.csv', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'xl-media-inventory.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseInventoryCsv(text);
    if (parsed.errors.length > 0 && parsed.updates.length === 0) {
      setStatusMsg(parsed.errors.join(' '));
      return;
    }
    const count = await onBulkInventoryUpdate(parsed.updates).catch((err: unknown) => {
      setStatusMsg(err instanceof Error ? err.message : 'Could not synchronise inventory.');
      return null;
    });
    if (count === null) return;
    setStatusMsg(`Synchronised ${count} SKU(s) from CSV.${parsed.errors.length ? ` Skipped: ${parsed.errors.length}.` : ''}`);
  };

  if (mode === 'settings') {
    return (
      <form onSubmit={handleSaveAll} className="space-y-6 max-w-4xl">
        {statusMsg && (
          <p
            role="status"
            className={`text-[13px] border px-4 py-2.5 text-[#17233C] leading-relaxed ${
              statusTone === 'warn'
                ? 'bg-[#F7F3EA] border-[#C6AB74]'
                : 'bg-[#EFF3F0] border-[#5E7866]/40'
            }`}
          >
            {statusMsg}
          </p>
        )}

        {/* Store Identity & Contact */}
        <section className="bg-white border border-[#E5E7EB] p-6 space-y-4 text-[13px]">
          <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
            Brand &amp; Contact Details
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium mb-1">Store Name</label>
              <input
                value={pub.storeName}
                onChange={(e) => setPub({ ...pub, storeName: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Header Wordmark</label>
              <input
                value={pub.logoText}
                onChange={(e) => setPub({ ...pub, logoText: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Contact Email</label>
              <input
                value={pub.contactEmail}
                onChange={(e) => setPub({ ...pub, contactEmail: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">WhatsApp / Phone Number</label>
              <input
                value={pub.whatsappNumber}
                onChange={(e) => setPub({ ...pub, whatsappNumber: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Business Telephone</label>
              <input
                value={pub.businessPhone}
                onChange={(e) => setPub({ ...pub, businessPhone: e.target.value })}
                placeholder="e.g. 011 555 1234 or 082 555 1234"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Business Website URL</label>
              <input
                value={pub.websiteUrl}
                onChange={(e) => setPub({ ...pub, websiteUrl: e.target.value })}
                placeholder="https://..."
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Support Hours</label>
              <input
                value={pub.supportHours}
                onChange={(e) => setPub({ ...pub, supportHours: e.target.value })}
                placeholder="e.g. Monday–Friday, 09:00–17:00 SAST"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Support Response Time</label>
              <input
                value={pub.supportResponseTime}
                onChange={(e) => setPub({ ...pub, supportResponseTime: e.target.value })}
                placeholder="e.g. Within 1 business day"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Instagram URL (optional)</label>
              <input
                value={pub.socialInstagram}
                onChange={(e) => setPub({ ...pub, socialInstagram: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Facebook URL (optional)</label>
              <input
                value={pub.socialFacebook}
                onChange={(e) => setPub({ ...pub, socialFacebook: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">TikTok URL (optional)</label>
              <input
                value={pub.socialTikTok}
                onChange={(e) => setPub({ ...pub, socialTikTok: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">Top Announcement Strip</label>
              <input
                value={pub.announcementBanner}
                onChange={(e) => setPub({ ...pub, announcementBanner: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
          </div>

          {/* Official XL Media Logo & Browser Icon */}
          <div className="pt-4 border-t border-[#ECEEF1] space-y-3">
            <div>
              <h4 className="font-display text-[14px] font-semibold text-[#17233C]">
                Official XL Media Logo &amp; Browser Icon
              </h4>
              <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">
                Upload the real XL Media brand artwork here — no placeholder or invented logo is
                used. If no logo is uploaded, the typographic “{pub.logoText || 'XL MEDIA'}”
                wordmark stays in place. Accepted formats: PNG, JPG/JPEG, or WebP (up to 5 MB;
                transparent PNG/WebP recommended). Images are resized automatically for web use.
              </p>
            </div>
            {logoMessage && (
              <p
                role="status"
                className="text-[12px] bg-[#EFF3F0] border border-[#5E7866]/40 px-3 py-2 text-[#17233C]"
              >
                {logoMessage}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {(
                [
                  {
                    key: 'logoUrl' as const,
                    title: 'Header & Mobile Logo',
                    help: 'Dark or full-colour logo on a transparent/light background. Shown in the top bar.',
                    maxDim: 1200,
                    dark: false,
                    preview: pub.logoUrl,
                  },
                  {
                    key: 'logoLightUrl' as const,
                    title: 'Footer Logo (Light on Navy)',
                    help: 'White or light version for the dark navy footer. Falls back to wordmark if omitted.',
                    maxDim: 1200,
                    dark: true,
                    preview: pub.logoLightUrl,
                  },
                  {
                    key: 'faviconUrl' as const,
                    title: 'Browser Icon / Favicon',
                    help: 'Square icon (ideally 512×512) shown in browser tabs and bookmarks.',
                    maxDim: 512,
                    dark: false,
                    preview: pub.faviconUrl,
                  },
                ] as const
              ).map((variant) => (
                <div key={variant.key} className="border border-[#E5E7EB] p-3 space-y-2.5">
                  <p className="text-[12px] font-semibold text-[#17233C]">{variant.title}</p>
                  <div
                    className={`h-20 flex items-center justify-center p-3 border border-[#ECEEF1] overflow-hidden ${
                      variant.dark ? 'bg-[#17233C]' : 'bg-[#F6F7F8]'
                    }`}
                  >
                    {isSafeUrl(variant.preview) ? (
                      <img
                        src={variant.preview}
                        alt={`${variant.title} preview`}
                        loading="lazy"
                        decoding="async"
                        className={
                          variant.key === 'faviconUrl'
                            ? 'max-h-12 max-w-12 object-contain'
                            : 'max-h-14 max-w-full object-contain'
                        }
                      />
                    ) : variant.key === 'faviconUrl' ? (
                      <span className="text-[11px] text-slate-500">No icon uploaded</span>
                    ) : (
                      <span
                        className={`font-display text-[13px] font-bold tracking-[0.14em] ${
                          variant.dark ? 'text-white' : 'text-[#17233C]'
                        }`}
                      >
                        {pub.logoText || 'XL MEDIA'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">{variant.help}</p>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] border border-[#17233C] text-[#17233C] text-[12px] font-medium hover:bg-[#17233C] hover:text-white transition-colors cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {logoBusy === variant.key
                          ? 'Uploading…'
                          : isSafeUrl(variant.preview)
                            ? 'Replace'
                            : 'Upload'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={logoBusy !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          void uploadLogoVariant(variant.key, file, variant.maxDim);
                        }}
                        className="hidden"
                      />
                    </label>
                    {variant.preview && (
                      <button
                        type="button"
                        disabled={logoBusy !== null}
                        onClick={() => {
                          setPub((prev) => ({ ...prev, [variant.key]: '' }));
                          setLogoMessage(
                            'Image removed from this form. Save settings to apply the change.',
                          );
                        }}
                        className="px-3 py-2 min-h-[44px] border border-[#D1D5DB] text-[12px] text-slate-600 hover:border-red-400 hover:text-red-700 transition-colors cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Sole Proprietorship / Future CIPC Transition */}
        <section className="bg-white border border-[#E5E7EB] p-6 space-y-4 text-[13px]">
          <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
            Seller Identity, Legal &amp; Tax Disclosure (Individual / Sole Prop / Registered Entity)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium mb-1">Seller Type</label>
              <select
                value={pub.sellerType}
                onChange={(e) =>
                  setPub({ ...pub, sellerType: e.target.value as PublicStoreConfig['sellerType'] })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2"
              >
                <option value="individual">Individual / natural person</option>
                <option value="sole_proprietor">Sole proprietor / trading name</option>
                <option value="registered_entity">Registered entity (e.g. company / CC)</option>
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                Individuals are not required to have CIPC registration. Registered entities must
                supply their registration number.
              </p>
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Trading / Business Name {pub.sellerType !== 'individual' ? '(required)' : '(optional)'}
              </label>
              <input
                value={pub.tradingName}
                onChange={(e) => setPub({ ...pub, tradingName: e.target.value })}
                placeholder="e.g. XL Media"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Legal Entity Type</label>
              <input
                value={pub.legalEntityType}
                onChange={(e) => setPub({ ...pub, legalEntityType: e.target.value })}
                placeholder="e.g. Sole Proprietorship or (Pty) Ltd"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Legal Seller / Proprietor Full Name
              </label>
              <input
                value={pub.legalSellerName}
                onChange={(e) => setPub({ ...pub, legalSellerName: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">Physical Business Address</label>
              <textarea
                rows={2}
                value={pub.physicalAddress}
                onChange={(e) => setPub({ ...pub, physicalAddress: e.target.value })}
                placeholder="Street address, suburb, city, postal code, South Africa"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">
                Address for Legal Service / Notices
              </label>
              <textarea
                rows={2}
                value={pub.legalServiceAddress}
                onChange={(e) => setPub({ ...pub, legalServiceAddress: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                {pub.sellerType === 'registered_entity'
                  ? 'CIPC / Entity Registration Number (required)'
                  : 'CIPC Registration Number (leave blank/not applicable until registered)'}
              </label>
              <input
                value={pub.registrationNumber}
                onChange={(e) => setPub({ ...pub, registrationNumber: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Operating Area</label>
              <input
                value={pub.operatingArea}
                onChange={(e) => setPub({ ...pub, operatingArea: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">Public Disclosure Statement</label>
              <textarea
                rows={2}
                value={pub.legalDisclosure}
                onChange={(e) => setPub({ ...pub, legalDisclosure: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 pt-2">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={pub.vatRegistered}
                onChange={(e) => setPub({ ...pub, vatRegistered: e.target.checked })}
              />
              <span>VAT Registered</span>
            </label>
            {pub.vatRegistered && (
              <>
                <input
                  type="number"
                  value={pub.vatRate}
                  onChange={(e) => setPub({ ...pub, vatRate: Number(e.target.value) || 0 })}
                  className="w-24 border border-[#D1D5DB] px-2.5 py-1.5"
                  placeholder="15%"
                />
                <input
                  value={pub.vatNumber}
                  onChange={(e) => setPub({ ...pub, vatNumber: e.target.value })}
                  className="border border-[#D1D5DB] px-2.5 py-1.5"
                  placeholder="VAT number"
                />
              </>
            )}
          </div>
        </section>

        {/* Deposits, Delivery & Collection */}
        <section className="bg-white border border-[#E5E7EB] p-6 space-y-4 text-[13px]">
          <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
            Deposits, Delivery &amp; Collection (ZAR)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[12px] font-medium mb-1">Default Deposit (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={pub.defaultDepositPercentage}
                onChange={(e) =>
                  setPub({
                    ...pub,
                    defaultDepositPercentage: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Standard Delivery Fee (ZAR)</label>
              <input
                type="number"
                min={0}
                value={pub.standardDeliveryFee}
                onChange={(e) =>
                  setPub({ ...pub, standardDeliveryFee: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Free Delivery Threshold (ZAR)
              </label>
              <input
                type="number"
                min={0}
                value={pub.freeDeliveryThreshold}
                onChange={(e) =>
                  setPub({
                    ...pub,
                    freeDeliveryThreshold: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2 tabular-nums"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={pub.collectionEnabled}
              onChange={(e) => setPub({ ...pub, collectionEnabled: e.target.checked })}
            />
            <span>Allow customers to select Scheduled Collection at checkout</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium mb-1">Collection Location</label>
              <input
                value={pub.collectionLocation}
                onChange={(e) => setPub({ ...pub, collectionLocation: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Collection Instructions</label>
              <input
                value={pub.collectionInstructions}
                onChange={(e) => setPub({ ...pub, collectionInstructions: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">
                Collection Address (required when collection is enabled)
              </label>
              <textarea
                rows={2}
                value={pub.collectionAddress}
                onChange={(e) => setPub({ ...pub, collectionAddress: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">
                Courier / Returns Address (optional if different)
              </label>
              <textarea
                rows={2}
                value={pub.courierReturnsAddress}
                onChange={(e) => setPub({ ...pub, courierReturnsAddress: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#ECEEF1] space-y-4">
            <h4 className="font-display text-[14px] font-semibold text-[#17233C]">
              Fulfilment, Delivery, Returns &amp; Support Disclosures
            </h4>
            <div>
              <label className="block text-[12px] font-medium mb-1">Delivery Timeframe Summary</label>
              <textarea
                rows={3}
                value={pub.deliveryTimeframe}
                onChange={(e) => setPub({ ...pub, deliveryTimeframe: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Delivery Charges &amp; Calculation (required for checkout)
              </label>
              <textarea
                rows={3}
                value={pub.deliveryChargesInfo}
                onChange={(e) => setPub({ ...pub, deliveryChargesInfo: e.target.value })}
                placeholder="Explain the standard delivery fee, free-delivery threshold, collection fee and any area-based calculation."
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Order Processing &amp; Dispatch Information (required for checkout)
              </label>
              <textarea
                rows={3}
                value={pub.orderProcessingInfo}
                onChange={(e) => setPub({ ...pub, orderProcessingInfo: e.target.value })}
                placeholder="Explain processing days, cut-off times, dispatch process and lead times."
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Delivery Policy Summary</label>
              <textarea
                rows={3}
                value={pub.deliveryPolicySummary}
                onChange={(e) => setPub({ ...pub, deliveryPolicySummary: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Returns / Cooling-off Summary</label>
              <textarea
                rows={3}
                value={pub.returnsPolicySummary}
                onChange={(e) => setPub({ ...pub, returnsPolicySummary: e.target.value })}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
          </div>
        </section>

        {/* POPIA / PAIA Information Officer */}
        <section className="bg-white border border-[#E5E7EB] p-6 space-y-4 text-[13px]">
          <div>
            <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
              POPIA &amp; PAIA Information Officer
            </h3>
            <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">
              The PAIA manual is editable under Legal Pages and can be viewed or downloaded from
              the storefront using the live settings below.{' '}
              <a
                href="/api/legal/paia-manual"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-[#17233C]"
              >
                Preview generated PAIA manual
              </a>{' '}
              ·{' '}
              <a
                href="/api/legal/paia-manual?download=1"
                className="underline text-[#17233C]"
              >
                Download
              </a>
            </p>
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
              Do not claim the Information Officer is registered with the Information Regulator
              unless that registration has actually been confirmed. Private compliance references
              and incident escalation details below are admin-only and are never sent to public
              storefront responses.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Information Officer Name
              </label>
              <input
                value={pub.popiaInformationOfficerName}
                onChange={(e) =>
                  setPub({ ...pub, popiaInformationOfficerName: e.target.value })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Information Officer Position
              </label>
              <input
                value={pub.popiaInformationOfficerPosition}
                onChange={(e) =>
                  setPub({ ...pub, popiaInformationOfficerPosition: e.target.value })
                }
                placeholder="e.g. Owner / Managing Director"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Information Officer Email
              </label>
              <input
                value={pub.popiaInformationOfficerEmail}
                onChange={(e) =>
                  setPub({ ...pub, popiaInformationOfficerEmail: e.target.value })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Information Officer Telephone
              </label>
              <input
                value={pub.popiaInformationOfficerPhone}
                onChange={(e) =>
                  setPub({ ...pub, popiaInformationOfficerPhone: e.target.value })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Information Officer Registration Status (public)
              </label>
              <input
                value={pub.popiaInformationOfficerRegistrationStatus}
                onChange={(e) =>
                  setPub({ ...pub, popiaInformationOfficerRegistrationStatus: e.target.value })
                }
                placeholder="e.g. Not yet registered — confirmation pending / Registered with Information Regulator"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                If you state that the Information Officer is registered, you must also record the
                confirmation reference below or checkout readiness stays blocked.
              </p>
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Registration Reference (private — admin only)
              </label>
              <input
                value={pub.popiaInformationOfficerRegistrationReference ?? ''}
                onChange={(e) =>
                  setPub({
                    ...pub,
                    popiaInformationOfficerRegistrationReference: e.target.value,
                  })
                }
                placeholder="Information Regulator registration / confirmation reference"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Registration / Designation Date (private — admin only)
              </label>
              <input
                value={pub.popiaInformationOfficerRegisteredDate ?? ''}
                onChange={(e) =>
                  setPub({ ...pub, popiaInformationOfficerRegisteredDate: e.target.value })
                }
                placeholder="YYYY-MM-DD or explanatory note"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">
                Information Regulator Contact Details
              </label>
              <textarea
                rows={3}
                value={pub.informationRegulatorContact}
                onChange={(e) =>
                  setPub({ ...pub, informationRegulatorContact: e.target.value })
                }
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
          </div>
        </section>

        {/* POPIA Privacy Administration */}
        <section className="bg-white border border-[#E5E7EB] p-6 space-y-4 text-[13px]">
          <div>
            <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
              POPIA Privacy Administration
            </h3>
            <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">
              Describe how the business handles personal information. These fields feed the
              public Privacy Policy and POPIA notice structures and are required before live
              checkout is enabled.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Privacy / POPIA Contact (public)
              </label>
              <input
                value={pub.privacyContact}
                onChange={(e) => setPub({ ...pub, privacyContact: e.target.value })}
                placeholder="Email and/or phone for privacy requests"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                How Data Subjects Can Submit Privacy Requests (public)
              </label>
              <textarea
                rows={3}
                value={pub.privacyRequestMethod}
                onChange={(e) => setPub({ ...pub, privacyRequestMethod: e.target.value })}
                placeholder="e.g. Email the Information Officer using the form/address below with proof of identity; response within 30 days."
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">
                Categories of Personal Information Processed (public)
              </label>
              <textarea
                rows={3}
                value={pub.privacyDataCategories}
                onChange={(e) => setPub({ ...pub, privacyDataCategories: e.target.value })}
                placeholder="e.g. Identity/contact details, delivery address, order and payment reconciliation records, correspondence."
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">
                Purposes of Processing (public)
              </label>
              <textarea
                rows={3}
                value={pub.privacyProcessingPurposes}
                onChange={(e) => setPub({ ...pub, privacyProcessingPurposes: e.target.value })}
                placeholder="e.g. Processing orders, arranging delivery/collection, customer support, accounting and legal record-keeping."
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">
                Operators / Third-Party Processors (public)
              </label>
              <textarea
                rows={3}
                value={pub.privacyOperators}
                onChange={(e) => setPub({ ...pub, privacyOperators: e.target.value })}
                placeholder="e.g. Courier partners, email/hosting providers, payment/accounting services and any suppliers who receive limited order data."
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">
                Retention Periods &amp; Destruction (public)
              </label>
              <textarea
                rows={3}
                value={pub.privacyRetention}
                onChange={(e) => setPub({ ...pub, privacyRetention: e.target.value })}
                placeholder="e.g. Order and tax records retained for the statutory period; marketing/query records deleted when no longer needed."
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Security Safeguards Contact (public)
              </label>
              <input
                value={pub.privacySecurityContact}
                onChange={(e) => setPub({ ...pub, privacySecurityContact: e.target.value })}
                placeholder="Who to contact about a suspected security compromise"
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Security Incident Escalation Procedure (private — admin only)
              </label>
              <textarea
                rows={3}
                value={pub.securityIncidentEscalation ?? ''}
                onChange={(e) =>
                  setPub({ ...pub, securityIncidentEscalation: e.target.value })
                }
                placeholder="Admin-only internal escalation steps, contacts and notification timelines."
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
          </div>
        </section>

        {/* EFT Banking Instructions */}
        <section className="bg-white border border-[#17233C] p-6 space-y-4 text-[13px]">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
                EFT Banking Instructions (Shown on Order Confirmation &amp; Balance Requests)
              </h3>
              <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">
                New orders capture a snapshot of these details. Any change to bank name, account
                holder, account type, account number or branch code automatically resets
                verification and temporarily pauses checkout until you review and verify the new
                details in a separate save.
              </p>
              {(bank.lastVerifiedAtIso || bank.lastChangedAtIso) && (
                <p className="text-[11px] text-slate-500 mt-1">
                  {bank.lastVerifiedAtIso
                    ? `Last verified: ${new Date(bank.lastVerifiedAtIso).toLocaleString('en-ZA')}`
                    : 'Not yet verified'}
                  {bank.lastChangedAtIso
                    ? ` · Last changed: ${new Date(bank.lastChangedAtIso).toLocaleString('en-ZA')}`
                    : ''}
                </p>
              )}
            </div>
            <span
              className={`text-[11px] font-medium whitespace-nowrap ${
                bank.isConfigured ? 'text-[#5E7866]' : 'text-[#A9894C]'
              }`}
            >
              {bank.isConfigured ? 'Verified for live checkout' : 'Unverified — checkout paused'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium mb-1">Bank Name</label>
              <input
                value={bank.bankName}
                onChange={(e) => updateBankField('bankName', e.target.value)}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Account Holder</label>
              <input
                value={bank.accountHolder}
                onChange={(e) => updateBankField('accountHolder', e.target.value)}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Account Type</label>
              <input
                value={bank.accountType}
                onChange={(e) => updateBankField('accountType', e.target.value)}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Branch Code</label>
              <input
                value={bank.branchCode}
                onChange={(e) => updateBankField('branchCode', e.target.value)}
                className="w-full border border-[#D1D5DB] px-3 py-2 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">Account Number</label>
              <input
                value={bank.accountNumber}
                onChange={(e) => updateBankField('accountNumber', e.target.value)}
                className="w-full border border-[#D1D5DB] px-3 py-2 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium mb-1">Customer Payment Note</label>
              <textarea
                rows={2}
                value={bank.paymentInstructions}
                onChange={(e) => updateBankField('paymentInstructions', e.target.value)}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={bank.isConfigured}
              onChange={(e) => setBank({ ...bank, isConfigured: e.target.checked })}
            />
            <span>
              I have independently verified these exact banking details against my bank account
              and confirm they are ready for real customer EFT transfers
            </span>
          </label>
        </section>

        <button
          type="submit"
          disabled={busy}
          className="px-6 py-3 bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] disabled:opacity-60 cursor-pointer"
        >
          {busy ? 'Saving…' : 'Save Store & Banking Settings'}
        </button>
      </form>
    );
  }

  if (mode === 'legal') {
    const active = legalPages.find((p) => p.id === activeLegalId) ?? legalPages[0];
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-3 bg-white border border-[#E5E7EB] divide-y divide-[#ECEEF1]">
          {legalPages.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setActiveLegalId(p.id);
                setStatusMsg('');
              }}
              className={`w-full text-left px-4 py-3 text-[13px] cursor-pointer ${
                p.id === active?.id ? 'bg-[#EFF3F0] font-semibold text-[#17233C]' : 'text-slate-600'
              }`}
            >
              {p.title}
            </button>
          ))}
        </div>
        {active && (
          <form
            key={active.id}
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              try {
                await onSaveLegal({
                  id: active.id,
                  title: String(f.get('title') ?? active.title),
                  subtitle: String(f.get('subtitle') ?? ''),
                  lastReviewed: String(f.get('lastReviewed') ?? ''),
                  content: String(f.get('content') ?? ''),
                });
                setStatusMsg(`Saved "${active.title}".`);
              } catch (err) {
                setStatusMsg(err instanceof Error ? err.message : 'Could not save the legal page.');
              }
            }}
            className="lg:col-span-9 bg-white border border-[#E5E7EB] p-6 space-y-4 text-[13px]"
          >
            {statusMsg && <p className="text-[#5E7866] text-[12px]">{statusMsg}</p>}
            <div className="bg-[#F6F7F8] border border-[#E5E7EB] p-3 text-[12px] text-slate-600 space-y-1">
              <p>
                These policy templates are editable drafting aids, not attorney-approved legal
                advice. Review before launch. Saving creates a new version/hash for future orders
                without rewriting historical orders.
              </p>
              {active.version && (
                <p>
                  Current version: <span className="font-mono">{active.version}</span>
                  {active.updatedAtIso
                    ? ` · updated ${new Date(active.updatedAtIso).toLocaleString('en-ZA')}`
                    : ''}
                </p>
              )}
              {active.id === 'paia' && (
                <p className="flex flex-wrap gap-4 pt-1">
                  <a
                    href="/api/legal/paia-manual"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline text-[#17233C]"
                  >
                    View generated PAIA manual
                  </a>
                  <a
                    href="/api/legal/paia-manual?download=1"
                    className="underline text-[#17233C]"
                  >
                    Download .txt
                  </a>
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-medium mb-1">Page Title</label>
                <input
                  name="title"
                  defaultValue={active.title}
                  className="w-full border border-[#D1D5DB] px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Last Reviewed Label</label>
                <input
                  name="lastReviewed"
                  defaultValue={active.lastReviewed}
                  className="w-full border border-[#D1D5DB] px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Subtitle</label>
              <input
                name="subtitle"
                defaultValue={active.subtitle}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Document Body</label>
              <textarea
                name="content"
                rows={22}
                defaultValue={active.content}
                className="w-full border border-[#D1D5DB] px-3 py-2 leading-relaxed"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#17233C] text-white text-[13px] font-medium cursor-pointer"
            >
              Save Legal Page
            </button>
          </form>
        )}
      </div>
    );
  }

  if (mode === 'templates') {
    const active = emailTemplates.find((t) => t.id === activeTplId) ?? emailTemplates[0];
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-[#E5E7EB] divide-y divide-[#ECEEF1]">
          {emailTemplates.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTplId(t.id);
                setStatusMsg('');
              }}
              className={`w-full text-left px-4 py-3 text-[12px] cursor-pointer ${
                t.id === active?.id ? 'bg-[#EFF3F0] font-semibold text-[#17233C]' : 'text-slate-600'
              }`}
            >
              <span className="block">{t.name}</span>
              <span className="text-[11px] text-slate-400">Trigger: {t.triggerStatus}</span>
            </button>
          ))}
        </div>
        {active && (
          <form
            key={active.id}
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              try {
                await onSaveTemplate({
                  ...active,
                  subject: String(f.get('subject') ?? ''),
                  body: String(f.get('body') ?? ''),
                  whatsappBody: String(f.get('whatsappBody') ?? ''),
                });
                setStatusMsg(`Saved template "${active.name}".`);
              } catch (err) {
                setStatusMsg(err instanceof Error ? err.message : 'Could not save the template.');
              }
            }}
            className="lg:col-span-8 bg-white border border-[#E5E7EB] p-6 space-y-4 text-[13px]"
          >
            <div className="text-[11px] text-slate-500 bg-[#F6F7F8] p-3 font-mono">
              Placeholders: {'{{orderNumber}} {{customerName}} {{itemsSummary}} {{subtotal}} {{deliveryFee}} {{total}} {{depositRequired}} {{amountPaid}} {{balanceRemaining}} {{estimatedCompletion}} {{bankName}} {{accountNumber}} {{branchCode}} {{publicNote}}'}
            </div>
            {statusMsg && <p className="text-[#5E7866] text-[12px]">{statusMsg}</p>}
            <div>
              <label className="block text-[12px] font-medium mb-1">Email Subject</label>
              <input
                name="subject"
                defaultValue={active.subject}
                className="w-full border border-[#D1D5DB] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Email Body</label>
              <textarea
                name="body"
                rows={10}
                defaultValue={active.body}
                className="w-full border border-[#D1D5DB] px-3 py-2 font-sans text-[12px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                WhatsApp Message Body (Ready for future WhatsApp Business API)
              </label>
              <textarea
                name="whatsappBody"
                rows={3}
                defaultValue={active.whatsappBody}
                className="w-full border border-[#D1D5DB] px-3 py-2 text-[12px]"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#17233C] text-white text-[13px] font-medium cursor-pointer"
            >
              Save Template
            </button>
          </form>
        )}
      </div>
    );
  }

  // Integrations & Automated Inventory Panel
  const lowStock = getLowStockProducts(products);
  return (
    <div className="space-y-6 max-w-4xl text-[13px]">
      {statusMsg && (
        <p role="status" className="bg-[#EFF3F0] border border-[#5E7866]/40 px-4 py-2.5 text-[#17233C]">
          {statusMsg}
        </p>
      )}

      {/* Payment Gateway Adapter Architecture */}
      <section className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
            Payment Gateways &amp; EFT Architecture
          </h3>
          <p className="text-[12px] text-slate-600 mt-1">
            Manual Bank EFT is active for Phase 1. Major South African payment gateways share the
            same checkout adapter interface so they can be activated later via server-side{' '}
            <span className="font-mono">.env</span> credentials without rebuilding checkout.
          </p>
        </div>
        <div className="divide-y divide-[#ECEEF1] border border-[#ECEEF1]">
          {PAYMENT_GATEWAY_REGISTRY.map((gw) => {
            const configured = envStatus?.gateways?.[gw.id]?.configured ?? gw.id === 'eft';
            return (
              <div key={gw.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#17233C]">{gw.name}</p>
                  <p className="text-[12px] text-slate-600 mt-0.5">{gw.description}</p>
                  {gw.requiredEnvVars.length > 0 && (
                    <p className="text-[11px] font-mono text-slate-400 mt-1">
                      Env vars: {gw.requiredEnvVars.join(', ')}
                    </p>
                  )}
                </div>
                <span
                  className={`text-[12px] font-medium whitespace-nowrap shrink-0 ${
                    gw.phase === 'active'
                      ? 'text-[#5E7866]'
                      : configured
                        ? 'text-[#17233C]'
                        : 'text-slate-400'
                  }`}
                >
                  {gw.phase === 'active'
                    ? 'Active (Phase 1)'
                    : configured
                      ? 'Keys detected (Standby)'
                      : 'Awaiting env credentials'}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Automated Inventory Management Tools */}
      <section className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
          Automated Inventory Management
        </h3>
        <div className="space-y-2.5">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={integ.autoDeductStockOnConfirm}
              onChange={(e) => {
                const next = { ...integ, autoDeductStockOnConfirm: e.target.checked };
                setInteg(next);
                void onSaveSettings(pub, bank, next);
              }}
            />
            <span>Automatically deduct tracked stock quantities when an EFT payment is verified</span>
          </label>
          <p className="text-[12px] text-slate-500">
            External webhook endpoint: <span className="font-mono text-[#17233C]">POST /api/webhooks/inventory</span>{' '}
            (header: <span className="font-mono">x-xl-inventory-secret</span> ·{' '}
            {envStatus?.inventoryWebhookConfigured ? 'secret configured' : 'set INVENTORY_WEBHOOK_SECRET in .env'}).
          </p>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={() => void handleDownloadCsv()}
            className="inline-flex items-center gap-2 px-4 py-2 border border-[#17233C] text-[#17233C] text-[12px] font-medium hover:bg-[#17233C] hover:text-white transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Inventory CSV</span>
          </button>
          <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#17233C] text-white text-[12px] font-medium hover:bg-[#10192C] cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Bulk Import Stock CSV</span>
            <input type="file" accept=".csv,text/csv" onChange={handleImportCsv} className="hidden" />
          </label>
        </div>

        {lowStock.length > 0 && (
          <div className="bg-[#F7F3EA] border border-[#C6AB74]/60 p-4 space-y-1 text-[12px]">
            <p className="font-semibold text-[#17233C]">Low-Stock Attention ({lowStock.length})</p>
            {lowStock.map((p) => (
              <p key={p.id} className="tabular-nums text-slate-700">
                <span className="font-mono">{p.sku}</span> · {p.name} — <strong>{p.stockQuantity}</strong> left (threshold {p.lowStockThreshold})
              </p>
            ))}
          </div>
        )}
      </section>

      {/* Email, WhatsApp & Cloud Firestore Sync */}
      <section className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <h3 className="font-display text-[16px] font-semibold text-[#17233C]">
          Email, WhatsApp &amp; Cloud Firestore Sync
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[12px]">
          <div className="bg-[#F6F7F8] p-4">
            <p className="font-medium text-[#17233C]">Email Delivery</p>
            <p className="text-slate-600 mt-0.5">
              {envStatus?.emailConfigured
                ? 'Configured via server environment.'
                : 'Draft-only mode (no SMTP/API key configured).'}
            </p>
          </div>
          <div className="bg-[#F6F7F8] p-4">
            <p className="font-medium text-[#17233C]">WhatsApp Business Cloud</p>
            <p className="text-slate-600 mt-0.5">
              {envStatus?.whatsappConfigured
                ? 'Configured via server environment.'
                : 'Draft-only mode (ready for Meta token in .env).'}
            </p>
          </div>
        </div>
        <div className="pt-2 border-t border-[#ECEEF1]">
          <p className="text-[12px] text-slate-600">
            Catalogue, legal pages, templates and store configuration are stored in the authoritative
            server database; saving any panel above writes directly to it.
          </p>
        </div>
      </section>
    </div>
  );
}
