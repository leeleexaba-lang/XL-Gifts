# XL Media Store

Single-tenant South African gifting and linen store: React + Vite storefront, an
Express API, and Firestore as the authoritative database. Payments are manual
EFT with administrator verification; no card gateway is active.

## Requirements

- Node.js 22+
- A Firebase project with Firestore and (optionally) Cloud Storage
- Java 11+ only if you want to run the Firestore rules-emulator tests

## Scripts

```bash
npm install                 # install dependencies
npm run dev                 # Express API + Vite middleware on http://localhost:3000
npm run build               # build the storefront into dist/
NODE_ENV=production npm start   # serve dist/ + API from Express
npm test                    # unit and API tests (rules tests skip without an emulator)
npm run test:rules          # Firestore rules tests via the emulator (needs Java)
npm run lint                # TypeScript project check
npm run migrate:dry         # report legacy JSON data that would be migrated
npm run migrate:apply       # migrate legacy JSON into the configured store
```

## Architecture

See [docs/architecture.md](docs/architecture.md), [docs/environment.md](docs/environment.md),
[docs/firebase.md](docs/firebase.md) and [docs/cloud-run.md](docs/cloud-run.md).

In short:

- All reads and writes go through the Express API. The browser never writes to
  Firestore; `firestore.rules` denies every client write.
- Order creation, payment recording and audit logging run in Firestore
  transactions. Order references use `XL-XXXXXX`, allocated from
  `counters/orders` with an `orderNumbers/{ref}` uniqueness backstop, so a
  restart, redeploy or extra Cloud Run instance cannot duplicate a reference.
- Administrators sign in with Google. The server verifies the Firebase ID token
  and requires a verified email that is either on `ADMIN_EMAILS` or has an
  `admins/{uid}` document with `role: "admin"`. A signed-in Google account alone
  is not enough.
- Production refuses to start without Firestore: `server-data/store.json` and the
  file-backed dev store are development-only.

## Data safety

`server-data/store.json` is legacy local data. Migration copies it to a
timestamped backup under `server-data/backups/` before writing anything, defaults
to a dry run, and never overwrites an existing document or deletes data.

## Status

This repository has automated coverage for ordering, payment and authorisation
invariants, and runs against Firestore in production. Live Firestore
integration, Google sign-in and the rules emulator have **not** been exercised on
this machine (no service-account credentials and no Java runtime), so deployment
still requires an end-to-end verification pass in the target project.
