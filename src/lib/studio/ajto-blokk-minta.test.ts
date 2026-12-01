import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { KIT_BLOCK_SAMPLES } from '../blocks/kit-samples.ts';
import type { AjtoValasz } from './ajto.ts';
import { letrehozSzerkesztoTar } from './ajto-allapot.ts';
import { kepSlotok } from './lap-kep.ts';
import { withKitSamples, type MintaPropok } from './minta-propok.ts';

// `block-type-sample` 3.2: a new block carries no text from another page, and a declared lean-kit type with no
// instance can be added. Invented documents only; no tenant file is read.

const KIT_RENDERER = 'src/tenant/layout/components/blocks/kitBlocks.tsx';

const LAP = (allow: string[]): PageDocument => ({
  path: 'rolunk',
  template: 'berlo-proba',
  allow,
  blocks: [{ id: 'nyito', type: 'berlo-text', props: { title: 'Rólunk' } }],
});

function tar(allow: string[], mintaPropsok: MintaPropok, kepMintak?: Record<string, readonly string[]>) {
  return letrehozSzerkesztoTar({
    lap: LAP(allow),
    mintaPropsok,
    ...(kepMintak ? { kepMintak } : {}),
    ment: async () => ({ ok: true }),
  });
}

function blokkId(v: AjtoValasz<Record<string, unknown>>): string {
  assert.equal(v.ok, true, JSON.stringify(v));
  return v.ok ? String((v as { blokkId?: string }).blokkId) : '';
}

const KEP = {
  url: '/api/assets/e077d126c0fff2311bc9bb9a58dfe682ddf417c4cdb1f1ac220391f6ff197a98.jpg',
  szelesseg: 1200,
  magassag: 800,
  alt: 'Egy másik lap képe',
  forras: 'feltoltes',
};

test('BTS-01 a new gallery arrives without the other page\'s captions and pictures', () => {
  const galeria = {
    title: 'Tavaszi kert',
    items: Array.from({ length: 6 }, (_, i) => ({ key: `kep-${i + 1}`, title: `Felirat ${i + 1}`, kep: { ...KEP } })),
  };
  const mintak: MintaPropok = { 'berlo-gallery': galeria };
  const elotte = structuredClone(galeria);
  const t = tar(['berlo-text', 'berlo-gallery'], mintak);
  const id = blokkId(t.blokkFelvesz('berlo-gallery'));
  const uj = t.lapMost().blocks.find((b) => b.id === id)!;
  const items = uj.props.items as Record<string, unknown>[];
  assert.equal(uj.props.title, '');
  assert.equal(items.length, 6);
  assert.deepEqual(items.map((x) => x.key), elotte.items.map((x) => x.key));
  assert.ok(items.every((x) => x.title === '' && !('kep' in x)), 'a caption or a picture came along');
  assert.deepEqual(mintak['berlo-gallery'], elotte, 'the stored sample changed');
});

test('BTS-02 links and closed values survive, the button label is emptied', () => {
  const mintak: MintaPropok = {
    'berlo-callout': { title: 'Hívjon minket', tone: 'warm', buttons: [{ key: 'gomb', label: 'Ajánlatkérés', href: '/kapcsolat' }] },
  };
  const t = tar(['berlo-text', 'berlo-callout'], mintak);
  const id = blokkId(t.blokkFelvesz('berlo-callout'));
  const props = t.lapMost().blocks.find((b) => b.id === id)!.props;
  assert.equal(props.tone, 'warm');
  assert.deepEqual(props.buttons, [{ key: 'gomb', label: '', href: '/kapcsolat' }]);
  assert.equal(props.title, '');
});

test('BTS-03 a declared kit picture type with no instance is offered, added empty, and its slot is listed', () => {
  const mintak = withKitSamples({}, [{ tipus: 'berlo-image', renderelo: KIT_RENDERER }]);
  const kepMintak = { 'berlo-image': ['kep'] };
  const t = tar(['berlo-text', 'berlo-image'], mintak, kepMintak);
  assert.deepEqual(t.allapot().felvehetoTipusok, ['berlo-image']);
  const id = blokkId(t.blokkFelvesz('berlo-image'));
  const lap = t.lapMost();
  assert.equal(lap.blocks.at(-1)?.id, id);
  assert.deepEqual(lap.blocks.at(-1)?.props, { title: '', text: '' });
  const slot = kepSlotok(lap, kepMintak).find((s) => s.blokkId === id);
  assert.equal(slot?.mezoUt, 'kep');
  assert.equal(slot?.van, false);
  assert.deepEqual(t.kepIr(id, ['kep'], KEP), { ok: true });
});

test('BTS-04 a tenant\'s own picture type, drawn by its own file, keeps today\'s refusal', () => {
  const mintak = withKitSamples({}, [{ tipus: 'berlo-image', renderelo: 'src/tenant/layout/components/blocks/Kep.tsx' }]);
  const t = tar(['berlo-text', 'berlo-image'], mintak);
  assert.deepEqual(t.allapot().felvehetoTipusok, []);
  const v = t.blokkFelvesz('berlo-image');
  assert.equal(v.ok, false);
  assert.match(v.ok ? '' : v.uzenet, /nincs hozzá minta/);
});

test('BTS-05 the emptied text list of a kit text block still takes a new line', () => {
  const mintak = withKitSamples({}, [{ tipus: 'berlo-text', renderelo: KIT_RENDERER }]);
  const t = tar(['berlo-text'], mintak);
  // the page already holds a berlo-text, so a real site would sample it; here the kit sample stands in on purpose
  const id = blokkId(t.blokkFelvesz('berlo-text'));
  assert.deepEqual(t.lapMost().blocks.at(-1)?.props.paragraphs, []);
  const v = t.elemFelvesz(id, ['paragraphs']);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.deepEqual(t.lapMost().blocks.at(-1)?.props.paragraphs, ['']);
});

test('BTS-06 a list-type kit sample adds a further card with a fresh key', () => {
  const mintak = withKitSamples({}, [{ tipus: 'berlo-table', renderelo: KIT_RENDERER }]);
  const t = tar(['berlo-text', 'berlo-table'], mintak);
  const id = blokkId(t.blokkFelvesz('berlo-table'));
  const v = t.elemFelvesz(id, ['items']);
  assert.equal(v.ok, true, JSON.stringify(v));
  const items = t.lapMost().blocks.at(-1)?.props.items as Record<string, unknown>[];
  assert.equal(items.length, 2);
  assert.notEqual(items[0].key, items[1].key);
  assert.deepEqual(KIT_BLOCK_SAMPLES['berlo-table'].items, [{ key: 'elem-1', title: '', value: '' }], 'the table changed');
});
