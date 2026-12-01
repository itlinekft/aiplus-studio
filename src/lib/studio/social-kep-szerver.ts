/**
 * THE SOCIAL IMAGE RENDERER, BOUND TO THIS TENANT — `kozossegi-kep` D2, D5. Server only (`next/og`, `node:fs`).
 *
 * - CSS: the site's token files, read from the working directory at render time, so a theme or design job that
 *   rewrote them is what the image shows. `next.config.ts` traces `src/tenant/**\/*.css` into the Studio routes;
 *   without that line the read would work locally and find nothing on Vercel (the `voice/` precedent).
 * - Fonts: `googleBetuTolto` (the family the CSS names, as TrueType).
 * - PNG: `next/og`'s `ImageResponse` (Satori + resvg-wasm).
 * - JPEG (`kozossegi-poszt-2` D1): the PNG decoded with `node:zlib` and encoded by `jpeg-js`, pure JavaScript, for
 *   Instagram (JPEG only) and wherever the JPEG is smaller. No native dependency.
 * - Mark: the tenant's wordmark or SVG logo (`src/tenant/szomarka.ts`, through the tenant entry).
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import { ImageResponse } from 'next/og';

import { berlo } from '@/tenant';

import { googleBetuTolto } from './social-kep-betu';
import { pngbolJpeg } from './social-kep-jpeg';
import { socialKepRajzolo, type SocialKepRajzolo } from './social-kep-rajzolo';
import { KEP_CSS_UTAK } from './social-kep-tokenek';

/**
 * One STATIC read per token file. ⚠ Measured in `next build`: a cwd-relative read with the path from a list made
 * Turbopack trace the whole project into the route („Encountered unexpected file in NFT list"), `turbopackIgnore`
 * included. Literal paths keep the trace to these files; `outputFileTracingIncludes` ships them as well. The record is
 * keyed by `KEP_CSS_UTAK`, so a path added there without a reader here is a type error.
 */
const OLVASOK: Readonly<Record<(typeof KEP_CSS_UTAK)[number], () => Promise<string>>> = {
  'src/tenant/layout/styles/globals.css': () => readFile(join(process.cwd(), 'src/tenant/layout/styles/globals.css'), 'utf8'),
  'src/tenant/brand.css': () => readFile(join(process.cwd(), 'src/tenant/brand.css'), 'utf8'),
  'src/tenant/layout/styles/tema.css': () => readFile(join(process.cwd(), 'src/tenant/layout/styles/tema.css'), 'utf8'),
};

async function cssek(): Promise<string[]> {
  const ki: string[] = [];
  for (const ut of KEP_CSS_UTAK) {
    try {
      ki.push(await OLVASOK[ut]());
    } catch {
      // a theme without `tema.css` is normal; a missing core file is reported by the token reader's warning
    }
  }
  if (ki.length === 0) console.warn('[social-kep] WARNING no token CSS found under src/tenant/ — check outputFileTracingIncludes');
  return ki;
}

let rajzolo: SocialKepRajzolo | null = null;

export function tenantSocialKepRajzolo(): SocialKepRajzolo {
  rajzolo ??= socialKepRajzolo({
    cssek,
    betu: googleBetuTolto(),
    png: async (elem, o) => {
      const r = new ImageResponse(elem as unknown as ReactElement, { width: o.width, height: o.height, fonts: o.fonts.map((b) => ({ ...b, data: b.data.slice().buffer })) });
      return new Uint8Array(await r.arrayBuffer());
    },
    marka: { wordmark: berlo.azonossag.wordmark, logoSvg: berlo.azonossag.logoSvg },
    // `kozossegi-poszt-2` D1: pure JavaScript (`jpeg-js`), no native dependency.
    jpeg: (png) => pngbolJpeg(png),
  });
  return rajzolo;
}
