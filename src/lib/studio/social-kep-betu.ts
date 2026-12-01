/**
 * THE TENANT FONT FOR A SOCIAL IMAGE — `kozossegi-kep` D5.
 *
 * The site loads its fonts with `next/font/google` (`src/tenant/fonts.ts`), which self-hosts them as WOFF2 — a format
 * Satori does not read. So the renderer asks Google Fonts' CSS API for the SAME family as a TrueType file, the way
 * `next/font` itself fetches it at build time. What leaves the server is the family name and the weight, never the
 * post's text: the request carries no `text=` subset (unlike `@vercel/og`'s own fallback loader, which the layout's
 * glyph check keeps from ever running).
 *
 * - Only `fonts.googleapis.com` is asked and only a `fonts.gstatic.com` file is fetched; a family name is letters,
 *   digits and spaces (`CSALAD_RE`), so the tenant's CSS cannot point the fetch elsewhere.
 * - A missing weight falls back to the nearest one the family has (700 → 600, 800, 500, 400).
 * - Loaded files are kept in memory per process; a failure is not cached, so the next render tries again.
 * - It fails CLOSED: `null`, and the render is refused (`betu_nem_toltheto`). An image in a fallback font would be
 *   silently off-brand, and `berlo:arculat` follows the same rule.
 *
 * ⚠ Imports are RELATIVE (Node tests load this module with an injected `fetch`).
 */
import { betuFajl } from './betu-metrika.ts';
import type { BetuSuly } from './social-kep-rajzolo.ts';
import { CSALAD_RE } from './social-kep-tokenek.ts';

const CIMKE = '[social-kep/betu]';
const CSS_API = 'https://fonts.googleapis.com/css2';
const MAX_BAJT = 8 * 1024 * 1024;

const TARTALEK: Readonly<Record<BetuSuly, readonly (number | null)[]>> = {
  700: [700, 600, 800, 500, 400, null],
  400: [400, 500, 300, null],
};

export type BetuTolto = (csalad: string, suly: BetuSuly) => Promise<Uint8Array | null>;

export function googleBetuTolto(o: { readonly fetch?: typeof fetch; readonly idotullepesMs?: number } = {}): BetuTolto {
  const lekero = o.fetch ?? fetch;
  const ido = o.idotullepesMs ?? 10_000;
  const cache = new Map<string, Promise<Uint8Array | null>>();

  async function egy(csalad: string, suly: number | null): Promise<Uint8Array | null> {
    const nev = encodeURIComponent(csalad).replace(/%20/g, '+');
    const url = suly === null ? `${CSS_API}?family=${nev}` : `${CSS_API}?family=${nev}:wght@${suly}`;
    const css = await lekero(url, { signal: AbortSignal.timeout(ido) });
    if (!css.ok) return null;
    const src = /src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)\s]+)\)\s*format\(['"](truetype|opentype)['"]\)/.exec(await css.text())?.[1];
    if (src === undefined) return null;
    const fajl = await lekero(src, { signal: AbortSignal.timeout(ido) });
    if (!fajl.ok) return null;
    const bajtok = new Uint8Array(await fajl.arrayBuffer());
    if (bajtok.length > MAX_BAJT || !betuFajl(bajtok)) return null;
    return bajtok;
  }

  async function betolt(csalad: string, suly: BetuSuly): Promise<Uint8Array | null> {
    if (!CSALAD_RE.test(csalad)) {
      console.warn(`${CIMKE} WARNING refused family name (not letters, digits and spaces)`);
      return null;
    }
    for (const s of TARTALEK[suly]) {
      try {
        const b = await egy(csalad, s);
        if (b !== null) {
          console.info(`${CIMKE} loaded ${csalad} ${s ?? 'default'} (${b.length} bytes, asked ${suly})`);
          return b;
        }
      } catch (err) {
        console.warn(`${CIMKE} WARNING ${csalad} ${s ?? 'default'}: ${err instanceof Error ? err.name : 'unknown'}`);
        return null;
      }
    }
    console.warn(`${CIMKE} WARNING ${csalad}: no TrueType file at any weight`);
    return null;
  }

  return (csalad, suly) => {
    const kulcs = `${csalad}:${suly}`;
    let p = cache.get(kulcs);
    if (p === undefined) {
      p = betolt(csalad, suly).then((b) => {
        if (b === null) cache.delete(kulcs);
        return b;
      });
      cache.set(kulcs, p);
    }
    return p;
  };
}
