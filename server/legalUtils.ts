import crypto from 'node:crypto';
import type { AcceptedPolicySnapshot, LegalPage } from '../src/types/domain.ts';
import { sha256HexServer } from './security.ts';

/**
 * Policy pages snapshotted onto each new order. Historical orders keep the
 * versions they accepted; later edits never rewrite stored order records.
 */
export const ORDER_POLICY_PAGE_IDS = [
  'terms',
  'privacy',
  'popia',
  'delivery',
  'returns',
  'personalised-conditions',
  'eft-payment',
  'complaints',
] as const;

export function computeLegalContentHash(page: Pick<LegalPage, 'title' | 'subtitle' | 'content'>): string {
  const canonical = JSON.stringify({
    title: String(page.title ?? '').trim(),
    subtitle: String(page.subtitle ?? '').trim(),
    content: String(page.content ?? ''),
  });
  return sha256HexServer(canonical);
}

export function withLegalMetadata(page: LegalPage, nowIso = new Date().toISOString()): LegalPage {
  const contentHash = computeLegalContentHash(page);
  return {
    ...page,
    contentHash,
    version: `v1-${contentHash.slice(0, 10)}`,
    updatedAtIso: page.updatedAtIso || nowIso,
  };
}

export function buildAcceptedPolicySnapshot(
  page: LegalPage | null | undefined,
  acceptedAtIso: string,
): AcceptedPolicySnapshot | null {
  if (!page || !page.id) return null;
  const enriched = withLegalMetadata(page, acceptedAtIso);
  return {
    pageId: page.id,
    title: String(page.title ?? page.id),
    version: enriched.version || `v1-${enriched.contentHash!.slice(0, 10)}`,
    contentHash: enriched.contentHash!,
    acceptedAtIso,
  };
}

export function generateUnsubscribeToken(): string {
  return crypto.randomBytes(24).toString('hex');
}
