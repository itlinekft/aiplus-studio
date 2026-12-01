import assert from 'node:assert/strict';
import { test } from 'node:test';

import { horgonyBontas, menuFor, validateNavDocument, type NavDocument } from './nav-model.ts';
import { urlFor } from '../site-map.ts';

// SELFTEST — `design-import-complete` 3.1/3.2: a menu entry can point to a section of a page.

const doc = (entries: NavDocument['entries']): NavDocument => ({ entries });

test('NH-01 a section target: the form is checked; a valid anchor passes, a malformed id and a duplicate do not', () => {
  assert.deepEqual(horgonyBontas('/#kalkulator'), { ut: '/', blokk: 'kalkulator' });
  assert.deepEqual(horgonyBontas('/rolunk#ar-1'), { ut: '/rolunk', blokk: 'ar-1' });
  assert.deepEqual(horgonyBontas('/rolunk'), { ut: '/rolunk', blokk: null });
  assert.doesNotThrow(() => validateNavDocument(doc([{ href: '/#kalkulator', label: 'Mennyi jár?', order: 1 }]), 't'));
  for (const rossz of ['/#', '/#rossz horgony', '/#-kotojel', '/#a#b'])
    assert.throws(() => validateNavDocument(doc([{ href: rossz, label: 'x', order: 1 }]), 't'), /blokk azonosítója/, rossz);
  assert.throws(
    () => validateNavDocument(doc([{ href: '/#kalkulator', label: 'a', order: 1 }, { href: '/#kalkulator', label: 'b', order: 2 }]), 't'),
    /duplikált/,
  );
});

test('NH-02 the live menu: a section shows while its block is published; a removed block leaves the entry out, not „planned"', () => {
  const d = doc([
    { href: '/#kalkulator', label: 'Mennyi jár?', order: 1 },
    { href: '/#feltetelek', label: 'Feltételek', order: 2 },
  ]);
  const elo = (h: string) => h === '/#kalkulator';
  const menu = menuFor(d, 'nav', { elo });
  assert.deepEqual(menu.map((m) => [m.label, m.href, m.planned]), [['Mennyi jár?', '/#kalkulator', false]]);
  // without a filter (gates, selftests) every section counts as live
  assert.equal(menuFor(d, 'nav').length, 2);
});

test('NH-03 the URL keeps the anchor after the page URL, in every locale', () => {
  assert.equal(urlFor('/#kalkulator', 'hu'), '/#kalkulator');
  assert.equal(urlFor('/#kalkulator', 'en'), '/en/#kalkulator');
  assert.equal(urlFor('/rolunk#ar', 'hu'), '/rolunk/#ar');
  assert.equal(urlFor('/rolunk', 'hu'), '/rolunk/');
});
