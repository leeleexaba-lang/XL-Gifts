# Go-live runbook

Short checklist for the first real deployment to the live Firebase project and
Cloud Run. Do the steps in this order. Do not enable real customer orders until
step 7 passes.

## 1. What you must create or supply

**Google Cloud / Firebase**

- [ ] A Google Cloud project with billing enabled (Cloud Run needs it). Current
      project id: `supple-axle-mc9s2`.
- [ ] Firestore database enabled. Use the same database id as
      `firebase-applet-config.json` (`FIRESTORE_DATABASE_ID`), or set
      `FIRESTORE_DATABASE_ID` to the one you create.
- [ ] A Cloud Storage bucket for uploads. Recommended: the existing
      `supple-axle-mc9s2.firebasestorage.app`, or a new bucket you name in
      `UPLOAD_BUCKET`.
- [ ] Firebase Authentication with the **Google** sign-in provider enabled, and
      the `.firebaserc` project selected (`firebase use supple-axle-mc9s2`).
- [ ] A runtime service account for Cloud Run with:
      `roles/datastore.user` on the project, and `roles/storage.objectAdmin` on
      the upload bucket.

**Values you supply**

- [ ] `ADMIN_EMAILS`: the verified Google address of every administrator. The
      store owner's address is used only when this is unset, so set it.
- [ ] `APP_URL`: the public Cloud Run URL, after the first deploy.
- [ ] Optional extra admins: an `admins/{uid}` document with
      `role: "admin"` or `active: true`. Add these only through the Firebase
      console, never from the browser.

**On the machine that runs the migration**

- [ ] The repository and `server-data/store.json` plus `server-data/uploads/`.
- [ ] A service-account key with Firestore and Storage write access, supplied as
      `FIREBASE_SERVICE_ACCOUNT_PATH` (or `FIREBASE_SERVICE_ACCOUNT_JSON`).
      Keep the file out of the repository.

## 2. Deploy the security rules and indexes

```bash
firebase login
firebase use supple-axle-mc9s2
firebase deploy --only firestore:rules,firestore:indexes
```

The rules deny all browser writes. The API writes with the Admin SDK, which
skips the rules.

## 3. Migrate the local JSON data

Run this from the machine that has the legacy data and the service-account key.
Read `docs/firebase.md` for credential details.

```bash
export FIREBASE_SERVICE_ACCOUNT_PATH=/safe/path/service-account.json
npm run migrate:dry
```

Read the whole report. Check four things:

- Every expected order appears (`orders/...`, one line per order).
- `counters/orders` is the highest existing `XL-######` number.
- The proof file list matches the files in `server-data/uploads/proofs/`.
- Nothing says `skip ... (already exists)` that should be new.

Then apply:

```bash
npm run migrate:apply
```

The script writes a timestamped backup to `server-data/backups/` first, never
overwrites an existing document or file, never deletes anything, and copies the
proof files into the upload bucket. It also reconciles `counters/orders` with the
orders it finds and never lowers it.

## 4. Deploy to Cloud Run

```bash
gcloud run deploy xl-media-store \
  --source . \
  --region africa-south1 \
  --allow-unauthenticated \
  --service-account xl-runtime@supple-axle-mc9s2.iam.gserviceaccount.com \
  --set-env-vars NODE_ENV=production,ADMIN_EMAILS=owner@example.com,FIREBASE_PROJECT_ID=supple-axle-mc9s2,UPLOAD_BUCKET=supple-axle-mc9s2.firebasestorage.app
```

Add `FIRESTORE_DATABASE_ID` only if you use a non-default database. Do not set
`STORE_BACKEND=local`: production ignores it, and Firestore is always the store.

The buildpack installs dependencies, runs `npm run build`, and starts the service
with `npm start`, which serves `dist/` and the API.

After the first deploy, copy the service URL into `APP_URL` and set the Cloud Run
health check to `GET /api/health`. It must answer:

```json
{ "ok": true, "service": "xl-media-store", "storeBackend": "firestore" }
```

If the service stops at startup with a `[fatal]` message such as
`Firestore is not reachable` or `Could not load the default credentials`, the
runtime service account, credentials or database id is wrong. The service refuses
to start rather than write orders to a disk that disappears.

## 5. Check the deployed site

- [ ] `https://<service-url>/` loads the storefront.
- [ ] `https://<service-url>/api/store/bootstrap` returns products and legal
      pages.
- [ ] The catalogue shows your real products, not the sample items.
- [ ] Legal pages and banking details are your real ones.

## 6. Check Google sign-in as administrator

1. Open `https://<service-url>/#/admin`.
2. Sign in with the Google account that is in `ADMIN_EMAILS`.
3. The dashboard must load the order list, including migrated orders.

Then check the refusal path, because this is the risk that matters:

4. Open the same page in a private window and sign in with a Google account that
   is **not** in `ADMIN_EMAILS` and has no `admins/{uid}` document.
5. Expect "not authorised" and no data. If this account gets in, stop: remove the
   address from the allowlist, redeploy, and investigate before going further.

You can also check without a browser:

```bash
# no token: must be 401
curl -i https://<service-url>/api/admin/state
```

A request with a valid token from a non-admin account must return 403.

All administrators must have a verified email address. Signing in with Google is
not enough on its own.

## 7. Final checks before real customer orders

- [ ] Place one test order yourself. Confirm the reference is the next number
      after the migrated ones (`XL-000002` if `XL-000001` was migrated).
- [ ] Upload a proof of payment to that order, then open it in the admin
      dashboard.
- [ ] Confirm the order does not show as paid until an admin records the payment.
- [ ] Confirm the customer tracking page shows no address, cost or internal note.
- [ ] Export the inventory CSV once and check the totals.

Keep or discard that test order deliberately. Do not delete migrated history.

## 8. If the JSON migration goes wrong

Nothing is destructive, so recovery is calm. Work out which case applies.

**The dry run looks wrong (before `--apply`)**
Fix the source or the credentials and run `npm run migrate:dry` again. Nothing
was written, and `server-data/store.json` is never modified.

**The apply stopped with an error**
Re-run `npm run migrate:apply`. Documents that already exist are skipped, so a
second run finishes the remaining work. Fix the credentials error first if that
was the cause.

**Wrong documents were written**
The script only writes documents that did not exist. The readable backup of the
original data is at `server-data/backups/store-<timestamp>.json`. Do not delete
Firestore documents on your own. First list the wrong document paths, take an
export, then remove them in the Firebase console only with the owner's approval,
and run the migration again.

**Proof files did not arrive**
Check the `Upload target:` line in the report. Without `UPLOAD_BUCKET` the files
go to local disk, which is lost on Cloud Run. Set the bucket, then re-run
`npm run migrate:apply`; existing files are skipped, missing ones are copied.

**Order numbers look wrong**
Run `npm run migrate:apply` once more. At the end it reconciles
`counters/orders` with the highest order number in the database and never lowers
it. A customer-visible number is never changed.

**You must go back to the old state**
The JSON file is still intact and the backup is a full copy. The database change
was additive, so pointing the app at the old file store is enough to compare
(`STORE_BACKEND=local npm run dev`). Do not point production at it.

## 9. After go-live

- Keep the backup files and the service-account key out of the repository.
- Add new administrators through `ADMIN_EMAILS` or `admins/{uid}`, then redeploy
  if you changed the environment variable.
- Refunds and payment confirmation stay manual. No card gateway is active.
