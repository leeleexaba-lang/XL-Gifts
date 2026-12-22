import { FormEvent, useState } from 'react';
import { MailX } from 'lucide-react';
import { AppRoute } from '../types/domain';

interface UnsubscribePageProps {
  token?: string;
  onNavigate: (route: AppRoute) => void;
}

export function UnsubscribePage({ token, onNavigate }: UnsubscribePageProps) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [tone, setTone] = useState<'ok' | 'err'>('ok');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setMessage('');
    if (!token && !email.trim()) {
      setTone('err');
      setMessage('Enter the email address you subscribed with.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/newsletter/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(token ? { token } : { email: email.trim().toLowerCase() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Could not process the unsubscribe request right now.');
      }
      setTone('ok');
      setMessage(
        'Your unsubscribe request has been processed. If that address was subscribed to XL Media updates, it has been removed and will not be re-added automatically.',
      );
      setEmail('');
    } catch (err) {
      setTone('err');
      setMessage(err instanceof Error ? err.message : 'Could not process the unsubscribe request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="max-w-[720px] mx-auto px-4 sm:px-8 py-14 sm:py-20">
      <div className="bg-[#F6F7F8] border border-[#E5E7EB] p-6 sm:p-10 space-y-6">
        <div className="flex items-start gap-4">
          <span className="w-11 h-11 bg-[#17233C] text-white inline-flex items-center justify-center shrink-0">
            <MailX className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[12px] font-medium text-[#5E7866] tracking-[0.12em] mb-1">
              XL MEDIA · MARKETING PREFERENCES
            </p>
            <h1 className="font-display text-[28px] sm:text-[34px] font-bold text-[#17233C]">
              Unsubscribe from updates
            </h1>
            <p className="text-[14px] text-slate-600 mt-2 leading-relaxed">
              XL Media sends occasional seasonal release and cut-off reminders only to customers
              who separately opted in. Unsubscribing stops marketing emails and adds your address
              to our suppression list so it is not re-added automatically. It does not affect
              order, payment or delivery messages for an active order.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {token ? (
            <p className="text-[13px] text-slate-700 bg-white border border-[#E5E7EB] p-4">
              An unsubscribe token was detected in your link. Select the button below to confirm.
            </p>
          ) : (
            <div>
              <label htmlFor="unsub-email" className="block text-[13px] font-medium text-[#17233C] mb-1.5">
                Email address used to subscribe
              </label>
              <input
                id="unsub-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.co.za"
                className="w-full bg-white border border-[#D1D5DB] px-3.5 py-2.5 text-[14px] min-h-[44px]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-6 min-h-[48px] bg-[#17233C] text-white text-[14px] font-medium hover:bg-[#10192C] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Processing…' : 'Confirm unsubscribe'}
          </button>

          {message && (
            <p
              role="status"
              className={`text-[13px] leading-relaxed p-4 border ${
                tone === 'ok'
                  ? 'bg-[#EFF3F0] border-[#5E7866]/40 text-[#17233C]'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {message}
            </p>
          )}
        </form>

        <div className="pt-4 border-t border-[#E5E7EB] flex flex-wrap gap-4 text-[13px]">
          <button
            type="button"
            onClick={() => onNavigate({ page: 'legal', pageId: 'popia' })}
            className="text-[#17233C] underline cursor-pointer"
          >
            Read our POPIA privacy notice
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'home' })}
            className="text-slate-600 underline cursor-pointer"
          >
            Back to store
          </button>
        </div>
      </div>
    </main>
  );
}
