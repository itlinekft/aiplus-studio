import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import type { TartalomKep } from '../blocks/kep.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { KIT_BLOCK_TYPES, URES_KEP_MONDAT_KULCS, uresKepFigyelmeztetes, uresKepFigyelmeztetesDokbol } from './lap-mentes.ts';

// `studio-i18n-en` D3: the sentence is `studio.save.emptyImageWarning`; the Hungarian copy is pinned byte for byte here.
const URES_KEP_MONDAT = resolveCopy(URES_KEP_MONDAT_KULCS, {}, 'hu');
assert.equal(
  URES_KEP_MONDAT,
  ' Figyelem: üres képhely maradt a lapon, és az élő oldalon ott kép helyett a téma helyőrzője látszhat. Tegyél bele képet, vagy kérd meg Claude-ot, hogy tegyen bele.',
);

const KEP: TartalomKep = { url: `/api/assets/${'c'.repeat(64)}.png`, szelesseg: 13, magassag: 7, alt: 'Egy kép', forras: 'feltoltes' };

const LAP = (publishAt?: string | null): PageDocument =>
  ({
    path: 'megoldasok/proba',
    template: 'l2-solution',
    allow: ['solution-prose', 'solution-cases'],
    ...(publishAt !== undefined ? { publishAt } : {}),
    blocks: [
      { id: 'proza', type: 'solution-prose', props: { title: 'Cím', paragraphs: ['a'] } },
      { id: 'esetek', type: 'solution-cases', props: { items: [{ title: 'A', kep: KEP }, { title: 'B' }] } },
    ],
  }) as unknown as PageDocument;

test('a visible page with empty image slots gets the warning, naming the slots', () => {
  const r = uresKepFigyelmeztetesDokbol([LAP()]);
  assert.ok(r);
  assert.deepEqual([...(r?.slotok ?? [])].sort(), ['esetek.items/1/kep', 'proza.kep']);
  assert.ok(r?.mondat.startsWith(URES_KEP_MONDAT));
  // `live-block-types` D7: the sentence names the slots in words; the paths stay in `slotok` (the log)
  assert.match(r?.mondat ?? '', /Helyek: a\(z\) Cím szakasz képe, a\(z\) Esetek szakasz 2\. elemének képe/);
  assert.doesNotMatch(r?.mondat ?? '', /\.kep|items\/|\//);
});

test('a block slot without a heading is named by the type label; an item slot carries the card number', () => {
  const lap = {
    path: 'x',
    template: 'l2-solution',
    allow: ['solution-prose', 'solution-cases'],
    blocks: [
      { id: 'proza', type: 'solution-prose', props: { paragraphs: ['a'] } },
      { id: 'esetek', type: 'solution-cases', props: { title: 'Nézz körül tovább', items: [{ title: 'A' }, { title: 'B', kep: KEP }] } },
    ],
  } as unknown as PageDocument;
  const hu = uresKepFigyelmeztetesDokbol([lap], 'hu');
  assert.match(hu?.mondat ?? '', /a\(z\) .+ szakasz képe/);
  assert.match(hu?.mondat ?? '', /a\(z\) Nézz körül tovább szakasz 1\. elemének képe/);
  assert.deepEqual([...(hu?.slotok ?? [])].sort(), ['esetek.items/0/kep', 'proza.kep']);
  const en = uresKepFigyelmeztetesDokbol([lap], 'en');
  assert.match(en?.mondat ?? '', /the picture of item 1 in the Nézz körül tovább section/);
});

test('a hidden page, or one with every slot filled, gets no warning', () => {
  assert.equal(uresKepFigyelmeztetesDokbol([LAP(null)]), null, 'hidden page');
  const tele = LAP();
  (tele.blocks[0]!.props as Record<string, unknown>).kep = KEP;
  ((tele.blocks[1]!.props as { items: Record<string, unknown>[] }).items[1]!).kep = KEP;
  assert.equal(uresKepFigyelmeztetesDokbol([tele]), null, 'every slot filled');
});

test('the write-list form reads only published page keys, and a broken write never throws', () => {
  const enc = (d: unknown) => new TextEncoder().encode(JSON.stringify(d));
  const r = uresKepFigyelmeztetes([
    { op: 'put', path: 'pages/megoldasok__proba.hu.json', bytes: enc(LAP()) },
    { op: 'delete', path: 'drafts/pages/megoldasok__proba.hu.json' },
  ]);
  assert.deepEqual([...(r?.slotok ?? [])].sort(), ['esetek.items/1/kep', 'proza.kep']);
  assert.equal(uresKepFigyelmeztetes([{ op: 'put', path: 'pages/x.hu.json', bytes: new TextEncoder().encode('{nem json') }]), null);
});

test('an empty kit slot without alt draws nothing and never warns; with alt the placeholder shows', () => {
  const kit = JSON.parse(readFileSync(new URL('../../../scripts/design/kit/kit.json', import.meta.url), 'utf8')) as { types: object };
  assert.deepEqual([...KIT_BLOCK_TYPES].sort(), Object.keys(kit.types).sort());

  const lap = (alt?: string) =>
    ({
      path: 'szolgaltatasok/proba',
      template: 'l1-landing',
      allow: ['tenant-cards'],
      blocks: [{ id: 'kartyak', type: 'tenant-cards', props: { items: [{ title: 'A', kep: null, ...(alt ? { alt } : {}) }] } }],
    }) as unknown as PageDocument;
  assert.equal(uresKepFigyelmeztetesDokbol([lap()]), null);
  assert.deepEqual(uresKepFigyelmeztetesDokbol([lap('Kert')])?.slotok, ['kartyak.items/0/kep']);
});
