# Environment

Copy `.env.example` to `.env` for local development. Never commit real secrets.
The app reads environment variables through `server/config.ts` and
`server/firebaseAdmin.ts`.

## Runtime

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` serves `dist/` and requires Firestore |
| `PORT` | `3000` | Express listening port |
| `APP_URL` | — | Public URL used in generated links/messages |
| `DISABLE_HMR` | `false` | Disable Vite HMR in development |

## Store backend

| Variable | Default | Purpose |
| --- | --- | --- |
| `STORE_BACKEND` | — | `local` forces the file-backed store in development/tests. Ignored in production. |
| `DATA_DIR` | `./server-data` | Local store and uploads. Contains customer data; keep ignored. |

## Firebase / Firestore

| Variable | Purpose |
| --- | --- |
| `FIREBASE_PROJECT_ID` | Project id (falls back to `firebase-applet-config.json`) |
| `FIRESTORE_DATABASE_ID` | Non-default Firestore database id |
| `UPLOAD_BUCKET` | Cloud Storage bucket for uploads. Unset + local backend = disk |
| `UPLOAD_STORAGE` | `firestore` keeps uploads in Firestore (no bucket needed); `local` forces disk |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Service-account JSON (single line, non-Google environments) |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | Path to a service-account JSON file |
| `FIRESTORE_EMULATOR_HOST` | Point the Admin SDK at the local emulator, e.g. `127.0.0.1:8080` |
| `ADMIN_EMAILS` | Comma-separated verified emails allowed into `/admin` |

On Google Cloud (Cloud Run, GCE) omit both service-account variables and rely on
the attached service account (Application Default Credentials).

## Optional integrations

| Variable | Purpose |
| --- | --- |
| `EMAIL_PROVIDER` / `EMAIL_API_KEY` / `EMAIL_FROM_ADDRESS` | Transactional email (`resend`, `smtp`, `none`) |
| `WHATSAPP_CLOUD_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp Cloud API (future) |
| `INVENTORY_WEBHOOK_SECRET` | Shared secret for inventory sync webhooks |
| `YOCO_SECRET_KEY`, `PAYFAST_*`, `OZOW_*` | Future payment gateways (inactive; EFT is authoritative) |

## Local development

```bash
npm install
cp .env.example .env
# Either configure Firebase credentials, set FIRESTORE_EMULATOR_HOST, or use:
STORE_BACKEND=local npm run dev
```

With `STORE_BACKEND=local`, orders and uploads are written under `DATA_DIR`
(default `./server-data/`), which is git-ignored.

## Production

```bash
npm ci
npm run build
NODE_ENV=production npm start
```

Production refuses to start if Firebase Admin/Firestore is unavailable. It also
ignores `STORE_BACKEND=local` so orders can never land on a container disk.

## Security notes

- `server-data/` (orders, proofs, uploads) and `.env` are git-ignored.
- Administrator access requires a verified Google email; being signed in is not
  enough.
- The public Firebase web config (`firebase-applet-config.json`) contains only
  public client identifiers, never server credentials.
