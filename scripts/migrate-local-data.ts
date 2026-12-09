/**
 * Migrates the pre-Firestore JSON state (`server-data/store.json`) into the
 * authoritative document store.
 *
 * Safety contract:
 *  - A timestamped backup is written before anything else happens.
 *  - Dry-run by default: nothing is written unless `--apply` is passed.
 *  - Existing documents are never overwritten; conflicts are reported.
 *  - Nothing is ever deleted, from the JSON file or the database.
 *
 * Usage:
 *   npm run migrate:dry     # inspect what would be written
 *   npm run migrate:apply   # write missing documents
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../server/config.ts';
import { createStore, legacyStatePath } from '../server/store/index.ts';
import { cleanData } from '../server/store/clean.ts';
import { OrderService } from '../server/services/orders.ts';

const apply = process.argv.includes('--apply');

type LegacyState = Record<string, any>;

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

  const plan: Array<{ path: string; data: Record<string, unknown> }> = [];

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
  for (const order of entries<any>(legacy.orders)) {
    if (order?.id) plan.push({ path: `orders/${order.id}`, data: order });
  }
  for (const [hash, lookup] of Object.entries<any>(legacy.lookups ?? {})) {
    plan.push({ path: `orderLookups/${hash}`, data: lookup });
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

  // Order references: every existing number must be recorded as taken, and the
  // counter raised to the highest number in use.
  let highest = 0;
  for (const order of entries<any>(legacy.orders)) {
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

  if (apply) {
    // Reconcile the counter with the orders actually present, never lowering it.
    const reconciled = await new OrderService(store).ensureOrderCounter();
    console.log(`counters/orders reconciled to ${reconciled}`);
  }

  console.log(
    `\n${apply ? 'Migrated' : 'Would migrate'} ${apply ? created : plan.length - skipped} document(s); ${skipped} already existed and were left untouched.`,
  );
  console.log(`Backup retained at ${backupPath}. Legacy JSON was not modified or deleted.`);
}

main().catch((error) => {
  console.error('Migration failed:', error);
  process.exitCode = 1;
});
