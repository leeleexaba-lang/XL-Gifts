import { DocData } from './types.ts';

/**
 * Firestore rejects `undefined` field values, so every document written
 * through the store is cleaned recursively first. Arrays and nested maps are
 * preserved; `undefined` members are dropped rather than coerced to null.
 */
export function cleanData(value: unknown): DocData {
  const walk = (input: unknown): unknown => {
    if (Array.isArray(input)) {
      return input
        .filter((entry) => entry !== undefined)
        .map((entry) => (entry && typeof entry === 'object' ? walk(entry) : entry));
    }
    if (input && typeof input === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, raw] of Object.entries(input as Record<string, unknown>)) {
        if (raw === undefined) continue;
        out[key] = raw && typeof raw === 'object' ? walk(raw) : raw;
      }
      return out;
    }
    return input;
  };

  const cleaned = walk(value);
  return (cleaned ?? {}) as DocData;
}
