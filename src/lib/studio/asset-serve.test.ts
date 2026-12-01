import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AssetStore } from '../content-store/contract.ts';
import { assetName } from '../content-store/store-blob.ts';
import { FALLBACK_CACHE, IMMUTABLE_CACHE, type Resizer, serveAsset, sharpResize, variantParam, type VariantFailure } from './asset-serve.ts';

// SELFTEST — `r2-media-variants` group 2 (requirements "A variant is served from the closed ladder only",
// "Variants and originals are cached by the CDN", "A variant that cannot be made falls back to the original").
// Invented bytes only; the store is in memory.

function memoryStore(): AssetStore & { put(bytes: Uint8Array, type: string): Promise<string> } {
  const m = new Map<string, Uint8Array>();
  return {
    async read(name) {
      return m.get(name) ?? null;
    },
    async exists(name) {
      return m.has(name);
    },
    async put(bytes, type) {
      const name = assetName(bytes, type);
      m.set(name, bytes);
      return name;
    },
  };
}

const bytes = (s: string) => new TextEncoder().encode(s);
const body = async (r: Response) => new Uint8Array(await r.arrayBuffer());

/** A resizer that records its calls and answers with fixed bytes. */
function stub(out: Uint8Array | VariantFailure | Error) {
  const calls: number[] = [];
  const resize: Resizer = async (_d, w) => {
    calls.push(w);
    if (out instanceof Error) throw out;
    return out;
  };
  return { resize, calls };
}

test('variantParam: only a lone w is read; w beside anything else is extra', () => {
  assert.equal(variantParam(''), null);
  assert.equal(variantParam('?v=2'), null);
  assert.equal(variantParam('?w=720'), '720');
  assert.equal(variantParam('?w=721'), '721');
  assert.equal(variantParam('?w='), '');
  assert.equal(variantParam('?w=720&x=1'), 'extra');
  assert.equal(variantParam('?x=1&w=720'), 'extra');
  assert.equal(variantParam('?w=720&w=960'), 'extra');
  assert.equal(variantParam('?w=%37%32%30'), '%37%32%30');
  assert.equal(variantParam('?w=-1'), '-1');
});

test('an unknown or malformed name is 404 before the width is read, and nothing is resized', async () => {
  const store = memoryStore();
  const s = stub(bytes('webp'));
  for (const name of [`${'b'.repeat(64)}.jpg`, '../x.jpg', 'kep.svg']) {
    const r = await serveAsset(store, name, '?w=720', s.resize, () => {});
    assert.equal(r.status, 404, name);
  }
  assert.deepEqual(s.calls, []);
});

test('a w beside another parameter: the original with the short cache, a log code, no resize', async () => {
  const store = memoryStore();
  const data = bytes('jpeg-bytes');
  const name = await store.put(data, 'image/jpeg');
  const s = stub(bytes('webp'));
  for (const q of ['?w=720&x=1', '?nxtPname=a&w=720', '?w=720&w=960']) {
    const lines: string[] = [];
    const r = await serveAsset(store, name, q, s.resize, (l) => lines.push(l));
    assert.equal(r.status, 200, q);
    assert.equal(r.headers.get('content-type'), 'image/jpeg', q);
    assert.equal(r.headers.get('cache-control'), FALLBACK_CACHE, q);
    assert.deepEqual(await body(r), data, q);
    assert.deepEqual(lines, ['[assets] variant_failed extra_query'], q);
  }
  assert.deepEqual(s.calls, []);
});

test('an off-ladder width is 400 with a fixed body and nothing is resized', async () => {
  const store = memoryStore();
  const name = await store.put(bytes('jpeg-bytes'), 'image/jpeg');
  const s = stub(bytes('webp'));
  for (const q of ['?w=721', '?w=0720', '?w=', '?w=-1', '?w=100000', '?w=%37%32%30']) {
    const r = await serveAsset(store, name, q, s.resize, () => {});
    assert.equal(r.status, 400, q);
    assert.equal(r.headers.get('cache-control'), 'no-store', q);
    assert.equal(await r.text(), 'Bad request', q);
  }
  assert.deepEqual(s.calls, []);
});

test('the original: stored bytes, own type, CDN-cacheable headers', async () => {
  const store = memoryStore();
  const data = bytes('png-bytes');
  const name = await store.put(data, 'image/png');
  const s = stub(bytes('webp'));
  for (const q of ['', '?v=2']) {
    const r = await serveAsset(store, name, q, s.resize, () => {});
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/png');
    assert.equal(r.headers.get('cache-control'), IMMUTABLE_CACHE);
    assert.match(IMMUTABLE_CACHE, /s-maxage=31536000/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(await body(r), data);
  }
  assert.deepEqual(s.calls, []);
});

test('a ladder width: the resizer output as WebP, CDN-cacheable', async () => {
  const store = memoryStore();
  const name = await store.put(bytes('jpeg-bytes'), 'image/jpeg');
  const s = stub(bytes('webp-720'));
  const r = await serveAsset(store, name, '?w=720', s.resize, () => {});
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/webp');
  assert.equal(r.headers.get('cache-control'), IMMUTABLE_CACHE);
  assert.deepEqual(await body(r), bytes('webp-720'));
  assert.deepEqual(s.calls, [720]);
});

test('a GIF with a width: the original, no resize', async () => {
  const store = memoryStore();
  const data = bytes('gif-bytes');
  const name = await store.put(data, 'image/gif');
  const s = stub(bytes('webp'));
  const r = await serveAsset(store, name, '?w=480', s.resize, () => {});
  assert.equal(r.headers.get('content-type'), 'image/gif');
  assert.equal(r.headers.get('cache-control'), IMMUTABLE_CACHE);
  assert.deepEqual(await body(r), data);
  assert.deepEqual(s.calls, []);
});

for (const [label, out, code, cache] of [
  ['no sharp', 'no_sharp', 'no_sharp', FALLBACK_CACHE],
  ['animated', 'animated', 'animated', IMMUTABLE_CACHE],
  ['a throw', new Error('decode failed: secret-name.jpg'), 'error', FALLBACK_CACHE],
] as const) {
  test(`fallback on ${label}: the original, its cache, a code without the name`, async () => {
    const store = memoryStore();
    const data = bytes('jpeg-bytes');
    const name = await store.put(data, 'image/jpeg');
    const lines: string[] = [];
    const r = await serveAsset(store, name, '?w=960', stub(out).resize, (l) => lines.push(l));
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/jpeg');
    assert.equal(r.headers.get('cache-control'), cache);
    assert.deepEqual(await body(r), data);
    assert.deepEqual(lines, [`[assets] variant_failed ${code}`]);
    assert.ok(!lines[0].includes(name.slice(0, 16)));
    assert.ok(!lines[0].includes('secret-name'));
  });
}

test('the short fallback cache stays out of the CDN', () => {
  assert.doesNotMatch(FALLBACK_CACHE, /s-maxage/);
});

// The real resizer. Skipped with its reason where sharp cannot load (it is a direct dependency, so this is rare).
let sharp: typeof import('sharp') | null = null;
try {
  sharp = (await import('sharp')).default;
} catch {
  sharp = null;
}

test('sharpResize: a 2000×1000 PNG at w=720 becomes a 720×360 WebP; never enlarged', { skip: sharp === null ? 'sharp cannot load here' : false }, async () => {
  const s = sharp!;
  const png = new Uint8Array(
    await s({ create: { width: 2000, height: 1000, channels: 3, background: { r: 200, g: 120, b: 40 } } }).png().toBuffer(),
  );
  const out = await sharpResize(png, 720);
  assert.ok(out instanceof Uint8Array);
  const meta = await s(out).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.width, 720);
  assert.equal(meta.height, 360);

  const small = new Uint8Array(
    await s({ create: { width: 600, height: 300, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png().toBuffer(),
  );
  const big = await sharpResize(small, 960);
  assert.ok(big instanceof Uint8Array);
  assert.equal((await s(big).metadata()).width, 600);
});

test('sharpResize: a landscape-stored JPEG with EXIF orientation 6 comes out upright (portrait), the tag dropped', { skip: sharp === null ? 'sharp cannot load here' : false }, async () => {
  const s = sharp!;
  // stored 2000×1000, shown by a browser as 1000×2000 because of the orientation tag (a phone's portrait photo)
  const jpg = new Uint8Array(
    await s({ create: { width: 2000, height: 1000, channels: 3, background: { r: 30, g: 140, b: 60 } } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer(),
  );
  assert.equal((await s(jpg).metadata()).orientation, 6);
  const out = await sharpResize(jpg, 720);
  assert.ok(out instanceof Uint8Array);
  const meta = await s(out).metadata();
  assert.equal(meta.width, 720);
  assert.equal(meta.height, 1440);
  assert.ok(meta.orientation === undefined || meta.orientation === 1, 'no rotation left for the browser to apply twice');
});

test('sharpResize: an animated image is not resized', { skip: sharp === null ? 'sharp cannot load here' : false }, async () => {
  // A hand-made two-frame 1×1 GIF (the route never resizes a GIF; the resizer's own frame check is measured with it,
  // as the same check guards an animated WebP or AVIF).
  const frame = [0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00];
  const netscape = [0x21, 0xff, 0x0b, ...new TextEncoder().encode('NETSCAPE2.0'), 0x03, 0x01, 0, 0, 0x00];
  const gif = new Uint8Array([
    ...new TextEncoder().encode('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255, ...netscape, ...frame, ...frame, 0x3b,
  ]);
  assert.equal((await sharp!(gif).metadata()).pages, 2);
  assert.equal(await sharpResize(gif, 480), 'animated');
});

test('sharpResize: a source over the pixel limit throws (the route then serves the original)', { skip: sharp === null ? 'sharp cannot load here' : false }, async () => {
  const s = sharp!;
  // 9000×9000 of one colour compresses to a few kB as PNG, but exceeds 8192².
  const huge = new Uint8Array(
    await s({ create: { width: 9000, height: 9000, channels: 3, background: { r: 1, g: 1, b: 1 } } }).png({ compressionLevel: 9 }).toBuffer(),
  );
  await assert.rejects(() => sharpResize(huge, 480));
});
