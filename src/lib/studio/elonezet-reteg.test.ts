import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SORTORES } from '../sortores.ts';
import { domSzoveg, utBol, type Csomopont } from './elonezet-reteg.ts';

// SELFTEST — `studio-preview-editing` 2.1–2.2: a visszaolvasás DOM nélkül. A valódi keretet a
// REQ-STUDIO-020/021 e2e méri.

const szoveg = (v: string): Csomopont => ({ nodeType: 3, nodeName: '#text', nodeValue: v, childNodes: [] });
const elem = (nev: string, ...gyerekek: Csomopont[]): Csomopont => ({
  nodeType: 1,
  nodeName: nev,
  nodeValue: null,
  childNodes: gyerekek,
});
const br = () => elem('BR');

test('az út: a számjegy-szegmens tömbindex, a többi kulcs', () => {
  assert.deepEqual(utBol('items/0/q'), ['items', 0, 'q']);
  assert.deepEqual(utBol('title'), ['title']);
  assert.deepEqual(utBol('figure/rows/12/nodes/3/label'), ['figure', 'rows', 12, 'nodes', 3, 'label']);
});

test('sima szöveg változatlanul, a `**` jelölés megmarad', () => {
  assert.equal(domSzoveg(elem('SPAN', szoveg('Egy **kiemelt** mondat.'))), 'Egy **kiemelt** mondat.');
});

test('⚠ a `<br>` kényszerített sortörés — ez a Shift+Enter visszaolvasása', () => {
  assert.equal(domSzoveg(elem('SPAN', szoveg('Első'), br(), szoveg('második'))), `Első${SORTORES}második`);
});

test('a Chrome végi `<br>`-helyőrzője és a széli szóköz NEM kerül a tárba', () => {
  assert.equal(domSzoveg(elem('SPAN', szoveg(' vége '), br(), br())), 'vége');
  assert.equal(domSzoveg(elem('SPAN', br(), szoveg('eleje'))), 'eleje');
});

test('a böngésző által nyitott blokk-elem is törés, a beillesztett sorvég is', () => {
  assert.equal(domSzoveg(elem('SPAN', szoveg('egy'), elem('DIV', szoveg('kettő')))), `egy${SORTORES}kettő`);
  assert.equal(domSzoveg(elem('SPAN', szoveg('egy\nkettő'))), `egy${SORTORES}kettő`);
});

test('beillesztett formázás: a szöveg jön, a címke nem', () => {
  assert.equal(domSzoveg(elem('SPAN', elem('B', szoveg('vastag')), szoveg(' és '), elem('A', szoveg('link')))), 'vastag és link');
});
