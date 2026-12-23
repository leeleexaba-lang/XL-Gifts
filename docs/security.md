# Security: logging, CSP and safe operation

This document records the production security posture of XL Media Store and the
exceptions that remain. It is a reference, not a claim that the store is
"compliant" or ready for live orders — the owner still has to supply real
seller, legal, banking and POPIA details (see `docs/go-live.md`).

## Data exposure model

| Data | Where it lives | Who can read it |
| --- | --- | --- |
| Catalogue, departments, public legal pages | Firestore, served via `GET /api/store/bootstrap` | Public |
| Seller/contact/operations config (public fields) | `storeConfig/public` (server-only) | Public **only** through the sanitised bootstrap DTO |
| Banking details | `storeConfig` (server-only) | Customers receive only the owner-approved EFT instructions; raw banking records are never in a public API response |
| Supplier costs, internal notes, admin flags | Firestore (server-only) | Administrators only |
| Orders, proofs, payments, audit logs | Firestore subcollections | Administrators; customers only through the masked lookup DTO |
| Uploaded product/proof files | Firestore chunks (`UPLOAD_STORAGE=firestore`) or disk in dev | Administrators for proofs; catalogue images are public |
| Backups, backup runs/archives/chunks | `backupRuns`, `backupArchives` | Administrators only; excluded from backup payloads |

`firestore.rules` denies all client access to `storeConfig`, `backupRuns` and
`backupArchives` (and their subcollections). The storefront never reads private
Firestore data from the browser; it uses the API.

## Public response allowlists

Customer-facing order responses are built by explicit DTOs in
`server/services/orders.ts` (`toCustomerOrder`, `toPublicOrderItem`,
`toPublicAcceptedPolicy`, `buildLookupRecord`, `sanitiseStoredLookup`). They
never include supplier costs, internal notes, audit/payment internals, password
hashes, storage paths, other customers' data or admin flags. Tests cover field
allowlisting, injected-field stripping, cross-customer isolation and invalid
references.

Public store configuration is built by `toPublicStoreConfig()` in
`server/services/catalogue.ts`, which uses an explicit `PUBLIC_CONFIG_KEYS`
allowlist. Private POPIA/Information Officer registration reference/date and
security escalation details are excluded from the public DTO.

## Proof-of-payment downloads

- The admin UI downloads a proof with `POST /api/admin/proofs/download` and a
  JSON body `{ orderId, proofId }`. No token is placed in a URL.
- The route requires a valid administrator Bearer token and verifies that the
  proof belongs to the supplied order and that the referenced upload exists.
- The legacy `GET /api/admin/proofs/:orderId/:proofId` remains only for
  compatibility. It also requires admin authentication and the same association
  check, and rejects query keys that look like credentials
  (`token|auth|key|sig|secret|password|credential|jwt|session`).
- Responses set a validated content type (`image/png`, `image/jpeg`,
  `application/pdf`) and `Content-Disposition: attachment`, with
  `Cache-Control: no-store`.
- Access tokens, file contents and raw customer details are never logged.

## Checkout gate

Real checkout is blocked server-side until the readiness gate in
`src/utils/readiness.ts` passes. It validates seller identity (with a
sole-proprietor path that does **not** require CIPC details), banking, collection
and delivery arrangements, order processing, support contact, POPIA/Information
Officer fields, privacy administration and the required published legal pages
(`terms`, `privacy`, `popia`, `returns`, `eft-payment`, `complaints`).

A safe test mode exists for development only. It requires **all** of:

- `NODE_ENV !== 'production'`
- `STORE_BACKEND=local`
- `CHECKOUT_TEST_MODE=true`
- the service is actually running on the local backend

Bypassed orders are marked `isSample: true`. In production or on Firestore the
flag is ignored, the order is refused with `503`, and the event is logged. There
is no frontend-only bypass.

## Structured logging

`server/logger.ts` emits one JSON object per line with `timestamp`, `severity`,
`event`, `correlationId` (from `X-Request-Id`, generated when absent) and
structured fields. Logged events include:

- authentication failures and denied admin actions (`adminAuth.ts`, `app.ts`)
- administrative actions (method, path, status, actor hash — never request bodies)
- backup lifecycle (`backup.started`, `backup.completed`, `backup.failed`,
  `backup.scheduled_skipped`, archive verify/restore/delete)
- checkout configuration failures (`checkout.blocked`) and test-mode bypass
- rate-limit and security-relevant rejections

Redaction rules:

- Sensitive object keys (password, token, secret, authorization, cookie,
  account number, passphrase, etc.) are replaced with `[REDACTED]`.
- Free-text fields are scrubbed for bearer tokens, Google API keys, private keys
  and email addresses.
- Upload payload keys (`data`, `chunk*`) are redacted while harmless counters
  such as `chunkCount` remain.
- Long opaque tokens are truncated/redacted, but long snake_case reason codes
  (for example `passphrase_not_configured`) are preserved for diagnosis.

Never log passwords, ID tokens, banking numbers, full proofs, private env vars or
unnecessary customer personal information. Logs are not a second customer
database.

## Content Security Policy

The CSP is set in `server/app.ts` and applies to every response. Production
policy (abridged):

```
default-src 'self';
script-src 'self' 'unsafe-inline' data: https://apis.google.com
  https://www.gstatic.com https://supple-axle-mc9s2.firebaseapp.com
  https://accounts.google.com;
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
font-src 'self' https://fonts.gstatic.com data:;
img-src 'self' data: blob: https:;
connect-src 'self' https://firestore.googleapis.com
  https://identitytoolkit.googleapis.com https://securetoken.googleapis.com
  https://firebaseinstallations.googleapis.com https://firebase.googleapis.com
  https://www.googleapis.com https://supple-axle-mc9s2.firebaseapp.com
  https://supple-axle-mc9s2.web.app https://accounts.google.com;
frame-src 'self' https://supple-axle-mc9s2.firebaseapp.com
  https://accounts.google.com;
worker-src 'self' blob:;
object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'; upgrade-insecure-requests
```

Additional headers: `X-Frame-Options: DENY`,
`X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin`,
`Cross-Origin-Opener-Policy: unsafe-none` (kept open for the Firebase/Google
sign-in popup; anti-framing is enforced by `X-Frame-Options` and CSP
`frame-ancestors`),
`X-Permitted-Cross-Domain-Policies: none`,
`Permissions-Policy: camera=(), microphone=(), geolocation=()` and HSTS on HTTPS.

Removed from the previous policy: broad `https://*.google.com`,
`https://*.googleapis.com`, `https://*.firebaseio.com` and
`https://*.firebaseapp.com` wildcards. Development-only `'unsafe-eval'`,
loopback and `ws://` sources are omitted in production.

### Remaining exceptions and why

| Directive | Exception | Reason |
| --- | --- | --- |
| `script-src` | `'unsafe-inline'`, `data:` | `@vitejs/plugin-legacy` emits an inline modern-browser detection module; the legacy loader needs it for Android 7 |
| `style-src` | `'unsafe-inline'` | Tailwind/inline component styles and Google Fonts |
| `img-src` | `https:` | Owners can configure product images, logos and payment QR/proof images hosted anywhere |
| `img-src` / `font-src` | `data:` | Inline images and embedded fonts |
| `worker-src` | `blob:` | Build/runtime workers used by legacy tooling |
| `frame-src` | Firebase Auth / Google accounts | Google sign-in popup/iframe flow |

If a future change needs a new origin, add the narrowest possible host and
document it here. Do not reintroduce wildcards to silence console errors.

## Reporting and escalation

Security incidents should be escalated through the contact configured in Admin
→ Settings → POPIA / privacy administration (`securityIncidentEscalation`). That
value is private and is not returned by the public bootstrap DTO.
