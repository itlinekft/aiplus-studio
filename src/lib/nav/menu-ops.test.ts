import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';
import { NAV_SEAT_LIMIT, siteMap } from '../site-map.ts';
import { loadNavDocument, menuFor, type NavDocument } from './nav-document.ts';
import { TEST_STORE_SKIP, tesztNav } from '../../../tests/fixtures/teszt-tar.ts';
import {
  LOCALES,
  MenuOpError,
  firstRowValue,
  indentEntry,
  insertEntry,
  keyOf,
  liftChildren,
  liftChildrenAndRemove,
  moveEntry,
  navDoc,
  outdentEntry,
  removeEntry,
  renameEntry,
  resolve,
  rowMoveReasons,
  rowMoves,
  setAllLabel,
  type NavDocs,
} from './menu-ops.ts';
import { menuUnsaved } from '../studio/menu-pane-follow.ts';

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

// ── `studio-ui-gaps` 2.2–2.6: indent, outdent, lift the children, the first row, which moves apply ──────────────────
//
// The fixtures are store pages (no `siteMap` node), so they need no test store.

type Fixture = NavDocument['entries'];
const fixture = (entries: Fixture): NavDocs => Object.fromEntries(LOCALES.map((l) => [l, { entries: entries.map((e) => ({ ...e })) }]));
const HAS_EN = (LOCALES as readonly string[]).includes('en');

/** Pólók › Gyerek, Felnőtt; then „Más" and „Rólam" on the top level. */
const family = (): NavDocs =>
  fixture([
    { href: '/polok', label: 'Pólók', allLabel: 'Minden póló', order: 1 },
    { href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 },
    { href: '/polok/felnott', label: 'Felnőtt', parent: '/polok', order: 2 },
    { href: '/mas', label: 'Más', order: 2 },
    { href: '/rolam', label: 'Rólam', order: 3 },
  ]);

/** The same with a stored third level: Pólók › Gyerek › Kapucnis. */
const legacy = (): NavDocs => {
  const d = family();
  for (const l of LOCALES) d[l]!.entries.push({ href: '/polok/gyerek/kapucnis', label: 'Kapucnis', parent: '/polok/gyerek', order: 1 });
  return d;
};

const refused = (fn: () => unknown): MenuOpError => {
  try {
    fn();
  } catch (err) {
    if (err instanceof MenuOpError) return err;
    throw err;
  }
  return assert.fail('no MenuOpError');
};

/** `[parent, order]` per href, canonical language: the structure a move changes. */
const shape = (d: NavDocs) => navDoc(d, LOCALES[0]).entries.map((e) => `${e.href ?? e.label}<${e.parent ?? ''}#${e.order}`).sort();
const level = (d: NavDocs, href: string): number => {
  const doc = navDoc(d, LOCALES[0]);
  let n = 1;
  for (let e = doc.entries.find((x) => x.href === href); e?.parent !== undefined && n < 10; e = doc.entries.find((x) => keyOf(x) === e!.parent)) n += 1;
  return n;
};
const hrefsUnder = (d: NavDocs, parent: string | undefined) =>
  navDoc(d, LOCALES[0]).entries.filter((e) => e.parent === parent).sort((a, b) => a.order - b.order).map((e) => e.href ?? e.label);

test('UG-INDENT the entry goes under the top entry above it, at the end of its children, in every language', () => {
  const input = family();
  const out = indentEntry(input, { href: '/mas' });
  for (const l of LOCALES) {
    assert.deepEqual(hrefsUnder(out, '/polok'), ['/polok/gyerek', '/polok/felnott', '/mas'], l);
    assert.equal(out[l]!.entries.find((e) => e.href === '/mas')!.parent, '/polok');
  }
  assert.deepEqual(hrefsUnder(out, undefined), ['/polok', '/rolam']);
  assert.equal(JSON.stringify(input), JSON.stringify(family()), 'the input is untouched');
  // The first child of a parent writes no first row (box 55): the header derives it from the label.
  const solo = indentEntry(family(), { href: '/rolam' });
  assert.equal(solo.hu!.entries.find((e) => e.href === '/mas')!.allLabel, undefined);
  const kids = indentEntry(fixture([{ href: '/a', label: 'A', order: 1 }, { href: '/b', label: 'B', order: 2 }]), { href: '/b' });
  assert.equal(kids.hu!.entries.find((e) => e.href === '/a')!.allLabel, undefined);
});

test('UG-INDENT the first top entry and a child are refused with no-entry-above, the menu unchanged', () => {
  const input = family();
  const before = shape(input);
  const first = refused(() => indentEntry(input, { href: '/polok' }));
  assert.equal(first.kod, 'no-entry-above');
  assert.deepEqual(first.copy, { key: 'studio.menuOps.noEntryAbove', vars: { label: 'Pólók' } });
  assert.equal(refused(() => indentEntry(input, { href: '/polok/felnott' })).kod, 'no-entry-above');
  assert.deepEqual(shape(input), before);
});

test('UG-INDENT under a planned entry is refused, and no entry gets a planned: parent', () => {
  const input = fixture([
    { label: 'Hamarosan', order: 1, planned: true },
    { href: '/mas', label: 'Más', order: 2 },
  ]);
  const before = JSON.stringify(input);
  const err = refused(() => indentEntry(input, { href: '/mas' }));
  assert.equal(err.kod, 'planned-parent');
  assert.deepEqual(err.copy, { key: 'studio.menuOps.plannedParent', vars: { label: 'Más', parent: 'Hamarosan' } });
  assert.equal(JSON.stringify(input), before);
  // A planned entry itself may go under a real one: its key carries the parent's href, so the header still builds it.
  const planned = fixture([
    { href: '/mas', label: 'Más', order: 1 },
    { label: 'Hamarosan', order: 2, planned: true },
  ]);
  const out = indentEntry(planned, { key: 'planned:#2' });
  assert.equal(out.hu!.entries.find((e) => e.planned)!.parent, '/mas');
  assert.ok(out.hu!.entries.every((e) => e.parent === undefined || !e.parent.startsWith('planned:')));
});

test('UG-OUTDENT a child goes to the top level right after its former parent', () => {
  const input = family();
  const out = outdentEntry(input, { href: '/polok/gyerek' });
  for (const l of LOCALES) assert.equal(out[l]!.entries.find((e) => e.href === '/polok/gyerek')!.parent, undefined);
  assert.deepEqual(hrefsUnder(out, undefined), ['/polok', '/polok/gyerek', '/mas', '/rolam']);
  assert.deepEqual(hrefsUnder(out, '/polok'), ['/polok/felnott']);
  assert.equal(JSON.stringify(input), JSON.stringify(family()));
  // A top-level entry has nowhere to go.
  const err = refused(() => outdentEntry(family(), { href: '/mas' }));
  assert.equal(err.kod, 'ervenytelen-keres');
  assert.equal(err.copy?.key, 'studio.menuOps.alreadyTop');
});

test('UG-OUTDENT then INDENT puts the entry back under the entry above', () => {
  const out = indentEntry(outdentEntry(family(), { href: '/polok/felnott' }), { href: '/polok/felnott' });
  assert.deepEqual(hrefsUnder(out, '/polok'), ['/polok/gyerek', '/polok/felnott']);
});

test('UG-LEGACY a three-level menu: every indent, outdent and lift moves within two levels or refuses with the menu unchanged', () => {
  const hrefs = navDoc(legacy(), LOCALES[0]).entries.map((e) => e.href!);
  for (const [name, op] of [['indent', indentEntry], ['outdent', outdentEntry], ['lift', liftChildren]] as const) {
    for (const href of hrefs) {
      const input = legacy();
      const before = JSON.stringify(input);
      try {
        const out = op(input, { href });
        // The entry the move touched sits within two levels (the stored third level stays where it was).
        const moved = name === 'lift' ? navDoc(input, LOCALES[0]).entries.filter((e) => e.parent === href).map((e) => e.href!) : [href];
        for (const h of moved) assert.ok(level(out, h) <= 2, `${name} ${href}: ${h} is on level ${level(out, h)}`);
      } catch (err) {
        assert.ok(err instanceof MenuOpError, `${name} ${href}: ${String(err)}`);
      }
      assert.equal(JSON.stringify(input), before, `${name} ${href}: the input changed`);
    }
  }
  // The stored third level comes up one level, to sit under its grandparent after its former parent.
  const out = outdentEntry(legacy(), { href: '/polok/gyerek/kapucnis' });
  assert.deepEqual(hrefsUnder(out, '/polok'), ['/polok/gyerek', '/polok/gyerek/kapucnis', '/polok/felnott']);
  assert.equal(level(out, '/polok/gyerek/kapucnis'), 2);
});

test('UG-LIFT the children stand at the parent\'s place in their order, then the parent can be removed', () => {
  const input = family();
  const lifted = liftChildren(input, { href: '/polok' });
  for (const l of LOCALES) assert.deepEqual(lifted[l]!.entries.filter((e) => e.parent === '/polok'), []);
  assert.deepEqual(hrefsUnder(lifted, undefined), ['/polok', '/polok/gyerek', '/polok/felnott', '/mas', '/rolam']);
  assert.equal(JSON.stringify(input), JSON.stringify(family()), 'the input is untouched');
  // removeEntry refuses the parent before the lift and accepts it after.
  assert.equal(refused(() => removeEntry(input, { href: '/polok' })).kod, 'gyerekes-torles');
  const gone = removeEntry(lifted, { href: '/polok' });
  assert.deepEqual(hrefsUnder(gone, undefined), ['/polok/gyerek', '/polok/felnott', '/mas', '/rolam']);
  for (const l of LOCALES) assert.deepEqual(gone[l]!.entries.map((e) => e.order).sort(), [1, 2, 3, 4]);
});

test('UG-LIFT a planned child is lifted in its order and not lost', () => {
  const input = fixture([
    { href: '/polok', label: 'Pólók', order: 1 },
    { href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 },
    { label: 'Hamarosan', parent: '/polok', order: 2, planned: true },
    { label: 'Később', parent: '/polok', order: 3, planned: true },
    { href: '/mas', label: 'Más', order: 2 },
  ]);
  const lifted = liftChildren(input, { href: '/polok' });
  assert.deepEqual(hrefsUnder(lifted, undefined), ['/polok', '/polok/gyerek', 'Hamarosan', 'Később', '/mas']);
  assert.equal(navDoc(lifted, LOCALES[0]).entries.length, 5);
  const gone = removeEntry(lifted, { href: '/polok' });
  assert.deepEqual(hrefsUnder(gone, undefined), ['/polok/gyerek', 'Hamarosan', 'Később', '/mas']);
});

test('UG-LIFT a seat-limit refusal leaves the menu unchanged', () => {
  // One free seat on the bar (the Kapcsolat anchor takes one): the first child fits, the second does not, and the
  // refusal comes after the first move, so the documents must still be the input.
  const tops: Fixture = [{ href: '/polok', label: 'Pólók', order: 1 }];
  for (let i = 0; i < NAV_SEAT_LIMIT - 3; i += 1) tops.push({ href: `/t${i}`, label: `T${i}`, order: i + 2 });
  const input = fixture([
    ...tops,
    { href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 },
    { href: '/polok/felnott', label: 'Felnőtt', parent: '/polok', order: 2 },
  ]);
  const before = JSON.stringify(input);
  const err = refused(() => liftChildren(input, { href: '/polok' }));
  assert.equal(err.kod, 'sav-plafon');
  assert.equal(JSON.stringify(input), before);
});

test('UG-FIRSTROW setAllLabel sets the first row per language, trimmed; the label stays', () => {
  const input = family();
  const out = setAllLabel(input, { href: '/polok' }, { hu: '  Összes póló  ', ...(HAS_EN ? { en: 'All shirts' } : {}) });
  assert.equal(out.hu!.entries.find((e) => e.href === '/polok')!.allLabel, 'Összes póló');
  assert.equal(out.hu!.entries.find((e) => e.href === '/polok')!.label, 'Pólók');
  if (HAS_EN) assert.equal(out.en!.entries.find((e) => e.href === '/polok')!.allLabel, 'All shirts');
  assert.equal(input.hu!.entries.find((e) => e.href === '/polok')!.allLabel, 'Minden póló', 'the input is untouched');
});

test('UG-FIRSTROW null and an empty string delete the first row, so the header falls back to the label', () => {
  for (const empty of [null, '', '   ']) {
    const out = setAllLabel(family(), { href: '/polok' }, { hu: empty });
    assert.equal(out.hu!.entries.find((e) => e.href === '/polok')!.allLabel, undefined);
    const header = menuFor(out.hu!, 'nav').find((i) => i.href === '/polok')!;
    assert.equal(header.allLabel, 'Pólók');
  }
  // A language that is not named keeps its text.
  if (HAS_EN) {
    const both = fixture([{ href: '/a', label: 'A', allLabel: 'Mind', order: 1 }, { href: '/a/b', label: 'B', parent: '/a', order: 1 }]);
    const out = setAllLabel(both, { href: '/a' }, { hu: null });
    assert.equal(out.en!.entries.find((e) => e.href === '/a')!.allLabel, 'Mind');
  }
});

test('UG-FIRSTROW an entry without children is refused with no-children, the menu unchanged', () => {
  const input = family();
  const before = JSON.stringify(input);
  const err = refused(() => setAllLabel(input, { href: '/mas' }, { hu: 'X' }));
  assert.equal(err.kod, 'no-children');
  assert.deepEqual(err.copy, { key: 'studio.menuOps.noChildren', vars: { label: 'Más' } });
  assert.equal(JSON.stringify(input), before);
});

test('UG-FIRSTROW a language the site does not have is ignored (the one-language path)', () => {
  const out = setAllLabel(family(), { href: '/polok' }, { hu: 'Összes', en: 'All' });
  assert.equal(Object.keys(out).every((l) => (LOCALES as readonly string[]).includes(l)), true);
  if (!HAS_EN) assert.equal(out.en, undefined);
  else assert.equal(out.en!.entries.find((e) => e.href === '/polok')!.allLabel, 'All');
});

test('UG-FIRSTROW firstRowValue shows allLabel, else the label, per language', () => {
  const d = fixture([
    { href: '/a', label: 'A', allLabel: 'Mind', order: 1 },
    { href: '/a/b', label: 'B', parent: '/a', order: 1 },
    { href: '/c', label: 'C', order: 2 },
  ]);
  const a = navDoc(d, LOCALES[0]).entries.find((e) => e.href === '/a')!;
  const c = navDoc(d, LOCALES[0]).entries.find((e) => e.href === '/c')!;
  assert.equal(firstRowValue(d, a, 'hu'), 'Mind');
  assert.equal(firstRowValue(d, c, 'hu'), 'C');
  if (HAS_EN) {
    d.en!.entries.find((e) => e.href === '/c')!.label = 'Cee';
    assert.equal(firstRowValue(d, c, 'en'), 'Cee');
  } else {
    assert.equal(firstRowValue(d, c, 'en'), '', 'a locale the site lacks gives an empty value');
  }
});

test('UG-ROWMOVES which of up, down, indent and outdent apply to a row', () => {
  const d = family();
  assert.deepEqual(rowMoves(d, { href: '/polok' }), { up: false, down: true, indent: false, outdent: false });
  assert.deepEqual(rowMoves(d, { href: '/mas' }), { up: true, down: true, indent: true, outdent: false });
  assert.deepEqual(rowMoves(d, { href: '/rolam' }), { up: true, down: false, indent: true, outdent: false });
  assert.deepEqual(rowMoves(d, { href: '/polok/gyerek' }), { up: false, down: true, indent: false, outdent: true });
  assert.deepEqual(rowMoves(d, { href: '/polok/felnott' }), { up: true, down: false, indent: false, outdent: true });
  // Under a planned entry „Beljebb" is off; an entry with children cannot go under another (the depth sentence).
  const planned = fixture([
    { label: 'Hamarosan', order: 1, planned: true },
    { href: '/mas', label: 'Más', order: 2 },
  ]);
  assert.equal(rowMoves(planned, { href: '/mas' }).indent, false);
  const withKids = fixture([
    { href: '/mas', label: 'Más', order: 1 },
    { href: '/polok', label: 'Pólók', order: 2 },
    { href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 },
  ]);
  assert.equal(rowMoves(withKids, { href: '/polok' }).indent, false);
  // Every flag matches what the helper really does.
  for (const e of navDoc(legacy(), LOCALES[0]).entries) {
    const m = rowMoves(legacy(), { href: e.href! });
    for (const [flag, op] of [[m.indent, indentEntry], [m.outdent, outdentEntry]] as const) {
      let ok = true;
      try {
        op(legacy(), { href: e.href! });
      } catch (err) {
        if (!(err instanceof MenuOpError)) throw err;
        ok = false;
      }
      assert.equal(flag, ok, `${e.href}`);
    }
  }
});

/** A full bar: the parent `/polok` plus `others` more top-level entries (the Kapcsolat anchor takes one more seat). */
const barWith = (others: number, kids: number): NavDocs => {
  const tops: Fixture = [{ href: '/polok', label: 'Pólók', order: 1 }];
  for (let i = 0; i < others; i += 1) tops.push({ href: `/t${i}`, label: `T${i}`, order: i + 2 });
  const children: Fixture = [];
  for (let i = 0; i < kids; i += 1) children.push({ href: `/polok/k${i}`, label: `K${i}`, parent: '/polok', order: i + 1 });
  return fixture([...tops, ...children]);
};

test('UG-LIFTDEL a full bar, a parent with one child: lift then delete succeeds, the child takes the parent\'s place', () => {
  const input = barWith(NAV_SEAT_LIMIT - 2, 1);
  const before = JSON.stringify(input);
  // The plain lift is refused while the parent still holds its seat …
  assert.equal(refused(() => liftChildren(input, { href: '/polok' })).kod, 'sav-plafon');
  // … the pair is checked on the final state.
  const out = liftChildrenAndRemove(input, { href: '/polok' });
  for (const l of LOCALES) assert.equal(out[l]!.entries.some((e) => e.href === '/polok'), false);
  assert.deepEqual(hrefsUnder(out, undefined).slice(0, 2), ['/polok/k0', '/t0']);
  assert.equal(navDoc(out, LOCALES[0]).entries.length, navDoc(input, LOCALES[0]).entries.length - 1);
  assert.equal(JSON.stringify(input), before, 'the input is untouched');
});

test('UG-LIFTDEL over the limit on the final state: refused with sav-plafon, the documents unchanged', () => {
  const input = barWith(NAV_SEAT_LIMIT - 2, 2);
  const before = JSON.stringify(input);
  const err = refused(() => liftChildrenAndRemove(input, { href: '/polok' }));
  assert.equal(err.kod, 'sav-plafon');
  assert.equal(err.copy?.key, 'studio.menuOps.moveOverLimit');
  assert.equal(JSON.stringify(input), before);
});

test('UG-LIFTDEL the public moveEntry still refuses an over-limit move (sav-plafon)', () => {
  const input = barWith(NAV_SEAT_LIMIT - 2, 1);
  const err = refused(() => moveEntry(input, { href: '/polok/k0' }, { parent: null, position: 1 }));
  assert.equal(err.kod, 'sav-plafon');
});

test('UG-LIFTDEL without room problems it equals liftChildren then removeEntry', () => {
  const a = liftChildrenAndRemove(family(), { href: '/polok' });
  const b = removeEntry(liftChildren(family(), { href: '/polok' }), { href: '/polok' });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('UG-ROWREASON a disabled Beljebb / Feljebb carries the refusal sentence, an enabled one carries none', () => {
  const planned = fixture([
    { label: 'Hamarosan', order: 1, planned: true },
    { href: '/mas', label: 'Más', order: 2 },
  ]);
  assert.deepEqual(rowMoveReasons(planned, { href: '/mas' }).indent, { key: 'studio.menuOps.plannedParent', vars: { label: 'Más', parent: 'Hamarosan' } });
  // Feljebb at the top level.
  assert.deepEqual(rowMoveReasons(planned, { href: '/mas' }).outdent, { key: 'studio.menuOps.alreadyTop', vars: { label: 'Más' } });
  // The first top entry cannot go under anything.
  assert.equal(rowMoveReasons(family(), { href: '/polok' }).indent?.key, 'studio.menuOps.noEntryAbove');
  // An enabled move has no reason, and the reason is there exactly where `rowMoves` disables.
  const d = family();
  assert.equal(rowMoveReasons(d, { href: '/mas' }).indent, null);
  assert.equal(rowMoveReasons(d, { href: '/polok/gyerek' }).outdent, null);
  for (const e of navDoc(d, LOCALES[0]).entries) {
    const m = rowMoves(d, { href: e.href! });
    const r = rowMoveReasons(d, { href: e.href! });
    assert.equal(r.indent === null, m.indent, `${e.href} indent`);
    assert.equal(r.outdent === null, m.outdent, `${e.href} outdent`);
  }
});

// ── studio-ui-gaps-minors 4.6: a refusal about a named entry names it by its label (UG-10) ──────────────────────────

/** The sentence the pane and `edit_menu` show for a refusal, in one UI language. */
const sentence = (err: MenuOpError, lang: 'hu' | 'en' = 'hu'): string => resolveCopy(err.copy!.key, err.copy!.vars, lang);

/** A parent with a linked and a planned child, then a planned top entry: the planned keys are `planned:/polok#2` and `planned:#2`. */
const withPlanned = (): NavDocs =>
  fixture([
    { href: '/polok', label: 'Pólók', order: 1 },
    { href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 },
    { label: 'Teszt gyerek', parent: '/polok', order: 2, planned: true },
    { label: 'Hamarosan', order: 2, planned: true },
  ]);

test('UG-LABEL hasChildren names the parent and its children, a planned one too, by their labels, with the next step and no key', () => {
  const err = refused(() => removeEntry(withPlanned(), { href: '/polok' }));
  assert.equal(err.kod, 'gyerekes-torles');
  assert.deepEqual(err.copy, { key: 'studio.menuOps.hasChildren', vars: { label: 'Pólók', count: 2, labels: 'Gyerek, Teszt gyerek' } });
  const hu = sentence(err);
  assert.match(hu, /„Pólók” nem törölhető, mert 2 almenüpont van alatta: Gyerek, Teszt gyerek\./);
  assert.match(hu, /Előbb feljebb kerülhetnek a helyére, és utána törölhető/, 'the next step');
  assert.doesNotMatch(hu, /planned:|\/polok|\{/);
  const en = sentence(err, 'en');
  assert.match(en, /"Pólók" cannot be deleted, because it has 2 sub-items: Gyerek, Teszt gyerek\. They can move up into its place first/);
  assert.doesNotMatch(en, /planned:/);
});

test('UG-LABEL entryMissing names a planned entry by its label and the language by its name, with the next step', { skip: HAS_EN ? false : 'a one-language tenant has no second menu to miss an entry' }, () => {
  // The canonical menu has the planned entry, the other language's lacks it.
  const input = withPlanned();
  const other = LOCALES.find((l) => l !== LOCALES[0])!;
  input[other] = { entries: input[other]!.entries.filter((e) => e.label !== 'Hamarosan') };
  const names: Partial<Record<(typeof LOCALES)[number], string>> = {};
  names[LOCALES[0]] = 'Új név';
  names[other] = 'New name';
  const err = refused(() => renameEntry(input, { key: 'planned:#2' }, names));
  assert.equal(err.kod, 'nincs-cel');
  // The label is the stored one, not the name the refused rename was writing.
  assert.deepEqual(err.copy, { key: 'studio.menuOps.entryMissing', vars: { label: 'Hamarosan', locale: other } });
  const hu = sentence(err);
  assert.match(hu, /„Hamarosan” nincs benne az angol menüben/);
  assert.match(hu, /Előbb vedd fel oda is, utána próbáld újra/, 'the next step');
  assert.doesNotMatch(hu, /planned:|\ben\b|\{/);
});

test('UG-LABEL the entryMissing sentence shows the language as a name in both UI languages, never the code', () => {
  for (const [locale, hu, en] of [['hu', 'a magyar menüben', 'the Hungarian menu'], ['en', 'az angol menüben', 'the English menu']] as const) {
    const vars = { label: 'Hamarosan', locale };
    assert.ok(resolveCopy('studio.menuOps.entryMissing', vars, 'hu').includes(`„Hamarosan” nincs benne ${hu}`), locale);
    assert.ok(resolveCopy('studio.menuOps.entryMissing', vars, 'en').includes(`"Hamarosan" is missing from ${en}`), locale);
    assert.ok(resolveCopy('studio.menuOps.entryMissingUnnamed', { locale }, 'hu').includes(`Ez a menüpont nincs benne ${hu}`), locale);
  }
});

test('UG-LABEL an ambiguity refusal keeps its keys: they are the only thing that tells the two entries apart', () => {
  const twins = fixture([
    { label: 'Hamarosan', order: 1, planned: true },
    { label: 'Hamarosan', order: 2, planned: true },
  ]);
  const labels: Partial<Record<(typeof LOCALES)[number], string>> = {};
  labels[LOCALES[0]] = 'Hamarosan';
  const err = refused(() => resolve(twins, { labels }));
  assert.equal(err.kod, 'ketertelmu-cel');
  assert.equal(err.copy?.vars.keys, 'planned:#1, planned:#2');
  assert.match(sentence(err), /planned:#1, planned:#2/);
});

// ── studio-ui-gaps-minors 6.2 (SM-1): the seat-limit refusals are the person's sentences ─────────────────────────────

test('SM-1 the seat-limit refusals carry no internal reference: the entry maximum and the next step, in hu and en', () => {
  // A full top row is one entry short of the seat limit: the contact anchor holds a seat.
  const full = barWith(NAV_SEAT_LIMIT - 2, 1);
  const moved = refused(() => moveEntry(full, { href: '/polok/k0' }, { parent: null, position: 1 }));
  const inserted = refused(() => insertEntry(full, { labels: Object.fromEntries(LOCALES.map((l) => [l, 'Új'])), planned: true }));
  const lifted = refused(() => liftChildrenAndRemove(barWith(NAV_SEAT_LIMIT - 2, 2), { href: '/polok' }));
  assert.equal(moved.copy?.key, 'studio.menuOps.moveOverLimit');
  assert.equal(inserted.copy?.key, 'studio.menuOps.barFull');
  assert.equal(lifted.copy?.key, 'studio.menuOps.moveOverLimit');

  const nextStep = { hu: /vegyél ki egyet/, en: /remove one/ } as const;
  const nothingChanged = { hu: /Semmi nem változott\.$/, en: /Nothing was changed\.$/ } as const;
  for (const err of [moved, inserted, lifted]) {
    // the server text is a log line: no reference to an internal document there either
    assert.doesNotMatch(err.message, /§|brief/i);
    for (const lang of ['hu', 'en'] as const) {
      const text = sentence(err, lang);
      assert.doesNotMatch(text, /§/, `${err.copy!.key} ${lang}`);
      assert.doesNotMatch(text, /brief|döntésnapló|decision log/i, `${err.copy!.key} ${lang}`);
      assert.doesNotMatch(text, /[{}]/, `${err.copy!.key} ${lang}: an unresolved placeholder`);
      // the number the person can count: the entries the top row takes, not the seat limit
      assert.ok(text.includes(` ${NAV_SEAT_LIMIT - 1} `), `${err.copy!.key} ${lang}: ${text}`);
      assert.match(text, nextStep[lang], `${err.copy!.key} ${lang}`);
      assert.match(text, nothingChanged[lang], `${err.copy!.key} ${lang}`);
    }
  }
});

// ── Box 55 (MD-8): a menu round trip is byte-stable ───────────────────────────────────────────────────────────────────

/** „Árak" without children and „Szolgáltatások" with two, none with a stored `allLabel` unless one is given. */
const services = (stored?: string): NavDocs =>
  fixture([
    { href: '/mas', label: 'Árak', order: 1 },
    { href: '/polok', label: 'Szolgáltatások', ...(stored === undefined ? {} : { allLabel: stored }), order: 2 },
    { href: '/polok/gyerek', label: 'Szakdolgozat-kötés', parent: '/polok', order: 1 },
    { href: '/polok/felnott', label: 'Nyomtatás', parent: '/polok', order: 2 },
  ]);

test('MD-8 a child moved under another top entry and back leaves every document byte-equal', () => {
  const start = services();
  const out = moveEntry(start, { href: '/polok/gyerek' }, { parent: '/mas' });
  const back = moveEntry(out, { href: '/polok/gyerek' }, { parent: '/polok', position: 0 });
  assert.equal(JSON.stringify(back), JSON.stringify(start));
});

// A delete and re-add ends in the same menu, not the same bytes: `order` is renumbered, a lifted child gets `parent`
// back as its last key, and the re-added parent goes to the end of `entries`. `menuUnsaved` ignores key order but not
// array order, so it calls the two menus equal only where the parent was already stored last.
const liftAndRefill = (start: NavDocs): NavDocs => {
  const labels = Object.fromEntries(LOCALES.map((l) => [l, 'Szolgáltatások']));
  let next = liftChildrenAndRemove(start, { href: '/polok' });
  next = insertEntry(next, { href: '/polok', labels }, new Set(['/polok']));
  next = moveEntry(next, { href: '/polok' }, { position: 1 });
  next = moveEntry(next, { href: '/polok/gyerek' }, { parent: '/polok' });
  return moveEntry(next, { href: '/polok/felnott' }, { parent: '/polok' });
};

/** Every document with its entries sorted by href: the menu, whatever the array order. */
const byHref = (d: NavDocs): NavDocs =>
  Object.fromEntries(
    Object.entries(d).map(([l, doc]) => [l, { ...doc, entries: [...doc!.entries].sort((a, b) => a.href!.localeCompare(b.href!)) }]),
  ) as NavDocs;

test('MD-8 a parent removed with its children lifted, added again and refilled is the same menu, with no allLabel', () => {
  const listed = services();
  const parentLast = services();
  for (const l of LOCALES) {
    const entries = parentLast[l]!.entries;
    entries.push(...entries.splice(entries.findIndex((e) => e.href === '/polok'), 1));
  }
  for (const [start, comparable] of [[parentLast, (d: NavDocs) => d], [listed, byHref]] as const) {
    const next = liftAndRefill(start);
    assert.equal(menuUnsaved(comparable(next), comparable(start)), false);
    for (const l of LOCALES) assert.equal(next[l]!.entries.find((e) => e.href === '/polok')!.allLabel, undefined, l);
  }
});

test('MD-8 a stored allLabel survives the only child leaving and coming back', () => {
  const start = fixture([
    { href: '/mas', label: 'Árak', order: 1 },
    { href: '/polok', label: 'Pólók', allLabel: 'Minden póló', order: 2 },
    { href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 },
  ]);
  const out = moveEntry(start, { href: '/polok/gyerek' }, { parent: '/mas' });
  for (const l of LOCALES) assert.equal(out[l]!.entries.find((e) => e.href === '/polok')!.allLabel, 'Minden póló', l);
  const back = moveEntry(out, { href: '/polok/gyerek' }, { parent: '/polok' });
  assert.equal(JSON.stringify(back), JSON.stringify(start));
});

test('MD-8 a renamed parent: an unstored first row follows the new label, a stored one stays', () => {
  const labels = Object.fromEntries(LOCALES.map((l) => [l, 'Termékek']));
  const follows = renameEntry(services(), { href: '/polok' }, labels);
  const pinned = renameEntry(services('Szolgáltatások'), { href: '/polok' }, labels);
  for (const l of LOCALES) {
    assert.equal(firstRowValue(follows, follows[l]!.entries.find((e) => e.href === '/polok')!, l), 'Termékek', l);
    assert.equal(firstRowValue(pinned, pinned[l]!.entries.find((e) => e.href === '/polok')!, l), 'Szolgáltatások', l);
  }
});
