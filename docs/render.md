# Render (free tier)

This is the no-billing deployment path. The Express app runs on Render's free
web service, all durable state stays in Firestore, and proof-of-payment files
are stored in Firestore as chunked base64 documents instead of Cloud Storage.

```
Browser → Render (Express + built SPA) → Firestore (data + upload blobs)
```

## What you need

- A free [Render](https://render.com) account (GitHub sign-in, no card)
- The repository pushed to GitHub (it already is)
- The Google credential file for the account that can read/write Firestore
  (`~/.config/gcloud/application_default_credentials.json` on this machine)

> The credential is an OAuth refresh token for `leeleexaba@gmail.com`. Treat it
> like a password. Revoke it (Google Account → Security → Third-party access, or
> `firebase logout`) when you move to a billed Cloud Run deployment.

## First deploy

1. In Render: **New → Blueprint**, connect the GitHub repo, and select `main`.
   Render reads `render.yaml`.
2. Create the **Secret File** named `adc.json`:
   - Render service → **Environment → Secret Files → Add**
   - Filename: `adc.json`
   - Contents: the JSON from `~/.config/gcloud/application_default_credentials.json`
   - It mounts at `/etc/secrets/adc.json` (already referenced by `render.yaml`).
3. Set the dashboard-managed variable:
   - `ADMIN_EMAILS` — the verified Google email(s) allowed into `/admin`
   - `APP_URL` is set in `render.yaml` to `https://gifts.xlmedia.co.za`;
     update it there if the store hostname changes.
   - Optional scheduled backups: set `BACKUP_PASSPHRASE` (≥12 characters) and
     `BACKUP_SCHEDULE_ENABLED=true` in the dashboard. Never commit the
     passphrase. Free-tier sleep can delay scheduled runs, so also keep
     downloaded encrypted archives (see `docs/backup-restore.md`).
   - `CHECKOUT_TEST_MODE` is fixed to `false` in `render.yaml`; production never
     permits simulated orders.
4. Deploy. The build runs `npm ci --include=dev && npm run build`; the service
   starts with `npm start` and reports healthy at `/api/health`.
5. In **Firebase Console → Authentication → Settings → Authorized domains**, make
   sure both `xl-media-store.onrender.com` and `gifts.xlmedia.co.za` are
   present. Google admin sign-in fails without the hostname the admin is
   actually browsing to.

## Custom domain (`gifts.xlmedia.co.za`)

The production store hostname is **https://gifts.xlmedia.co.za**. The existing
marketing site at `www.xlmedia.co.za` stays untouched; only the `gifts`
subdomain points at the store.

1. Render: **xl-media-store → Settings → Custom Domains → Add Custom Domain**
   and enter `gifts.xlmedia.co.za`. Wait for Render to show the domain as
   verified and its TLS certificate as issued.
2. DNS (Cloudflare zone `xlmedia.co.za`): add one record:

   | Type  | Name  | Target                        | Proxy status |
   |-------|-------|-------------------------------|--------------|
   | CNAME | gifts | `xl-media-store.onrender.com` | DNS only     |

   Use **DNS only** (grey cloud) for the store record. Do not edit or delete the
   existing `www` or apex records that serve the marketing site.
3. Keep the domain in Firebase Authentication → Authorized domains.
4. Verify HTTPS, API health and the storefront from the custom hostname:

```bash
curl https://gifts.xlmedia.co.za/api/health
# { "ok": true, "service": "xl-media-store", "storeBackend": "firestore" }
```

The Render `.onrender.com` hostname remains available as a fallback. The
`APP_URL` variable is the canonical public URL used in generated links.

## Verify

```bash
curl https://gifts.xlmedia.co.za/api/health
# { "ok": true, "service": "xl-media-store", "storeBackend": "firestore" }
```

Then browse the storefront. Checkout is **intentionally blocked** until the
owner has configured seller, banking, operations and legal/POPIA details in
Admin → Settings; the API refuses to create real orders until then. Once
configured, place a low-value test order and upload a proof. It must move the
order to a *verification* state and must **not** mark it paid.

Security headers, logging, CSP exceptions and the checkout gate are documented
in `docs/security.md`.

## Limits of the free tier

- The service sleeps after inactivity; the first request can take 30–60 s.
- Firestore free quota: 1 GiB storage, 20k writes/day. A proof upload is a
  handful of writes, so this suits a low-volume store but not heavy traffic.
- Render's free instance has limited CPU/RAM; image-heavy admin screens may be
  slow.
- Private stored backup archives consume the same Firestore free quota. Keep
  `BACKUP_RETENTION_COUNT` small (for example 3–7) and download an encrypted
  copy before major changes.
- No transactional email is sent (draft-only mode) until an email provider is
  configured.

## Moving to Cloud Run later

When billing is available, the same code runs unchanged on Cloud Run with
`UPLOAD_BUCKET` set (Cloud Storage). Remove `UPLOAD_STORAGE=firestore`, deploy
per `docs/cloud-run.md`, and revoke the Render credential.
