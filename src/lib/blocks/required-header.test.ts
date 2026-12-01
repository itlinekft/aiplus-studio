import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import type { PageDocument } from './block-model.ts';
import { allowFor } from './templates.ts';
import { draftKulcs, kozzetetelElesitesIrasok, kozzetetelIrasok } from '../studio/lap-mentes.ts';
import { REQUIRED_HEADER, missingHeaderFields, requiredHeaderRefusal } from './required-header.ts';

// SELFTEST: a header the renderer needs is refused at publish, not found as a live 500.

const content = (header: Record<string, unknown> | undefined): PageDocument =>
  ({
    path: 'jogi',
    template: 'l4-content',
    allow: [...allowFor('l4-content')],
    seo: { title: 'Jogi tudnivalók', description: 'Adatkezelés.' },
    ...(header === undefined ? {} : { header }),
    blocks: [],
  }) as unknown as PageDocument;
const bajt = (s: string) => new TextEncoder().encode(s);

test('RH-01 l4-content: title and backdrop are required, empty strings count as missing', () => {
  assert.deepEqual(missingHeaderFields(content({ title: 'Jogi', lede: 'x' })), ['backdrop']);
  assert.deepEqual(missingHeaderFields(content({ title: ' ', backdrop: 'circuit' })), ['title']);
  assert.deepEqual(missingHeaderFields(content(undefined)), ['header']);
  assert.equal(missingHeaderFields(content({ title: 'Jogi', backdrop: 'circuit' })), null);
});

test('RH-02 l5-explainer needs a header object; templates without a rule pass', () => {
  assert.deepEqual(missingHeaderFields({ template: 'l5-explainer' }), ['header']);
  assert.deepEqual(missingHeaderFields({ template: 'l5-explainer', header: [] }), ['header']);
  assert.equal(missingHeaderFields({ template: 'l5-explainer', header: {} }), null);
  for (const t of ['l1-landing', 'l2-solution', 'l3-index', 'l5-materials']) {
    assert.equal(REQUIRED_HEADER[t], undefined);
    assert.equal(missingHeaderFields({ template: t }), null, t);
  }
});

test('RH-03 the refusal names the field and the way out, and echoes no header content', () => {
  const r = requiredHeaderRefusal(content({ title: 'TITKOS-SZOVEG' }), 'jogi', 'hu');
  assert.ok(r !== null);
  assert.match(r, /header\.backdrop/);
  assert.match(r, /közzétehető/);
  assert.doesNotMatch(r, /TITKOS-SZOVEG/);
  assert.equal(requiredHeaderRefusal(content({ title: 'a', backdrop: 'circuit' }), 'jogi', 'hu'), null);
});

test('RH-04 both publish paths refuse a l4-content draft without backdrop; nothing is written', async () => {
  for (const ut of ['publish', 'publish+show'] as const) {
    const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-rh-'));
    const store = createFileStore(gyoker);
    try {
      const d = content({ title: 'Jogi', lede: 'x' });
      await store.commit(
        [
          { op: 'put', path: draftKulcs('jogi', 'hu'), bytes: bajt(`${JSON.stringify(d, null, 2)}\n`) },
          ...(ut === 'publish+show'
            ? [{ op: 'put' as const, path: 'pages/jogi.hu.json', bytes: bajt(`${JSON.stringify({ ...content({ title: 'Jogi', backdrop: 'circuit' }), publishAt: null }, null, 2)}\n`) }]
            : []),
        ],
        { message: 'seed' },
      );
      const before = await store.read('pages/jogi.hu.json');
      const r = ut === 'publish' ? await kozzetetelIrasok(store, 'jogi', ['hu']) : await kozzetetelElesitesIrasok(store, 'jogi');
      assert.equal(r.ok, false, `${ut}: ${JSON.stringify(r)}`);
      assert.match(JSON.stringify(r), /header\.backdrop/);
      assert.deepEqual(await store.read('pages/jogi.hu.json'), before, `${ut}: the published document is unchanged`);
    } finally {
      rmSync(gyoker, { recursive: true, force: true });
    }
  }
});
