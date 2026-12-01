import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SORTORES, kanonikus, mezobeJelolve, mezobolErtek, sorokra, toresNelkul, vanTores } from './sortores.ts';

// SELFTEST — `studio-preview-editing` 1.1. A `Mezo.tsx` `torve`-je erre a darabolásra épül;
// a renderelt `<br />`-t a REQ-STUDIO-021 e2e méri a lapon.

test('a törés karaktere U+2028 — nem `\\n`, nem szóköz', () => {
  assert.equal(SORTORES.length, 1);
  assert.equal(SORTORES.codePointAt(0), 0x2028);
});

test('törés nélkül EGY darab, változatlanul — a mai lapok bájtra azonosak maradnak', () => {
  assert.deepEqual(sorokra('Egy **kiemelt** mondat.'), ['Egy **kiemelt** mondat.']);
  // ⚠ 2026-10-01, szabály: az LF/CRLF IS törés (a D3 eredeti „a `\\n` NEM törés" szabálya
  // felülírva). Mérve aznap: a tár szövegeiben 0 LF — a mai lapok ettől nem mozdulnak.
  assert.deepEqual(sorokra('sor\nsor'), ['sor', 'sor'], 'a `\\n` is törés');
});

test('a törések mentén darabol, az üres darab is megmarad', () => {
  assert.deepEqual(sorokra(`Első${SORTORES}második${SORTORES}harmadik`), ['Első', 'második', 'harmadik']);
  assert.deepEqual(sorokra(`vége${SORTORES}`), ['vége', '']);
});

test('gépnek a törés szóköz', () => {
  assert.equal(toresNelkul(`a${SORTORES}b${SORTORES}c`), 'a b c');
  assert.equal(toresNelkul('változatlan'), 'változatlan');
});

// ── 2.4 — a mező-fa jelölése ────────────────────────────────────────────────

test('a mező-fában a törés `↵` — többsorosban utána sorvég', () => {
  const v = `Első${SORTORES}második`;
  assert.equal(mezobeJelolve(v, false), 'Első↵második');
  assert.equal(mezobeJelolve(v, true), 'Első↵\nmásodik');
  assert.equal(mezobeJelolve('nincs törés', true), 'nincs törés');
});

test('⚠ oda-vissza veszteségmentes, mindkét mezőfajtán', () => {
  for (const v of ['sima', `a${SORTORES}b`, `${SORTORES}elöl`, `a${SORTORES}${SORTORES}b`, `vége${SORTORES}`]) {
    assert.equal(mezobolErtek(mezobeJelolve(v, false)), v, `input: ${JSON.stringify(v)}`);
    assert.equal(mezobolErtek(mezobeJelolve(v, true)), v, `textarea: ${JSON.stringify(v)}`);
  }
});

test('a szövegmezőben gépelt Enter is törés — és a félbe törölt jel is az marad', () => {
  assert.equal(mezobolErtek('a\nb'), `a${SORTORES}b`);
  assert.equal(mezobolErtek('a↵b'), `a${SORTORES}b`);
  assert.equal(mezobolErtek('a\r\nb'), `a${SORTORES}b`);
});

test('ST-LF: minden törés-alak törés — darabolás, kanonizálás, szóközzé alakítás', () => {
  for (const t of ['\u2028', '\u2029', '\n', '\r\n', '\r']) {
    assert.deepEqual(sorokra(`a${t}b`), ['a', 'b'], JSON.stringify(t));
    assert.equal(kanonikus(`a${t}b`), `a${SORTORES}b`, JSON.stringify(t));
    assert.equal(toresNelkul(`a${t}b`), 'a b', JSON.stringify(t));
    assert.equal(vanTores(`a${t}b`), true, JSON.stringify(t));
  }
  assert.equal(vanTores('nincs benne'), false);
  assert.equal(mezobolErtek('a\rb'), `a${SORTORES}b`);
  assert.equal(mezobolErtek('a↵\r\nb'), `a${SORTORES}b`);
});
