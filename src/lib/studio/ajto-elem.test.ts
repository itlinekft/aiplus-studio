import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import type { AjtoHiba, AjtoValasz } from './ajto.ts';
import { letrehozSzerkesztoTar, type SzerkesztoTarConfig } from './ajto-allapot.ts';

// SELFTEST — `studio-editor-fields` 2.1–2.5: elem-műveletek, szerkezeti zár, `tombok`.

const LAP = (): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: ['solution-faq', 'solution-cases'],
  blocks: [
    {
      id: 'faq',
      type: 'solution-faq',
      props: {
        items: [
          { q: 'K1', a: 'V1', key: 'k1' },
          { q: 'K2', a: 'V2', key: 'k2' },
          { q: 'K3', a: 'V3', key: 'k3' },
        ],
      },
    },
    {
      id: 'cases',
      type: 'solution-cases',
      props: {
        cases: [{ id: 'eset-a', key: 'eset-a', who: 'W', status: 'delivered', body: 'B' }],
        paragraphs: ['P1', 'P2'],
        glyph: ['g1'],
        ures: [],
      },
    },
  ],
});

const MINTAK = { 'solution-faq': { items: [{ q: '', a: '', key: 'x' }] } };

function tar(felul: Partial<SzerkesztoTarConfig> = {}) {
  let mentett: PageDocument | null = null;
  const t = letrehozSzerkesztoTar({
    lap: LAP(),
    mintaPropsok: MINTAK,
    ment: async (lap) => {
      mentett = structuredClone(lap);
      return { ok: true };
    },
    ...felul,
  });
  return { t, mentett: () => mentett };
}

const hibaja = (v: AjtoValasz<Record<string, unknown>>): AjtoHiba => {
  if (v.ok) throw new Error('sikert kaptunk, pedig hibát vártunk');
  return v;
};

const props = (t: ReturnType<typeof tar>['t'], i: number) =>
  t.lapMost().blocks[i].props as Record<string, unknown[]>;

test('kártya felvétele: üres szövegek, friss egyedi key, mentetlen', () => {
  const { t } = tar();
  const v = t.elemFelvesz('faq', ['items']);
  assert.deepEqual(v, { ok: true, index: 3, darab: 4 });
  const uj = props(t, 0).items[3] as Record<string, string>;
  assert.equal(uj.q, '');
  assert.equal(uj.a, '');
  assert.ok(!['k1', 'k2', 'k3'].includes(uj.key) && uj.key.length > 0);
  assert.equal(t.allapot().mentetlen, true);
});

test('eset-klón: az id a friss key értékét kapja, nem a forrásét', () => {
  const { t } = tar();
  assert.equal(t.elemFelvesz('cases', ['cases']).ok, true);
  const [elso, uj] = props(t, 1).cases as Record<string, string>[];
  assert.notEqual(uj.id, elso.id);
  assert.equal(uj.id, uj.key);
  assert.equal(uj.status, 'delivered');
});

test('lista-elem felvétele üres szöveg; minta nélküli üres tömb nem bővíthető', () => {
  const { t } = tar();
  assert.equal(t.elemFelvesz('cases', ['paragraphs']).ok, true);
  assert.deepEqual(props(t, 1).paragraphs, ['P1', 'P2', '']);
  assert.equal(hibaja(t.elemFelvesz('cases', ['ures'])).hiba, 'nem_tamogatott');
});

test('kiürített szöveg-lista újra bővíthető, ha a minta szöveg-sort mond; kártya-mintára nem', () => {
  const { t } = tar({
    mintaPropsok: {
      'solution-cases': { cases: [{ id: 'x', who: '', status: 'delivered', body: '' }], paragraphs: [''], ures: [{ q: '' }] },
    },
  });
  t.elemTorol('cases', ['paragraphs'], 0);
  t.elemTorol('cases', ['paragraphs'], 0);
  assert.deepEqual(props(t, 1).paragraphs, []);
  const tombok = t.allapot().blokkok[1].tombok;
  assert.equal(tombok.find((x) => x.ut === 'paragraphs')?.felveheto, true);
  assert.equal(tombok.find((x) => x.ut === 'ures')?.felveheto, false);
  assert.deepEqual(t.elemFelvesz('cases', ['paragraphs']), { ok: true, index: 0, darab: 1 });
  assert.deepEqual(props(t, 1).paragraphs, ['']);
  assert.equal(hibaja(t.elemFelvesz('cases', ['ures'])).hiba, 'nem_tamogatott');
});

test('mozgatás a lista elején: nevesített hiba, állapot változatlan', () => {
  const { t } = tar();
  const elotte = JSON.stringify(t.lapMost());
  assert.equal(hibaja(t.elemMozgat('faq', ['items'], 0, 'fel')).hiba, 'nem_tamogatott');
  assert.equal(JSON.stringify(t.lapMost()), elotte);
  assert.deepEqual(t.elemMozgat('faq', ['items'], 0, 'le'), { ok: true, index: 1 });
  assert.deepEqual(
    (props(t, 0).items as Record<string, string>[]).map((e) => e.key),
    ['k2', 'k1', 'k3'],
  );
});

test('törlés; az utolsó kártya nem törölhető', () => {
  const { t } = tar();
  assert.deepEqual(t.elemTorol('faq', ['items'], 1), { ok: true, darab: 2 });
  assert.equal(hibaja(t.elemTorol('cases', ['cases'], 0)).hiba, 'nem_tamogatott');
  assert.equal(hibaja(t.elemTorol('faq', ['items'], 9)).hiba, 'rossz_argumentum');
});

test('tiltólistás és nem létező tömb nevesítve elutasítva', () => {
  const { t } = tar();
  assert.equal(hibaja(t.elemFelvesz('cases', ['glyph'])).hiba, 'nem_szerkesztheto_mezo');
  assert.equal(hibaja(t.elemFelvesz('cases', ['nincs'])).hiba, 'ismeretlen_mezo');
  assert.equal(hibaja(t.elemFelvesz('nincs', ['items'])).hiba, 'ismeretlen_blokk');
});

test('az állapot a tömböket is sorolja (glyph nélkül)', () => {
  const { t } = tar();
  const faq = t.allapot().blokkok[0];
  assert.deepEqual(faq.tombok, [{ ut: 'items', fajta: 'kartyak', darab: 3, felveheto: true }]);
  const utak = t.allapot().blokkok[1].tombok.map((x) => x.ut);
  assert.deepEqual(utak, ['cases', 'paragraphs', 'ures']);
});

test('ZÁR: blokk- és kártya-művelet szerkezet_zarolva, szöveg és szöveg-lista szabad', () => {
  const { t } = tar({ szerkezetZar: 'Az en lapon a szerkezet zárva.' });
  const elotte = JSON.stringify(t.lapMost());
  assert.equal(hibaja(t.blokkFelvesz('solution-faq')).hiba, 'szerkezet_zarolva');
  assert.equal(hibaja(t.blokkTorol('faq')).hiba, 'szerkezet_zarolva');
  assert.equal(hibaja(t.blokkMozgat('cases', 'fel')).hiba, 'szerkezet_zarolva');
  assert.equal(hibaja(t.elemFelvesz('faq', ['items'])).hiba, 'szerkezet_zarolva');
  assert.equal(hibaja(t.elemTorol('faq', ['items'], 0)).hiba, 'szerkezet_zarolva');
  assert.equal(hibaja(t.elemMozgat('faq', ['items'], 0, 'le')).hiba, 'szerkezet_zarolva');
  assert.equal(JSON.stringify(t.lapMost()), elotte);
  assert.equal(t.allapot().blokkok[0].tombok[0].felveheto, false);
  assert.equal(t.mezoIr('faq', ['items', 0, 'q'], 'EN').ok, true);
  assert.equal(t.elemFelvesz('cases', ['paragraphs']).ok, true);
  assert.equal(t.allapot().mentetlen, true);
});

test('egy tick: elem-műveletek + mentés a HÍVÁS pillanatát menti', async () => {
  const { t, mentett } = tar();
  t.elemFelvesz('faq', ['items']);
  t.mezoIr('faq', ['items', 3, 'q'], 'Negyedik');
  t.elemMozgat('faq', ['items'], 3, 'fel');
  await t.ment();
  const items = (mentett()!.blocks[0].props as { items: { q: string }[] }).items;
  assert.deepEqual(items.map((e) => e.q), ['K1', 'K2', 'Negyedik', 'K3']);
});

test('rögzített ág (ábra): nincs tömb az állapotban, elem-művelet nevesítve elutasítva, szöveg írható', () => {
  const t = letrehozSzerkesztoTar({
    lap: {
      path: 'megoldasok/proba',
      template: 'l2-solution',
      allow: ['solution-figure'],
      blocks: [
        {
          id: 'figure',
          type: 'solution-figure',
          props: { figure: { rows: [{ name: 'S', nodes: [{ label: 'A' }, { label: 'B' }], links: [{}] }] } },
        },
      ],
    },
    mintaPropsok: {},
    ment: async () => ({ ok: true }),
  });
  assert.deepEqual(t.allapot().blokkok[0].tombok, []);
  assert.equal(hibaja(t.elemFelvesz('figure', ['figure', 'rows', 0, 'nodes'])).hiba, 'nem_tamogatott');
  assert.equal(hibaja(t.elemTorol('figure', ['figure', 'rows', 0, 'links'], 0)).hiba, 'nem_tamogatott');
  assert.equal(t.mezoIr('figure', ['figure', 'rows', 0, 'nodes', 1, 'label'], 'B2').ok, true);
});

test('minden elem-válasz szerializálható', () => {
  const { t } = tar();
  for (const v of [
    t.elemFelvesz('faq', ['items']),
    t.elemMozgat('faq', ['items'], 0, 'le'),
    t.elemTorol('faq', ['items'], 0),
    t.elemFelvesz('nincs', ['x']),
  ]) {
    assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  }
});
