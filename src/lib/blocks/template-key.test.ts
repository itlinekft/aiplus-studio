import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  LAYOUT_NAMES,
  TEMPLATE_KEY_PATTERN,
  isTemplateKey,
  layoutFamily,
  layoutName,
} from './template-key.ts';

// 1.4 — a sablon-kulcs selftestje: JÓ kulcs → család, ROSSZ kulcs → dobás.

/**
 * A dobott hibát ADJA VISSZA. A `node:assert` `throws`-a `undefined`-ot ad, tehát
 * az üzenetet nem lehet rajta tovább mérni — márpedig itt pont az üzenet a termék:
 * a D3 szerint a hibának meg kell NEVEZNIE, mi és hol romlott el.
 */
function caught(fn: () => unknown): Error {
  try {
    fn();
  } catch (e) {
    return e as Error;
  }
  throw new Error('a hívás NEM dobott, pedig kellett volna');
}


test('1.4 érvényes kulcsokból a PREFIX adja a layout-családot', () => {
  const cases: [string, number][] = [
    ['l1-home', 1],
    ['l2-solution', 2],
    ['l3-index', 3],
    ['l4-article-long', 4],
    ['l9-x', 9],
    ['l2-a1-b2-c3', 2],
  ];
  for (const [key, family] of cases) {
    assert.equal(layoutFamily(key), family, `${key} → ${family}`);
    assert.equal(isTemplateKey(key), true, `${key} érvényes`);
  }
});

test('1.4 érvénytelen kulcsra DOB, és megmondja a várt alakot', () => {
  const bad = [
    'l0-x', // 0 nincs
    'l10-x', // kétjegyű
    'l2', // nincs szegmens
    'l2-', // üres szegmens
    'L2-solution', // nagybetűs prefix
    'l2-Solution', // nagybetűs szegmens
    'l2_solution', // aláhúzás nem elválasztó
    'x2-solution', // nem `l`
    '', // üres
    ' l2-solution', // vezető szóköz
    'l2-solution ', // záró szóköz
    'l2--solution', // üres közbenső szegmens
  ];
  for (const key of bad) {
    assert.equal(isTemplateKey(key), false, `${JSON.stringify(key)} NEM érvényes`);
    const err = caught(() => layoutFamily(key));
    assert.match(err.message, /l<1-9>-<szegmens>/, 'mondja meg a VÁRT alakot');
    assert.match(err.message, /l2-solution/, 'és adjon példát');
  }
});

test('1.4 a minta nem fogad el nem-string értéket', () => {
  for (const value of [null, undefined, 2, {}, ['l2-solution']]) {
    assert.equal(isTemplateKey(value), false);
  }
});

test('1.4 a NÉVTÁBLA szándékosan ÜRES — a `layoutName` undefined-ot ad, nem talál ki nevet', () => {
  assert.deepEqual(LAYOUT_NAMES, {}, 'ebben a change-ben nem születik névtábla (D6)');
  assert.equal(layoutName('l2-solution'), undefined, 'nincs neve — és ez NEM hiba');
  // A „nincs neve" és a „rossz a kulcs" két KÜLÖN eset:
  assert.throws(() => layoutName('l0-x'), /Érvénytelen sablon-kulcs/);
});

test('1.4 a minta maga is megmarad exportként — a hívó regexelhet vele', () => {
  assert.equal(TEMPLATE_KEY_PATTERN.test('l2-solution'), true);
  // ⚠ A regex NEM globális: a `lastIndex` nem ragadhat be két hívás között.
  assert.equal(TEMPLATE_KEY_PATTERN.global, false, 'globális regex állapotot vinne magával');
  assert.equal(TEMPLATE_KEY_PATTERN.test('l2-solution'), true, 'kétszer hívva is ugyanaz');
});
