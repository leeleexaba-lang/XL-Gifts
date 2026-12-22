import type { Request, RequestHandler, Response } from 'express';
import { adminAllowlist, isProduction } from './config.ts';
import { firebaseAdminError, getAdminAuth } from './firebaseAdmin.ts';
import { logErrorDetail, logEvent } from './logger.ts';

export interface AdminClaims {
  uid: string;
  email?: string;
  email_verified?: boolean;
}

export interface AdminPrincipal {
  uid: string;
  email: string;
}

export type AdminDecision =
  | { ok: true; principal: AdminPrincipal }
  | { ok: false; status: number; error: string };

/**
 * Pure authorisation decision: a signed-in Google account is NOT enough.
 * The account must have a verified email AND appear either in the configured
 * administrator allowlist or in the `admins/{uid}` collection.
 */
export function evaluateAdminClaims(
  claims: AdminClaims | null | undefined,
  allowlist: Set<string>,
  hasAdminDocument: boolean,
): AdminDecision {
  if (!claims || !claims.uid) {
    return { ok: false, status: 401, error: 'Administrator authentication required.' };
  }

  const email = String(claims.email ?? '').trim().toLowerCase();
  if (!email) {
    return {
      ok: false,
      status: 403,
      error: 'Administrator access requires a Google account with an email address.',
    };
  }
  if (claims.email_verified !== true) {
    return {
      ok: false,
      status: 403,
      error: 'Please verify your Google account email before accessing store administration.',
    };
  }
  if (!allowlist.has(email) && !hasAdminDocument) {
    return {
      ok: false,
      status: 403,
      error: 'This account is not authorised as an XL Media store administrator.',
    };
  }

  return { ok: true, principal: { uid: claims.uid, email } };
}

export interface AdminAuth {
  resolve(req: Request): Promise<AdminDecision>;
  requireAdmin: RequestHandler;
  configured: boolean;
}

function getBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : undefined;
}

export interface AdminAuthOptions {
  /** Injectable for tests; defaults to Firebase Admin's verifyIdToken. */
  verifyIdToken?: (token: string) => Promise<AdminClaims>;
  /** Injectable for tests; defaults to reading `admins/{uid}` from Firestore. */
  hasAdminDocument?: (uid: string) => Promise<boolean>;
  allowlist?: Set<string>;
}

export function createAdminAuth(
  options: AdminAuthOptions & { hasAdminDocument: (uid: string) => Promise<boolean> },
): AdminAuth {
  const allowlist = options.allowlist ?? adminAllowlist();
  const auth = getAdminAuth();
  const configured = Boolean(auth) || Boolean(options.verifyIdToken);

  const verifyIdToken =
    options.verifyIdToken ??
    (async (token: string): Promise<AdminClaims> => {
      if (!auth) throw new Error('Firebase Admin authentication is not configured.');
      const decoded = await auth.verifyIdToken(token, true);
      return {
        uid: decoded.uid,
        email: typeof decoded.email === 'string' ? decoded.email : undefined,
        email_verified: decoded.email_verified === true,
      };
    });

  async function resolve(req: Request): Promise<AdminDecision> {
    if (!configured) {
      logEvent('error', 'security.admin_auth_unavailable', {
        reason: 'firebase_admin_not_configured',
      });
      return {
        ok: false,
        status: 503,
        error: `Administrator sign-in is unavailable: ${
          firebaseAdminError() ?? 'Firebase Admin is not configured on this server.'
        }`,
      };
    }

    const token = getBearerToken(req);
    if (!token) {
      logEvent('warning', 'security.auth_failed', {
        reason: 'missing_bearer_token',
        method: req.method,
      });
      return { ok: false, status: 401, error: 'Administrator authentication required.' };
    }

    let claims: AdminClaims;
    try {
      claims = await verifyIdToken(token);
    } catch {
      logEvent('warning', 'security.auth_failed', {
        reason: 'invalid_or_expired_token',
        method: req.method,
      });
      return {
        ok: false,
        status: 401,
        error: 'Administrator session is invalid or has expired. Please sign in again.',
      };
    }

    let hasAdminDocument = false;
    if (claims.uid && !(claims.email && allowlist.has(claims.email.toLowerCase()))) {
      try {
        hasAdminDocument = await options.hasAdminDocument(claims.uid);
      } catch {
        hasAdminDocument = false;
      }
    }

    const decision = evaluateAdminClaims(claims, allowlist, hasAdminDocument);
    if (!decision.ok) {
      const reason =
        decision.status === 403
          ? !claims.email
            ? 'missing_email'
            : claims.email_verified !== true
              ? 'unverified_email'
              : 'not_allowlisted'
          : 'unauthorised';
      logEvent('warning', 'security.auth_denied', {
        reason,
        statusCode: decision.status,
        method: req.method,
      });
    }
    return decision;
  }

  const requireAdmin: RequestHandler = (req, res, next) => {
    void (async () => {
      try {
        const decision = await resolve(req);
        if (!decision.ok) {
          res.status(decision.status).json({ error: decision.error });
          return;
        }
        (req as Request & { adminActor?: string; adminUid?: string }).adminActor =
          decision.principal.email;
        (req as Request & { adminActor?: string; adminUid?: string }).adminUid =
          decision.principal.uid;
        next();
      } catch (error) {
        logEvent('error', 'security.admin_auth_error', logErrorDetail(error));
        if (isProduction) console.error('[admin-auth] unexpected failure');
        res.status(500).json({ error: 'Administrator authorisation failed.' });
      }
    })();
  };

  return { resolve, requireAdmin, configured };
}

export function adminActorOf(req: Request): string {
  return (req as Request & { adminActor?: string }).adminActor || 'admin:unknown';
}

export function sendAdminDecision(res: Response, decision: AdminDecision): void {
  if (decision.ok) {
    res.json({
      authenticated: true,
      isAdmin: true,
      actor: decision.principal.email,
      uid: decision.principal.uid,
    });
    return;
  }
  res.status(decision.status).json({ error: decision.error, authenticated: false, isAdmin: false });
}
