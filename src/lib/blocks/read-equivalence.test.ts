import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

import { validatePage, type PageDocument } from './block-model.ts';
import { allowForBerlo, osszesBlokkTipus } from './berlo-tipusok.ts';
import tukorManifest from '../../data/content-sync.generated.json' with { type: 'json' };
import { parsePageDocument } from './parse-page.ts';
import { allowIgazitas, readDocument } from './read.ts';
import { readNavDocument } from '../nav/nav-read.ts';
import { validateNavDocument } from '../nav/nav-document.ts';
import { locales } from '../../tenant/nyelvek.ts';

// SELFTEST — `content-store-activation` 3.4.
//
// ## ⚠⚠ MIÉRT NEM A GOLDENEK ÚJRAFELVÉTELÉVEL
//
// A 3.4 azt kéri, hogy a RENDERELTEK tartalma változatlan legyen. A kézenfekvő
// módszer — „fényképezzük újra, és nézzük meg" — pontosan az, ami 2026-09-23-án
// ELNYELTE a tartalomvesztést: a goldenek újrafelvétele a HIÁNYT is befotózza, és
// utána minden zöld (`solution-page-blocks` 6.1, `nyitott-dontesek.md` 8.).
//
// Ezért ÉRTÉK-SZINTŰ összehasonlítás.
//
// ⚠ A VÁLTÁS PILLANATÁBAN ez a fájl a RÉGI (`load.ts`, `node:fs`) és az ÚJ
// (`read.ts`, tár-szerződés) utat vetette össze mind a 12 dokumentumon — az volt a
// 3.4 tényleges bizonyítéka, és zölden futott. A `load.ts` ezzel elvégezte a dolgát
// és kiesett (3.1: „a `loadDocument()` HELYÉRE"), tehát az összevetés másik fele ma
// a LEMEZ MAGA: amit a tár ad, annak egyeznie kell azzal, ami a fájlban van.
//
// Ez a tartósabb invariáns is: nem két implementáció egyezését méri, hanem azt,
// hogy a tár-út nem veszít és nem told hozzá semmit a forráshoz képest.

const DOCS = readdirSync('content/pages')
  .filter((f) => f.endsWith('.json'))
  .map((f) => {
    const m = f.match(/^(.+)\.([a-z]{2})\.json$/);
    return { file: f, path: m![1].replace(/__/g, '/'), locale: m![2] };
  })
  .sort((a, b) => a.file.localeCompare(b.file));

/**
 * A TÜKÖR-MANIFEST lap-bejegyzései — a `content:sync` írja, a tár-fejjel együtt.
 *
 * ⚠ EZ A MÁSODIK, FÜGGETLEN FORRÁS. A `DOCS` a KÖNYVTÁRAT olvassa, ez a MANIFESTET;
 * a kettőnek egyeznie kell. Korábban itt egy kézzel írt DARABSZÁM állt (28 → … → 52),
 * és minden Studio-beli lap-létrehozás elsodorta: a szám léptetése külön commit volt,
 * és a léptetés maga SOSEM bukott meg érdemben — csak zajt adott. Egy állítás, amit
 * mindig „javítani" kell, nem mér, hanem szoktat.
 *
 * ⚠ AMIT A SZÁM TUDOTT, AZT EZ IS TUDJA, sőt többet: az üres halmaz ellen külön ág véd
 * (l. lent), a hiányzó vagy fölös dokumentumot pedig NÉV SZERINT nevezi meg, nem csak
 * annyit mond, hogy „51 helyett 52".
 */
const MANIFEST_LAPOK = Object.keys((tukorManifest as { files: Record<string, string> }).files)
  .filter((k) => /^pages\/.+\.[a-z]{2}\.json$/.test(k))
  .map((k) => k.slice('pages/'.length))
  // ⚠ UGYANAZ a rendező, mint a `DOCS`-é. Egy `.sort()` itt kód-egység szerint rendez
  // (`hogyan-dolgozunk__x` a `hogyan-dolgozunk.hu` ELÉ), a `DOCS` viszont `localeCompare`-rel
  // — a két lista így AZONOS halmazra is eltérőnek látszana, és a kapu hamis pirosat adna.
  .sort((a, b) => a.localeCompare(b));

test('3.4 a lap-dokumentumok halmaza EGYEZIK a tükör-manifesttel', () => {
  // ⚠ AZ ÜRES HALMAZ NEM ZÖLD. Ha mindkét forrás nullára esne, az alábbi ciklusok
  // ÜRESEN futnának, és minden teszt zöld maradna anélkül, hogy bármit összevetett
  // volna. Ez az ág ezért a darabszám-őr ÖRÖKÖSE, és nem hagyható el.
  assert.ok(
    MANIFEST_LAPOK.length > 0,
    'a tükör-manifest EGYETLEN lap-dokumentumot sem sorol — a 3.4 ciklusai üresen futnának',
  );
  assert.ok(DOCS.length > 0, 'a content/pages ÜRES — a 3.4 ciklusai üresen futnának');

  // A halmazok azonosak: ami a lemezen van, azt a manifest is sorolja, és fordítva.
  // Eltérésre a `deepEqual` MEGNEVEZI a fájlt — a `check:content-mirror` pedig
  // megmondja, melyik irányba kell szinkronizálni.
  assert.deepEqual(
    DOCS.map((d) => d.file),
    MANIFEST_LAPOK,
    'a content/pages és a tükör-manifest lap-listája ELTÉR — futtasd: npm run content:sync',
  );
});

test('3.4 a tár-út ÉRTÉK-SZINTEN azt adja, ami a fájlban van', async () => {
  for (const { file, path, locale } of DOCS) {
    // The tenant types of `allow` are the running theme's (`allowIgazitas`, v0.7.2): a page published under the
    // previous theme reads with the current list; everything else is the file, value for value.
    // through the one parse helper, as the read path does: a stored pre-v0.14 `berlo-` name reads as `tenant-` (D4)
    const fajl: PageDocument = parsePageDocument(readFileSync(`content/pages/${file}`, 'utf8'));
    const onDisk = validatePage(allowIgazitas(fajl, path, locale, allowForBerlo(fajl.template)), osszesBlokkTipus());
    assert.deepEqual(
      await readDocument(path, locale),
      onDisk,
      `a tár-út ELTÉR a forrástól — ${path} (${locale}). Ez tartalom-eltérés, nem stílus.`,
    );
  }
});

test('3.4 a nem létező dokumentum a tár-úton is `null`', async () => {
  assert.equal(await readDocument('megoldasok/nincs-ilyen', 'hu'), null);
});

/* ── 3.3 ugyanez a nav-dokumentumra ──────────────────────────────────────────
 * A menü a fejlécet, a láblécet, a `sitemap.xml`-t és az `llms.txt`-t táplálja —
 * négy felszínt, amiből HÁROM GÉPI. Egy néma eltérés itt nem látszana a lapon,
 * viszont a keresők azonnal más fát kapnának.
 *
 * A bérlő NYELVEIN megy végig (`src/tenant/nyelvek.ts`), nem rögzített hu+en-en: egy
 * csak-magyar bérlő tükrében helyesen nincs `nav.en.json` (mérve 2026-10-05, v0.1.10,
 * asztalos téma: ENOENT → a `check:blocks` piros volt egy ép bérlőn).
 */
test('3.3 a nav-dokumentum a táron át azonos a forrással, a bérlő minden nyelvén', async () => {
  for (const locale of locales) {
    const onDisk = validateNavDocument(
      JSON.parse(readFileSync(`content/nav.${locale}.json`, 'utf8')),
      `nav.${locale}.json`,
    );
    assert.deepEqual(await readNavDocument(locale), onDisk, `a nav ELTÉR — ${locale}`);
  }
});
