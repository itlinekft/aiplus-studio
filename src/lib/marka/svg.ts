/**
 * THE LOGO SVG — clean, then check (`marka-keszlet` D3).
 *
 * The image upload refuses SVG on purpose (`src/lib/studio/assets.ts`): it is a document that can carry script. A logo
 * still has to come in, so this path is narrow:
 * - **cleaned:** the XML declaration, a DOCTYPE without an internal subset, comments and `<metadata>` are removed
 *   (design tools export them; none draws anything);
 * - **refused:** an internal DTD subset or an entity (entity expansion), and every rule of the descriptor's
 *   `svgHibak` (`scripts/berlo/leiro.mjs`: script, event attribute, `foreignObject`, a non-local `href`), plus
 *   `url(` to anything but `#…`, `@import` and a stylesheet instruction (each would fetch from outside when a
 *   browser renders it inline: the worker's icon render does), and a missing `viewBox` (the icons scale it).
 * - `svg.test.ts` runs `svgHibak` over the same vectors and proves every SVG it refuses is refused here, so a logo
 *   written into the web repo also passes the descriptor check (B1).
 *
 * The result is shown only as an image (`<img src="data:…">`), never served as a document from our origin.
 *
 * ⚠ PURE: text in, text or findings out.
 */

export const MAX_LOGO_BAJT = 200 * 1024;

export type SvgLelet = { readonly kod: 'nem_svg' | 'svg_tiltott' | 'nincs_viewbox' | 'tul_nagy'; readonly mit: string };
export type SvgEredmeny =
  | { readonly ok: true; readonly svg: string; readonly eltavolitva: readonly string[] }
  | { readonly ok: false; readonly hibak: readonly SvgLelet[] };

/** The descriptor's rules (`leiro.mjs` `svgHibak`), word for word in effect; the test holds the two together. */
function alapHibak(svg: string): string[] {
  const h: string[] = [];
  if (/<script[\s/>]/i.test(svg)) h.push('<script> elem');
  if (/\son[a-z]+\s*=/i.test(svg)) h.push('on* eseménykezelő attribútum');
  if (/<foreignObject[\s/>]/i.test(svg)) h.push('<foreignObject> elem');
  for (const m of svg.matchAll(/\b(?:xlink:)?href\s*=\s*["']([^"']*)["']/gi)) if (!m[1]!.startsWith('#')) h.push(`külső href: ${m[1]!.slice(0, 80)}`);
  return h;
}

export function svgTisztit(bajtok: Uint8Array): SvgEredmeny {
  if (bajtok.byteLength > MAX_LOGO_BAJT) return { ok: false, hibak: [{ kod: 'tul_nagy', mit: `${bajtok.byteLength} bájt` }] };
  let s: string;
  try {
    s = new TextDecoder('utf-8', { fatal: true }).decode(bajtok);
  } catch {
    return { ok: false, hibak: [{ kod: 'nem_svg', mit: 'nem UTF-8 szöveg' }] };
  }
  s = s.replace(/^﻿/, '');
  const eltavolitva: string[] = [];
  const hibak: SvgLelet[] = [];
  // An internal subset can declare entities; nothing past here expands one.
  if (/<!DOCTYPE[^>]*\[/i.test(s) || /<!ENTITY/i.test(s)) hibak.push({ kod: 'svg_tiltott', mit: 'DTD belső részhalmaz vagy <!ENTITY>' });
  const vag = (re: RegExp, mit: string) => {
    if (re.test(s)) {
      s = s.replace(re, '');
      eltavolitva.push(mit);
    }
  };
  vag(/<\?xml\s[^?]*\?>/gi, 'XML-deklaráció');
  if (hibak.length === 0) vag(/<!DOCTYPE[^>]*>/gi, 'DOCTYPE');
  vag(/<!--[\s\S]*?-->/g, 'megjegyzés');
  vag(/<metadata[\s>][\s\S]*?<\/metadata>/gi, '<metadata>');
  s = s.trim();
  if (!/^<svg[\s>]/i.test(s) || !/<\/svg>\s*$/i.test(s)) hibak.push({ kod: 'nem_svg', mit: 'nem egy <svg> elem' });
  for (const m of alapHibak(s)) hibak.push({ kod: 'svg_tiltott', mit: m });
  for (const m of s.matchAll(/url\(\s*['"]?([^'")\s]*)/gi)) if (!m[1]!.startsWith('#')) hibak.push({ kod: 'svg_tiltott', mit: `külső url(): ${m[1]!.slice(0, 80)}` });
  if (/@import/i.test(s)) hibak.push({ kod: 'svg_tiltott', mit: '@import' });
  if (/<\?xml-stylesheet/i.test(s)) hibak.push({ kod: 'svg_tiltott', mit: '<?xml-stylesheet>' });
  if (hibak.length === 0 && !viewBox(s)) hibak.push({ kod: 'nincs_viewbox', mit: 'a gyökér <svg> elemnek nincs viewBox attribútuma' });
  if (hibak.length) return { ok: false, hibak };
  return { ok: true, svg: `${s}\n`, eltavolitva };
}

/** The root element's `viewBox` as numbers, or `null`. */
export function viewBox(svg: string): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | null {
  const gyoker = /<svg\b[^>]*>/i.exec(svg)?.[0];
  const m = gyoker ? /\bviewBox\s*=\s*["']\s*([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)\s*["']/.exec(gyoker) : null;
  if (!m) return null;
  const [x, y, w, h] = m.slice(1, 5).map(Number) as [number, number, number, number];
  return [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0 ? { x, y, w, h } : null;
}
