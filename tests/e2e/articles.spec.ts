import { expect, test } from '@playwright/test';

import { cikkCimsorok, cikkDokumentumok, cikkUt, nyissCikket, sitemapBejegyzesek, torzs } from './helpers/articles.ts';
import { deriveBlocks } from '../../src/lib/cms/blocks.ts';
import { articleLastModified } from '../../src/lib/cms/article-document.ts';

/**
 * A CIKK-FELÜLET E2E-JE — `studio-native-articles` 6.2.
 *
 * A teszt-nevek `REQ-ARTICLE-*` előtaggal (`.claude/rules/set-set-testing.md`): a
 * lefedettség-kapu a NÉVBŐL olvassa, melyik követelmény van mérve.
 *
 * ## ⚠ AMIT EZ MÉR, ÉS AMIT A SELFTEST NEM
 *
 * A selftestek (124 állítás) a modulokat mérik izoláltan, és a fidelitást egy FAGYASZTOTT
 * orákulumhoz. Itt a LÁNC fut: tár → `generateStaticParams` → SSG → HTML → böngésző. Az a
 * hibafajta, ami csak a láncban jelenik meg — üres statikus lista, elveszett ábra, a
 * buildbe be nem került dokumentum —, KIZÁRÓLAG itt látszik.
 *
 * ⚠⚠ ÉS EZ NEM ELMÉLETI: 2026-09-25-én a hat cikk 25 percig 404 volt a deven, mert a
 * build a tár feltöltése ELŐTT futott. Egyetlen selftest sem vette észre, mert lokálisan
 * a tükör áll a tár helyén. Ez a suite pontosan azt a rést méri.
 *
 * ⚠ ELŐFELTÉTEL: futó példány. L. `playwright.articles.config.ts` és
 * `articles-global-setup.ts` — a hiányzó előfeltétel NEVESÍTVE bukik, nem pirosként.
 *
 * ⚠ EZ A SUITE NEM ÍR SEHOVA. A cikk-felület nyilvános fele csak olvas: nincs belépő,
 * nincs tár-írás, és a repó `content/` könyvtárához egyetlen teszt sem nyúl.
 *
 * ## ⚠ BÉRLŐ-SEMLEGES (`hosted-tenants` 2.1)
 *
 * Minden elvárás a bérlő TÜKRÉBŐL jön (darabszám, címsorok, ábrák), nem beírt számból: a
 * studio-core-ban a tükör a seed egyetlen cikke. Ami egy bérlő SAJÁT tartalmát őrzi (hány cikke
 * van, hogy van-e ábrás cikke), az az `articles.berlo.spec.ts`-ben áll, amit a kiemelés nem visz.
 */

const DOKUMENTUMOK = cikkDokumentumok();

/**
 * A mérés tárgya a 002/003-hoz: a TÜKÖR első (szlug-rendben) címsoros cikke — a várt címsor-szám
 * a törzséből jön, tehát a mérés bérlőtől függetlenül ugyanazt állítja. ⚠ Az ELSŐ, nem a
 * „legtöbb címsoros": mérve 2026-10-04, az utóbbi a referencia-bérlőnél egy kódblokkos cikkre
 * váltott, ahol a `#` a kód része, és a pontos horgony (`v0.app-…`) a sluggoló szabálya.
 */
const CIMSOROS = DOKUMENTUMOK.find((d) => cikkCimsorok(d.body).length > 0) ?? DOKUMENTUMOK[0];

test('REQ-ARTICLE-001: minden cikk 200-zal felel, és a törzse RENDERELT @smoke', async ({ page }) => {
  // ⚠ A szlug-halmaz a TÜKÖRBŐL jön, nem beírt listából: egy kiesett cikk így hiányként
  // jelenik meg, nem úgy, hogy a lista is vele együtt rövidül. Az ÜRES halmaz nem zöld.
  expect(DOKUMENTUMOK.length, 'a tükörben egyetlen cikk sincs — a mérésnek nincs tárgya').toBeGreaterThan(0);

  for (const doc of DOKUMENTUMOK) {
    await nyissCikket(page, doc.slug);
    await expect(page.locator('h1')).toHaveText(doc.title);
    // A törzs első VALÓDI bekezdése a lapon van — tehát nem üres `<main>` renderelt.
    const elsoBekezdes = deriveBlocks(doc.body).find(
      (b) => b.type === 'paragraph' && !b.text.startsWith('<') && !b.text.startsWith('|'),
    );
    expect(elsoBekezdes, `${doc.slug}: a törzsben nincs bekezdés`).toBeDefined();
  }
});

test('REQ-ARTICLE-002: a törzs MARKDOWN-jelölői NEM látszanak a szövegben', async ({ page }) => {
  /*
   * A migráció előtt a lap előre renderelt HTML-t injektált; most a markdownt a saját
   * renderelőnk képezi csomópontokká. A legolcsóbb regresszió az, hogy egy jelölő
   * feldolgozatlanul kikerül a szövegbe — ez a mérés azt fogja meg.
   */
  const doc = CIMSOROS;
  test.skip(cikkCimsorok(doc.body).length === 0, 'a bérlő cikkeiben nincs címsor — a jelölő-mérésnek nincs tárgya');
  await nyissCikket(page, doc.slug);
  const szoveg = (await torzs(page).innerText()).trim();
  expect(szoveg.length).toBeGreaterThan(0);
  expect(szoveg, 'nyers `##` címsor-jelölő a szövegben').not.toMatch(/(^|\n)#{1,6}\s/);
  expect(szoveg, 'nyers markdown link a szövegben').not.toMatch(/\]\(https?:\/\//);
  // ⚠ A `**` NEM tiltható általánosan: kódblokkban szerepelhet. A címsorok szövegében
  // viszont nem — ott a jelölőnek el kellett tűnnie.
  const cimsorok = await torzs(page).locator('h2, h3').allInnerTexts();
  expect(cimsorok.length, 'a törzs címsorai nem renderelődtek').toBeGreaterThanOrEqual(cikkCimsorok(doc.body).length);
  for (const c of cimsorok) expect(c, `jelölő maradt a címsorban: ${c}`).not.toMatch(/^#|\*\*/);
});

test('REQ-ARTICLE-003: a címsor-HORGONYOK megvannak — a mélylinkek nem törtek el', async ({ page }) => {
  /*
   * ⚠ A cikkek indexeltek és MEGOSZTOTTAK. Egy `#valami` horgony megváltozása néma: a
   * lap betölt, csak épp a link nem oda visz. A fidelitás-selftest ezt az orákulumhoz
   * méri; itt azt mérjük, hogy a KISZOLGÁLT lapon tényleg ott vannak.
   */
  const doc = CIMSOROS;
  const vart = cikkCimsorok(doc.body).length;
  test.skip(vart === 0, 'a bérlő cikkeiben nincs címsor — a horgony-mérésnek nincs tárgya');
  await nyissCikket(page, doc.slug);
  const idk = await torzs(page).locator('h2[id], h3[id]').evaluateAll((e) => e.map((x) => x.id));
  // A törzs MINDEN `##`/`###` címsora horgonyt kap — a várt szám a dokumentumból jön.
  expect(idk.length, 'nem minden címsornak van azonosítója').toBeGreaterThanOrEqual(vart);
  for (const id of idk) {
    // ⚠ Kisbetű, szám, kötőjel — BÁRMELY írásban: egy magyar címsor horgonya ékezetes marad
    // (`minta-az-első-szakasz`, mérve 2026-10-04 a seed cikkén), és ez a sluggoló szabálya.
    expect(id, `üres vagy gyanús horgony: ${JSON.stringify(id)}`).toMatch(/^[\p{Ll}\p{Nd}][\p{Ll}\p{Nd}-]*$/u);
  }
});

test('REQ-ARTICLE-004: az ÁBRÁK beágyazott SVG-ként jönnek, nem `<img>`-ként', async ({ page }) => {
  /*
   * ⚠⚠ MÉRT INDOK: a négy ábra `currentColor`-ral rajzol (12/15/46/37 előfordulás).
   * `<img>`-ként a szín az SVG SAJÁT gyökeréhez oldódna fel, feketére — némán, mert a
   * fájl betöltődik és a kapu zöld. A lapon tehát `<svg>`-nek kell állnia.
   */
  const abras = DOKUMENTUMOK.filter((d) => /<!--\s*FIGURE:/i.test(d.body));
  // ⚠ Az ábra a bérlő `public/`-jában él: a seednek nincs. Hogy a referencia-bérlőnél VAN mit
  // mérni, azt az `articles.berlo.spec.ts` őrzi — itt a hiány kimondott kihagyás, nem zöld.
  test.skip(abras.length === 0, 'a bérlő cikkeiben nincs ábra-jelölő — a mérésnek nincs tárgya');

  for (const doc of abras) {
    await nyissCikket(page, doc.slug);
    const figures = torzs(page).locator('figure');
    await expect(figures.first()).toBeVisible();
    const svgDb = await torzs(page).locator('figure svg').count();
    expect(svgDb, `${doc.slug}: az ábra nem beágyazott SVG`).toBeGreaterThan(0);
    expect(
      await torzs(page).locator('figure img').count(),
      `${doc.slug}: az ábra <img>-ként jött — a currentColor feketére oldódna`,
    ).toBe(0);
  }
});

test('REQ-ARTICLE-005: a sitemap minden cikk-URL-t hordoz, `lastmod`-dal', async ({ request }) => {
  /*
   * A 6.4 lánc-oldali fele. A dátum a DOKUMENTUMBÓL jön (`updatedAt`, és csak utána
   * `publishAt`) — nem a gitből, mert a cikkeket a Studio a TÁRBAN írja, és a repóbeli
   * tükör dátuma a szinkroné volna, nem a szerkesztésé.
   *
   * ⚠ AMIT EZ MA NEM TUD ELDÖNTENI: a hat élő cikk `updatedAt`-ja MIND `null`, tehát a
   * két forrás ugyanazt az értéket adja. A sorrend-szabályt (`updatedAt` előbb) ezért a
   * SELFTEST méri (`article-document.test.ts`), ahol a javított cikk esete előállítható.
   * Ez a mérés azt tartja, hogy a lánc VÉGÉN tényleg ott a dátum — ami 2026-09-23-ig 46
   * hírlevélnél épp hiányzott.
   */
  const bejegyzesek = await sitemapBejegyzesek(request);
  // A sitemap a cikkeken túl a lapokat is hordozza — legalább annyi sor, ahány cikk.
  expect(bejegyzesek.length).toBeGreaterThan(DOKUMENTUMOK.length);

  for (const doc of DOKUMENTUMOK) {
    const talalt = bejegyzesek.find((b) => b.url.endsWith(cikkUt(doc.slug)));
    expect(talalt, `${doc.slug}: nincs a sitemapban`).toBeDefined();
    const vart = articleLastModified(doc);
    if (vart === '') continue; // draft — a mező jogosan hiányzik
    expect(talalt?.lastmod?.slice(0, 10), `${doc.slug}: eltérő lastmod`).toBe(vart);
  }
});

test('REQ-ARTICLE-006: a cikk-URL-ek VÁLTOZATLANOK — a `.html` alak él', async ({ request }) => {
  // ⚠ A `trailingSlash: true` mellett is: a `.html` végződésű út NEM kap záró per-jelet,
  // és nem redirectel. Egy indexelt, megosztott URL elmozdulása néma forgalom-vesztés.
  for (const doc of DOKUMENTUMOK) {
    const valasz = await request.get(cikkUt(doc.slug), { maxRedirects: 0 });
    expect(valasz.status(), `${doc.slug}: nem 200 (${cikkUt(doc.slug)})`).toBe(200);
  }
});
