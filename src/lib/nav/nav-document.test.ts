import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { siteMap } from '../site-map.ts';
import {
  loadNavDocument,
  menuFor,
  validateNavDocument,
  type NavDocument,
  type MenuItem,
} from './nav-document.ts';
import { TEST_STORE_SKIP, tesztNav } from '../../../tests/fixtures/teszt-tar.ts';
import { locales } from '../../tenant/nyelvek.ts';

// SELFTEST — `menu-and-page-lifecycle` 1.3.
//
// ⚠ EZ A SELFTEST AZ ÁTALAKÍTÁS KAPUJA. Az 1.6 (a tömb kivezetése) CSAK akkor
// hajtható végre, ha ez zöld: addig a dokumentum és a tömb PÁRHUZAMOSAN él, és a
// kettő eltérése hiba. A „majd a végén ellenőrizzük" itt azt jelentené, hogy a
// `check:sitemap` hét szabálya épp az átalakítás idejére vakul meg.

// A bérlő nyelvei, nem egy rögzített pár: egy csak magyar bérlőnek nincs `nav.en.json`-ja (mérve
// 2026-10-05 egy valódi hu-only bérlőn — a rögzített `['hu','en']` ott pirosat adott).
const LOCALES = locales;

// ── A mutációs próba: az egyenlőség-teszt TUD bukni? ────────────────────────
//
// ⚠ A lánc korábbi köre NÉGY üres állítást talált a saját tesztjeiben — mind zöld
// volt, és mind semmit nem bizonyított. Ezért itt kimondva mérjük, hogy a fenti
// `deepEqual` nem vacuous: egy MEGZAVART dokumentumnak BUKNIA kell rajta.

test('1.3 a sorrend megzavarása BUKTATJA az egyenlőséget (a teszt nem vacuous)', { skip: TEST_STORE_SKIP }, () => {
  const doc = tesztNav('hu');
  const tops = doc.entries.filter((e) => e.parent === undefined && e.href !== undefined);
  assert.ok(tops.length >= 2, 'a próbához legalább két legfelső szintű tétel kell');

  // Az első két testvér sorrendjét megcseréljük — semmi mást.
  const perturbed: NavDocument = {
    entries: doc.entries.map((e) =>
      e.href === tops[0].href
        ? { ...e, order: tops[1].order }
        : e.href === tops[1].href
          ? { ...e, order: tops[0].order }
          : e,
    ),
  };

  assert.notDeepEqual(
    menuFor(perturbed, 'nav').map((i) => i.href),
    menuFor(doc, 'nav').map((i) => i.href),
    'a sorrend megcserélése NEM változtatott a menün — a teszt vak a sorrendre',
  );
});

test('1.3 egy felirat megváltoztatása BUKTATJA az egyenlőséget', { skip: TEST_STORE_SKIP }, () => {
  const doc = tesztNav('hu');
  const perturbed: NavDocument = {
    entries: doc.entries.map((e, i) => (i === 0 ? { ...e, label: `${e.label} XXX` } : e)),
  };
  assert.notDeepEqual(menuFor(perturbed, 'nav'), menuFor(doc, 'nav'));
});

// ── Validáció: a törött dokumentum HANGOSAN bukik ───────────────────────────

test('1.1 hiányzó felirat DOB', () => {
  assert.throws(
    () => validateNavDocument({ entries: [{ href: '/a', order: 1 }] }, 'próba'),
    /hiányzó vagy üres 'label'/,
  );
});

test('1.1 tervezett menüpont href-fel DOB (D2)', () => {
  assert.throws(
    () =>
      validateNavDocument(
        { entries: [{ href: '/a', label: 'A', order: 1, planned: true }] },
        'próba',
      ),
    /tervezett menüpontnak NEM lehet 'href'-je/,
  );
});

test('1.1 tervezett menüpont href NÉLKÜL érvényes', () => {
  const doc = validateNavDocument(
    { entries: [{ label: 'Referenciák', order: 9, planned: true }] },
    'próba',
  );
  assert.equal(doc.entries.length, 1);
});

test('1.1 duplikált href DOB', () => {
  assert.throws(
    () =>
      validateNavDocument(
        {
          entries: [
            { href: '/a', label: 'A', order: 1 },
            { href: '/a', label: 'Á', order: 2 },
          ],
        },
        'próba',
      ),
    /duplikált 'href'/,
  );
});

test('1.1 nem létező szülő DOB — különben a menüpont némán eltűnne', () => {
  assert.throws(
    () =>
      validateNavDocument(
        { entries: [{ href: '/a', label: 'A', parent: '/nincs-ilyen', order: 1 }] },
        'próba',
      ),
    /szülője '\/nincs-ilyen', ami nincs a dokumentumban/,
  );
});

test('1.1 a valódi dokumentumok a bérlő minden nyelvén validak', () => {
  for (const locale of LOCALES) {
    const doc = loadNavDocument(locale);
    assert.ok(doc.entries.length > 0);
  }
});

test('1.1 a bérlő minden nyelve UGYANAZT a menü-gerincet viszi (href + parent + order)', () => {
  // A felirat nyelvenként más, a SZERKEZET nem lehet az. Ez ugyanaz a paritás-elv,
  // amit a `check:blocks` a lap-dokumentumokra tart — ott is nyelvenként külön fájl
  // van, és a szerkezeti elcsúszás az, ami némán tartalmat veszít.
  const spine = (locale: string) =>
    loadNavDocument(locale)
      .entries.map((e) => `${e.href ?? `planned:${e.order}`}|${e.parent ?? ''}|${e.order}`)
      .sort();
  // Egynyelvű bérlőnél nincs mit összevetni; a többi nyelv az elsőhöz (az alapértelmezetthez) mérve.
  for (const l of LOCALES.slice(1)) assert.deepEqual(spine(l), spine(LOCALES[0]), l);
});
