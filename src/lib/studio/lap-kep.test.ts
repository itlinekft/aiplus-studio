import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { DEKLARALT_KEP_MINTAK, irKepAtLapba, kepMezok, kepSlotok } from './lap-kep.ts';
import { isTartalomKep, type TartalomKep } from '../blocks/kep.ts';
import { mezoFa, uritSzovegeket } from './mezo-fa.ts';

// SELFTEST — `studio-images` 3.1.

const NEV = `${'b'.repeat(64)}.png`;
const KEP: TartalomKep = { url: `/api/assets/${NEV}`, szelesseg: 13, magassag: 7, alt: 'Egy piros téglalap', forras: 'feltoltes' };

const LAP = (): PageDocument =>
  ({
    path: 'megoldasok/proba',
    template: 'l2-solution',
    allow: ['solution-prose', 'solution-cases'],
    blocks: [
      { id: 'proza', type: 'solution-prose', props: { title: 'Cím', paragraphs: ['a'] } },
      { id: 'esetek', type: 'solution-cases', props: { items: [{ title: 'A', kep: KEP }, { title: 'B' }, 'szoveg'] } },
      { id: 'mas', type: 'solution-faq', props: { items: [{ q: 'k', a: 'v' }] } },
    ],
  }) as unknown as PageDocument;

test('KEPSLOT a deklarált minta, a meglévő `kep` és a testvér-elem slotot ad; a kép nélküli típus nem', () => {
  const s = kepSlotok(LAP());
  assert.deepEqual(s.map((x) => x.ut).sort(), ['esetek.items/0/kep', 'esetek.items/1/kep', 'proza.kep']);
  assert.equal(s.find((x) => x.ut === 'esetek.items/0/kep')?.van, true);
  assert.equal(s.find((x) => x.ut === 'proza.kep')?.mezoUt, 'kep');
  assert.ok(!s.some((x) => x.blokkId === 'mas'), 'kép nélküli típus slotot kapott');
});

test('KEPIR csak FELISMERT slotba ír, a többi blokkot érintetlenül hagyja; ismeretlen útra a slot-lista jön', () => {
  const lap = LAP();
  const v = irKepAtLapba(lap, 'proza.kep', KEP);
  assert.ok(v.ok);
  if (!v.ok) return;
  assert.deepEqual((v.lap.blocks[0].props as Record<string, unknown>).kep, KEP);
  assert.equal(v.lap.blocks[1], lap.blocks[1], 'a nem érintett blokk nem osztott');
  assert.equal(v.elozo, null);
  const rossz = irKepAtLapba(lap, 'proza.title', KEP);
  assert.ok(!rossz.ok);
  assert.ok(!rossz.ok && rossz.slotok.includes('proza.kep'));
  assert.equal(irKepAtLapba(lap, 'mas.kep', KEP).ok, false, 'kép nélküli típusba írt');
});

test('KEPOR az őr a kitalált utat, az üres alt-ot, a nem egész méretet és az SVG-t elutasítja', () => {
  assert.equal(isTartalomKep(KEP), true);
  for (const rossz of [
    { ...KEP, url: '/article-images/x.png' },
    { ...KEP, url: `/api/assets/${'b'.repeat(64)}.svg` },
    { ...KEP, alt: '  ' },
    { ...KEP, szelesseg: 0 },
    { ...KEP, magassag: 7.5 },
    { ...KEP, forras: 1 },
    null,
  ]) {
    assert.equal(isTartalomKep(rossz), false, JSON.stringify(rossz));
  }
});

test('KEPFA a `kep` a mező-fában NEM szerkeszthető szöveg; az üres klónból kiesik; a mentés-őr bejárja', () => {
  const fa = mezoFa({ title: 'x', kep: KEP });
  const kepCs = fa.find((c) => c.mezo === 'kep');
  assert.equal(kepCs?.fajta, 'technikai');
  assert.equal(JSON.stringify(fa).includes('"szerkesztheto":true,"ertek":"Egy piros'), false);
  assert.deepEqual(uritSzovegeket({ title: 'x', kep: KEP }), { title: '' });
  assert.deepEqual(kepMezok(LAP()).map((m) => m.ut), ['esetek.items/0/kep']);
});

test('KEPDEKL a deklarált típusok a három prózai szakasz', () => {
  assert.deepEqual(Object.keys(DEKLARALT_KEP_MINTAK).sort(), ['content-section', 'explainer-section', 'solution-prose']);
});

// ── `design-import-complete` 4.1: the tenant's own block types declare their image slots in `tema.ts` ──
test('KEPBERLO a bérlő-típus deklarált kép-mintája slotot ad (tömbben is), és az írás oda megy; minta nélkül nincs slot', () => {
  const lap: PageDocument = {
    path: 'proba',
    template: 'l1-landing',
    allow: ['tenant-illusztracio'],
    blocks: [
      { id: 'abra', type: 'tenant-illusztracio', props: { cim: 'Hogyan dolgozunk' } },
      { id: 'lepesek', type: 'tenant-lepesek', props: { items: [{ cim: 'Egy' }, { cim: 'Kettő' }] } },
    ],
  } as unknown as PageDocument;
  assert.deepEqual(kepSlotok(lap).map((s) => s.ut), [], 'without the tenant patterns these types have no slot');
  const mintak = { 'tenant-illusztracio': ['kep'], 'tenant-lepesek': ['items/*/kep'] };
  assert.deepEqual(kepSlotok(lap, mintak).map((s) => s.ut), ['abra.kep', 'lepesek.items/0/kep', 'lepesek.items/1/kep']);
  const irt = irKepAtLapba(lap, 'lepesek.items/1/kep', KEP, mintak);
  assert.ok(irt.ok);
  assert.deepEqual((irt.ok ? irt.lap.blocks[1].props : {}) as unknown, { items: [{ cim: 'Egy' }, { cim: 'Kettő', kep: KEP }] });
  assert.equal(irKepAtLapba(lap, 'abra.kep', KEP).ok, false, 'no pattern, no write');
});
