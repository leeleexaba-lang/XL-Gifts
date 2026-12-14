import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalDocumentStore } from './store/localStoreAdapter.ts';
import { FirestoreFileStorage } from './fileStorage.ts';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-uploads-'));
  const store = new LocalDocumentStore(path.join(dir, 'store.json'));
  return { store, files: new FirestoreFileStorage(store) };
}

async function readAll(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks);
}

test('firestore upload storage round-trips a single-chunk file', async () => {
  const { files } = fixture();
  const bytes = crypto.randomBytes(1024);

  await files.save('proofs', 'pop_test.png', bytes, 'image/png');
  assert.equal(await files.exists('proofs', 'pop_test.png'), true);

  const stream = await files.stream('proofs', 'pop_test.png');
  assert.ok(stream);
  assert.deepEqual(await readAll(stream), bytes);

  await files.delete('proofs', 'pop_test.png');
  assert.equal(await files.exists('proofs', 'pop_test.png'), false);
  assert.equal(await files.stream('proofs', 'pop_test.png'), null);
});

test('firestore upload storage splits and reassembles multi-chunk files', async () => {
  const { store, files } = fixture();
  const bytes = crypto.randomBytes(512 * 1024 * 2 + 1234);

  await files.save('products', 'img_big.png', bytes, 'image/png');

  const meta = await store.get('uploadBlobs/products__img_big.png');
  assert.ok(meta);
  assert.equal(meta?.chunkCount, 3);
  assert.equal(meta?.sizeBytes, bytes.length);

  const chunks = await store.list('uploadBlobs/products__img_big.png/chunks', { limit: 10 });
  assert.equal(chunks.length, 3);

  const stream = await files.stream('products', 'img_big.png');
  assert.ok(stream);
  assert.deepEqual(await readAll(stream), bytes);
});

test('firestore upload storage refuses unsafe file identifiers', async () => {
  const { files } = fixture();
  await assert.rejects(() => files.save('proofs', '../escape.png', Buffer.from('x'), 'image/png'));
});
