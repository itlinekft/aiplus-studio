import assert from 'node:assert/strict';
import { test } from 'node:test';

import { elonezetHorgony, kozepreGorget, savban, szerkesztoHorgony, szuloTeteje } from './mezo-mutat.ts';

// SELFTEST — `batch-lifecycle-mezomutat` D6: a geometria és a horgony DOM nélkül.

test('MUTAT-HORGONY a szelektor a PONTOS mezőre illeszt (nem a blokkra), és az idézőjelet eszképeli', () => {
  assert.equal(elonezetHorgony('faq', 'items/0/q'), '[data-blokk-id="faq"][data-mezo-ut="items/0/q"]');
  assert.equal(szerkesztoHorgony('@fej', 'title'), '[data-szerkeszto-blokk="@fej"] [data-szerkeszto-mezo="title"]');
  assert.equal(elonezetHorgony('a"b', 'c\\d'), '[data-blokk-id="a\\"b"][data-mezo-ut="c\\\\d"]');
  // A kép-slot a SAJÁT horgonyán (1.14.0) — a szöveg-horgonyon nem is létezik.
  assert.equal(elonezetHorgony('proza', 'kep'), '[data-kep-blokk="proza"][data-kep-ut="kep"]');
  assert.equal(elonezetHorgony('e', 'items/0/kep'), '[data-kep-blokk="e"][data-kep-ut="items/0/kep"]');
});

test('MUTAT-SKALA a skálázott keretben a mező a szülőben SKÁLÁVAL arányos helyen van; a görgetés középre hozza', () => {
  // 0,5-ös skála: a keret-dokumentum 4000 px-e a szülőben 2000 px.
  const teteje = szuloTeteje(100, 4000, 0.5);
  assert.equal(teteje, 2100);
  const uj = kozepreGorget({ scrollTop: 0, teteje, magassag: 20, savTeteje: 0, savMagassag: 800 });
  assert.equal(uj, 2100 - 390);
  // A görgetés után a mező a sáv közepén: teteje − scroll = 390, ami a sávban van.
  assert.ok(savban(teteje - uj, 0, 800));
  assert.equal(kozepreGorget({ scrollTop: 0, teteje: 10, magassag: 20, savTeteje: 0, savMagassag: 800 }), 0, 'negatív görgetés');
});

test('MUTAT-SAV a sávon kívüli mező `false` — a mérés nem ígéret', () => {
  assert.equal(savban(900, 0, 800), false);
  assert.equal(savban(-5, 0, 800), false);
  assert.equal(savban(800, 0, 800), false);
  assert.equal(savban(0, 0, 800), true);
});
