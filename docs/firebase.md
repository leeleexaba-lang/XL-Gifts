# Firebase

The project uses Firebase Auth (Google Sign-In) and Firestore. Cloud Storage is
optional but recommended for proof/product uploads in production.

## Project

- Project id: `supple-axle-mc9s2` (`.firebaserc` default)
- Web config: `firebase-applet-config.json` (public client identifiers only)
- Firestore config: `firebase.json` → `firestore.rules`, `firestore.indexes.json`

## Security model

`firestore.rules` follows one rule: **the browser never writes to Firestore**.

- Client writes are denied everywhere.
- Public reads are limited to catalogue data (`departments`, `products`,
  `legalPages`) as needed by the storefront. All `storeConfig` documents are
  server-only; the browser receives a sanitised public DTO from
  `GET /api/store/bootstrap`, never the raw config or banking document.
- Orders, proofs, payments, lookups, suppliers, costs, `backupRuns` and
  `backupArchives` are server-only and read/written with the Admin SDK, which
  bypasses rules.

## Administrator access

An administrator must:

1. Sign in with Google through Firebase Auth.
2. Have a **verified** email.
3. Appear in `ADMIN_EMAILS` **or** have an `admins/{uid}` document with
   `role: "admin"` or `active: true`.

The API verifies the Firebase ID token on every admin request. A signed-in
Google account without these claims receives `403`.

To grant an administrator, either add their email to `ADMIN_EMAILS` or create:

```
admins/{uid} = { role: "admin", active: true }
```

## Server credentials

The Admin SDK needs credentials. Choose one:

- **Google Cloud**: attach a service account to the runtime (ADC). No env vars.
- **Elsewhere**: set `FIREBASE_SERVICE_ACCOUNT_JSON` or
  `FIREBASE_SERVICE_ACCOUNT_PATH`.
- **Local**: set `FIRESTORE_EMULATOR_HOST` and run the emulator.

Without credentials in development the app falls back to the local file store;
in production it refuses to start.

## Deploy rules and indexes

```bash
firebase deploy --only firestore:rules,firestore:indexes --project supple-axle-mc9s2
```

## Emulator and rules tests

`firebase.json` configures the Firestore emulator on `127.0.0.1:8080`.

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run dev
npm run test:rules     # requires Java 21+
```

`npm test` runs the rules suite only when an emulator is available; otherwise it
skips those tests. Do not report skipped emulator tests as passed.

## Local data migration

Legacy JSON state in `server-data/store.json` can be migrated with:

```bash
npm run migrate:dry     # report only
npm run migrate:apply   # write missing documents (never overwrites)
```

The script writes a timestamped backup first and never deletes anything. Review
the dry run before applying, especially order history and uploaded proof files.
