# Encrypted backup and restore (owner guide)

Backups are **private administrator-only** exports. Nothing is stored publicly
or in the repository. The export is encrypted in the browser/API with
AES-256-GCM using a key derived from your passphrase with scrypt. XL Media
never stores or can recover the passphrase.

## What is included

- Products, departments, product supplier costs, suppliers, email templates,
  quote requests, admin records.
- Store settings: public seller/contact/legal/banking/integrations config, and
  system flags.
- Legal pages (including POPIA/PAIA content) and newsletter subscribers plus
  suppression records.
- Orders with their `proofs`, `payments` and `auditLogs` subcollections.
- Order lookups, numbering counters, idempotency records, admin audit logs.
- Firestore-stored upload blobs and chunks (product images and proof-of-payment
  files when `UPLOAD_STORAGE=firestore`). Local-disk upload files in a
  development store are not part of Firestore document backup.

## Export (on phone or PC)

1. Sign in at `/#/admin` as an allowlisted administrator.
2. Open **Backup & Restore**.
3. Enter a passphrase of at least 12 characters. Use a long unique phrase and
   keep it in a password manager, **separate from the backup file**.
4. Press **Download encrypted backup**. The file is named
   `xl-media-backup-YYYY-MM-DD.json` and contains only an encrypted envelope.
5. Store the file privately (encrypted storage/offline drive). Anyone with both
   the file and the passphrase can read customer data. Do not email it to
   yourself unencrypted or commit it to Git.

## Validate before restoring (dry run)

1. In **Backup & Restore → 2. Validate a backup file (dry run)**, choose the
   encrypted JSON file and enter its passphrase.
2. Press **Validate backup (dry run)**. This decrypts in memory, checks the
   allowed document paths and reports total/existing/new documents and
   per-collection counts. It writes **nothing** to live data.

## Restore (explicit confirmation required)

1. Only restore after a successful dry run of the same file.
2. Type exactly `RESTORE XL MEDIA` in the confirmation field.
3. Press **Restore validated backup**.
4. Behaviour:
   - Writes only the documents contained in the validated backup.
   - Matching live documents are replaced with backup values.
   - Newer live documents that are not in the backup are **not deleted** (no
     bulk delete or silent wipe).
   - Requires an exact confirmation phrase; a wrong phrase changes nothing.
5. Take a fresh encrypted export **before** any restore so you can recover the
   current state if needed.

## Security notes

- All `/api/admin/backup/*` routes require administrator Bearer authentication.
- Backup routes use a separate 64MB JSON body limit; ordinary API routes remain
  at 8MB.
- Restore only accepts known collections/subcollections and rejects path
  traversal or unknown document paths.
- Test restores on a local/isolated store or staging project first. Never run
  destructive experiments against live production data.
