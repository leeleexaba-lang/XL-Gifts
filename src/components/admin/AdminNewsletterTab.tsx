import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { copyText } from '../../utils/browserCompat';

export interface NewsletterSubscriberSummary {
  id: string;
  email: string;
  consent: boolean;
  consentStatus: 'subscribed' | 'unsubscribed';
  consentAtIso?: string;
  consentSource?: string;
  subscribedAtIso?: string;
  unsubscribedAtIso?: string;
  unsubscribeToken?: string;
}

interface AdminNewsletterTabProps {
  subscribers: NewsletterSubscriberSummary[];
}

function formatDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-ZA');
}

export function AdminNewsletterTab({ subscribers }: AdminNewsletterTabProps) {
  const [filter, setFilter] = useState<'all' | 'subscribed' | 'unsubscribed'>('all');
  const [copied, setCopied] = useState('');
  const [message, setMessage] = useState('');

  const rows = useMemo(() => {
    const sorted = [...subscribers].sort((a, b) =>
      String(b.consentAtIso ?? b.subscribedAtIso ?? '').localeCompare(
        String(a.consentAtIso ?? a.subscribedAtIso ?? ''),
      ),
    );
    if (filter === 'all') return sorted;
    return sorted.filter((entry) => entry.consentStatus === filter);
  }, [subscribers, filter]);

  const subscribedEmails = subscribers
    .filter((entry) => entry.consent && entry.consentStatus === 'subscribed')
    .map((entry) => entry.email)
    .filter(Boolean);

  const unsubscribeUrl = (entry: NewsletterSubscriberSummary): string => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    if (entry.unsubscribeToken) {
      return `${origin}/#/unsubscribe?token=${encodeURIComponent(entry.unsubscribeToken)}`;
    }
    return `${origin}/#/unsubscribe`;
  };

  const markCopied = async (key: string, value: string, label: string) => {
    try {
      const ok = await copyText(value);
      if (!ok) throw new Error('Copy failed');
      setCopied(key);
      setMessage(`${label} copied.`);
      setTimeout(() => setCopied((prev) => (prev === key ? '' : prev)), 1800);
    } catch {
      setMessage('Could not copy automatically. Select the text and copy it manually.');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl text-[13px]">
      <div className="bg-[#F7F3EA] border border-[#C6AB74] p-4 leading-relaxed text-[#17233C]">
        <strong className="font-semibold">POPIA section 69 marketing records.</strong> Only
        subscribers with separate, explicit opt-in consent are included. Every marketing email
        you send must clearly identify XL Media as the sender and include the recipient&apos;s
        unsubscribe link. Never send marketing to unsubscribed addresses or mix marketing into
        order, payment, refund or delivery messages. Unsubscribed addresses are added to a
        suppression list and cannot be re-added automatically.
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="newsletter-filter" className="text-[12px] text-slate-500">
            Consent status
          </label>
          <select
            id="newsletter-filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
            className="border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] min-h-[44px]"
          >
            <option value="all">All ({subscribers.length})</option>
            <option value="subscribed">
              Subscribed ({subscribers.filter((s) => s.consentStatus === 'subscribed').length})
            </option>
            <option value="unsubscribed">
              Unsubscribed ({subscribers.filter((s) => s.consentStatus === 'unsubscribed').length})
            </option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={subscribedEmails.length === 0}
            onClick={() =>
              void markCopied(
                'emails',
                subscribedEmails.join(', '),
                `${subscribedEmails.length} subscribed email address(es)`,
              )
            }
            className="inline-flex items-center gap-2 px-4 min-h-[44px] border border-[#17233C] text-[#17233C] text-[12px] font-medium disabled:opacity-50 cursor-pointer"
          >
            {copied === 'emails' ? (
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Copy subscribed emails</span>
          </button>
          <a
            href="#/unsubscribe"
            className="inline-flex items-center gap-2 px-4 min-h-[44px] border border-[#D1D5DB] text-slate-600 text-[12px] hover:border-[#17233C]"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open unsubscribe page</span>
          </a>
        </div>
      </div>

      {message && (
        <p role="status" className="bg-[#EFF3F0] border border-[#5E7866]/40 px-3 py-2">
          {message}
        </p>
      )}

      <div className="bg-white border border-[#E5E7EB] overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-[#E5E7EB] text-[11px] uppercase tracking-wide text-slate-500">
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Consent recorded</th>
              <th className="px-4 py-3 font-medium">Source</th>
              <th className="px-4 py-3 font-medium">Unsubscribe</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECEEF1]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  No newsletter subscribers match this filter.
                </td>
              </tr>
            ) : (
              rows.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-4 py-3 break-all">{entry.email || '(missing email)'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block px-2 py-0.5 text-[11px] font-medium ${
                        entry.consentStatus === 'subscribed'
                          ? 'bg-[#EFF3F0] text-[#3F5A48]'
                          : 'bg-[#F7F3EA] text-[#7A5E2A]'
                      }`}
                    >
                      {entry.consentStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[12px] text-slate-600 whitespace-nowrap">
                    {formatDate(entry.consentAtIso ?? entry.subscribedAtIso)}
                    {entry.unsubscribedAtIso && (
                      <span className="block text-[11px] text-slate-400">
                        Unsubscribed {formatDate(entry.unsubscribedAtIso)}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[12px] text-slate-600">
                    {entry.consentSource || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() =>
                        void markCopied(
                          entry.id,
                          unsubscribeUrl(entry),
                          `Unsubscribe link for ${entry.email}`,
                        )
                      }
                      className="inline-flex items-center gap-1.5 min-h-[36px] text-[12px] underline text-[#17233C] cursor-pointer"
                    >
                      {copied === entry.id ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copied === entry.id ? 'Copied' : 'Copy link'}</span>
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
