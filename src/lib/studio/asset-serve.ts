/**
 * SERVING A STORED IMAGE AND ITS SIZE VARIANTS — `GET /api/assets/<name>[?w=<width>]` (`r2-media-variants` D3–D5).
 *
 * The route is a thin wrapper; the decisions are here so the selftest measures them on a memory store, without a
 * network or a server.
 *
 * Order of checks: the NAME first (a bad or unknown name is 404 before the width is read, so a random name never
 * costs a decode), then the width against the closed ladder (400), then the resize.
 *
 * ⚠ FAIL OPEN (principle 2): a variant that cannot be made is answered with the ORIGINAL bytes and a short,
 * browser-only cache. A missing picture would be the failure; a larger download only costs bandwidth. The log line
 * carries a reason code, never the asset name (principle 8).
 */
import type { AssetStore } from '../content-store/contract.ts';
import { hasVariants, parseVariantWidth } from '../blocks/image-variants.ts';
import { readAsset } from './assets.ts';

const LOG_TAG = '[assets]';

/** The name is a content hash, so a cached answer is never stale; `s-maxage` lets Vercel's CDN keep it too. */
export const IMMUTABLE_CACHE = 'public, max-age=31536000, s-maxage=31536000, immutable';
/** A fallback answer: the browser may keep it briefly, the CDN not at all (so a working resizer takes over). */
export const FALLBACK_CACHE = 'public, max-age=300';

/** The pixel limit of a source image: Vercel's own optimiser limit (8192 per side), so a crafted file cannot exhaust memory. */
export const MAX_INPUT_PIXELS = 8192 * 8192;

/** Why a variant was not made. */
export type VariantFailure = 'no_sharp' | 'animated' | 'error';

/** WebP bytes of the image at width `w`, or a failure code: then the original is served. May also throw. */
export type Resizer = (data: Uint8Array, w: number) => Promise<Uint8Array | VariantFailure>;

const answer = (body: Uint8Array, type: string, cache: string) =>
  new Response(body as BodyInit, {
    headers: { 'content-type': type, 'cache-control': cache, 'x-content-type-options': 'nosniff' },
  });

/**
 * The `w` of a request's query string (`URL.search`): `null` without one, `'extra'` when it is not the ONLY parameter,
 * else its raw value. ⚠ The CDN's cache key includes the whole query, so `?w=720&x=<random>` must never cost a resize;
 * such a request gets the original instead (fail open: a `srcset` candidate answered with 400 would show a broken
 * picture, and a parameter the platform might add must not do that). Without a `w`, other parameters are ignored
 * (the original costs no resize).
 */
export function variantParam(search: string): string | null | 'extra' {
  const params = new URLSearchParams(search);
  if (!params.has('w')) return null;
  const m = /^\?w=([^&]*)$/.exec(search);
  return m === null ? 'extra' : m[1];
}

export async function serveAsset(
  assets: AssetStore,
  name: string,
  search: string,
  resize: Resizer,
  log: (line: string) => void = console.warn,
): Promise<Response> {
  const asset = await readAsset(assets, name);
  if (asset === null) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

  const raw = variantParam(search);
  if (raw === 'extra') {
    log(`${LOG_TAG} variant_failed extra_query`);
    return answer(asset.data, asset.mimeType, FALLBACK_CACHE);
  }
  const w = parseVariantWidth(raw);
  if (w === 'invalid') return new Response('Bad request', { status: 400, headers: { 'cache-control': 'no-store' } });
  // A GIF may be animated: it never gets a variant, the original answers for every width.
  if (w === null || !hasVariants(name)) return answer(asset.data, asset.mimeType, IMMUTABLE_CACHE);

  let out: Uint8Array | VariantFailure;
  try {
    out = await resize(asset.data, w);
  } catch {
    out = 'error';
  }
  if (typeof out === 'string') {
    log(`${LOG_TAG} variant_failed ${out}`);
    // `animated` follows from the bytes behind a content-hash name, so it never changes: the original may be cached
    // as long as the name. `no_sharp` and `error` may pass, so their answer stays short and out of the CDN.
    return answer(asset.data, asset.mimeType, out === 'animated' ? IMMUTABLE_CACHE : FALLBACK_CACHE);
  }
  return answer(out, 'image/webp', IMMUTABLE_CACHE);
}

/**
 * The real resizer: sharp, loaded on first use. Next lists sharp as a dependency of its own and this repo declares it
 * directly (D7); if it still cannot load (an unsupported platform), every variant falls back to the original.
 */
export const sharpResize: Resizer = async (data, w) => {
  let sharp: typeof import('sharp');
  try {
    sharp = (await import('sharp')).default;
  } catch {
    return 'no_sharp';
  }
  const image = sharp(data, { limitInputPixels: MAX_INPUT_PIXELS });
  const meta = await image.metadata();
  if ((meta.pages ?? 1) > 1) return 'animated';
  // `.rotate()` without an angle applies the EXIF orientation, so the variant looks like the original does in the browser.
  const buf = await image.rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
  return new Uint8Array(buf);
};
