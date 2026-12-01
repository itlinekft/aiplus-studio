import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { archiveDocumentKey, archiveDraftKey, documentKey, draftDocumentKey } from '../blocks/document-key.ts';
import { readArchivedPagePaths, readPublishedPagePaths, readStorePagePaths } from '../blocks/read.ts';
import { nyilvanosLapok } from '../page-membership.ts';
import { utOrKornyezet } from '../studio/lap-keszlet.ts';
import { contentStore, resetContentStoreForTests } from '../content-store/server.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { confirm, planArchive } from './lifecycle.ts';
import { locales } from '../../tenant/nyelvek.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

/*
 * SELFTEST — `studio-destructive-ops` 2.7, D2.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A MÉRÉS A VALÓDI OLVASÓKON FUT, NEM ÚJRAÍRT SZŰRŐN
 * ══════════════════════════════════════════════════════════════════════════
 * A D2 döntés VÉGSŐ indoka az volt, hogy az előtag-váltás SZERKEZETILEG ejti ki az archivált
 * lapot: nem kell minden olvasónak emlékeznie egy új kizárásra. Ez az állítás akkor ér valamit,
 * ha a MEGLÉVŐ olvasókat kérdezzük — `readPublishedPagePaths`, `readStorePagePaths`,
 * `nyilvanosLapok` (a sitemap és az `llms.txt` forrása) és `utOrKornyezet` (az út-őr) —, nem egy
 * ide írt „szűri-e a `pages-archive/`-ot" próbát. Egy újraírt szűrőn mért kizárás pontosan azt a
 * kérdést hagyná nyitva, amiért a döntés megszületett.
 *
 * ⚠ ÉS A KIINDULÁS MÉRVE VAN: minden állítás előtt ELLENŐRIZZÜK, hogy a lap az archiválás ELŐTT
 * BENNE VAN a leltárban. Enélkül a „nincs benne" a mért esetben eleve teljesülne, és az állítás
 * nem tudna pirosra váltani (`.claude/rules/mutation-proof.md`).
 */

const enc = (s: string) => new TextEncoder().encode(s);
const LAP = 'megoldasok/gyartoszoftver';
const MASIK = 'megoldasok/adatelemzes';

/** A lemezen álló, VALÓDI dokumentum — kitalált fixtúra itt hamis biztonság volna. */
const igazi = (base: string) => readFileSync(`tests/fixtures/tar/pages/${base}`, 'utf8');

/**
 * Publikált (látható) dokumentum a megadott útra.
 *
 * ⚠ A `publishAt`-ot MÚLTRA állítjuk, nem hagyjuk el: a `readPublishedDocument` az ütemezett
 * lapot kihagyja, és egy hiányzó mezőre támaszkodó fixtúra a mérést a véletlenre bízná.
 */
function lathatoDok(forrasBase: string, ut: string): string {
  const d = JSON.parse(igazi(forrasBase)) as Record<string, unknown>;
  return JSON.stringify({ ...d, path: ut, publishAt: '2020-01-01T00:00:00.000Z' }, null, 2);
}

async function tarKettoLappal() {
  const dir = mkdtempSync(join(tmpdir(), 'archiv-leltar-'));
  process.env.STUDIO_CONTENT_BACKEND = 'file';
  process.env.STUDIO_CONTENT_DIR = dir;
  resetContentStoreForTests();
  const store = createFileStore(dir);
  await store.commit(
    [
      // A bérlő MINDEN nyelvén (hosted-tenants 1.6): a csak-magyar bérlőn nincs `en` dokumentum,
      // amit az archiválás — helyesen — nem mozgatna, és ami a leltárban maradna.
      ...locales.map((l) => ({ op: 'put' as const, path: documentKey(LAP, l), bytes: enc(lathatoDok(`megoldasok__gyartoszoftver.${l}.json`, LAP)) })),
      { op: 'put', path: documentKey(MASIK, 'hu'), bytes: enc(lathatoDok('megoldasok__gyartoszoftver.hu.json', MASIK)) },
      ...locales.map((l) => ({ op: 'put' as const, path: `nav.${l}.json`, bytes: enc(readFileSync(`tests/fixtures/tar/nav.${l}.json`, 'utf8')) })),
    ],
    { message: 'seed' },
  );
  return dir;
}

/**
 * Archiválás a VALÓDI úton — `planArchive` + `confirm`, nem kézzel mozgatott fájl.
 *
 * ⚠ A `confirm()`-ot használjuk, nem egy sajátos commitot: a `confirm` az, amit a felület és az
 * ajtó is hív, és egy külön írási út itt azt méri, amit a rendszer nem tesz.
 */
async function archival(ut: string): Promise<void> {
  const { store } = contentStore();
  await confirm(store, await planArchive(store, ut));
}

test('2.7 az archivált lap KIESIK mind a négy VALÓDI leltár-olvasóból', { skip: TEST_STORE_SKIP }, async () => {
  await tarKettoLappal();

  // ── A KIINDULÁS: a lap BENNE van. Ha ez nem áll, a többi állítás semmit nem mér.
  assert.ok((await readPublishedPagePaths('hu')).includes(LAP), 'a kiindulás rossz: a lap nincs is publikálva');
  assert.ok((await readStorePagePaths()).includes(LAP), 'a kiindulás rossz: a lap nincs a tár-leltárban');
  const elotte = await nyilvanosLapok();
  assert.ok(elotte.some((l) => l.path === `/${LAP}`), 'a kiindulás rossz: a lap nincs a nyilvános halmazban');
  const kornyElotte = await utOrKornyezet(contentStore().store);
  assert.ok(!kornyElotte.csomopontok.includes(`/${LAP}`), 'a kiindulás rossz: az út-őr dokumentum nélkülinek látja');

  await archival(LAP);

  // ── 1. A publikált utak (a catch-all `generateStaticParams` forrása)
  const publikalt = await readPublishedPagePaths('hu');
  assert.ok(!publikalt.includes(LAP), `az archivált lap MÉG a publikált utak közt van: ${publikalt.join(', ')}`);
  assert.ok(publikalt.includes(MASIK), 'a NEM archivált lap is kiesett — az archiválás túl sokat vitt');

  // ── 2. A tár minden lap-útja (a tagság-szétválasztás kulcsa)
  const tarUtak = await readStorePagePaths();
  assert.ok(!tarUtak.includes(LAP), `az archivált lap MÉG a tár-leltárban van: ${tarUtak.join(', ')}`);
  assert.ok(tarUtak.includes(MASIK));

  // ── 3. A sitemap és az `llms.txt` forrása
  const utana = await nyilvanosLapok();
  assert.ok(!utana.some((l) => l.path === `/${LAP}`), 'az archivált lap MÉG a sitemap/llms.txt halmazában van');
  assert.ok(utana.some((l) => l.path === `/${MASIK}`));

  // ── 4. Az ÚT-ŐR: az archivált út innentől „dokumentum nélküli csomópont" (ha a táblában van),
  //      tehát új lap NEM ülhet rá észrevétlenül — a foglaltság-mérés a `planRestore` dolga.
  const korny = await utOrKornyezet(contentStore().store);
  assert.ok(
    !korny.csomopontok.includes(`/${MASIK}`),
    'a NEM archivált lap az út-őrnek dokumentum nélkülivé lett',
  );
});

test('2.7 az archivált dokumentum a `pages-archive/` alatt VAN — nem tűnt el', { skip: TEST_STORE_SKIP }, async () => {
  await tarKettoLappal();
  await archival(LAP);
  const { store } = contentStore();
  // ⚠ Ez a párja az előző tesztnek: a „kiesett a leltárból" önmagában TÖRLÉS is lehetne, és épp
  // azt nem akartuk (D2). A kettő EGYÜTT mondja meg, hogy MOZGATÁS történt.
  for (const l of locales) assert.notEqual(await store.read(archiveDocumentKey(LAP, l)), null, `az archív ${l} dokumentum NINCS meg`);
  assert.equal(await store.read(documentKey(LAP, 'hu')), null, 'a forrás dokumentum MEGMARADT — nem mozgatás, másolás történt');
});

/*
 * ── 2.8 A `check:lap-szerkezet` H6 és a SEO-kapu NEM SZÓL az archivált dokumentumra ─────────
 *
 * ⚠ MIÉRT MÉRJÜK, ha „szerkezetileg úgyis kiesik". Ugyanaz az ok, amiért a 2.7 megfogott egy
 * mért hibát: a „szerkezetileg kiesik" ÁLLÍTÁS, és amíg nem mérjük, nem tudjuk, melyik olvasóra
 * áll. A H6 ma a `content/pages` könyvtárat LAPOSAN járja be; egy rekurzív bejárásra váltás
 * NÉMÁN behúzná az archívumot, és a kapu SEO-t követelne egy archivált lapon — amit a felületről
 * javítani sem lehet, mert a lap nincs is nyitva.
 *
 * ⚠ A PRÓBA-DOKUMENTUM SZÁNDÉKOSAN ROSSZ: publikált ÉS `seo` nélküli. Egy jó dokumentumon a
 * „nem szól" állítás akkor is teljesülne, ha a kapu látja — és akkor semmit nem mérnénk.
 */
test('2.7 a `readArchivedPagePaths` az archivált DRAFTOT nem sorolja külön útként', { skip: TEST_STORE_SKIP }, async () => {
  const dir = await tarKettoLappal();
  // ⚠ Az archiválás a DRAFTOT is átviszi (`pages-archive/<base>.<locale>.draft.json`, 2.1). Ha az
  // olvasó a draft-változatot is út-nak veszi, UGYANAZ a lap kétszer kerül a halmazba — és a
  // `page-membership` kizárása ettől még működik, tehát a hiba NÉMA marad. Ezért mérjük külön.
  const { store } = contentStore();
  await store.commit(
    [{ op: 'put', path: draftDocumentKey(LAP, 'hu'), bytes: enc(lathatoDok('megoldasok__gyartoszoftver.hu.json', LAP)) }],
    { message: 'draft', expectedVersion: await store.head() },
  );
  await archival(LAP);
  const utak = await readArchivedPagePaths();
  assert.deepEqual(utak, [LAP], `az archivált utak halmaza nem PONTOSAN a lap: ${JSON.stringify(utak)}`);
  assert.notEqual(
    await contentStore().store.read(archiveDraftKey(LAP, 'hu')),
    null,
    `a kiindulás rossz: az archivált draft nincs is meg (${dir})`,
  );
});

test('2.8 a H6 kapu az ARCHIVÁLT, SEO nélküli dokumentumra NEM szól', { skip: TEST_STORE_SKIP }, async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const gyoker = mkdtempSync(join(tmpdir(), 'h6-archiv-'));
  mkdirSync(join(gyoker, 'pages'), { recursive: true });
  mkdirSync(join(gyoker, 'pages-archive'), { recursive: true });

  // A `pages/` alatt EGY hibátlan dokumentum — hogy a kapu legyen mit mérnie, és ne üres fán zöldüljön.
  const jo = JSON.parse(lathatoDok('megoldasok__gyartoszoftver.hu.json', LAP)) as Record<string, unknown>;
  jo.seo = { title: 'Van címe', description: 'Van leírása.' };
  writeFileSync(join(gyoker, 'pages', 'megoldasok__gyartoszoftver.hu.json'), JSON.stringify(jo, null, 2));

  // Az ARCHÍVUM alatt UGYANEZ, de publikáltan és `seo` NÉLKÜL — ezen a H6 pirosra váltana.
  const rossz = { ...jo };
  delete rossz.seo;
  writeFileSync(
    join(gyoker, 'pages-archive', 'megoldasok__archivalt.hu.json'),
    JSON.stringify({ ...rossz, path: 'megoldasok/archivalt' }, null, 2),
  );

  let kimenet = '';
  let kod = 0;
  try {
    kimenet = execFileSync(
      process.execPath,
      ['--experimental-strip-types', 'scripts/check-lap-szerkezet.mjs', '--dir', gyoker],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    kod = err.status ?? 1;
    kimenet = `${err.stdout ?? ''}${err.stderr ?? ''}`;
  }
  assert.equal(kod, 0, `a kapu PIROS lett az archivált dokumentum miatt:\n${kimenet}`);
  assert.doesNotMatch(kimenet, /archivalt/, 'a kapu MEGNEVEZTE az archivált dokumentumot — tehát látja');
  // ⚠ ÉS a kapu tényleg MÉRT is valamit: egy látható dokumentumot számolt, nem nullát.
  assert.match(kimenet, /1 látható dokumentum SEO-ja megvan/, `a kapu nem mért látható dokumentumot:\n${kimenet}`);
});
