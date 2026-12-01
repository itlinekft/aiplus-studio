import { test } from 'node:test';
import assert from 'node:assert/strict';

import { telHivatkozas, valodiErtek, mintaNelkul } from './valodi-ertek.ts';

test('VE-01 a placeholder renders as nothing on a real tenant, and as itself on a demo', () => {
  assert.equal(valodiErtek('MINTA: telefonszám', false), '');
  assert.equal(valodiErtek('SAMPLE: phone', false), '');
  assert.equal(valodiErtek('MINTA: telefonszám', true), 'MINTA: telefonszám');
});

test('VE-02 a real value, an empty value and a missing value', () => {
  assert.equal(valodiErtek('+36 1 234 5678', false), '+36 1 234 5678');
  assert.equal(valodiErtek('  ', false), '');
  assert.equal(valodiErtek(undefined, true), '');
});

test('VE-03 the tel: target keeps digits and the plus only', () => {
  assert.equal(telHivatkozas('+36 (1) 234-5678'), 'tel:+3612345678');
});

test('KS-04 mintaNelkul: a sample catalogue entry is left out of the public surfaces, a real one stays', () => {
  const lista = [
    { id: 'minta', title: { hu: 'MINTA: szolgáltatás', en: 'SAMPLE: service' }, description: { hu: 'MINTA: leírás', en: 'SAMPLE: x' } },
    { id: 'palyazat', title: { hu: 'Pályázatírás', en: 'Grant writing' }, description: { hu: 'Pályázatot írunk.', en: 'We write grants.' } },
  ];
  assert.deepEqual(mintaNelkul(lista, false).map((e) => e.id), ['palyazat']);
  assert.equal(mintaNelkul(lista, true).length, 2, 'a demo tenant shows its samples');
  assert.deepEqual(mintaNelkul([{ path: '/szolgaltatasok/minta', name: { hu: 'Valódi' } }], false).length, 1, 'a path is not text');
});
