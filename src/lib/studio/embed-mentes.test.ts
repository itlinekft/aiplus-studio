// The save's embed judgment (`map-embed` D2). Invented addresses only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { embedItelet } from './embed-mentes.ts';

const lap = (props: Record<string, unknown>): PageDocument =>
  ({ path: 'kapcsolat', template: 'l1-landing', blocks: [{ id: 'b1', type: 'tenant-image', props }] }) as unknown as PageDocument;

const SNIPPET = '<iframe src="https://www.google.com/maps/embed?pb=!1m18!1m12" width="600"></iframe>';

test('a snippet is stored as its canonical address and listed', () => {
  const r = embedItelet(lap({ title: 'Itt vagyunk', embed: SNIPPET }));
  assert.deepEqual(r.hibak, []);
  assert.deepEqual(r.normalizalva, ['b1/embed']);
  assert.equal((r.lap.blocks[0]!.props as { embed: string }).embed, 'https://www.google.com/maps/embed?pb=!1m18!1m12');
  assert.equal((r.lap.blocks[0]!.props as { title: string }).title, 'Itt vagyunk');
});

test('a canonical address and an empty value are left as they are', () => {
  const doc = lap({ embed: 'https://www.google.com/maps/embed?pb=!1m18', items: [{ key: 'a', embed: '' }] });
  const r = embedItelet(doc);
  assert.deepEqual(r, { lap: doc, normalizalva: [], hibak: [] });
});

test('a nested invalid embed refuses with its path', () => {
  const r = embedItelet(lap({ items: [{ key: 'a', embed: '<iframe src="https://evil.example/x"></iframe>' }] }));
  assert.deepEqual(r.hibak, [{ blockId: 'b1', mezo: 'items/0/embed', reason: 'nem_engedett_szolgaltato' }]);
});

test('whitespace only becomes empty', () => {
  const r = embedItelet(lap({ embed: '   ' }));
  assert.equal((r.lap.blocks[0]!.props as { embed: string }).embed, '');
  assert.deepEqual(r.normalizalva, ['b1/embed']);
});

test('a page without any embed key is returned untouched', () => {
  const doc = lap({ title: 'x', kep: { url: '/api/assets/a.png' } });
  assert.equal(embedItelet(doc).lap, doc);
});

test('a non-string embed value is not judged here (the schema check owns shapes)', () => {
  const r = embedItelet(lap({ embed: 42 }));
  assert.deepEqual(r.hibak, []);
});
