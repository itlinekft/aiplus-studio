import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { NAV_SEAT_LIMIT, siteMap } from '../site-map.ts';
import { loadNavDocument, menuFor, type NavDocument } from './nav-document.ts';
import { TEST_STORE_SKIP, tesztNav } from '../../../tests/fixtures/teszt-tar.ts';
import {
  LOCALES,
  MenuOpError,
  insertEntry,
  keyOf,
  moveEntry,
  navDoc,
  removeEntry,
  renameEntry,
  resolve,
  type NavDocs,
} from './menu-ops.ts';

// F29: ezek a tesztek kétnyelvű menüt mérnek; csak magyar bérlő fáján kimaradnak (a csak magyar eset: `src/lib/nav/csak-magyar.test.ts`).
const KETNYELVU = { skip: LOCALES.includes('en') ? false : 'a bérlőnek nincs angol nyelve (F29)' };

// SELFTEST — `menu-and-page-lifecycle` 2.1–2.6.

// A menü a mag teszt-tárából (`tests/fixtures/tar/`), nem a bérlő élő tartalmából.
const docs = (): NavDocs => ({ hu: tesztNav('hu'), en: tesztNav('en') });

// ── 2.1 Feloldás három módon ────────────────────────────────────────────────

test('2.1 feloldás href szerint', { skip: TEST_STORE_SKIP }, () => {
  assert.equal(resolve(docs(), { href: '/megoldasok' }), '/megoldasok');
});

test('2.1 feloldás teljes felirat-útvonal szerint, magyarul', { skip: TEST_STORE_SKIP }, () => {
  const key = resolve(docs(), {
    labelPath: ['Megoldások', 'Gyártó- és ipari szoftver'],
    locale: 'hu',
  });
  assert.equal(key, '/megoldasok/gyartoszoftver');
});

test('2.1 feloldás teljes felirat-útvonal szerint, angolul — UGYANAZ a menüpont', { skip: TEST_STORE_SKIP }, () => {
  const key = resolve(docs(), {
    labelPath: ['Solutions', 'Manufacturing & industrial software'],
    locale: 'en',
  });
  assert.equal(key, '/megoldasok/gyartoszoftver');
});

test('2.1 feloldás nyelvenkénti felirat-térképpel', { skip: TEST_STORE_SKIP }, () => {
  const key = resolve(docs(), { labels: { hu: 'Oktatás', en: 'Education' } });
  assert.equal(key, '/oktatas');
});

test('2.1 a szerkesztő a LÁTOTT nevet adja meg: a magyar felirat elég', { skip: TEST_STORE_SKIP }, () => {
  // A követelmény indoka: „a szerkesztő azt a nevet ismeri, amit lát".
  assert.equal(resolve(docs(), { labels: { hu: 'Mibe kerül' } }), '/mibe-kerul');
});

test('2.1 ismeretlen felirat-útvonal HIBA, nem csendes null', { skip: TEST_STORE_SKIP }, () => {
  assert.throws(
    () => resolve(docs(), { labelPath: ['Nincs ilyen'], locale: 'hu' }),
    /nem oldható fel/,
  );
});

// ── 2.2 Kétértelműség ───────────────────────────────────────────────────────
//
// ⚠ A SZABÁLYNAK MA NINCS ÉLŐ PÉLDÁNYA — mérve: 0 duplikált magyar felirat a 21
// menüpont között. A tesztnek ezért KONSTRUÁLNIA kell a helyzetet. Ez nem a szabály
// feleslegességét bizonyítja, hanem azt, hogy a mai állapot véletlenül jó: két
// azonos feliratú menüpont bármikor születhet (pl. két „Áttekintés"), és a tippelés
// némán ROSSZ menüpontot mozdítana el.

/** Két azonos feliratú, KÜLÖNBÖZŐ menüpont — szándékosan előállítva. */
function withAmbiguity(): NavDocs {
  const base = docs();
  const clash = 'Áttekintés';
  const patch = (d: NavDocument): NavDocument => ({
    entries: d.entries.map((e) =>
      e.href === '/oktatas' || e.href === '/open-source' ? { ...e, label: clash } : e,
    ),
  });
  return { hu: patch(navDoc(base, 'hu')), en: patch(navDoc(base, 'en')) };
}

test('2.2 a kétértelmű célzás HIBÁT ad, és MEGNEVEZI mindkét jelöltet', { skip: TEST_STORE_SKIP }, () => {
  try {
    resolve(withAmbiguity(), { labelPath: ['Áttekintés'], locale: 'hu' });
    assert.fail('a kétértelmű célzásnak buknia kellett volna');
  } catch (err) {
    assert.ok(err instanceof MenuOpError);
    const msg = (err as Error).message;
    assert.match(msg, /KÉTÉRTELMŰ/);
    // A követelmény: az üzenet megnevezi mindkét jelöltet.
    assert.match(msg, /\/oktatas/);
    assert.match(msg, /\/open-source/);
  }
});

test('2.2 a felirat-térképes célzás is bukik kétértelműségre', { skip: TEST_STORE_SKIP }, () => {
  assert.throws(
    () => resolve(withAmbiguity(), { labels: { hu: 'Áttekintés' } }),
    /KÉTÉRTELMŰ.*\/oktatas.*\/open-source/s,
  );
});

test('2.2 a kétértelműség ELLENÉRE a href-célzás továbbra is működik', { skip: TEST_STORE_SKIP }, () => {
  // Ez a menekülőút, amit a hibaüzenet ajánl — legyen igaz.
  assert.equal(resolve(withAmbiguity(), { href: '/oktatas' }), '/oktatas');
});

test('2.2 KONTROLL: a valódi dokumentumban NINCS kétértelműség', { skip: TEST_STORE_SKIP }, () => {
  const labels = navDoc(docs(), 'hu').entries.map((e) => e.label);
  assert.equal(new Set(labels).size, labels.length, 'duplikált magyar felirat jelent meg');
});

// ── 2.3 Műveletek ───────────────────────────────────────────────────────────

test('2.3 átnevezés nyelvenként, a szerkezet érintetlenül', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, () => {
  const before = docs();
  const after = renameEntry(before, { href: '/mibe-kerul' }, { hu: 'Árak', en: 'Pricing' });

  assert.equal(navDoc(after, 'hu').entries.find((e) => e.href === '/mibe-kerul')!.label, 'Árak');
  assert.equal(navDoc(after, 'en').entries.find((e) => e.href === '/mibe-kerul')!.label, 'Pricing');
  // A gerinc (href + parent + order) nem mozdult.
  const spine = (d: NavDocs) =>
    navDoc(d, 'hu').entries.map((e) => `${keyOf(e)}|${e.parent ?? ''}|${e.order}`).sort();
  assert.deepEqual(spine(after), spine(before));
  // És az eredeti dokumentum NEM változott (tiszta függvény).
  assert.equal(navDoc(before, 'hu').entries.find((e) => e.href === '/mibe-kerul')!.label, 'Mibe kerül');
});

test('2.3 nem létező lapra mutató beszúrás BUKIK — a menü nem hirdethet nem létező lapot', { skip: TEST_STORE_SKIP }, () => {
  assert.throws(
    () => insertEntry(docs(), { href: '/nincs-ilyen-lap', labels: { hu: 'X', en: 'X' } }),
    /sem a lap-táblában, sem a tárban nem lap/,
  );
});

// ── `studio-page-create` D4 — a menü TÁR-LAPRA is mutathat ──────────────────

test('SPC tár-lapra mutató beszúrás ÁTMEGY, ha a lap a tárban van — és csak akkor', { skip: TEST_STORE_SKIP }, () => {
  // ⚠ Gyerekként: a fejléc-sáv a 6-os plafonon áll, új legfelső tétel ott amúgy is elbukna.
  const tar = new Set(['/megoldasok/uj-tar-lap']);
  const uj = insertEntry(
    docs(),
    { parent: '/megoldasok', href: '/megoldasok/uj-tar-lap', labels: { hu: 'Studio', en: 'Studio' } },
    tar,
  );
  assert.ok(navDoc(uj, 'hu').entries.some((e) => e.href === '/megoldasok/uj-tar-lap'));
  assert.throws(
    () => insertEntry(docs(), { parent: '/megoldasok', href: '/megoldasok/mas', labels: { hu: 'X', en: 'X' } }, tar),
    /sem a lap-táblában, sem a tárban nem lap/,
  );
});

test('SPC legfelső szintű tár-lap a FEJLÉCBE kerül (szerep nélkül némán kiesne), a láblécbe nem', { skip: TEST_STORE_SKIP }, () => {
  const d = navDoc(docs(), 'hu');
  const kezi = { ...d, entries: [...d.entries, { href: '/uj-tarlap', label: 'Új', order: 99 }] };
  assert.equal(menuFor(kezi as typeof d, 'nav').some((i) => i.href === '/uj-tarlap'), true);
  assert.equal(menuFor(kezi as typeof d, 'footer').some((i) => i.label === 'Új'), false);
});

test('2.3 egy menüpont nem lehet a saját szülője', { skip: TEST_STORE_SKIP }, () => {
  assert.throws(
    () => moveEntry(docs(), { href: '/megoldasok' }, { parent: '/megoldasok' }),
    /nem lehet a saját szülője/,
  );
});

test('2.3 törlés: a menüpont eltűnik MINDKÉT nyelvből, a testvérek újraszámozódnak', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, () => {
  const after = removeEntry(docs(), { href: '/mibe-kerul' });
  for (const loc of ['hu', 'en'] as const) {
    assert.ok(!navDoc(after, loc).entries.some((e) => e.href === '/mibe-kerul'));
    const tops = navDoc(after, loc).entries.filter((e) => e.parent === undefined).map((e) => e.order);
    assert.deepEqual([...tops].sort((a, b) => a - b), tops.map((_, i) => i + 1));
  }
});

test('2.3 gyerekes menüpont törlése HIBA, és megnevezi a gyerekeket', { skip: TEST_STORE_SKIP }, () => {
  // A gyerekszám a dokumentumból jön: egy új lenyíló-tétel ne bukassa a tesztet (2026-10-04, `/ai-fejlesztes`).
  const n = navDoc(docs(), 'hu').entries.filter((e) => e.parent === '/megoldasok').length;
  assert.ok(n > 0, 'a /megoldasok alatt nincs gyerek — a teszt nem mérne semmit');
  assert.throws(
    () => removeEntry(docs(), { href: '/megoldasok' }),
    new RegExp(`${n} gyereke van.*néma kaszkád tiltott`, 's'),
  );
});

// ── 2.4 / D2 — a tervezett menüpont nem hivatkozik lapra ────────────────────

test('2.4 tervezett menüpont href-fel BUKIK', { skip: TEST_STORE_SKIP }, () => {
  assert.throws(
    () =>
      insertEntry(docs(), {
        parent: '/megoldasok',
        href: '/megoldasok/vallalatiranyitas',
        labels: { hu: 'X', en: 'X' },
        planned: true,
      }),
    /tervezett menüpontnak nem lehet href-je/,
  );
});

test('2.4 a tervezett menüpont bekerül a menübe, de href NÉLKÜL', { skip: TEST_STORE_SKIP }, () => {
  // The parent is the first live header item of the fixture menu, read through the same menuFor: a fixed path such as
  // `/oktatas` breaks as soon as a tenant's page table gives that path another role (a redirect of an old address).
  const szulo = menuFor(navDoc(docs(), 'hu'), 'nav').find((i) => i.href !== undefined && !i.planned)!.href!;
  const after = insertEntry(docs(), {
    parent: szulo,
    labels: { hu: 'Hamarosan', en: 'Soon' },
    planned: true,
  });
  const kids = menuFor(navDoc(after, 'hu'), 'nav').find((i) => i.href === szulo)!.children;
  const planned = kids.find((k) => k.label === 'Hamarosan');
  assert.ok(planned, 'a tervezett menüpont nem jelent meg');
  assert.equal(planned!.href, undefined, 'a tervezett menüpontnak nem lehet URL-je');
  assert.equal(planned!.planned, true);
});

// ── 2.6 A törlés NEM nyúl a lap-dokumentumokhoz ─────────────────────────────

const pagesFingerprint = () => {
  const dir = join(process.cwd(), 'content', 'pages');
  return readdirSync(dir)
    .sort()
    .map((f) => `${f}:${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}`)
    .join('\n');
};

test('2.6 a modul nem is ismeri a lap-dokumentumok könyvtárát', () => {
  // Szerkezeti állítás a viselkedési mellé: ha valaki később fájlírást vezetne be
  // ide, ez pirosít. A tiszta függvény nem ígéret, hanem ellenőrizhető tulajdonság.
  // ⚠ A KOMMENTEKET LE KELL VÁGNI, különben a fájl saját magyarázata bukik el rajta:
  // a fejléc kimondja, hogy ezt a könyvtárat nem ismeri — és ettől a literál ott van
  // a forrásban. Ez a teszt a KÓDRÓL szól, nem a prózáról.
  const src = readFileSync(join(process.cwd(), 'src/lib/nav/menu-ops.ts'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!src.includes('content/pages'), 'a menü-műveletek a lap-könyvtárra hivatkoznak');
  assert.ok(!/from '.*blocks\//.test(src), 'a menü-műveletek a blokk-rétegből importálnak');
  assert.ok(!src.includes('writeFileSync'), 'a menü-műveletek fájlt írnak');
  // Kontroll: a levágás nem ürítette ki a forrást — különben az állítások vakok.
  assert.ok(src.includes('export function removeEntry'), 'a komment-levágás túl sokat vitt el');
});

// ── `site-structure-and-menu` D3 — a hibának KÓDJA van (a referencia-Studio `MenuHibaKod`-ja + két helyi szabály) ──

const kodja = (f: () => unknown): string => {
  try {
    f();
  } catch (err) {
    assert.ok(err instanceof MenuOpError, `nem MenuOpError: ${String(err)}`);
    return err.kod;
  }
  assert.fail('a műveletnek buknia kellett volna');
};

test('KÓD minden elutasítás-fajta a saját kódját viszi', { skip: TEST_STORE_SKIP }, () => {
  assert.equal(kodja(() => resolve(docs(), { labelPath: ['Nincs ilyen'], locale: 'hu' })), 'nincs-cel');
  assert.equal(kodja(() => resolve(docs(), { href: '/nincs-ilyen' })), 'nincs-cel');
  assert.equal(kodja(() => resolve(withAmbiguity(), { labelPath: ['Áttekintés'], locale: 'hu' })), 'ketertelmu-cel');
  assert.equal(kodja(() => removeEntry(docs(), { href: '/megoldasok' })), 'gyerekes-torles');
  assert.equal(kodja(() => moveEntry(docs(), { href: '/megoldasok' }, { parent: '/megoldasok' })), 'ciklus');
  assert.equal(
    kodja(() => insertEntry(docs(), { labels: { hu: 'Referenciák', en: 'References' }, planned: true })),
    'sav-plafon',
  );
  assert.equal(kodja(() => insertEntry(docs(), { href: '/nincs-ilyen-lap', labels: { hu: 'X', en: 'X' } })), 'nincs-lap');
});

// ── studio-i18n-en 5.1: every refusal carries its catalogue key ─────────────────────────────

test('MO-COPY every MenuOpError names its catalogue key, so the pane and the server can show it in either language', () => {
  const src = readFileSync(new URL('./menu-ops.ts', import.meta.url), 'utf8');
  const sites = src.split('new MenuOpError(').slice(1);
  assert.ok(sites.length >= 20, `found ${sites.length}`);
  for (const site of sites) {
    // The argument list up to the closing `);` of the throw.
    const args = site.slice(0, site.indexOf(');') + 1);
    assert.match(args, /copy\('[a-zA-Z]+'/, `a MenuOpError without a catalogue key: ${args.slice(0, 120)}`);
  }
});

test('MO-COPY the key and its values travel with the error', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, () => {
  const hiba = (fn: () => unknown): MenuOpError => {
    try {
      fn();
    } catch (err) {
      if (err instanceof MenuOpError) return err;
      throw err;
    }
    assert.fail('no MenuOpError');
  };
  const nincs = hiba(() => resolve(docs(), { href: '/nincs-ilyen' }));
  assert.deepEqual(nincs.copy, { key: 'studio.menuOps.noEntry', vars: { href: '/nincs-ilyen' } });
  const sajat = hiba(() => moveEntry(docs(), { href: '/megoldasok' }, { parent: '/megoldasok' }));
  assert.equal(sajat.copy?.key, 'studio.menuOps.ownParent');
  const tervezett = hiba(() => insertEntry(docs(), { href: '/x', labels: { hu: 'X', en: 'X' }, planned: true }));
  assert.equal(tervezett.copy?.key, 'studio.menuOps.plannedWithHref');
});

// `site-search` proof 4.2: the search page is a core route, not a store page; the menu may link to it.
// Reads the test store like the other insertEntry tests: skipped where it is absent (the studio-core extraction, K2).
test('MO-CODE-ROUTE a menu item to /kereses is not refused as a missing page; the editor routes still are', { skip: TEST_STORE_SKIP }, () => {
  const code = (href: string) => {
    try {
      insertEntry(docs(), { href, labels: { hu: 'Keresés', en: 'Search' } });
      return 'ok';
    } catch (e) {
      return (e as { kod?: string; code?: string }).kod ?? (e as { code?: string }).code ?? 'other';
    }
  };
  // The test menu is at its seat limit, so the item may be refused for that; never as a missing page.
  assert.notEqual(code('/kereses'), 'nincs-lap');
  assert.equal(code('/studio/meghivo'), 'nincs-lap');
});
