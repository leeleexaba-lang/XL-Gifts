# Architecture

## Overview

XL Media Store is a single-tenant South African gifting and linen store. It is a
React + Vite storefront backed by an Express API and Firestore. Payments are
manual EFT: a customer uploads proof of payment and an administrator verifies it.

```
Browser (React SPA)
   │  /api/*        (JSON + base64 uploads)
   ▼
Express API (server/)
   │  Firebase Admin SDK
   ▼
Firestore  +  Cloud Storage (uploads)
```

The browser **never talks to Firestore directly**. Every read of private data and
every write goes through the API. `src/services/storeRepository.ts` loads public
storefront data from `GET /api/store/bootstrap`.

## Runtime layout

| Concern | Development | Production |
| --- | --- | --- |
| Storefront | Vite middleware (`npm run dev`) | `dist/` via `express.static` + SPA fallback |
| Database | Firestore when credentials/emulator exist, otherwise `DATA_DIR/local-store.json` | Firestore only (startup fails otherwise) |
| Uploads | Local disk under `DATA_DIR/uploads` | Firestore chunks (`UPLOAD_STORAGE=firestore`) on Render, or Cloud Storage (`UPLOAD_BUCKET`) when configured |
| Admin auth | Firebase ID token + allowlist | Same |

`server.ts` wires the pieces: `createStore()` → `OrderService` / `CatalogueService`
→ `createFileStorage()` → `createAdminAuth()` → `createApp()`.

## Trust boundaries

- **Public**: catalogue, departments, sanitised public store config, legal
  pages, order creation, order tracking, proof upload.
- **Administrator**: every other order/catalogue/settings mutation, payment
  confirmation, proof download, inventory export, backups/restores.
- Raw `storeConfig` (including banking) and `backupRuns`/`backupArchives` are
  server-only; no browser client reads them.
- Admin access requires a **verified** Firebase email in `ADMIN_EMAILS` or an
  `admins/{uid}` document with `role: admin` / `active: true`.
- Firestore rules deny all client writes and all private reads.

## Server modules

| Path | Responsibility |
| --- | --- |
| `server/app.ts` | Express routes, rate limits, upload handling, JSON errors |
| `server/services/orders.ts` | Order creation, authoritative pricing, payments, proofs, audit, numbering |
| `server/services/catalogue.ts` | Bootstrap, catalogue/settings writes, inventory, seeding, quotes/newsletter |
| `server/adminAuth.ts` | ID-token verification and administrator decision |
| `server/logger.ts` | Structured JSON logs, correlation IDs, redaction/scrubbing |
| `server/backupArchive.ts` | Private encrypted archives, scheduler, retention, verify/restore |
| `server/firebaseAdmin.ts` | Admin SDK initialisation (ADC / service account / emulator) |
| `server/fileStorage.ts` | Local-disk or Cloud Storage uploads |
| `server/store/*` | Document-store contract, Firestore adapter, local adapter, `cleanData` |
| `server/security.ts` | Rate limiter, MIME sniffing, hashing, filename sanitising |

## Order lifecycle

1. `POST /api/orders/validate` first runs the server-side checkout readiness
   gate. Missing seller, banking, operations, POPIA or legal configuration
   blocks the order (`503`) before any write; catalogue browsing is unaffected.
   Simulated orders are possible only in the non-production local test mode and
   are marked `isSample`. Totals are then recomputed from stored products;
   client prices and totals are ignored. `balanceRemaining` starts at the full
   total.
2. The order starts at `Awaiting Deposit`.
3. `POST /api/uploads/proof` stores the file and moves the order to
   `Awaiting Deposit Verification` / `Balance Verification`. It never confirms
   payment and never changes `amountPaid`.
4. `POST /api/admin/orders/:id/payments` (administrator only) records a verified
   payment, updates `amountPaid`/`balanceRemaining`, and may complete the order.
5. Customer tracking returns a masked DTO: no address, supplier cost, internal
   notes, audit/payment internals or full email. Administrators fetch proofs
   with authenticated `POST /api/admin/proofs/download`; tokens never appear in
   URLs.

Order detail data is split into subcollections:
`orders/{id}/proofs`, `orders/{id}/payments`, `orders/{id}/auditLogs`.

## Tests

- `npm test` — commerce maths, security helpers, admin decisions, order service,
  API routes, and Firestore rules (rules tests skip without the emulator).
- `npm run test:rules` — Firestore rules against the emulator (requires Java 21+).
