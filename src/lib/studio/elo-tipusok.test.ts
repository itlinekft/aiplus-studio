import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { allowFor } from '../blocks/templates.ts';
import { ELO_KULCS, ELO_MONDAT, eloBlokkTipusok, eloTipusHiba } from './elo-tipusok.ts';
import { draftKulcs, kozzetetelIrasok } from './lap-mentes.ts';

// SELFTEST — `design-to-site` 4.1 (D5): a draft with a tenant block type the live layout lacks is not published.

const doc = (...tipusok: string[]): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: [...allowFor('l2-solution')],
  seo: { title: 'Próba lap', description: 'd' } as unknown as PageDocument['seo'],
  blocks: tipusok.map((type, i) => ({ id: `b${i}`, type, props: type === 'solution-faq' ? { items: [{ q: 'K?', a: 'V.', key: 'k' }] } : {} })),
});
const bajt = (s: string) => new TextEncoder().encode(s);

function tar() {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-elo-'));
  return { store: createFileStore(gyoker), takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

test('EL-01 no design install pending (no file): nothing is checked', async () => {
  const { store, takarit } = tar();
  try {
    assert.equal(await eloBlokkTipusok(store), null);
    assert.equal(eloTipusHiba(doc('solution-faq', 'tenant-arlista'), null, 'x', 'hu'), null);
  } finally {
    takarit();
  }
});

test('EL-02 a tenant type the live layout lacks is refused with the fixed sentence; a declared one and core types pass', async () => {
  const { store, takarit } = tar();
  try {
    // The record was written before v0.14: its list value spells `berlo-galeria`, read as `tenant-galeria`.
    await store.commit([{ op: 'put', path: ELO_KULCS, bytes: bajt('{"schema":1,"blokkTipusok":["berlo-galeria"]}\n') }], { message: 'elo' });
    const elo = await eloBlokkTipusok(store);
    assert.deepEqual([...elo!], ['tenant-galeria']);
    assert.equal(eloTipusHiba(doc('solution-faq', 'tenant-arlista'), elo, 'arak', 'hu'), ELO_MONDAT);
    assert.match(eloTipusHiba(doc('solution-faq', 'tenant-arlista'), elo, 'arak', 'hu', 'en') ?? '', /^This page uses the new design/);
    assert.equal(eloTipusHiba(doc('solution-faq', 'tenant-galeria'), elo, 'galeria', 'hu'), null);
    assert.equal(eloTipusHiba(doc('solution-faq'), elo, 'x', 'hu'), null);
  } finally {
    takarit();
  }
});

test('EL-03 an unreadable file fails closed: only core types pass', async () => {
  const { store, takarit } = tar();
  try {
    await store.commit([{ op: 'put', path: ELO_KULCS, bytes: bajt('nem json') }], { message: 'elo' });
    const elo = await eloBlokkTipusok(store);
    assert.equal(elo!.size, 0);
    assert.equal(eloTipusHiba(doc('tenant-galeria'), elo, 'x', 'hu'), ELO_MONDAT);
    assert.equal(eloTipusHiba(doc('solution-faq'), elo, 'x', 'hu'), null);
  } finally {
    takarit();
  }
});

test('EL-04 with the guard file present, a core-only draft still publishes', async () => {
  const { store, takarit } = tar();
  try {
    await store.commit(
      [
        { op: 'put', path: ELO_KULCS, bytes: bajt('{"schema":1,"blokkTipusok":[]}\n') },
        { op: 'put', path: draftKulcs('megoldasok/proba', 'hu'), bytes: bajt(`${JSON.stringify(doc('solution-faq'), null, 2)}\n`) },
      ],
      { message: 'seed' },
    );
    // `live-block-types` D3: a page with core types only never asks the live build
    const neverAsked = { memo: new Map(), fetchImpl: (async () => assert.fail('the live build was asked')) as unknown as typeof fetch };
    const r = await kozzetetelIrasok(store, 'megoldasok/proba', ['hu'], [], undefined, neverAsked);
    assert.equal(r.ok, true);
  } finally {
    takarit();
  }
});
