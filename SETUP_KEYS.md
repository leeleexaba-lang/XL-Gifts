# XL Media Store — Open-Code Key & Store Setup Guide

Your store is already built and ready to run in Phase 1 (manual South African EFT deposits, draft-only notification templates, and starter sample catalogue). Add real credentials and business details whenever you are ready.

> **Security rule:** Never hardcode secret keys, passwords, or webhook tokens inside source code or commit a `.env` file to version control (`.env` is listed in `.gitignore`).

---

## 1. Environment Variables & API Keys

Copy `.env.example` to a local `.env` file (when self-hosting) **or** enter the same variable names in your hosting platform's **Secrets / Environment Variables** panel, then restart the server (`npm run dev` or `npm start`).

| Variable | Required? | Purpose |
| --- | --- | --- |
| `APP_URL` | Hosted auto | Public URL of the deployed store. |
| `PORT` | Optional | Listening port (defaults to `3000`). |
| `NODE_ENV` | Hosted | Set to `production` on the host. Production serves `dist/` and requires Firestore. |
| `STORE_BACKEND` | Optional | `local` forces the file-backed dev store. Ignored in production. |
| `FIREBASE_PROJECT_ID` | Optional | Firebase project id (falls back to `firebase-applet-config.json`). |
| `FIRESTORE_DATABASE_ID` | Optional | Non-default Firestore database id. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Server only | Service-account JSON on one line. Not needed on Cloud Run (ADC). |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | Server only | Path to the service-account JSON file. |
| `ADMIN_EMAILS` | Required | Comma-separated verified Google emails allowed into `/admin`. Extra admins can also get an `admins/{uid}` document with `role: "admin"`. |
| `UPLOAD_BUCKET` | Optional | Cloud Storage bucket for proof/product uploads. Without it, uploads go to `DATA_DIR/uploads`. |
| `DATA_DIR` | Optional | Local disk location for the dev store and uploads (defaults to `./server-data`). |
| `EMAIL_PROVIDER` | Optional | Set to `resend` or `smtp` when ready to enable outbound email (default `none` keeps draft-only mode). |
| `EMAIL_API_KEY` | Optional | API key for your chosen email provider. |
| `EMAIL_FROM_ADDRESS` | Optional | Verified sender email address (e.g. `orders@yourdomain.co.za`). |
| `WHATSAPP_CLOUD_TOKEN` | Optional | Meta WhatsApp Business Cloud API token for future automated updates. |
| `WHATSAPP_PHONE_NUMBER_ID` | Optional | Meta WhatsApp phone number ID. |
| `YOCO_SECRET_KEY` | Future | Yoco card gateway secret key (Phase 1 keeps manual EFT active). |
| `PAYFAST_MERCHANT_ID` | Future | PayFast merchant ID. |
| `PAYFAST_MERCHANT_KEY` | Future | PayFast merchant key. |
| `PAYFAST_PASSPHRASE` | Future | PayFast passphrase for signature validation. |
| `OZOW_SITE_CODE` | Future | Ozow instant EFT site code. |
| `OZOW_PRIVATE_KEY` | Future | Ozow private key. |
| `INVENTORY_WEBHOOK_SECRET` | Optional | Shared secret sent in the `X-XL-Inventory-Secret` header for automated stock sync calls to `POST /api/webhooks/inventory`. |

> **Activating future payment gateways:** Adding gateway keys registers them as configured inside **Admin → Integrations**. Card/instant-EFT checkout remains inactive by default in Phase 1; wire live redirect/webhook handlers in `src/services/paymentAdapters.ts` and `server.ts` when you enable a provider.

---

## 2. Firebase Configuration & Security Rules

- Client Firebase project settings are stored in `firebase-applet-config.json` (these are public client identifiers, not private server secrets). If you migrate to a different Firebase project later, replace those values and redeploy `firestore.rules`.
- `firebase-admin` verifies ID tokens and writes all data on the server. The browser never writes to Firestore.
- Administrators sign in with Google. The server requires `email_verified === true` and an entry in `ADMIN_EMAILS` or an `admins/{uid}` document with `role: "admin"`. A signed-in Google account alone is not enough.
- Review and test database security rules before a broad public launch:
  ```bash
  npm run test:rules   # needs Java 21+ and the Firestore emulator
  ```
  See [docs/firebase.md](docs/firebase.md) for credential setup and rule details.

---

## 3. Business, Banking & Starter Catalogue Values

You can update these in **either** of two ways:

1. **No-code (recommended for live changes):** Open **Store Administrator Portal** (footer link or `#/admin`) and update:
   - **Store Settings:** Sole-proprietor legal seller name, contact email, WhatsApp/phone, delivery fee & free-delivery threshold, collection address, and EFT banking details (replaces the pre-launch placeholder warning).
   - **Products / Departments / Suppliers:** Replace or remove items marked *Sample* and record private supplier costs.
   - **Legal Pages & Templates:** Review the 7 South African/POPIA policy pages and 11 email/WhatsApp templates.
2. **In open code (for default seed values):** Edit `src/data/seedData.ts` before initializing a fresh deployment.
