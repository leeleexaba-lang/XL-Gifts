import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../../services/firebase';

interface AdminAuthGateProps {
  firebaseUser: User | null;
  onServerAuthenticated: (token: string, actor: string) => void;
  onBackToStore: () => void;
}

/**
 * Administrator sign-in is Google Sign-In only. Being signed in is not enough:
 * the API verifies the Firebase ID token and checks the verified email against
 * the administrator allowlist (or an `admins/{uid}` document with role admin).
 */
export function AdminAuthGate({
  firebaseUser,
  onServerAuthenticated,
  onBackToStore,
}: AdminAuthGateProps) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [googleError, setGoogleError] = useState('');
  const onAuthenticated = useRef(onServerAuthenticated);
  onAuthenticated.current = onServerAuthenticated;

  useEffect(() => {
    let active = true;
    if (!firebaseUser) {
      setChecking(false);
      setError('');
      return;
    }

    void (async () => {
      setChecking(true);
      setError('');
      try {
        const token = await firebaseUser.getIdToken();
        const res = await fetch('/api/admin/auth/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json()) as {
          isAdmin?: boolean;
          actor?: string;
          error?: string;
        };
        if (!active) return;
        if (res.ok && data.isAdmin && data.actor) {
          onAuthenticated.current(token, data.actor);
        } else {
          setError(
            data.error ||
              'This Google account is not authorised as an XL Media store administrator.',
          );
        }
      } catch {
        if (active) setError('Unable to reach the store server. Please try again shortly.');
      } finally {
        if (active) setChecking(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [firebaseUser]);

  const handleGoogleSignIn = async () => {
    setGoogleError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setGoogleError(
        err instanceof Error ? err.message : 'Google sign-in popup was closed or blocked.',
      );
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

          <div className="space-y-3">
            <p className="text-[12px] font-medium text-[#17233C] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign in with your administrator Google account</span>
            </p>

            {firebaseUser ? (
              <div className="bg-[#F6F7F8] border border-[#E5E7EB] p-3 text-[12px] space-y-2">
                <p className="text-[#17233C] font-medium">Signed in: {firebaseUser.email}</p>
                {checking && <p className="text-slate-600">Verifying administrator access…</p>}
                {error && (
                  <p role="alert" className="text-red-700 leading-relaxed">
                    {error}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void signOut(auth)}
                  className="text-[11px] underline text-slate-600 hover:text-[#17233C] cursor-pointer"
                >
                  Sign out and use a different account
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="w-full py-3 bg-[#17233C] text-white text-[13px] font-medium hover:bg-[#10192C] cursor-pointer"
              >
                Sign in with Google
              </button>
            )}
            {googleError && <p className="text-[12px] text-red-700">{googleError}</p>}
          </div>
        </div>

        <p className="text-[11px] text-slate-500 text-center">
          Only verified accounts on the store's administrator allowlist can open the dashboard.
          Credentials are never stored in browser storage.
        </p>
      </div>
    </div>
  );
}
