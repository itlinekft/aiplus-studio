import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { BlockInstance, PageDocument } from '../blocks/block-model.ts';
import { igazitNyelvet, szerkezetiElteresek } from './nyelvi-igazitas.ts';

// SELFTEST — `studio-editor-fields` 3.1: a spec három szcenáriója a tiszta függvényen.

/** A `blocks` readonly — a teszt a saját friss példányán mutál. */
const blokkjai = (l: PageDocument) => l.blocks as BlockInstance[];

const HU = (): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: ['solution-faq', 'solution-prose'],
  blocks: [
    {
      id: 'faq',
      type: 'solution-faq',
      props: { items: [{ q: 'K1', a: 'V1', key: 'k1' }, { q: 'K2', a: 'V2', key: 'k2' }] },
    },
    { id: 'prose', type: 'solution-prose', props: { title: 'Cím', paragraphs: ['P1', 'P2'] } },
  ],
});

const EN = (): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: ['solution-faq', 'solution-prose'],
  blocks: [
    {
      id: 'faq',
      type: 'solution-faq',
      props: { items: [{ q: 'Q1', a: 'A1', key: 'k1' }, { q: 'Q2', a: 'A2', key: 'k2' }] },
    },
    { id: 'prose', type: 'solution-prose', props: { title: 'Title', paragraphs: ['E1'] } },
  ],
});

test('hu-n felvett kártya: az en-ben üresen, azonos key-jel; a többi en szöveg marad', () => {
  const hu = HU();
  (hu.blocks[0].props.items as unknown[]).splice(1, 0, { q: 'Új', a: 'Új v', key: 'uj-elem' });
  const en = igazitNyelvet(hu, EN());
  const items = en.blocks[0].props.items as Record<string, string>[];
  assert.deepEqual(items.map((e) => e.key), ['k1', 'uj-elem', 'k2']);
  assert.deepEqual(items[1], { q: '', a: '', key: 'uj-elem' });
  assert.equal(items[0].q, 'Q1');
  assert.equal(items[2].a, 'A2');
  assert.deepEqual(szerkezetiElteresek(hu, en), []);
});

test('hu-n felcserélt blokkok: az en sorrend a hu-é, a props-fák bájtra azonosak', () => {
  const hu = HU();
  blokkjai(hu).reverse();
  const elotte = EN();
  const en = igazitNyelvet(hu, elotte);
  assert.deepEqual(en.blocks.map((b) => b.id), ['prose', 'faq']);
  assert.equal(JSON.stringify(en.blocks[0].props), JSON.stringify(elotte.blocks[1].props));
  assert.equal(JSON.stringify(en.blocks[1].props), JSON.stringify(elotte.blocks[0].props));
});

test('csak szöveg-változás: az igazítás a bemenetet adja, eltérés nincs', () => {
  const hu = HU();
  (hu.blocks[1].props as { title: string }).title = 'Más cím';
  const en = EN();
  assert.equal(JSON.stringify(igazitNyelvet(hu, en)), JSON.stringify(en));
  assert.deepEqual(szerkezetiElteresek(hu, en), []);
});

test('új blokk üresítve, eltűnt blokk eltűnik; a string-lista NEM igazodik', () => {
  const hu = HU();
  blokkjai(hu).push({ id: 'blokk-1', type: 'solution-prose', props: { title: 'X', paragraphs: ['a', 'b', 'c'] } });
  blokkjai(hu).splice(0, 1);
  const en = igazitNyelvet(hu, EN());
  assert.deepEqual(en.blocks.map((b) => b.id), ['prose', 'blokk-1']);
  assert.deepEqual(en.blocks[1].props, { title: '', paragraphs: [] });
  assert.deepEqual(en.blocks[0].props.paragraphs, ['E1']);
});

test('a rögzített ág (ábra) nem igazodik és nem mér eltérést', () => {
  const fig = (links: unknown[]): PageDocument => ({
    path: 'p',
    template: 'l2-solution',
    allow: ['solution-figure'],
    blocks: [{ id: 'f', type: 'solution-figure', props: { figure: { rows: [{ nodes: [{}, {}], links }] } } }],
  });
  const hu = fig([{ label: 'x' }]);
  const en = fig([{}, {}]);
  assert.equal(JSON.stringify(igazitNyelvet(hu, en)), JSON.stringify(en));
  assert.deepEqual(szerkezetiElteresek(hu, en), []);
});

test('az eltérés-mérő megnevezi a blokk- és a tömb-szintű eltérést', () => {
  const hu = HU();
  const en = EN();
  (en.blocks[0].props.items as unknown[]).pop();
  assert.deepEqual(szerkezetiElteresek(hu, en), [
    { szint: 'tomb', ut: 'faq/items', alap: ['k1', 'k2'], masik: ['k1'] },
  ]);
  blokkjai(en).reverse();
  assert.equal(szerkezetiElteresek(hu, en)[0].szint, 'blokk');
});
