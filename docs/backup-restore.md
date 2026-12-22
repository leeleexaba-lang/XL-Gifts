# Backup and restore (owner guide)

Backups are **private administrator-only** exports. Nothing is stored publicly
or in the repository. Each archive is encrypted with AES-256-GCM using a key
derived from your passphrase with scrypt. XL Media never stores or can recover
the passphrase.

There are two ways to keep a backup:

1. **Private stored archive (recommended on Render).** The server encrypts the
   snapshot and keeps it in private Firestore collections (`backupArchives`,
   `backupRuns`, and `backupArchives/{id}/chunks`). It is never publicly
   readable, and it can be verified and restored later from Admin without
   downloading a file.
2. **Downloaded file.** The encrypted envelope is downloaded to your device and
   stored privately by you.

Both contain the same encrypted payload. Neither path is a substitute for
off-site copies: keep at least one downloaded encrypted file somewhere separate
from Render/Firestore.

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
  files when `UPLOAD_STORAGE=firestore`).

Not included:

- `backupRuns`, `backupArchives` and their chunks are excluded from the payload
  and from the restore allowlist, so a restore never overwrites the backup
  history itself.
- Local-disk upload files (`DATA_DIR/uploads`) in a development store are not
  part of the Firestore document backup. Production uses
  `UPLOAD_STORAGE=firestore`, so live product images and proofs are included.
- Render Secret Files, environment variables and the Google credential are
  configuration, not store data. Back them up in a password manager.

## Manual export / stored archive (on phone or PC)

1. Sign in at `/#/admin` as an allowlisted administrator.
2. Open **Backup & Restore**.
3. Enter a passphrase of at least 12 characters. Use a long unique phrase kept
   in a password manager, **separate from the backup**.
4. Choose one:
   - **Create private stored archive** — encrypts and stores the archive in
     Firestore. It appears in the archive list with its date, size, document
     count and integrity status.
   - **Download encrypted backup** — creates the archive and downloads
     `xl-media-backup-YYYY-MM-DD.json` (an encrypted envelope only).
5. Store any downloaded file privately (encrypted storage/offline drive). Anyone
   with both the file and the passphrase can read customer data. Do not email it
   unencrypted or commit it to Git.

## Scheduled backups (optional)

Scheduled backups are driven by environment variables and run inside the web
service:

| Variable | Default | Meaning |
| --- | --- | --- |
| `BACKUP_SCHEDULE_ENABLED` | off | `true` / `1` / `yes` enables the scheduler |
| `BACKUP_PASSPHRASE` | — | Passphrase used for scheduled archives (minimum 12 characters) |
| `BACKUP_INTERVAL_HOURS` | `24` | Minimum hours between scheduled runs (1–720) |
| `BACKUP_RETENTION_COUNT` | `7` | Number of newest archives to keep (1–100) |

Behaviour and limits:

- The scheduler runs at most once per interval. On startup the server also runs
  a due-check and reconciles runs that were interrupted mid-write.
- If the scheduler is enabled but the passphrase is missing/short, a **failed**
  run is recorded so the problem is visible in Admin; nothing is silently
  skipped.
- Retention cleanup deletes the oldest archives beyond `BACKUP_RETENTION_COUNT`.
  Old run records are also trimmed. This is deliberate: storage is not unbounded.
- **Render free tier sleeps when idle.** Timers only fire while the instance is
  awake, so a "daily" schedule can be delayed until the next visit. Do not treat
  scheduled backups alone as sufficient. Keep a downloaded encrypted archive and
  create a fresh one before risky changes.
- The passphrase is held only in the process environment. Losing it makes every
  scheduled archive permanently unreadable.

## Backup status and integrity

Admin → Backup & Restore shows:

- the current schedule configuration (enabled, interval, retention, whether a
  passphrase is configured — never the passphrase itself);
- recent runs with `running`, `completed`, `failed` or `incomplete` status,
  start/completion time, document count and archive reference;
- stored archives with creation time, size and integrity state.

Every stored archive records a SHA-256 integrity hash over the envelope metadata
and ciphertext. **Verify** re-reads the chunks, checks the hash, decrypts in
memory and performs a dry run. A hash mismatch, missing chunk or wrong passphrase
fails the verification instead of silently restoring damaged data.

## Validate before restoring (dry run)

For a stored archive: press **Verify** and enter the passphrase. For a file: use
**2. Validate a backup file (dry run)**. Both decrypt in memory, check allowed
document paths and report total/existing/new documents and per-collection
counts. They write **nothing** to live data.

## Restore (explicit confirmation required)

1. Only restore after a successful verify/dry run of the same archive.
2. Type exactly `RESTORE XL MEDIA` in the confirmation field.
3. Press restore.
4. Behaviour:
   - Writes only the documents contained in the validated backup.
   - Matching live documents are replaced with backup values.
   - Newer live documents that are not in the backup are **not deleted** (no
     bulk delete or silent wipe).
   - Requires the exact confirmation phrase; a wrong phrase changes nothing.
   - Restores are logged and audited (document counts only, no customer data).
5. Take a fresh encrypted export **before** any restore so you can recover the
   current state if needed.

## Restore rehearsal in a separate environment

Do not practise restores on live production data.

1. Export a current encrypted archive from the live store (or use a recent one).
2. Run the app locally with a **separate** store:
   `STORE_BACKEND=local DATA_DIR=./server-data-restore-rehearsal npm run dev`.
   Never point the rehearsal at the production Firestore project.
3. Sign in as an admin, open Backup & Restore, validate the file, type the
   confirmation phrase and restore.
4. Check that products, orders, order lookups/counters and legal pages match the
   backup, and that order/proof relationships still resolve.
5. Delete the rehearsal `DATA_DIR` afterwards; it contains customer data.
6. Record the date and result. Do not claim backups are proven until at least
   one backup and one restore rehearsal have actually succeeded.

## Security notes

- All `/api/admin/backup/*` routes require administrator Bearer authentication.
- Backup routes use a separate 64MB JSON body limit; ordinary API routes remain
  at 8MB.
- Restore only accepts known collections/subcollections and rejects path
  traversal or unknown document paths.
- `backupRuns`/`backupArchives` are denied to all browser clients by Firestore
  rules.
- Logs record backup events and counts, never passphrases, ciphertext or
  customer records.
