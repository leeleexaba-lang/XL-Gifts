import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from './app.ts';
import {
  createCorrelationId,
  getCorrelationId,
  logErrorDetail,
  logEvent,
  redactFields,
  runWithCorrelationId,
  scrubLogText,
} from './logger.ts';

function captureConsole() {
  const logs: string[] = [];
  const original = {
    log: console.log,
    warn: console.warn,
    error: console.error,
  };
  const capture = (...args: unknown[]) => {
    logs.push(args.map((arg) => String(arg)).join(' '));
  };
  console.log = capture;
  console.warn = capture;
  console.error = capture;
  return {
    logs,
    restore: () => {
      console.log = original.log;
      console.warn = original.warn;
      console.error = original.error;
    },
  };
}

test('unexpected route errors log structured redacted metadata and return a generic message', async () => {
  const secret = 'owner@xlmedia.co.za';
  const token = 'Sup3rSecretResettoken1234567890';
  const sensitiveError = new Error(
    `Database failure for ${secret} using token ${token} and order XL-000123`,
  );

  const app = createApp({
    store: {} as never,
    orders: {
      resolveProofDownload: async () => {
        throw sensitiveError;
      },
    } as never,
    catalogue: {} as never,
    files: {} as never,
    admin: {
      requireAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
    } as never,
    backend: 'local',
  });

  const server: Server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const captured = captureConsole();

  try {
    const response = await fetch(`${baseUrl}/api/admin/proofs/download`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ orderId: 'ord_secret_123456789', proofId: 'prf_secret' }),
    });
    assert.equal(response.status, 500);
    const body = (await response.json()) as { error: string };
    assert.equal(body.error, 'An unexpected server error occurred.');

    const combinedLogs = captured.logs.join('\n');
    const errorLine = captured.logs
      .map((line) => {
        try {
          return JSON.parse(line) as Record<string, unknown>;
        } catch {
          return null;
        }
      })
      .find((entry) => entry && entry.event === 'api.unhandled_error');
    assert.ok(errorLine, `expected structured api.unhandled_error log, got: ${combinedLogs}`);
    assert.equal(errorLine.severity, 'error');
    assert.equal(errorLine.method, 'POST');
    assert.equal(errorLine.path, '/api/admin/proofs/download');
    assert.match(String(errorLine.correlationId), /^req_[a-f0-9]+$/);
    assert.equal(combinedLogs.includes(secret), false, 'log must not contain email/PII');
    assert.equal(combinedLogs.includes(token), false, 'log must not contain tokens');
    assert.equal(
      combinedLogs.includes('XL-000123'),
      false,
      'log must not contain order references from errors',
    );
    assert.equal(JSON.stringify(body).includes(secret), false);
  } finally {
    captured.restore();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('proof GET rejects token query strings before streaming and logs without the secret', async () => {
  const token = 'SecretQueryToken1234567890';
  const app = createApp({
    store: {} as never,
    orders: {} as never,
    catalogue: {} as never,
    files: {} as never,
    admin: {
      requireAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
    } as never,
    backend: 'local',
  });
  const server: Server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const captured = captureConsole();
  try {
    const response = await fetch(
      `${baseUrl}/api/uploads/proof/pop_abc.png?token=${encodeURIComponent(token)}`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    assert.equal(response.status, 400);
    const body = (await response.json()) as { error: string };
    assert.match(body.error, /do not accept credentials in the URL/i);
    const logs = captured.logs.join('\n');
    assert.equal(logs.includes(token), false, 'query token must never be logged');
    const parsed = JSON.parse(captured.logs[0]) as Record<string, unknown>;
    assert.equal(parsed.event, 'security.proof_query_credential_rejected');
    assert.equal(parsed.severity, 'warning');
    assert.equal(parsed.queryKeyCount, 1);
  } finally {
    captured.restore();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('structured logger scrubs PII, secrets, banking data and sensitive keys', () => {
  const captured = captureConsole();
  try {
    const correlationId = createCorrelationId();
    let nestedId: string | null = null;
    runWithCorrelationId(correlationId, () => {
      nestedId = getCorrelationId();
      logEvent('warning', 'security.test_event', {
        reason: 'example',
        password: 'super-secret-password',
        passphrase: 'correct horse battery staple',
        authorization: 'Bearer abc.def.ghi',
        token: 'tkn_1234567890',
        accountNumber: '1234567890',
        accountHolder: 'Test Person',
        bankName: 'Test Bank',
        customerEmail: 'customer@example.co.za',
        customerPhone: '082 555 1234',
        proofFileName: 'private-proof.pdf',
        lookupHash: 'lookuphashvalue123456789',
        chunkData: 'base64chunkcontentsecret',
        chunkCount: 2,
        safeCount: 3,
        detail:
          'Payment failed for buyer@example.co.za with Bearer zzz.yyy.xxx and order XL-000555 and token=abc123456789012345',
      });
    });
    assert.equal(nestedId, correlationId);
    assert.equal(captured.logs.length, 1);
    const entry = JSON.parse(captured.logs[0]) as Record<string, unknown>;
    assert.equal(entry.timestamp !== undefined, true);
    assert.equal(entry.severity, 'warning');
    assert.equal(entry.event, 'security.test_event');
    assert.equal(entry.correlationId, correlationId);
    assert.equal(entry.safeCount, 3);
    assert.equal(entry.chunkCount, 2);
    for (const key of [
      'password',
      'passphrase',
      'authorization',
      'token',
      'accountNumber',
      'accountHolder',
      'bankName',
      'customerEmail',
      'customerPhone',
      'proofFileName',
      'lookupHash',
      'chunkData',
    ]) {
      assert.equal(entry[key], '[redacted]', `${key} must be redacted`);
    }
    const serialised = captured.logs[0];
    for (const secret of [
      'super-secret-password',
      'correct horse battery staple',
      'abc.def.ghi',
      'tkn_1234567890',
      '1234567890',
      'Test Person',
      'Test Bank',
      'customer@example.co.za',
      '082 555 1234',
      'private-proof.pdf',
      'lookuphashvalue123456789',
      'base64chunkcontentsecret',
      'buyer@example.co.za',
      'zzz.yyy.xxx',
      'XL-000555',
      'abc123456789012345',
    ]) {
      assert.equal(serialised.includes(secret), false, `log leaked ${secret}`);
    }
    assert.match(String(entry.detail), /\[redacted-email\]/);
    assert.match(String(entry.detail), /\[redacted-order-ref\]/);
  } finally {
    captured.restore();
  }
});

test('redaction helpers handle nested objects, errors and long values', () => {
  const redacted = redactFields({
    nested: {
      customerEmail: 'person@example.za',
      apiKey: 'key-value',
      safe: 'visible value longenoughvalue1234567890',
    },
    array: [{ password: 'pw' }, { note: 'email me at test@example.com' }],
  }) as Record<string, any>;
  assert.equal(redacted.nested.customerEmail, '[redacted]');
  assert.equal(redacted.nested.apiKey, '[redacted]');
  assert.equal(redacted.nested.safe.includes('longenoughvalue1234567890'), false);
  assert.equal(redacted.array[0].password, '[redacted]');
  assert.equal(redacted.array[1].note, 'email me at [redacted-email]');

  assert.equal(scrubLogText('Bearer abc.def'), 'Bearer [redacted]');
  assert.equal(scrubLogText('token=supersecret'), 'token=[redacted]');
  const detail = logErrorDetail(new Error('boom for user@example.com XL-000001'));
  assert.equal(JSON.stringify(detail).includes('user@example.com'), false);
  assert.equal(JSON.stringify(detail).includes('XL-000001'), false);
});
