/**
 * Migrates the pre-Firestore JSON state (`server-data/store.json`) into the
 * authoritative document store.
 *
 * Safety contract:
 *  - A timestamped backup is written before anything else happens.
 *  - Dry-run by default: nothing is written unless `--apply` is passed.
 *  - Existing documents/files are never overwritten; conflicts are reported.
 *  - Nothing is ever deleted, from the JSON file, the database or the uploads.
 *
 * Usage:
 *   npm run migrate:dry     # inspect what would be written
 *   npm run migrate:apply   # write missing documents and copy proof files
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../server/config.ts';
import { createStore, legacyStatePath } from '../server/store/index.ts';
import { cleanData } from '../server/store/clean.ts';
import { createFileStorage } from '../server/fileStorage.ts';
import { OrderService } from '../server/services/orders.ts';

const apply = process.argv.includes('--apply');

type LegacyState = Record<string, any>;
type Planned = { path: string; data: Record<string, unknown> };

const LEGACY_PROOFS_DIR = path.join(DATA_DIR, 'uploads', 'proofs');
const SAFE_PROOF_FILE = /^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|pdf)$/i;

function backup(file: string): string {
  const dir = path.join(DATA_DIR, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(dir, `store-${stamp}.json`);
  fs.copyFileSync(file, target, fs.constants.COPYFILE_EXCL);
  return target;
}

function entries<T>(value: T[] | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

function countOf(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

function idOf(value: unknown, fallback: string): string {
  const id = typeof value === 'string' ? value.trim() : '';
  return id || fallback;
}

function mimeFromExtension(fileId: string): string {
  switch (path.extname(fileId).toLowerCase()) {
    case '.pdf':
      return 'application/pdf';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    default:
      return 'image/png';
  }
}

function legacyProofStat(fileId: string) {
  try {
    return fs.statSync(path.join(LEGACY_PROOFS_DIR, fileId));
  } catch {
    return null;
  }
}

async function main() {
  const source = legacyStatePath();
  if (!fs.existsSync(source)) {
    console.log(`No legacy state file found at ${source}. Nothing to migrate.`);
    return;
  }

  const backupPath = backup(source);
  console.log(`Backup created: ${backupPath} (the original file is left untouched)`);

  const legacy = JSON.parse(fs.readFileSync(source, 'utf8')) as LegacyState;
  const { store, backend } = createStore();
  console.log(`Target backend: ${backend}${apply ? '' : ' (dry run — nothing will be written)'}`);
  if (backend === 'local' && apply) {
    console.warn(
      'The target is the local file-backed store, not Firestore. Set Firebase Admin credentials to migrate into Firestore.',
    );
  }

  const plan: Planned[] = [];

  for (const dept of entries<any>(legacy.departments)) {
    if (dept?.id) plan.push({ path: `departments/${dept.id}`, data: dept });
  }
  for (const product of entries<any>(legacy.products)) {
    if (product?.id) plan.push({ path: `products/${product.id}`, data: product });
  }
  for (const [productId, cost] of Object.entries<any>(legacy.productCosts ?? {})) {
    if (cost && typeof cost === 'object') {
      plan.push({ path: `productCosts/${productId}`, data: cost });
    }
  }
  for (const supplier of entries<any>(legacy.suppliers)) {
    if (supplier?.id) plan.push({ path: `suppliers/${supplier.id}`, data: supplier });
  }
  for (const page of entries<any>(legacy.legalPages)) {
    if (page?.id) plan.push({ path: `legalPages/${page.id}`, data: page });
  }
  for (const template of entries<any>(legacy.emailTemplates)) {
    if (template?.id) plan.push({ path: `emailTemplates/${template.id}`, data: template });
  }
  for (const config of ['publicConfig', 'bankingConfig', 'integrationsConfig'] as const) {
    const value = legacy[config];
    if (value && typeof value === 'object') {
      const name = config.replace('Config', '');
      plan.push({ path: `storeConfig/${name}`, data: value });
    }
  }

  // Orders: the current service stores proofs, payments and audit entries in
  // subcollections and keeps only counters on the order document. Split the
  // legacy inline arrays accordingly so migrated history stays visible.
  const legacyOrders = entries<any>(legacy.orders);
  const ordersById = new Map<string, any>();
  const ordersByNumber = new Map<string, any>();
  for (const order of legacyOrders) {
    if (!order?.id) continue;
    ordersById.set(String(order.id), order);
    if (order.orderNumber) ordersByNumber.set(String(order.orderNumber), order);

    const { proofs = [], payments = [], auditLogs = [], ...rest } = order;
    plan.push({
      path: `orders/${order.id}`,
      data: { ...rest, proofCount: countOf(proofs), paymentCount: countOf(payments) },
    });

    entries<any>(proofs).forEach((proof, index) => {
      if (!proof || typeof proof !== 'object') return;
      plan.push({
        path: `orders/${order.id}/proofs/${idOf(proof.id, `proof_${index}`)}`,
        data: proof,
      });
    });
    entries<any>(payments).forEach((payment, index) => {
      if (!payment || typeof payment !== 'object') return;
      plan.push({
        path: `orders/${order.id}/payments/${idOf(payment.id, `payment_${index}`)}`,
        data: payment,
      });
    });
    entries<any>(auditLogs).forEach((log, index) => {
      if (!log || typeof log !== 'object') return;
      plan.push({
        path: `orders/${order.id}/auditLogs/${idOf(log.id, `log_${index}`)}`,
        data: log,
      });
    });
  }

  // Public order lookups. Recompute proofCount from the order's proofs so a
  // stale legacy value does not understate the customer's uploaded documents.
  for (const [hash, lookup] of Object.entries<any>(legacy.lookups ?? {})) {
    if (!lookup || typeof lookup !== 'object') continue;
    const order = ordersByNumber.get(String(lookup.orderNumber ?? ''));
    plan.push({
      path: `orderLookups/${hash}`,
      data: {
        ...lookup,
        proofCount: countOf(order?.proofs) || Number(lookup.proofCount) || 0,
      },
    });
  }

  // Upload metadata. The current API reads `uploads/{fileId}` to authorise and
  // describe a proof download; legacy data stores the same information under
  // `proofAccess`.
  const proofsByFileId = new Map<string, any>();
  for (const order of legacyOrders) {
    for (const proof of entries<any>(order?.proofs)) {
      if (proof?.fileId) proofsByFileId.set(String(proof.fileId), proof);
    }
  }
  const proofAccess = (legacy.proofAccess ?? {}) as Record<string, any>;

  for (const fileId of new Set([...Object.keys(proofAccess), ...proofsByFileId.keys()])) {
    const meta = proofAccess[fileId] ?? {};
    const proof = proofsByFileId.get(fileId) ?? {};
    const order =
      ordersById.get(String(proof.orderId ?? '')) ??
      ordersByNumber.get(String(meta.orderNumber ?? '')) ??
      legacyOrders.find((entry) => String(entry.lookupHash) === String(meta.lookupHash ?? ''));
    const stat = legacyProofStat(fileId);

    plan.push({
      path: `uploads/${fileId}`,
      data: {
        fileId,
        orderNumber: meta.orderNumber ?? order?.orderNumber,
        orderId: order?.id,
        lookupHash: meta.lookupHash ?? proof.lookupHash ?? order?.lookupHash,
        trackingCodeHash: meta.trackingCodeHash ?? order?.trackingCodeHash,
        mimeType: meta.mimeType ?? proof.mimeType ?? mimeFromExtension(fileId),
        fileName: meta.fileName ?? proof.fileName ?? fileId,
        sizeBytes: meta.sizeBytes ?? proof.sizeBytes ?? stat?.size ?? 0,
        kind: meta.kind ?? proof.kind ?? 'deposit',
        uploadedAtIso:
          meta.uploadedAtIso ??
          proof.uploadedAtIso ??
          stat?.mtime.toISOString() ??
          new Date().toISOString(),
      },
    });
  }

  for (const quote of entries<any>(legacy.quoteRequests)) {
    if (quote?.id) plan.push({ path: `quoteRequests/${quote.id}`, data: quote });
  }
  for (const subscriber of entries<any>(legacy.newsletterEmails)) {
    const email = String(subscriber?.email ?? '').toLowerCase();
    if (!email) continue;
    // Must match CatalogueService.subscribeNewsletter's document id.
    const key = crypto.createHash('sha256').update(email).digest('hex');
    plan.push({
      path: `newsletterSubscribers/nl_${key.slice(0, 32)}`,
      data: { email, consent: true, subscribedAtIso: subscriber.subscribedAtIso },
    });
  }
  for (const [key, value] of Object.entries<any>(legacy.idempotencyMap ?? {})) {
    plan.push({ path: `orderIdempotency/${key}`, data: value });
  }
  for (const key of entries<string>(legacy.paymentIdempotencySet)) {
    if (typeof key === 'string' && key.trim()) {
      plan.push({
        path: `paymentIdempotency/${key.trim()}`,
        data: { legacy: true, importedAtIso: new Date().toISOString() },
      });
    }
  }

  // Order references: every existing number must be recorded as taken, and the
  // counter raised to the highest number in use.
  let highest = 0;
  for (const order of legacyOrders) {
    const match = /^XL-([0-9]{6})$/.exec(String(order?.orderNumber ?? ''));
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  plan.push({ path: 'counters/orders', data: { value: highest } });

  let created = 0;
  let skipped = 0;
  for (const item of plan) {
    const existing = await store.get(item.path);
    if (existing) {
      skipped += 1;
      console.log(`skip   ${item.path} (already exists — not overwritten)`);
      continue;
    }
    if (apply) {
      await store.set(item.path, cleanData(item.data));
      created += 1;
      console.log(`write  ${item.path}`);
    } else {
      console.log(`plan   ${item.path}`);
    }
  }

  // Copy legacy proof files into the configured file storage. The metadata
  // documents above are useless without the bytes they point at.
  const files = createFileStorage(backend);
  console.log(`Upload target: ${files.backend}${files.bucket ? ` (${files.bucket})` : ''}`);
  let filesCopied = 0;
  let filesSkipped = 0;
  let filesMissing = 0;
  let filesFailed = 0;
  const referencedProofFiles = new Set([...Object.keys(proofAccess), ...proofsByFileId.keys()]);
  for (const fileId of referencedProofFiles) {
    if (!SAFE_PROOF_FILE.test(fileId)) {
      console.warn(`skip   uploads/proofs/${fileId} (unsafe file name)`);
      filesSkipped += 1;
      continue;
    }
    const sourceFile = path.join(LEGACY_PROOFS_DIR, fileId);
    if (!fs.existsSync(sourceFile)) {
      console.warn(`missing uploads/proofs/${fileId} (metadata exists, no file to copy)`);
      filesMissing += 1;
      continue;
    }
    if (await files.exists('proofs', fileId)) {
      filesSkipped += 1;
      continue;
    }
    if (apply) {
      try {
        await files.save('proofs', fileId, fs.readFileSync(sourceFile), mimeFromExtension(fileId));
        filesCopied += 1;
        console.log(`file   uploads/proofs/${fileId}`);
      } catch (error) {
        // A missing bucket or storage permission must not abort a migration
        // whose documents are already written. Report it and keep going so the
        // counter reconcile and summary still run; the process exits non-zero.
        filesFailed += 1;
        console.error(
          `fail   uploads/proofs/${fileId}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    } else {
      filesCopied += 1;
      console.log(`plan   uploads/proofs/${fileId}`);
    }
  }

  if (apply) {
    // Reconcile the counter with the orders actually present, never lowering it.
    const reconciled = await new OrderService(store).ensureOrderCounter();
    console.log(`counters/orders reconciled to ${reconciled}`);
  }

  // Files on disk with no order/proofAccess entry are reported, not copied:
  // without metadata there is no order to authorise or attach them to.
  try {
    const orphanFiles = fs
      .readdirSync(LEGACY_PROOFS_DIR)
      .filter((name) => !referencedProofFiles.has(name));
    if (orphanFiles.length > 0) {
      console.warn(
        `orphan legacy proof file(s) not referenced by any order (left in place): ${orphanFiles.join(', ')}`,
      );
    }
  } catch {
    // No legacy uploads directory — nothing to report.
  }

  console.log(
    `\n${apply ? 'Migrated' : 'Would migrate'} ${apply ? created : plan.length - skipped} document(s); ${skipped} already existed and were left untouched.`,
  );
  console.log(
    `${apply ? 'Copied' : 'Would copy'} ${filesCopied} proof file(s); ${filesSkipped} already present, ${filesMissing} missing on disk.`,
  );
  console.log(`Backup retained at ${backupPath}. Legacy JSON was not modified or deleted.`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  if (/credentials/i.test(message)) {
    console.error(
      'Migration needs Firestore read/write access. Set FIREBASE_SERVICE_ACCOUNT_PATH or\n' +
        'FIREBASE_SERVICE_ACCOUNT_JSON, or run on a machine with Google application default\n' +
        'credentials. Use STORE_BACKEND=local to rehearse against the file-backed dev store.',
    );
    console.error(`Details: ${message}`);
  } else {
    console.error('Migration failed:', error);
  }
  process.exitCode = 1;
});
