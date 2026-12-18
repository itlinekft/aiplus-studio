import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { KIT_BLOCK_SAMPLES } from '../blocks/kit-samples.ts';
import type { AjtoValasz } from './ajto.ts';
import { letrehozSzerkesztoTar } from './ajto-allapot.ts';
import { kepSlotok } from './lap-kep.ts';
import { withDeclaredSamples, withKitSamples, type MintaPropok } from './minta-propok.ts';
import type { TenantBlockType } from '../tenant-szerzodes.ts';

// `block-type-sample` 3.2: a new block carries no text from another page, and a declared lean-kit type with no
// instance can be added. Invented documents only; no tenant file is read.

const KIT_RENDERER = 'src/tenant/layout/components/blocks/kitBlocks.tsx';

const LAP = (allow: string[]): PageDocument => ({
  path: 'rolunk',
  template: 'tenant-proba',
  allow,
  blocks: [{ id: 'nyito', type: 'tenant-text', props: { title: 'Rólunk' } }],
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
  const mintak: MintaPropok = { 'tenant-gallery': galeria };
  const elotte = structuredClone(galeria);
  const t = tar(['tenant-text', 'tenant-gallery'], mintak);
  const id = blokkId(t.blokkFelvesz('tenant-gallery'));
  const uj = t.lapMost().blocks.find((b) => b.id === id)!;
  const items = uj.props.items as Record<string, unknown>[];
  assert.equal(uj.props.title, '');
  assert.equal(items.length, 6);
  assert.deepEqual(items.map((x) => x.key), elotte.items.map((x) => x.key));
  assert.ok(items.every((x) => x.title === '' && !('kep' in x)), 'a caption or a picture came along');
  assert.deepEqual(mintak['tenant-gallery'], elotte, 'the stored sample changed');
});

test('BTS-02 links and closed values survive, the button label is emptied', () => {
  const mintak: MintaPropok = {
    'tenant-callout': { title: 'Hívjon minket', tone: 'warm', buttons: [{ key: 'gomb', label: 'Ajánlatkérés', href: '/kapcsolat' }] },
  };
  const t = tar(['tenant-text', 'tenant-callout'], mintak);
  const id = blokkId(t.blokkFelvesz('tenant-callout'));
  const props = t.lapMost().blocks.find((b) => b.id === id)!.props;
  assert.equal(props.tone, 'warm');
  assert.deepEqual(props.buttons, [{ key: 'gomb', label: '', href: '/kapcsolat' }]);
  assert.equal(props.title, '');
});

test('BTS-02b a block type an older skill text spells berlo- is added under the tenant- name (the write input is mapped before validation)', () => {
  const mintak: MintaPropok = { 'tenant-gallery': { title: 'Galéria', items: [] } };
  const t = tar(['tenant-text', 'tenant-gallery'], mintak);
  const v = t.blokkFelvesz('berlo-gallery');
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(t.lapMost().blocks.at(-1)?.type, 'tenant-gallery');
});

test('BTS-03 a declared kit picture type with no instance is offered, added empty, and its slot is listed', () => {
  // The kit table is keyed by the kit's own (still `berlo-`) names; a declared `tenant-` type finds its sample there.
  const mintak = withKitSamples({}, [{ type: 'tenant-image', renderer: KIT_RENDERER }]);
  const kepMintak = { 'tenant-image': ['kep'] };
  const t = tar(['tenant-text', 'tenant-image'], mintak, kepMintak);
  assert.deepEqual(t.allapot().felvehetoTipusok, ['tenant-image']);
  const id = blokkId(t.blokkFelvesz('tenant-image'));
  const lap = t.lapMost();
  assert.equal(lap.blocks.at(-1)?.id, id);
  assert.deepEqual(lap.blocks.at(-1)?.props, { title: '', text: '', embed: '' }, 'the map slot is there, with no picture string');
  const slot = kepSlotok(lap, kepMintak).find((s) => s.blokkId === id);
  assert.equal(slot?.mezoUt, 'kep');
  assert.equal(slot?.van, false);
  assert.deepEqual(t.kepIr(id, ['kep'], KEP), { ok: true });
});

test('BTS-03b a kit picture block already on the site gains the empty map slot; another renderer\'s does not', () => {
  const on: MintaPropok = { 'tenant-image': { title: 'Kép', kep: { url: '/x.jpg' } } };
  const kit = withKitSamples(on, [{ type: 'tenant-image', renderer: KIT_RENDERER }]);
  assert.equal(kit['tenant-image']?.embed, '');
  assert.equal(kit['tenant-image']?.title, 'Kép');
  assert.equal(Object.hasOwn(on['tenant-image']!, 'embed'), false, 'the collected sample is not mutated');
  const own = withKitSamples(on, [{ type: 'tenant-image', renderer: 'src/tenant/layout/components/blocks/Kep.tsx' }]);
  assert.equal(Object.hasOwn(own['tenant-image']!, 'embed'), false);
  const has = withKitSamples({ 'tenant-image': { embed: 'x' } }, [{ type: 'tenant-image', renderer: KIT_RENDERER }]);
  assert.equal(has['tenant-image']?.embed, 'x');
  const t = tar(['tenant-image'], kit);
  const id = blokkId(t.blokkFelvesz('tenant-image'));
  assert.equal(t.lapMost().blocks.find((b) => b.id === id)?.props.embed, '');
});

test('BTS-04 a tenant\'s own picture type, drawn by its own file, keeps today\'s refusal', () => {
  const mintak = withKitSamples({}, [{ type: 'tenant-image', renderer: 'src/tenant/layout/components/blocks/Kep.tsx' }]);
  const t = tar(['tenant-text', 'tenant-image'], mintak);
  assert.deepEqual(t.allapot().felvehetoTipusok, []);
  const v = t.blokkFelvesz('tenant-image');
  assert.equal(v.ok, false);
  assert.match(v.ok ? '' : v.uzenet, /nincs hozzá minta/);
});

test('BTS-05 the emptied text list of a kit text block still takes a new line', () => {
  const mintak = withKitSamples({}, [{ type: 'tenant-text', renderer: KIT_RENDERER }]);
  const t = tar(['tenant-text'], mintak);
  // the page already holds a tenant-text, so a real site would sample it; here the kit sample stands in on purpose
  const id = blokkId(t.blokkFelvesz('tenant-text'));
  assert.deepEqual(t.lapMost().blocks.at(-1)?.props.paragraphs, []);
  const v = t.elemFelvesz(id, ['paragraphs']);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.deepEqual(t.lapMost().blocks.at(-1)?.props.paragraphs, ['']);
});

test('BTS-06 a list-type kit sample adds a further card with a fresh key', () => {
  const mintak = withKitSamples({}, [{ type: 'tenant-table', renderer: KIT_RENDERER }]);
  const t = tar(['tenant-text', 'tenant-table'], mintak);
  const id = blokkId(t.blokkFelvesz('tenant-table'));
  const v = t.elemFelvesz(id, ['items']);
  assert.equal(v.ok, true, JSON.stringify(v));
  const items = t.lapMost().blocks.at(-1)?.props.items as Record<string, unknown>[];
  assert.equal(items.length, 2);
  assert.notEqual(items[0].key, items[1].key);
  assert.deepEqual(KIT_BLOCK_SAMPLES['berlo-table'].items, [{ key: 'elem-1', title: '', value: '' }], 'the table changed');
});

// `live-block-types` 4.3: a type's own declared sample, offered before any instance exists and inserted as written.

const MERETTABLA: TenantBlockType = {
  type: 'tenant-size-chart',
  label: 'Mérettáblázat',
  templates: ['l1-landing'],
  samples: {
    hu: { title: 'Méretek', columns: ['Méret', 'Mellbőség'], rows: [{ key: 'sor-1', cells: ['S', '88 cm'] }] },
  },
};

// `locale` is a plain string: a site that serves only `hu` has no `en` in its Locale type, and this test is
// type-checked on such sites too (MN-4, v0.14.46 on a hu-only site).
function tarDeklaralt(locale: string, allow: string[]) {
  const { samples, declaredTypes } = withDeclaredSamples({}, [MERETTABLA], locale as Parameters<typeof withDeclaredSamples>[2]);
  return {
    t: letrehozSzerkesztoTar({ lap: LAP(allow), mintaPropsok: samples, deklaraltTipusok: declaredTypes, ment: async () => ({ ok: true }) }),
    declaredTypes,
  };
}

test('BTS-D1 a declared hu sample with no instance is offered on a hu page and inserted with its labels', () => {
  const { t, declaredTypes } = tarDeklaralt('hu', ['tenant-text', 'tenant-size-chart']);
  assert.deepEqual(declaredTypes, ['tenant-size-chart']);
  assert.deepEqual(t.allapot().felvehetoTipusok, ['tenant-size-chart']);
  const id = blokkId(t.blokkFelvesz('tenant-size-chart'));
  const props = t.lapMost().blocks.find((b) => b.id === id)?.props;
  assert.deepEqual(props, MERETTABLA.samples!.hu, 'the declared labels and rows arrive unemptied');
  assert.notEqual(props, MERETTABLA.samples!.hu, 'a clone, not the declared object');
  (props!.columns as string[]).push('x');
  assert.equal((MERETTABLA.samples!.hu!.columns as string[]).length, 2, 'the declaration is not aliased');
});

test('BTS-D2 an en page without an en sample does not offer the type; an undeclared type with no instance is not offered', () => {
  const en = tarDeklaralt('en', ['tenant-text', 'tenant-size-chart']);
  assert.deepEqual(en.declaredTypes, []);
  assert.deepEqual(en.t.allapot().felvehetoTipusok, []);
  assert.equal(en.t.blokkFelvesz('tenant-size-chart').ok, false);
  const undeclared = withDeclaredSamples({}, [{ type: 'tenant-size-chart', label: 'x', templates: [] } as TenantBlockType], 'hu');
  assert.deepEqual(undeclared.samples, {});
  assert.deepEqual(undeclared.declaredTypes, []);
});

test('BTS-D3 a collected sample is still emptied; a declared sample beats a collected one', () => {
  const kollektalt: MintaPropok = { 'tenant-size-chart': { title: 'Másik lap', columns: ['Régi'], rows: [] } };
  const nemDeklaralt = withDeclaredSamples(kollektalt, [{ type: 'tenant-size-chart', label: 'x', templates: [] } as TenantBlockType], 'hu');
  const t1 = letrehozSzerkesztoTar({ lap: LAP(['tenant-size-chart']), mintaPropsok: nemDeklaralt.samples, deklaraltTipusok: nemDeklaralt.declaredTypes, ment: async () => ({ ok: true }) });
  const id1 = blokkId(t1.blokkFelvesz('tenant-size-chart'));
  assert.equal(t1.lapMost().blocks.find((b) => b.id === id1)?.props.title, '', 'the borrowed text is emptied');

  const both = withDeclaredSamples(kollektalt, [MERETTABLA], 'hu');
  assert.deepEqual(both.samples['tenant-size-chart'], MERETTABLA.samples!.hu);
  assert.deepEqual(kollektalt['tenant-size-chart']!.columns, ['Régi'], 'the collected sample is not mutated');
  const t2 = letrehozSzerkesztoTar({ lap: LAP(['tenant-size-chart']), mintaPropsok: both.samples, deklaraltTipusok: both.declaredTypes, ment: async () => ({ ok: true }) });
  const id2 = blokkId(t2.blokkFelvesz('tenant-size-chart'));
  assert.deepEqual(t2.lapMost().blocks.find((b) => b.id === id2)?.props, MERETTABLA.samples!.hu);
});
