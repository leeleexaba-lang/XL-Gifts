import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  auth,
  googleProvider,
} from '../../services/firebase';

interface AdminAuthGateProps {
  firebaseUser: User | null;
  firebaseIsAdmin: boolean;
  onServerAuthenticated: (token: string, actor: string) => void;
  onBackToStore: () => void;
}

export function AdminAuthGate({
  firebaseUser,
  firebaseIsAdmin,
  onServerAuthenticated,
  onBackToStore,
}: AdminAuthGateProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState(false);
  const [envConfigured, setEnvConfigured] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [googleError, setGoogleError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth/status')
      .then((r) => r.json())
      .then((data: { needsFirstRunSetup?: boolean; envPasscodeConfigured?: boolean }) => {
        if (!active) return;
        setNeedsFirstRunSetup(Boolean(data.needsFirstRunSetup));
        setEnvConfigured(Boolean(data.envPasscodeConfigured));
      })
      .catch(() => {
        // Ignore transient status error
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setGoogleError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setGoogleError(
        err instanceof Error
          ? err.message
          : 'Google sign-in popup was closed or blocked.',
      );
    }
  };

  const handlePasscodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (needsFirstRunSetup) {
      if (password.length < 8) {
        setError('Please choose a strong administrator password of at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your administrator password.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = needsFirstRunSetup ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          needsFirstRunSetup ? { email: email.trim(), password } : { password },
        ),
      });
      const data = (await res.json()) as { token?: string; actor?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Authentication failed.');
      }
      setPassword('');
      setConfirmPassword('');
      onServerAuthenticated(data.token, data.actor || 'admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F8] flex flex-col justify-center px-4 py-12">
      <div className="max-w-md w-full mx-auto space-y-6">
        <button
          type="button"
          onClick={onBackToStore}
          className="inline-flex items-center gap-1.5 text-[13px] text-slate-600 hover:text-[#17233C] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Return to XL Media Store</span>
        </button>

        <div className="bg-white border border-[#E5E7EB] p-8 space-y-6">
          <div className="space-y-2 pb-5 border-b border-[#ECEEF1]">
            <p className="font-display text-[14px] font-bold tracking-[0.16em] text-[#17233C]">
              XL MEDIA
            </p>
            <h1 className="font-display text-[22px] font-semibold text-[#17233C]">
              Administrator Portal
            </h1>
            <p className="text-[13px] text-slate-600 leading-relaxed">
              Protected access for order verification, payment confirmation, product management,
              and store configuration.
            </p>
          </div>

          {/* Firebase Google Admin Sign-In */}
          <div className="space-y-2.5">
            <p className="text-[12px] font-medium text-[#17233C]">
              Cloud Database Access (Firebase Auth)
            </p>
            {firebaseUser ? (
              <div className="bg-[#F6F7F8] border border-[#E5E7EB] p-3 text-[12px] space-y-1.5">
                <p className="text-[#17233C] font-medium">
                  Signed in: {firebaseUser.email}
                </p>
                {firebaseIsAdmin ? (
                  <p className="text-[#5E7866] inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Verified Cloud Firestore administrator</span>
                  </p>
                ) : (
                  <p className="text-red-700">
                    This Google account is not authorised for admin Firestore access. Sign in with{' '}
                    <span className="font-mono">{BOOTSTRAPPED_ADMIN_EMAIL}</span>.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void signOut(auth)}
                  className="text-[11px] underline text-slate-600 hover:text-[#17233C] cursor-pointer"
                >
                  Sign out Google account
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 border border-[#17233C]/30 bg-white text-[#17233C] text-[13px] font-medium hover:border-[#17233C] transition-colors cursor-pointer"
              >
                Sign in with Google (Cloud Sync)
              </button>
            )}
            {googleError && <p className="text-[12px] text-red-700">{googleError}</p>}
          </div>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#E5E7EB]" />
            <span className="px-3 text-[11px] text-slate-400">Server API Session</span>
            <div className="flex-grow border-t border-[#E5E7EB]" />
          </div>

          {/* Server-Side scrypt Passcode / First-Run Setup */}
          {statusLoading ? (
            <p className="text-[13px] text-slate-500">Checking security status…</p>
          ) : (
            <form onSubmit={handlePasscodeSubmit} className="space-y-4" noValidate>
              {needsFirstRunSetup ? (
                <>
                  <div className="bg-[#F7F3EA] border border-[#C6AB74]/70 p-3 text-[12px] text-[#17233C] leading-relaxed">
                    <strong>First-run setup:</strong> Claim your server-side administrator password
                    below (hashed via scrypt on the server). You can also set{' '}
                    <span className="font-mono">ADMIN_PASSCODE</span> in server environment
                    secrets.
                  </div>
                  <div>
                    <label
                      htmlFor="adm-email"
                      className="block text-[12px] font-medium text-[#17233C] mb-1"
                    >
                      Proprietor email (audit log label)
                    </label>
                    <input
                      id="adm-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@domain.co.za"
                      className="w-full border border-[#D1D5DB] px-3 py-2 text-[14px]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="adm-pass"
                      className="block text-[12px] font-medium text-[#17233C] mb-1"
                    >
                      Create administrator password (min. 8 characters) *
                    </label>
                    <input
                      id="adm-pass"
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full border border-[#D1D5DB] px-3 py-2 text-[14px]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="adm-pass2"
                      className="block text-[12px] font-medium text-[#17233C] mb-1"
                    >
                      Confirm password *
                    </label>
                    <input
                      id="adm-pass2"
                      type="password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full border border-[#D1D5DB] px-3 py-2 text-[14px]"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label
                    htmlFor="adm-login-pass"
                    className="block text-[12px] font-medium text-[#17233C] mb-1"
                  >
                    Administrator password {envConfigured ? '(managed via env)' : ''}
                  </label>
                  <input
                    id="adm-login-pass"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full border border-[#D1D5DB] px-3 py-2 text-[14px]"
                  />
                </div>
              )}

              {error && (
                <p role="alert" className="text-[12px] text-red-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {submitting
                    ? 'Verifying…'
                    : needsFirstRunSetup
                      ? 'Claim Admin Password & Enter'
                      : 'Sign In to Dashboard'}
                </span>
              </button>
            </form>
          )}
        </div>

        <p className="text-[11px] text-slate-500 text-center">
          Session tokens are held strictly in memory and never stored in browser localStorage.
        </p>
      </div>
    </div>
  );
}
