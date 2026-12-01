import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Figura } from './markdown.ts';

/**
 * AZ ÁBRÁK BETÖLTÉSE — `studio-native-articles` 2.5.
 *
 * ## ⚠⚠ MIÉRT A REPÓBAN ÁLLNAK, ÉS MIÉRT NEM `<img>`
 *
 * A négy élő ábra-SVG `currentColor`-ral rajzol (mérve: 12/15/46/37 előfordulás), tehát
 * BEÁGYAZVA örökli a cikk szövegszínét. Egy `<img src="fig-1.svg">` ezt elvesztené: a
 * `currentColor` az SVG saját gyökeréhez oldódna fel, feketére — sötét felületen akár
 * olvashatatlanul, és NÉMÁN (a fájl betöltődik, a kapu zöld).
 *
 * ⚠ A fájlok a migrációval KERÜLTEK ÁT a korábbi cikk-forrásból (`scripts/migrate-articles.mjs`).
 * Enélkül a cikk-lap futásidőben egy MÁSIK repó munkafájára támaszkodna — és az a fa
 * mérve 25 piszkos sort visz.
 *
 * ⚠ A betöltés BUILD-IDEJŰ: a cikk-route SSG (`dynamicParams = false`), tehát ez a
 * `readFileSync` a buildben fut le, nem kérésenként.
 */
const FIG_DIR = (slug: string) => join(process.cwd(), 'public', 'articles', 'figures', slug);

/** Egy cikk ábrái, sorszám szerint. Hiányzó könyvtár = nincs ábra, nem hiba. */
export function loadFigures(slug: string): Record<number, Figura> {
  const dir = FIG_DIR(slug);
  if (!existsSync(dir)) return {};

  const out: Record<number, Figura> = {};
  for (const f of readdirSync(dir)) {
    const m = /^fig-(\d+)\.svg$/.exec(f);
    if (m === null) continue;
    const n = Number(m[1]);
    const cap = join(dir, `fig-${n}.caption.txt`);
    out[n] = {
      svg: readFileSync(join(dir, f), 'utf8'),
      caption: existsSync(cap) ? readFileSync(cap, 'utf8').trim() : undefined,
    };
  }
  return out;
}
