import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { APIRequestContext, Page } from '@playwright/test';
import { TAR_KLON } from './berlo.ts';

/**
 * A CIKK-E2E KÖZÖS ESZKÖZTÁRA — `studio-native-articles` 6.2.
 *
 * ⚠ A `set-e2e-infra-evolution.md` szerint: a következő change ne találja fel újra
 * ugyanezt kicsit másképp. Ami itt áll, azt a cikk-felület MINDEN további mérése
 * használja.
 *
 * ## ⚠⚠ EZ A SUITE NEM ÍR — SEHOVA
 *
 * A nyilvános cikk-felület csak olvas, tehát nincs szüksége eldobható tartalom-tárra, és
 * **a spec SOHA nem írja a repó `content/` könyvtárát.** Ez nem véletlen, hanem a
 * helperek szerkezete: itt egyetlen író művelet sincs, és a tár-útvonal sem szerepel.
 * Aki ide író mérést tesz, ELŐBB izolált tartalmat ad hozzá (a referencia `.test-content`
 * mintájára) — a repó tükrére írni néma tükör-sodródást okozna, amit a
 * `check:content-mirror` a KÖVETKEZŐ futáson pirosként jelentene, a teszt pedig zöldként.
 *
 * ## A VÁRT HALMAZ a repó TÜKRÉBŐL jön
 *
 * A `content/articles/*.json` a tár TÜKRE (`check:content-mirror`), tehát ha a tükör
 * elsodródna, azt egy másik kapu jelenti — ez a suite így azt méri, amit a repó ÁLLÍT a
 * kiszolgált halmazról. Egy külön listát ide beírni pont az a nyilvántartás-sodródás
 * volna, ami ellen a kapuk készültek.
 */

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ARTICLES_DIR = join(ROOT, 'content', 'articles');

export type CikkDok = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly body: string;
  readonly publishAt: string | null;
  readonly updatedAt: string | null;
};

/** A tükörben álló cikk-dokumentumok, szlug szerint rendezve. */
export function cikkDokumentumok(): CikkDok[] {
  return readdirSync(ARTICLES_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(ARTICLES_DIR, f), 'utf8')) as CikkDok);
}

/** A törzs `##`/`###` címsorai (a kódblokkokon kívül) — a horgony- és jelölő-mérés várt halmaza. */
export function cikkCimsorok(body: string): string[] {
  const ki: string[] = [];
  let kodban = false;
  for (const sor of body.split('\n')) {
    if (/^\s*```/.test(sor)) kodban = !kodban;
    else if (!kodban && /^#{2,3}\s+\S/.test(sor)) ki.push(sor);
  }
  return ki;
}

/** ⚠ A `.html` a ROUTE-é, nem a szlugé — l. `articles/[slug]/page.tsx`. */
export const cikkUt = (slug: string): string => `/articles/${slug}.html`;

/**
 * Megnyit egy cikket, és NEVESÍTVE bukik, ha 404.
 *
 * ## ⚠⚠ A 404 ITT NEM „a lap hiányzik" — HANEM A BUILD SORRENDJE
 *
 * A cikk-route SSG (`dynamicParams = false`), és a `generateStaticParams` a TÁRBÓL
 * olvas, BUILD IDŐBEN. Ha a build előbb futott, mint ahogy a dokumentum a tárba került,
 * a lista ÜRES volt, és a lap 404 marad — **akkor is, ha a tár azóta rendben van**. A
 * webhook-revalidáció nem tud létrehozni olyan lapot, amit a build sosem állított elő.
 *
 * ⚠ MÉRVE 2026-09-25: pontosan ez adott 25 percnyi 404-et mind a hat cikkre a deven.
 * Lokálisan NEM látszik: ott az alapértelmezett backend a repó `content/` TÜKRÉT olvassa.
 * Ezért mondja ki ez a bukás a kilábalást is — egy puszta „404" a lapra mutatna, holott
 * a lap kódja hibátlan.
 */
export async function nyissCikket(page: Page, slug: string): Promise<void> {
  const valasz = await page.goto(cikkUt(slug), { waitUntil: 'domcontentloaded' });
  const statusz = valasz?.status() ?? 0;
  if (statusz === 404) {
    throw new Error(
      `\n\n⛔ CIKK-E2E: a(z) ${cikkUt(slug)} 404-et ad.\n` +
        '   ok:  a lap SSG, és a listája BUILD IDŐBEN áll elő a tárból. Ha a build\n' +
        '        előbb futott, mint ahogy a dokumentum a tárba került, a lap SOSEM\n' +
        '        állt elő — a tár utólagos feltöltése ezen NEM segít.\n' +
        `   tedd: (1) tár: git -C ${TAR_KLON} push origin main\n` +
        '         (2) és csak UTÁNA: új build/deploy.\n' +
        '   ⚠ Ez NEM a lap hibája — a sorrendé. L. `helpers/articles.ts`.\n',
    );
  }
  if (statusz !== 200) {
    throw new Error(`A(z) ${cikkUt(slug)} HTTP ${statusz}-t adott — a mérés előfeltétele sérült.`);
  }
}

/** A cikk TÖRZSE — a `<main>`, amit az `ArticleBody` renderel. */
export const torzs = (page: Page) => page.locator('main');

/** A sitemap URL-jei, `lastmod`-dal — a 6.4 méréséhez. */
export async function sitemapBejegyzesek(
  request: APIRequestContext,
): Promise<{ url: string; lastmod?: string }[]> {
  const valasz = await request.get('/sitemap.xml');
  if (!valasz.ok()) {
    throw new Error(`A /sitemap.xml HTTP ${valasz.status()}-t adott — enélkül a 6.4 nem mérhető.`);
  }
  const xml = await valasz.text();
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => {
    const blokk = m[1];
    const url = /<loc>([^<]+)<\/loc>/.exec(blokk)?.[1] ?? '';
    const lastmod = /<lastmod>([^<]+)<\/lastmod>/.exec(blokk)?.[1];
    return lastmod === undefined ? { url } : { url, lastmod };
  });
}
