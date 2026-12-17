import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCEPTED_IMAGE_TYPES,
  computeTargetDimensions,
  describeImageFileError,
  isAcceptedImageType,
} from './imageProcessing';

test('accepted image types cover JPG, PNG and WebP only', () => {
  assert.deepEqual([...ACCEPTED_IMAGE_TYPES].sort(), ['image/jpeg', 'image/png', 'image/webp']);
  assert.equal(isAcceptedImageType('image/jpeg'), true);
  assert.equal(isAcceptedImageType('image/png'), true);
  assert.equal(isAcceptedImageType('image/webp'), true);
  assert.equal(isAcceptedImageType('image/gif'), false);
  assert.equal(isAcceptedImageType('image/svg+xml'), false);
});

test('describeImageFileError rejects unsupported, empty and oversized files', () => {
  assert.equal(describeImageFileError({ type: 'image/jpeg', size: 1_500_000 }), null);
  assert.match(
    String(describeImageFileError({ type: 'image/gif', size: 1000 })),
    /JPG, PNG, or WebP/,
  );
  assert.match(String(describeImageFileError({ type: 'image/png', size: 0 })), /empty/);
  assert.match(
    String(describeImageFileError({ type: 'image/png', size: 16 * 1024 * 1024 })),
    /under 15 MB/,
  );
});

test('computeTargetDimensions scales large photos down and keeps smaller ones untouched', () => {
  const small = computeTargetDimensions(1200, 900, 1600);
  assert.deepEqual(small, { width: 1200, height: 900, resized: false });

  const landscape = computeTargetDimensions(4000, 3000, 1600);
  assert.equal(landscape.resized, true);
  assert.equal(landscape.width, 1600);
  assert.equal(landscape.height, 1200);

  const portrait = computeTargetDimensions(3000, 4000, 1600);
  assert.equal(portrait.resized, true);
  assert.equal(portrait.height, 1600);
  assert.equal(portrait.width, 1200);

  // Degenerate or invalid values never produce zero-sized canvases.
  const invalid = computeTargetDimensions(0, Number.NaN, 1600);
  assert.equal(invalid.width, 1);
  assert.equal(invalid.height, 1);
  assert.equal(invalid.resized, false);
});
