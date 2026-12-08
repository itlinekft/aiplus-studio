import assert from 'node:assert/strict';
import { test } from 'node:test';

import { csereljUt, mezoFa, olvassUt, tombFajta, uritSzovegeket, type MezoCsomopont } from './mezo-fa.ts';

// SELFTEST — `studio-editor-fields` 1.1, 1.2.

const PROPS = {
  def: { title: 'Cím', paragraphs: ['Első', 'Második'], glyph: 'system' },
  items: [
    { q: 'K1', a: 'V1', key: 'k1' },
    { q: 'K2', a: 'V2', key: 'k2' },
  ],
  manual: true,
  icons: ['a', 'b'],
  glyphs: [1, 'x'],
};

const fajta = (f: MezoCsomopont[], mezo: string) => f.find((n) => n.mezo === mezo)?.fajta;

test('a fajta az értékből következik', () => {
  const fa = mezoFa(PROPS);
  assert.equal(fajta(fa, 'def'), 'csoport');
  assert.equal(fajta(fa, 'items'), 'kartyak');
  assert.equal(fajta(fa, 'manual'), 'technikai');
  assert.equal(fajta(fa, 'icons'), 'lista');
  assert.equal(fajta(fa, 'glyphs'), 'technikai');
  const def = fa.find((n) => n.mezo === 'def');
  assert.ok(def?.fajta === 'csoport');
  assert.equal(fajta(def.gyerekek, 'paragraphs'), 'lista');
  const glyph = def.gyerekek.find((n) => n.mezo === 'glyph');
  assert.ok(glyph?.fajta === 'szoveg' && glyph.szerkesztheto === false);
});

test('a kártya a kulcsát hordozza, és a key mező nem szerkeszthető', () => {
  const items = mezoFa(PROPS).find((n) => n.mezo === 'items');
  assert.ok(items?.fajta === 'kartyak');
  assert.deepEqual(items.elemek.map((e) => e.kulcs), ['k1', 'k2']);
  const key = items.elemek[0].gyerekek.find((n) => n.mezo === 'key');
  assert.ok(key?.fajta === 'szoveg' && key.szerkesztheto === false);
});

test('tombFajta: az üres tömb lista, a vegyes null', () => {
  assert.equal(tombFajta([]), 'lista');
  assert.equal(tombFajta([{}, {}]), 'kartyak');
  assert.equal(tombFajta([1, 'a']), null);
});

test('olvassUt / csereljUt: létező úton másolva ír, a többi ág megosztott', () => {
  const uj = csereljUt(PROPS, ['items', 1, 'q'], () => 'ÚJ') as typeof PROPS;
  assert.equal(olvassUt(uj, ['items', 1, 'q']), 'ÚJ');
  assert.equal(PROPS.items[1].q, 'K2');
  assert.equal(uj.def, PROPS.def);
  assert.equal(olvassUt(PROPS, ['items', 5, 'q']), undefined);
});

test('ürítés: szöveg üres, tiltólistás és nem-string marad, string-lista üres', () => {
  assert.deepEqual(uritSzovegeket({ q: 'K', key: 'k1', id: 'x', glyph: 'g', strong: true, paragraphs: ['a'] }), {
    q: '',
    key: 'k1',
    id: 'x',
    glyph: 'g',
    strong: true,
    paragraphs: [],
  });
});

test('the kit\'s layout words are shown, never offered as free text, and a clone keeps them (design-hero-and-photo-fidelity D1)', () => {
  const props = { pictureLayout: 'cover', pictureCaption: 'below', items: [{ key: 'a', title: 'T', pictureSpan: 'half' }] };
  const fa = mezoFa(props, 'tenant-cards');
  const items = fa.find((n) => n.mezo === 'items');
  assert.ok(items?.fajta === 'kartyak');
  for (const n of [...fa, ...items.elemek[0].gyerekek].filter((x) => x.mezo.startsWith('picture'))) {
    assert.ok(n.fajta === 'szoveg' && n.szerkesztheto === false && n.ertekek === undefined, n.mezo);
  }
  assert.deepEqual(uritSzovegeket(props), { pictureLayout: 'cover', pictureCaption: 'below', items: [{ key: 'a', title: '', pictureSpan: 'half' }] });
});
