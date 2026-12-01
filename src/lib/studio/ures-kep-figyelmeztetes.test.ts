import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import type { TartalomKep } from '../blocks/kep.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { URES_KEP_MONDAT_KULCS, uresKepFigyelmeztetes, uresKepFigyelmeztetesDokbol } from './lap-mentes.ts';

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
  assert.match(r?.mondat ?? '', /Helyek: .*proza\.kep/);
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
