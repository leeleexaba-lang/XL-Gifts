import { Product } from '../types/domain';

export interface InventoryCsvRow {
  sku: string;
  stockQuantity: number;
  lowStockThreshold?: number;
  price?: number;
}

export interface InventorySyncParseResult {
  updates: InventoryCsvRow[];
  errors: string[];
}

/**
 * Parses a CSV inventory update payload (`sku,stock_quantity[,low_stock_threshold,price_zar]`)
 * for bulk updates from spreadsheet exports or external inventory management tools.
 */
export function parseInventoryCsv(csvText: string): InventorySyncParseResult {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { updates: [], errors: ['CSV must include a header row and at least one SKU row.'] };
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
  const skuIdx = headers.indexOf('sku');
  const qtyIdx = headers.indexOf('stock_quantity');
  const threshIdx = headers.indexOf('low_stock_threshold');
  const priceIdx = headers.indexOf('price_zar');

  if (skuIdx === -1 || qtyIdx === -1) {
    return {
      updates: [],
      errors: ['CSV header must contain at least "sku" and "stock_quantity" columns.'],
    };
  }

  const updates: InventoryCsvRow[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const sku = cols[skuIdx] ?? '';
    const qtyRaw = Number(cols[qtyIdx]);
    if (!sku) {
      errors.push(`Row ${i + 1}: missing SKU.`);
      continue;
    }
    if (!Number.isFinite(qtyRaw) || qtyRaw < 0 || qtyRaw > 100000) {
      errors.push(`Row ${i + 1} (${sku}): invalid stock quantity "${cols[qtyIdx]}".`);
      continue;
    }
    const row: InventoryCsvRow = { sku, stockQuantity: Math.floor(qtyRaw) };
    if (threshIdx !== -1 && cols[threshIdx] !== '') {
      const t = Number(cols[threshIdx]);
      if (Number.isFinite(t) && t >= 0) row.lowStockThreshold = Math.floor(t);
    }
    if (priceIdx !== -1 && cols[priceIdx] !== '') {
      const p = Number(cols[priceIdx]);
      if (Number.isFinite(p) && p >= 0) row.price = Math.round(p * 100) / 100;
    }
    updates.push(row);
  }

  return { updates, errors };
}

export function getLowStockProducts(products: Product[]): Product[] {
  return products.filter(
    (p) =>
      p.trackInventory &&
      p.availability !== 'archived' &&
      p.stockQuantity <= Math.max(0, p.lowStockThreshold),
  );
}
