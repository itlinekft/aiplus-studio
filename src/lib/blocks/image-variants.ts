/**
 * SIZE VARIANTS OF A STORED IMAGE — `r2-media-variants` D2.
 *
 * Pure and free of Node imports: the public renderers (block components) and the `/api/assets` route both use it.
 * A variant is the stored original resized on request by our own route (`/api/assets/<name>?w=<width>`), so the
 * stored `kep` value never changes and images uploaded before this change get variants too.
 *
 * ⚠ The ladder is a CLOSED list: it bounds the work an anonymous request can cause (at most one resize per ladder
 * width per stored image and CDN region). A width outside it is refused by the route, never rounded.
 */
import { ASSET_NAME_RE, ASSET_URL_ELOTAG, assetNevUrlbol } from '../content-store/asset-nev.ts';

/** The generated widths, in pixels, ascending. */
export const VARIANT_WIDTHS: readonly number[] = [480, 720, 960, 1440, 1920];

/**
 * `sizes` per layout (estimates from the CSS, checked in the proof):
 * - `content`: the `measure` prose column (56ch, roughly 560–680 px at 16–20 px type);
 * - `half`: a picture beside text, a card, or a gallery cell — up to half the viewport (a tall `object-fit: cover`
 *   cell needs more width than the cell itself, so the generous value is kept);
 * - `wide`: a picture across the kit's container (`.kit-container`, max 1120 px = 70rem).
 */
export const SIZES = {
  content: '(min-width: 48rem) 42rem, 100vw',
  half: '(min-width: 48rem) 50vw, 100vw',
  wide: '(min-width: 70rem) 70rem, 100vw',
} as const;

/** Whether a stored image's type gets variants: every valid asset name except a GIF (it may be animated). */
export const hasVariants = (name: string): boolean => ASSET_NAME_RE.test(name) && !name.endsWith('.gif');

/** The ladder widths strictly below the image's measured width; `[]` for an invalid name or a GIF. */
export function variantWidths(name: string, width: number): number[] {
  if (!hasVariants(name)) return [];
  if (!Number.isInteger(width) || width <= 0) return [];
  return VARIANT_WIDTHS.filter((w) => w < width);
}

export const variantUrl = (name: string, w: number) => `${ASSET_URL_ELOTAG}${name}?w=${w}`;

/** The `srcSet`/`sizes` pair for an `<img>` of a stored image, or `{}` when it gets no variants. `src` stays the original. */
export function imageSrcSet(
  kep: { readonly url: string; readonly szelesseg: number },
  sizes: string,
): { srcSet?: string; sizes?: string } {
  const name = assetNevUrlbol(kep.url);
  if (name === null) return {};
  const widths = variantWidths(name, kep.szelesseg);
  if (widths.length === 0) return {};
  const entries = widths.map((w) => `${variantUrl(name, w)} ${w}w`);
  entries.push(`${kep.url} ${kep.szelesseg}w`);
  return { srcSet: entries.join(', '), sizes };
}

/** The `w` query parameter: `null` when absent, the width when it is exactly a ladder width, else `'invalid'`. */
export function parseVariantWidth(raw: string | null): number | null | 'invalid' {
  if (raw === null) return null;
  if (!/^[1-9][0-9]{2,3}$/.test(raw)) return 'invalid';
  const w = Number(raw);
  return VARIANT_WIDTHS.includes(w) ? w : 'invalid';
}
