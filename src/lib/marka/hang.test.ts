import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ContentStore } from '../content-store/contract.ts';
import { hangBemenet, hangOsszefuz, iranyOlvas, szabalyokValasz } from '../studio/szabalyok-mcp.ts';
import { keszletJson, type MarkaKeszlet } from './keszlet.ts';

// SELFTEST — `marka-keszlet` D9: one voice source. Neutral data only: no tenant file is read (the core tests also run
// in tenant trees).

const KIT: MarkaKeszlet = {
  v: 1,
  logo: null,
  szinek: { accent: '#1f5fbf', accentOnDark: '#79b8ff', hatter: '#ffffff', tinta: '#1a1a1a' },
  betuk: { cim: 'Fraunces', torzs: 'Inter', mono: null },
  hang: { leiras: 'Közvetlen.', szabalyok: ['Tegezünk.'], tilos: ['forradalmi'], mintak: [] },
  kepStilus: 'Természetes fény, valódi műhely.',
};
const IRANY = { schema: 1, megszolitas: 'te', hangnem: ['barátságos'], kepStilus: 'Világos, tiszta fotók, emberekkel.', forras: { keszlet: 'alap', verzio: 1 } };

function tar(fajlok: Record<string, string>): ContentStore {
  return {
    async read(p) {
      return p in fajlok ? { bytes: new TextEncoder().encode(fajlok[p]!), version: { oid: '1' } } : null;
    },
    async list() {
      return [];
    },
    async head() {
      return { oid: '1' };
    },
    async commit() {
      throw new Error('read-only');
    },
  };
}

test('irany: the closed shape, and a bad document is null', () => {
  assert.deepEqual(iranyOlvas(IRANY), { megszolitas: 'te', hangnem: ['barátságos'], kepStilus: IRANY.kepStilus });
  assert.equal(iranyOlvas({ ...IRANY, extra: 1 }), null);
  assert.equal(iranyOlvas({ ...IRANY, megszolitas: 'maga' }), null);
});

test('hang: the kit first, the direction beside it, the image style kit → direction → rules', async () => {
  const be = await hangBemenet(tar({ 'szabalyok/irany.json': JSON.stringify(IRANY), 'marka/marka-draft.json': keszletJson(KIT) }));
  const h = hangOsszefuz(undefined, be) as { marka: { leiras: string; forras: string }; irany: { megszolitas: string }; kepStilus: string; sorrend: string };
  assert.equal(h.marka.leiras, 'Közvetlen.');
  assert.equal(h.marka.forras, 'piszkozat');
  assert.equal(h.irany.megszolitas, 'te');
  assert.equal(h.kepStilus, KIT.kepStilus);
  assert.match(h.sorrend, /hang\.marka.*hang\.irany/);
  const csakIrany = hangOsszefuz(undefined, await hangBemenet(tar({ 'szabalyok/irany.json': JSON.stringify(IRANY) }))) as { marka: unknown; kepStilus: string };
  assert.equal(csakIrany.marka, null);
  assert.equal(csakIrany.kepStilus, IRANY.kepStilus);
});

test('hang: a tenant with neither has marka and irany null, and the answer keeps its old fields', async () => {
  const v = szabalyokValasz(undefined, { blokkok: {} }, undefined, await hangBemenet(tar({}))) as { ok: boolean; rules: unknown; hang: { marka: unknown; irany: unknown } };
  assert.equal(v.ok, true);
  assert.equal(v.rules, null);
  assert.equal(v.hang.marka, null);
  assert.equal(v.hang.irany, null);
});
