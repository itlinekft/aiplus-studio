import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { betuFajl, betuMetrika, BetuFormatumHiba } from './betu-metrika.ts';
import {
  diaMeret,
  elrendez,
  elsoSorCim,
  GEOMETRIA,
  idegenSzamok,
  illeszt,
  logoArany,
  tartalomDoboz,
  tordel,
  type KepElem,
  type KepMerok,
} from './social-kep.ts';
import { ALAP_TOKENEK } from './social-kep-tokenek.ts';
import { SOCIAL_DIA_CIM_MAX } from './social-poszt-platformok.ts';

// SELFTEST — `kozossegi-kep` D3, D4: the font metrics, the line breaking, the fit and the refusals. Offline: the font
// is the one next/og ships (Geist Regular, OFL), resolved from the installed `next`.

const OG = join(dirname(createRequire(import.meta.url).resolve('next/package.json')), 'dist/compiled/@vercel/og');
const GEIST = new Uint8Array(readFileSync(join(OG, 'Geist-Regular.ttf')));
const m = betuMetrika(GEIST);
const MEROK: KepMerok = { cim: m, torzs: m, marka: m };
const MARKA = { wordmark: { accent: 'Pél', rest: 'da' }, logoSvg: null };
const HU = 'őűŐŰ áéíóöúü';

test('SK-01 the font has every Hungarian accented letter; an emoji is reported missing', () => {
  assert.deepEqual(m.hianyzik(`Árvíztűrő tükörfúrógép ${HU} ÁÉÍÓÖÚÜ „idézet” – 1 / 3`), []);
  assert.deepEqual(m.hianyzik('Kész 😀 a konyha 😀'), ['😀']);
});

test('SK-02 width scales with the size and grows with the text; a junk file is not a font', () => {
  const w48 = m.szelesseg('Árvíztűrő', 48);
  assert.ok(w48 > 0);
  assert.ok(Math.abs(m.szelesseg('Árvíztűrő', 96) - 2 * w48) < 1e-9);
  assert.ok(m.szelesseg('Árvíztűrő tükörfúrógép', 48) > w48);
  assert.equal(betuFajl(new TextEncoder().encode('<html>not a font</html>')), false);
  assert.throws(() => betuMetrika(new TextEncoder().encode('<html>not a font</html>')), BetuFormatumHiba);
});

test('SK-03 tordel: greedy, every line within the width, newlines kept; a word wider than the box → null', () => {
  const sorok = tordel('Három dolog, amit egy jó tölgyfa konyhapult elbír\nés még egy', 80, 600, m);
  assert.ok(sorok && sorok.length >= 3);
  for (const s of sorok!) assert.ok(m.szelesseg(s, 80) <= 600, s);
  assert.equal(sorok!.at(-1), 'és még egy');
  assert.equal(tordel('Árvíztűrőtükörfúrógépeknek', 120, 300, m), null);
  // an article never ends a line: „a" moves down with „műhelyből"
  const cikk = tordel('Tölgyfa konyhapult a műhelyből', 124, 904 * 0.98, m)!;
  assert.ok(cikk.every((s) => !/\s(a|az|s|és|e)$/i.test(s)), JSON.stringify(cikk));
  assert.ok(cikk.some((s) => s.includes('a műhelyből')));
});

test('SK-04 illeszt: the largest size that fits, never below the minimum', () => {
  const k = { szel: 900, mag: 400, max: 120, min: 40, sorkoz: 1.1 };
  const rovid = illeszt('Rövid cím', k, m);
  assert.equal(rovid?.px, 120);
  const hosszu = illeszt('Ez egy jóval hosszabb cím, ami csak kisebb betűvel fér el a dobozban, több sorban', k, m);
  assert.ok(hosszu && hosszu.px < 120 && hosszu.px >= 40);
  assert.ok(hosszu!.magassag <= 400);
  assert.equal(illeszt('szó '.repeat(400), k, m), null);
});

test('SK-05 elsoSorCim: the first line; a long line → its first sentence; too long → null', () => {
  assert.equal(elsoSorCim('\n  Elkészült az új konyha.  \nRészletek lent.'), 'Elkészült az új konyha.');
  const hosszu = `Elkészült az új konyha. ${'Ez egy nagyon hosszú második mondat, ami a címbe már nem fér. '.repeat(4)}`;
  assert.equal(elsoSorCim(hosszu), 'Elkészült az új konyha.');
  assert.equal(elsoSorCim(`${'a'.repeat(SOCIAL_DIA_CIM_MAX + 1)} b.`), null);
  assert.equal(elsoSorCim('   '), null);
});

/** Every text line element of a tree. */
function sorok(e: KepElem, ki: KepElem[] = []): KepElem[] {
  const c = e.props.children;
  if (typeof c === 'string' && e.props.style?.whiteSpace === 'nowrap') ki.push(e);
  if (Array.isArray(c)) for (const x of c) if (x && typeof x === 'object') sorok(x as KepElem, ki);
  return ki;
}

test('SK-06 a carousel lays out inside the content box on both sizes; every line fits its measured width', () => {
  const diak = [
    { cim: 'Három dolog, amit egy jó tölgyfa konyhapult elbír', szoveg: null },
    { cim: 'Forró edény, víz, kés', szoveg: 'Olajjal kezelt tölgyfa: a felülete évente egyszer kap új réteget.' },
    { cim: `Őszi rendelés ${HU}`, szoveg: 'A műhelyben készül, méretre.' },
  ];
  for (const formatum of ['4x5', '1x1'] as const) {
    const r = elrendez(diak, formatum, ALAP_TOKENEK, MARKA, MEROK);
    assert.equal(r.ok, true, JSON.stringify(r));
    if (!r.ok) return;
    const d = tartalomDoboz(formatum);
    assert.equal(r.elemek.length, 3);
    for (const [i, mer] of r.meretek.entries()) {
      const magassag = mer.cim.magassag + (mer.szoveg ? GEOMETRIA.koz + mer.szoveg.magassag : 0);
      assert.ok(magassag <= d.mag, `${formatum} slide ${i + 1}: ${magassag} > ${d.mag}`);
      for (const s of mer.cim.sorok) assert.ok(m.szelesseg(s, mer.cim.px) <= d.szel, s);
      for (const s of mer.szoveg?.sorok ?? []) assert.ok(m.szelesseg(s, mer.szoveg!.px) <= d.szel, s);
    }
    // the cover's title is set larger than an inner slide's
    assert.ok(r.meretek[0]!.cim.px >= r.meretek[1]!.cim.px);
    // the counter shows on a carousel, the texts are the slides' own
    const szovegek = r.elemek.flatMap((e) => sorok(e).map((x) => x.props.children as string));
    assert.ok(szovegek.includes('1 / 3') && szovegek.includes('3 / 3'));
    assert.ok(szovegek.join(' ').includes('Forró edény, víz, kés'));
  }
});

test('SK-07 deterministic: the same slides give the same element trees', () => {
  const diak = [{ cim: 'Elkészült Kovácsék új konyhája', szoveg: 'Tölgy, olaj, kézi munka.' }];
  assert.deepEqual(elrendez(diak, '1x1', ALAP_TOKENEK, MARKA, MEROK), elrendez(diak, '1x1', ALAP_TOKENEK, MARKA, MEROK));
});

test('SK-08 refusals: a text that does not fit at the minimum size, and a character the font lacks', () => {
  const tul = diaMeret({ cim: 'Cím', szoveg: 'szöveg '.repeat(300) }, 1, '1x1', MEROK);
  assert.deepEqual(tul, { error: 'szoveg_nem_fer', dia: 2, resz: 'szoveg' });
  const cim = diaMeret({ cim: 'Árvíztűrőtükörfúrógépeknekmegszentségteleníthetetlenségeskedéseitekért', szoveg: null }, 0, '4x5', MEROK);
  assert.deepEqual(cim, { error: 'szoveg_nem_fer', dia: 1, resz: 'cim' });
  const emoji = elrendez([{ cim: 'Kész a konyha 😀', szoveg: null }], '4x5', ALAP_TOKENEK, MARKA, MEROK);
  assert.equal(emoji.ok, false);
  assert.equal(!emoji.ok && emoji.error, 'hianyzo_betu');
  assert.deepEqual(!emoji.ok && emoji.error === 'hianyzo_betu' ? emoji.karakterek : null, ['😀']);
});

test('SK-09 the mark: an SVG logo goes in as an image at its ratio; the wordmark in two colours otherwise', () => {
  assert.equal(logoArany('<svg viewBox="0 0 300 100"></svg>'), 3);
  assert.equal(logoArany('<svg width="80" height="40"></svg>'), 2);
  assert.equal(logoArany('<svg></svg>'), 4);
  const r = elrendez([{ cim: 'Cím', szoveg: null }], '4x5', ALAP_TOKENEK, { wordmark: MARKA.wordmark, logoSvg: '<svg viewBox="0 0 200 50"><rect/></svg>' }, MEROK);
  assert.ok(r.ok);
  const json = JSON.stringify(r.ok && r.elemek[0]);
  assert.match(json, /"type":"img"/);
  assert.match(json, /data:image\/svg\+xml;base64,/);
  const szo = JSON.stringify(elrendez([{ cim: 'Cím', szoveg: null }], '4x5', ALAP_TOKENEK, MARKA, MEROK));
  assert.match(szo, new RegExp(`"color":"${ALAP_TOKENEK.akcentus}"},"children":"Pél"`));
});

test('SK-10 idegenSzamok: numbers on the slides the post does not carry', () => {
  const diak = [{ cim: '30 év a szakmában', szoveg: 'Már 12 000 konyha, 2010 óta.' }];
  assert.deepEqual(idegenSzamok(diak, 'Már 12.000 konyhát építettünk, 2010 óta.'), ['30']);
  assert.deepEqual(idegenSzamok(diak, '30 éve, 12 000 konyha, 2010 óta'), []);
  assert.deepEqual(idegenSzamok([{ cim: 'Nincs szám', szoveg: null }], ''), []);
});

test('SK-11 `kozossegi-poszt-2` D4: the demo mark sits in every slide’s footer beside the counter; a font without its letters refuses', () => {
  const diak = [
    { cim: 'Elkészült Kovácsék új konyhája', szoveg: null },
    { cim: 'Tölgy és olaj', szoveg: 'Kézi munka.' },
  ];
  const r = elrendez(diak, '4x5', ALAP_TOKENEK, MARKA, MEROK, 'Bemutató');
  assert.ok(r.ok);
  for (const elem of r.ok ? r.elemek : []) {
    const json = JSON.stringify(elem);
    assert.match(json, /"data-demo-jel":true,"children":"Bemutató"/);
    assert.match(json, /"children":"\d \/ 2"/);
  }
  assert.doesNotMatch(JSON.stringify(elrendez(diak, '4x5', ALAP_TOKENEK, MARKA, MEROK)), /data-demo-jel/);
  const hianyos = { ...m, hianyzik: (s: string) => (s.includes('ó') ? ['ó'] : []) };
  const nincs = elrendez([{ cim: 'Tölgy és olaj', szoveg: null }], '4x5', ALAP_TOKENEK, MARKA, { cim: m, torzs: hianyos, marka: m }, 'Bemutató');
  assert.equal(!nincs.ok && nincs.error, 'hianyzo_betu');
});
