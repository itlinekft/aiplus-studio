import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';

import { svgHibak } from '../../../scripts/berlo/leiro.mjs';
import { TAMOGATOTT_BETUK, tamogatottBetu } from './betuk.ts';
import { arany, kanonikus, keszletHibak, keszletOlvas, kontraszt, markaHash, osszefesul, SOTET_ALAP, type MarkaKeszlet } from './keszlet.ts';
import { atmenet, atmenetEngedett, jeloloOlvas, markaJelolo, munkaOlvas, ujMunka } from './munka.ts';
import { svgTisztit, viewBox } from './svg.ts';
import { designSystemLekepez, lekepezesEsBemenet } from './tokenek.ts';

// SELFTEST — `marka-keszlet` D2, D3, D5, D6: the closed kit, its checks, the SVG cleaner (a superset of the descriptor's
// `svgHibak`), the Design System mapping and the apply record.

const LOGO = `${'a'.repeat(64)}.svg`;
export const MINTA: MarkaKeszlet = {
  v: 1,
  logo: { svg: LOGO, jel: null },
  szinek: { accent: '#1f5fbf', accentOnDark: '#79b8ff', hatter: '#ffffff', tinta: '#1a1a1a' },
  betuk: { cim: 'Fraunces', torzs: 'Inter', mono: null },
  hang: { leiras: 'Közvetlen, nyugodt, szakmai.', szabalyok: ['Tegezünk.'], tilos: ['forradalmi'], mintak: ['Megmutatjuk, mit csinálunk.'] },
  kepStilus: null,
};

test('betuk: every supported family is in next/font with latin-ext, and the mono ones are monospace', () => {
  const req = createRequire(join(process.cwd(), 'package.json'));
  const adat = req('next/dist/compiled/@next/font/dist/google/font-data.json') as Record<string, { subsets: string[]; weights: string[] }>;
  for (const b of TAMOGATOTT_BETUK) {
    assert.ok(adat[b.nev], `${b.nev} is not a next/font/google family`);
    assert.ok(adat[b.nev]!.subsets.includes('latin-ext'), `${b.nev} has no latin-ext (ő, ű)`);
    assert.ok(adat[b.nev]!.weights.includes('400') || adat[b.nev]!.weights.includes('variable'), `${b.nev}: no 400 weight`);
  }
  for (const b of TAMOGATOTT_BETUK.filter((x) => x.fajta === 'mono')) assert.match(b.nev, /Mono|Code/);
  assert.equal(new Set(TAMOGATOTT_BETUK.map((b) => b.nev)).size, TAMOGATOTT_BETUK.length);
  assert.equal(tamogatottBetu(' inter ')?.nev, 'Inter');
  assert.equal(tamogatottBetu('Comic Sans MS'), null);
});

test('keszlet: the contrast formula and its print', () => {
  assert.equal(arany(kontraszt('#999999', '#ffffff')), '2,8:1');
  assert.ok(kontraszt('#000000', '#ffffff') > 20.9);
});

test('keszlet: the valid sample passes, and the closed reader takes it', () => {
  assert.deepEqual(keszletHibak(MINTA as unknown as Record<string, unknown>, () => true), []);
  assert.deepEqual(keszletOlvas(JSON.parse(JSON.stringify(MINTA))), MINTA);
});

test('keszlet: an unknown field reads as absent', () => {
  assert.equal(keszletOlvas({ ...MINTA, token: 'x' }), null);
  assert.equal(keszletOlvas({ ...MINTA, szinek: { ...MINTA.szinek, extra: '#000000' } }), null);
});

test('keszlet: each finding names the field and the fix', () => {
  const rossz = {
    ...MINTA,
    szinek: { accent: '#ffcc00', accentOnDark: '#333333', hatter: '#ffffff', tinta: '#999999' },
    betuk: { cim: 'Comic Sans MS', torzs: 'Inter', mono: 'Inter' },
    hang: { leiras: '', szabalyok: ['x'.repeat(201)], tilos: [], mintak: [] },
  };
  const h = keszletHibak(rossz, () => true);
  const mezok = h.map((x) => `${x.mezo}:${x.kod}`);
  assert.ok(mezok.includes('szinek.tinta:kontraszt'));
  assert.ok(mezok.includes('szinek.accent:kontraszt'));
  assert.ok(mezok.includes('szinek.accentOnDark:kontraszt'));
  assert.ok(mezok.includes('betuk.cim:ismeretlen_betu'));
  assert.ok(mezok.includes('betuk.mono:nem_mono'));
  assert.ok(mezok.includes('hang.leiras:hianyzik'));
  assert.ok(mezok.includes('hang.szabalyok[0]:tul_hosszu'));
  const tinta = h.find((x) => x.mezo === 'szinek.tinta')!;
  assert.match(tinta.uzenet, /2,8:1/);
  assert.match(tinta.uzenet, /4,5:1/);
  assert.match(h.find((x) => x.mezo === 'szinek.accentOnDark')!.uzenet, new RegExp(SOTET_ALAP));
});

test('keszlet: a missing logo file and a first kit with missing fields', () => {
  assert.deepEqual(
    keszletHibak(MINTA as unknown as Record<string, unknown>, () => false).map((x) => x.kod),
    ['logo_nincs'],
  );
  const elso = osszefesul(null, { szinek: { accent: '#1f5fbf' } });
  const h = keszletHibak(elso, () => true).map((x) => x.mezo);
  for (const m of ['szinek.accentOnDark', 'szinek.hatter', 'szinek.tinta', 'betuk.cim', 'betuk.torzs', 'hang.leiras']) assert.ok(h.includes(m), m);
});

test('keszlet: the merge keeps omitted values, the canonical spelling and the hash', () => {
  const k = osszefesul(MINTA, { szinek: { accent: '#174a99' }, betuk: { torzs: 'source sans 3' } });
  assert.deepEqual(keszletHibak(k, () => true), []);
  const c = kanonikus(k);
  assert.equal(c.szinek.accent, '#174a99');
  assert.equal(c.szinek.tinta, '#1a1a1a');
  assert.equal(c.betuk.torzs, 'Source Sans 3');
  assert.equal(c.logo?.svg, LOGO);
  assert.equal(osszefesul(MINTA, { logo: null }).logo, null);
  const h1 = markaHash(MINTA, new Uint8Array([1]), null);
  assert.match(h1, /^[a-f0-9]{16}$/);
  assert.notEqual(h1, markaHash(MINTA, new Uint8Array([2]), null));
  assert.notEqual(h1, markaHash(c, new Uint8Array([1]), null));
});

// ── SVG ──
const enc = (s: string) => new TextEncoder().encode(s);
const VEKTOROK: { svg: string; ok: boolean }[] = [
  { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>', ok: true },
  { svg: '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<!-- by a tool --><svg viewBox="0 0 10 10"><metadata>x</metadata><use href="#a"/></svg>', ok: true },
  { svg: '<svg viewBox="0 0 10 10"><script>alert(1)</script></svg>', ok: false },
  { svg: '<svg viewBox="0 0 10 10" onload="x()"></svg>', ok: false },
  { svg: '<svg viewBox="0 0 10 10"><foreignObject/></svg>', ok: false },
  { svg: '<svg viewBox="0 0 10 10"><image href="https://evil.example/x.png"/></svg>', ok: false },
  { svg: '<svg viewBox="0 0 10 10"><use xlink:href="data:image/svg+xml,x"/></svg>', ok: false },
  { svg: '<svg viewBox="0 0 10 10"><rect style="fill:url(https://evil.example/a)"/></svg>', ok: false },
  { svg: '<svg viewBox="0 0 10 10"><rect fill="url(#g)"/></svg>', ok: true },
  { svg: '<svg viewBox="0 0 10 10"><style>@import url(x.css);</style></svg>', ok: false },
  { svg: '<!DOCTYPE svg [<!ENTITY a "aaaa">]><svg viewBox="0 0 10 10">&a;</svg>', ok: false },
  { svg: '<svg width="10" height="10"><rect/></svg>', ok: false },
  { svg: '<html><body>hi</body></html>', ok: false },
];

test('svg: the vectors, and every SVG the descriptor check refuses is refused here', () => {
  for (const v of VEKTOROK) {
    const e = svgTisztit(enc(v.svg));
    assert.equal(e.ok, v.ok, v.svg);
    if (svgHibak(v.svg).filter((x: string) => !x.startsWith('nem SVG')).length > 0) assert.equal(e.ok, false, `superset: ${v.svg}`);
    if (e.ok) assert.deepEqual(svgHibak(e.svg), [], `a cleaned logo passes B1: ${v.svg}`);
  }
});

test('svg: cleaning lists what it removed; size cap; viewBox', () => {
  const e = svgTisztit(enc(VEKTOROK[1]!.svg));
  assert.ok(e.ok);
  if (e.ok) {
    assert.deepEqual([...e.eltavolitva].sort(), ['<metadata>', 'DOCTYPE', 'XML-deklaráció', 'megjegyzés'].sort());
    assert.match(e.svg, /^<svg/);
  }
  const nagy = svgTisztit(new Uint8Array(200 * 1024 + 1));
  assert.equal(nagy.ok, false);
  if (!nagy.ok) assert.equal(nagy.hibak[0]!.kod, 'tul_nagy');
  assert.deepEqual(viewBox('<svg viewBox="0 0 120 40">'), { x: 0, y: 0, w: 120, h: 40 });
  assert.equal(viewBox('<svg viewBox="0 0 0 40">'), null);
});

// ── the Design System mapping ──
const TOKENS = {
  name: 'Minta',
  color: {
    themes: [{ id: 'light', name: 'Light' }, { id: 'dark', name: 'Dark' }],
    tokens: [
      { name: 'Primary', value: { light: '#1F5FBF', dark: '#79B8FF' }, usage: 'buttons' },
      { name: 'Background', value: { light: '#ffffff', dark: '#0d1117' } },
      { name: 'Text', value: { light: '#1a1a1a', dark: '#f0f0f0' } },
      { name: 'Border', value: '#ddd' },
    ],
  },
  type: { families: { sans: 'Inter', display: 'Fraunces' } },
};

test('tokenek: a plain Design System maps every role', () => {
  const l = designSystemLekepez(TOKENS);
  assert.deepEqual(l.ketseges, []);
  assert.deepEqual(l.hianyzik, []);
  assert.deepEqual(l.javaslat.szinek, { accent: '#1f5fbf', hatter: '#ffffff', tinta: '#1a1a1a', accentOnDark: '#79b8ff' });
  assert.deepEqual(l.javaslat.betuk, { torzs: 'Inter', cim: 'Fraunces', mono: null });
});

test('tokenek: two differing primaries are ambiguous until an explicit field settles them; a missing role is named', () => {
  const t = { color: { tokens: [{ name: 'primary', value: '#112233' }, { name: 'brand', value: '#445566' }, { name: 'ink', value: '#000000' }] }, type: { families: {} } };
  const l = designSystemLekepez(t);
  assert.equal(l.ketseges.length, 1);
  assert.equal(l.ketseges[0]!.mezo, 'szinek.accent');
  assert.deepEqual(l.ketseges[0]!.jeloltek.map((j) => j.ertek), ['#112233', '#445566']);
  assert.ok(l.hianyzik.includes('szinek.hatter'));
  assert.ok(l.hianyzik.includes('betuk.torzs'));
  const nyitott = lekepezesEsBemenet(l, {});
  assert.equal(nyitott.nyitott.length, 1);
  const eldontve = lekepezesEsBemenet(l, { szinek: { accent: '#445566' } });
  assert.equal(eldontve.nyitott.length, 0);
  assert.equal(eldontve.bemenet.szinek?.accent, '#445566');
  assert.equal(eldontve.bemenet.szinek?.tinta, '#000000');
});

test('tokenek: junk input is ignored, never thrown on', () => {
  for (const x of [null, 'x', 42, { color: 'x' }, { color: { tokens: [null, { name: 1 }] } }]) {
    const l = designSystemLekepez(x);
    assert.ok(l.hianyzik.includes('szinek.accent'));
  }
});

// ── the apply record ──
test('munka: the closed record, the moves and the marker', () => {
  const most = new Date('2026-11-06T10:00:00.000Z');
  const m = ujMunka({ hash: 'ab12cd34ef56ab12', kerte: 'x', most });
  assert.deepEqual(munkaOlvas(JSON.parse(JSON.stringify(m))), m);
  assert.equal(munkaOlvas({ ...m, extra: 1 }), null);
  assert.equal(munkaOlvas({ ...m, allapot: 'kesz' }), null);
  assert.ok(atmenetEngedett('elonezeten', 'elesitve'));
  assert.ok(!atmenetEngedett('varakozik', 'elesitve'));
  assert.throws(() => atmenet(m, 'elesitve', most));
  const f = atmenet(m, 'fut', most);
  assert.equal(f.lepesek.length, 2);
  assert.equal(jeloloOlvas(`${markaJelolo('ab12cd34ef56ab12')}\nexport const x = 1;`), 'ab12cd34ef56ab12');
  assert.equal(jeloloOlvas('/** A bérlő szómárkája */'), null);
});
