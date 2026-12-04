import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { KIT_BLOCK_SAMPLES } from '../blocks/kit-samples.ts';
import { isValidKey } from '../blocks/item-key.ts';
import { gyujtMintaPropokat, withKitSamples } from './minta-propok.ts';

// SELFTEST — `studio-ui` 3.1.
//
// A tárgy: amiből új blokk felvehető. Ha ez üresen vagy sorrend-függően jön vissza, a
// felület felvehető típusai futásonként változnának — látszólag ok nélkül.

const doc = (path: string, blocks: PageDocument['blocks']): PageDocument => ({
  path,
  template: 'l2-solution',
  allow: [],
  blocks,
});

test('minden típusból az ELSŐ előfordulás a minta', () => {
  const m = gyujtMintaPropokat([
    doc('a', [
      { id: '1', type: 'solution-faq', props: { items: ['elso'] } },
      { id: '2', type: 'solution-faq', props: { items: ['masodik'] } },
    ]),
  ]);
  assert.deepEqual(m['solution-faq'], { items: ['elso'] });
});

test('több dokumentumon át gyűjt, a dokumentum-sorrend dönt', () => {
  const a = doc('a', [{ id: '1', type: 'solution-cta', props: { title: 'A-ból' } }]);
  const b = doc('b', [
    { id: '2', type: 'solution-cta', props: { title: 'B-ből' } },
    { id: '3', type: 'solution-faq', props: { items: [] } },
  ]);
  assert.deepEqual(gyujtMintaPropokat([a, b])['solution-cta'], { title: 'A-ból' });
  assert.deepEqual(gyujtMintaPropokat([b, a])['solution-cta'], { title: 'B-ből' });
  // ⚠ A determinizmus feltétele, hogy a HÍVÓ rendezetten adja át — a page.tsx rendez.
  assert.deepEqual(Object.keys(gyujtMintaPropokat([a, b])).sort(), ['solution-cta', 'solution-faq']);
});

test('üres bemenet ⇒ üres minta-halmaz, nem kivétel', () => {
  assert.deepEqual(gyujtMintaPropokat([]), {});
  assert.deepEqual(gyujtMintaPropokat([doc('a', [])]), {});
});

// ── `block-type-sample` 2.3 — the kit samples (invented declarations, no tenant file) ──

const KIT = 'src/tenant/layout/components/blocks/kitBlocks.tsx';

test('BTS-M1 a declared kit-rendered type with no instance gains the kit sample, a copy', () => {
  // The kit table is keyed by the kit's own (still `berlo-`) names; a declared `tenant-image` finds its sample there.
  const m = withKitSamples({}, [{ type: 'tenant-image', renderer: KIT }]);
  assert.deepEqual(m['tenant-image'], { ...KIT_BLOCK_SAMPLES['berlo-image'], embed: '' }, 'the picture block has the map slot');
  assert.notEqual(m['tenant-image'], KIT_BLOCK_SAMPLES['berlo-image']);
});

test('BTS-M2 an instance on the site wins over the kit sample', () => {
  const kollektalt = { 'tenant-cards': { title: 'Szolgáltatások', items: [] } };
  const m = withKitSamples(kollektalt, [{ type: 'tenant-cards', renderer: KIT }]);
  assert.equal(m['tenant-cards'], kollektalt['tenant-cards']);
});

test('BTS-M3 another renderer, no renderer, or an unknown type gains nothing; no declaration keeps the map', () => {
  const kollektalt = { 'solution-faq': { items: [] } };
  assert.equal(withKitSamples(kollektalt, []), kollektalt);
  const m = withKitSamples(kollektalt, [
    { type: 'tenant-image', renderer: 'src/tenant/layout/components/blocks/Kep.tsx' },
    { type: 'tenant-stats' },
    { type: 'tenant-sajat', renderer: KIT },
    { type: 'tenant-quotes', renderer: 'src/tenant/layout/components/blocks/notkitBlocks.tsx' },
  ]);
  assert.deepEqual(Object.keys(m), ['solution-faq']);
});

test('BTS-M4 every kit sample carries no text, no picture, and valid item keys', () => {
  for (const [tipus, minta] of Object.entries(KIT_BLOCK_SAMPLES)) {
    const szovegek: string[] = [];
    const jar = (v: unknown, kulcs: string | null): void => {
      if (typeof v === 'string') {
        if (kulcs !== 'key' && kulcs !== 'href') szovegek.push(v);
      } else if (Array.isArray(v)) v.forEach((x) => jar(x, kulcs));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) jar(x, k);
    };
    jar(minta, null);
    assert.ok(szovegek.every((s) => s === ''), `${tipus}: a sample text is not empty`);
    assert.ok(!JSON.stringify(minta).includes('"kep"'), `${tipus}: a sample carries a picture`);
    for (const lista of [minta.items, minta.buttons]) {
      if (!Array.isArray(lista)) continue;
      for (const elem of lista as Record<string, unknown>[]) assert.ok(isValidKey(elem.key), `${tipus}: bad key ${String(elem.key)}`);
    }
  }
});

test('BTS-M5 a declared name on the object prototype gains nothing and does not throw', () => {
  const m = withKitSamples({}, [{ type: 'constructor' as `tenant-${string}`, renderer: KIT }]);
  assert.deepEqual(m, {});
});
