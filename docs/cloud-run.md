# Cloud Run

The app is a standard Node.js service: Express serves the API and (in
production) the built storefront from `dist/`.

## Prerequisites

- A Google Cloud project with Firestore enabled
- A Cloud Storage bucket for uploads (or accept local disk for a throwaway demo)
- The Cloud Run service account with `roles/datastore.user` and, if uploads are
  enabled, `roles/storage.objectAdmin` on the bucket

## Deploy

From the repository root:

```bash
gcloud run deploy xl-media-store \
  --source . \
  --region africa-south1 \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production,ADMIN_EMAILS=owner@example.com
```

Cloud Run's Node buildpack installs dependencies, runs `npm run build` when a
`build` script exists, and starts the service with `npm start`.

Do **not** set `STORE_BACKEND=local` in production; it is ignored, but leaving it
out avoids confusion.

## Configuration

Set at minimum:

| Variable | Notes |
| --- | --- |
| `NODE_ENV=production` | Serves `dist/` and requires Firestore |
| `ADMIN_EMAILS` | Verified administrator email(s) |
| `FIREBASE_PROJECT_ID` | Optional if ADC project is correct |
| `FIRESTORE_DATABASE_ID` | Only for a non-default database |
| `UPLOAD_BUCKET` | Bucket name for proof/product uploads |
| `APP_URL` | Public service URL |

Credentials come from the attached service account (ADC); do not bake service
account JSON into the image.

## Health check

`GET /api/health` returns:

```json
{ "ok": true, "service": "xl-media-store", "storeBackend": "firestore" }
```

Configure the Cloud Run health check to use this path.

## Uploads

With `UPLOAD_BUCKET` set, proofs and product images go to Cloud Storage. Without
it, the API writes to the container filesystem, which is **ephemeral** on Cloud
Run — configure a bucket before going live.

## Data

Firestore is the source of truth. There is no database migration on deploy. If
you are moving from the legacy JSON store, run `npm run migrate:dry`, review, and
only then `npm run migrate:apply` from a machine with the right credentials.
