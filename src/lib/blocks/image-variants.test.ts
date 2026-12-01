import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hasVariants, imageSrcSet, parseVariantWidth, SIZES, VARIANT_WIDTHS, variantUrl, variantWidths } from './image-variants.ts';

// SELFTEST — `r2-media-variants` group 1 (requirement "Content images carry a srcset of generated widths").

const HASH = 'a'.repeat(64);
const jpg = `${HASH}.jpg`;

test('the ladder is closed and ascending', () => {
  assert.deepEqual([...VARIANT_WIDTHS], [480, 720, 960, 1440, 1920]);
});

test('variantWidths: only ladder widths strictly below the measured width', () => {
  assert.deepEqual(variantWidths(jpg, 2000), [480, 720, 960, 1440, 1920]);
  assert.deepEqual(variantWidths(jpg, 1920), [480, 720, 960, 1440]);
  assert.deepEqual(variantWidths(jpg, 800), [480, 720]);
  assert.deepEqual(variantWidths(jpg, 480), []);
  assert.deepEqual(variantWidths(jpg, 400), []);
});

test('variantWidths: none for a GIF, an invalid name or a bad width', () => {
  assert.deepEqual(variantWidths(`${HASH}.gif`, 4000), []);
  assert.deepEqual(variantWidths('kep.jpg', 4000), []);
  assert.deepEqual(variantWidths(`${HASH}.svg`, 4000), []);
  assert.deepEqual(variantWidths(jpg, 0), []);
  assert.deepEqual(variantWidths(jpg, 1000.5), []);
});

test('imageSrcSet: a wide photo lists every variant and then the original', () => {
  const url = `/api/assets/${jpg}`;
  assert.deepEqual(imageSrcSet({ url, szelesseg: 2000 }, SIZES.content), {
    srcSet:
      `/api/assets/${jpg}?w=480 480w, /api/assets/${jpg}?w=720 720w, /api/assets/${jpg}?w=960 960w, ` +
      `/api/assets/${jpg}?w=1440 1440w, /api/assets/${jpg}?w=1920 1920w, ${url} 2000w`,
    sizes: SIZES.content,
  });
});

test('imageSrcSet: a small image, a GIF and a foreign URL get nothing', () => {
  assert.deepEqual(imageSrcSet({ url: `/api/assets/${HASH}.png`, szelesseg: 400 }, SIZES.content), {});
  assert.deepEqual(imageSrcSet({ url: `/api/assets/${HASH}.gif`, szelesseg: 3000 }, SIZES.content), {});
  assert.deepEqual(imageSrcSet({ url: `https://example.test/${jpg}`, szelesseg: 3000 }, SIZES.content), {});
});

test('variantUrl', () => {
  assert.equal(variantUrl(jpg, 720), `/api/assets/${jpg}?w=720`);
});

test('parseVariantWidth: absent, a ladder width, and every other form refused', () => {
  assert.equal(parseVariantWidth(null), null);
  for (const w of VARIANT_WIDTHS) assert.equal(parseVariantWidth(String(w)), w);
  for (const bad of ['', '721', '0720', '+720', '-720', '720.0', '7.2e2', ' 720', '720 ', '99999', 'abc', '100']) {
    assert.equal(parseVariantWidth(bad), 'invalid', bad);
  }
});

test('hasVariants: every valid raster name except a GIF', () => {
  for (const ext of ['png', 'jpg', 'webp', 'avif']) assert.equal(hasVariants(`${HASH}.${ext}`), true, ext);
  assert.equal(hasVariants(`${HASH}.gif`), false);
  assert.equal(hasVariants('kep.jpg'), false);
});
