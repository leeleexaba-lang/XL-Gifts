import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';

export type LogSeverity = 'info' | 'warning' | 'error' | 'critical';

interface LogContext {
  correlationId: string;
}

const context = new AsyncLocalStorage<LogContext>();

const SENSITIVE_KEY_PATTERNS = [
  /passphrase/i,
  /password/i,
  /token/i,
  /authorization/i,
  /cookie/i,
  /secret/i,
  /api[-_]?key/i,
  /accountnumber/i,
  /accountholder/i,
  /accounttype/i,
  /branchname/i,
  /branchcode/i,
  /bankname/i,
  /customer(name|email|phone)/i,
  /(^|[_-])email/i,
  /(^|[_-])phone/i,
  /(^|[_-])address/i,
  /filename/i,
  /fileid/i,
  /proof/i,
  /lookuphash/i,
  /trackingcode/i,
  /idempotency/i,
  /base64/i,
  /^data$|chunk(?:data|body|content|payload|text)/i,
  /unsubscribe/i,
  /registrationreference/i,
  /incidentescalation/i,
];

export function createCorrelationId(): string {
  return `req_${crypto.randomBytes(8).toString('hex')}`;
}

export function runWithCorrelationId<T>(correlationId: string, fn: () => T): T {
  return context.run({ correlationId }, fn);
}

export function getCorrelationId(): string | null {
  return context.getStore()?.correlationId ?? null;
}

/**
 * Scrubs common PII/secret patterns from free-text values before they can ever
 * reach the structured log stream. Fields with sensitive key names are dropped
 * entirely by redactFields().
 */
export function scrubLogText(value: unknown): string {
  let text = String(value ?? '');
  text = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]');
  text = text.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]');
  text = text.replace(/((?:token|access_token|password|passphrase|secret|key)\s*[=:]\s*)[^\s&"']+/gi, '$1[redacted]');
  text = text.replace(/\bXL-\d{6}\b/gi, '[redacted-order-ref]');
  // Redact long token-like values while preserving plain snake_case reason
  // codes such as `passphrase_not_configured`.
  text = text.replace(/[A-Za-z0-9_-]{24,}/g, (match) =>
    /^[a-z]+(?:_[a-z]+)+$/.test(match) ? match : '[redacted-long-value]',
  );
  text = text.replace(/\s+/g, ' ').trim();
  return text.slice(0, 500);
}

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

export function redactFields(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubLogText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((entry) => redactFields(entry, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveKey(key)) {
        out[key] = '[redacted]';
      } else {
        out[key] = redactFields(entry, depth + 1);
      }
    }
    return out;
  }
  return '[unloggable]';
}

export interface LogFields {
  [key: string]: unknown;
}

export function logEvent(severity: LogSeverity, event: string, fields: LogFields = {}): void {
  const payload = {
    timestamp: new Date().toISOString(),
    severity,
    event,
    correlationId: getCorrelationId(),
    ...(redactFields(fields) as Record<string, unknown>),
  };
  let line: string;
  try {
    line = JSON.stringify(payload);
  } catch {
    line = JSON.stringify({
      timestamp: payload.timestamp,
      severity,
      event,
      correlationId: payload.correlationId,
      detail: '[unserialisable]',
    });
  }
  if (severity === 'error' || severity === 'critical') console.error(line);
  else if (severity === 'warning') console.warn(line);
  else console.log(line);
}

export function logErrorDetail(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      errorName: error.name || 'Error',
      errorCode:
        typeof (error as unknown as { code?: unknown }).code === 'string'
          ? (error as unknown as { code: string }).code
          : undefined,
      detail: scrubLogText(error.message),
    };
  }
  return { detail: scrubLogText(error) };
}
