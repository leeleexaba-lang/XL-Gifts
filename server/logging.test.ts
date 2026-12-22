import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from './app.ts';

test('unexpected route errors log only method and sanitised path and return a generic message', async () => {
  const secret = 'owner@xlmedia.co.za';
  const token = 'Sup3rSecretResettoken1234567890';
  const sensitiveError = new Error(`Database failure for ${secret} using token ${token} and order XL-000123`);

  const app = createApp({
    store: {} as never,
    orders: {
      getUploadMeta: async () => {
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
  const originalError = console.error;
  const logs: string[] = [];
  console.error = (...args: unknown[]) => {
    logs.push(args.map((arg) => String(arg)).join(' '));
  };

  try {
    const response = await fetch(
      `${baseUrl}/api/uploads/proof/${encodeURIComponent(token)}.png?token=${encodeURIComponent(token)}`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    assert.equal(response.status, 500);
    const body = (await response.json()) as { error: string };
    assert.equal(body.error, 'An unexpected server error occurred.');

    const combinedLogs = logs.join('\n');
    assert.match(combinedLogs, /\[api\] unhandled route error GET \/api\/uploads\/proof\/:id\.png/);
    assert.equal(combinedLogs.includes(secret), false, 'log must not contain email/PII');
    assert.equal(combinedLogs.includes(token), false, 'log must not contain tokens');
    assert.equal(combinedLogs.includes('XL-000123'), false, 'log must not contain order references from errors');
    assert.equal(JSON.stringify(body).includes(secret), false);
  } finally {
    console.error = originalError;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
