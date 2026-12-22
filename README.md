# XL Media Store

Single-tenant South African gifting and linen store: React + Vite storefront, an
Express API, and Firestore as the authoritative database. Payments are manual
EFT with administrator verification; no card gateway is active.

## Requirements

- Node.js 22+
- A Firebase project with Firestore and (optionally) Cloud Storage
- Java 21+ only if you want to run the Firestore rules-emulator tests

## Scripts

```bash
npm install                 # install dependencies
npm run dev                 # Express API + Vite middleware on http://localhost:3000
npm run build               # build the storefront into dist/
NODE_ENV=production npm start   # serve dist/ + API from Express
npm test                    # unit and API tests (rules tests skip without an emulator)
npm run test:rules          # Firestore rules tests via the emulator (needs Java 21+)
npm run lint                # TypeScript project check
npm run migrate:dry         # report legacy JSON data that would be migrated
npm run migrate:apply       # migrate legacy JSON into the configured store
```

## Architecture

See [docs/architecture.md](docs/architecture.md), [docs/environment.md](docs/environment.md),
[docs/firebase.md](docs/firebase.md), [docs/cloud-run.md](docs/cloud-run.md), [docs/render.md](docs/render.md) (free tier),
[docs/backup-restore.md](docs/backup-restore.md), [docs/mobile-compatibility.md](docs/mobile-compatibility.md)
and the [docs/go-live.md](docs/go-live.md) runbook for the first live deployment.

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

Automated coverage exists for ordering, payment and authorisation invariants.
The Firestore rules tests pass against the local emulator (8 cases), and a
`NODE_ENV=production` run served the built storefront and the API with Firestore
as the store. The production server refuses to start when Firestore credentials
are missing.

What is **not** verified yet: a live Firebase project (real Firestore data,
Google sign-in, real service-account credentials), the Cloud Run deployment, and
the JSON-to-Firestore migration against a real database. Do those on the target
project before real customer orders are enabled.
