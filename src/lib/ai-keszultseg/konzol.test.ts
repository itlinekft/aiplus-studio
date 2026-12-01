import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AI_ELLENORZES_KODOK, kereshetosegOlvas } from './kodok.ts';
import { KERET_MS, MAX_KOR_MS, konzolKereshetoseg, kereshetosegErtek, ujAllapot } from './konzol.ts';
import { aiKeszultseg, type AiBemenet, type AiEredmeny } from './pontozas.ts';

// SELFTEST — `kereshetoseg-uzem` D3/D4: the closed code list and the Studio-side cache of the console's score.
// Pure: no tenant content is read, so it holds in every tenant tree.

const URES: AiBemenet = {
  nyelvek: ['hu'],
  lapok: [],
  tagsag: [],
  nemIndexelt: [],
  kodMeta: [],
  menu: [],
  cikkek: [],
  szervezet: {},
  robots: { rules: [] },
  llmsBevezeto: null,
} as unknown as AiBemenet;

const csendben = async <T>(f: () => Promise<T>): Promise<T> => {
  const [i, w] = [console.info, console.warn];
  console.info = () => {};
  console.warn = () => {};
  try {
    return await f();
  } finally {
    console.info = i;
    console.warn = w;
  }
};

const eredmeny = (score: number, bukott: string[]): AiEredmeny => ({
  score,
  findings: [],
  checks: AI_ELLENORZES_KODOK.map((code) => ({ code, label: code, weight: 1, applicable: code !== 'jsonld-cikk', passed: !bukott.includes(code), miert: '', mert: {} })),
});

test('KU-10 the scorer runs exactly the checks the closed list names, in its order', () => {
  assert.deepEqual(
    aiKeszultseg(URES).checks.map((c) => c.code),
    [...AI_ELLENORZES_KODOK],
  );
});

test('KU-11 the wire value: score, time, the applicable failed codes only; nothing else', () => {
  const e = eredmeny(82, ['jsonld-sameas', 'seo-meta', 'jsonld-cikk']);
  const v = kereshetosegErtek(e, new Date('2026-11-06T10:00:00.000Z'));
  assert.deepEqual(v, { pont: 82, merve: '2026-11-06T10:00:00.000Z', hibas: ['seo-meta', 'jsonld-sameas'] });
  assert.deepEqual(kereshetosegOlvas(v), v);
});

test('KU-12 the reader is closed: an unknown code, an extra key, a bad score or a repeat gives null', () => {
  const jo = { pont: 82, merve: '2026-11-06T10:00:00.000Z', hibas: ['seo-meta'] };
  assert.deepEqual(kereshetosegOlvas(jo), jo);
  assert.deepEqual(kereshetosegOlvas({ nincs: 'szamol' }), { nincs: 'szamol' });
  assert.deepEqual(kereshetosegOlvas({ nincs: 'hiba' }), { nincs: 'hiba' });
  for (const rossz of [
    { ...jo, hibas: ['uj-ellenorzes'] },
    { ...jo, hibas: ['seo-meta', 'seo-meta'] },
    { ...jo, lelet: 'A kezdőlap címe hiányzik' },
    { ...jo, pont: 101 },
    { ...jo, pont: 82.5 },
    { ...jo, merve: 'tegnap' },
    { nincs: 'valami' },
    { nincs: 'szamol', pont: 1 },
    null,
    [],
    'x',
  ]) {
    assert.equal(kereshetosegOlvas(rossz), null, JSON.stringify(rossz));
  }
});

test('KU-13 an unchanged head within 15 minutes reuses the score: one computation for many queries', async () => {
  const a = ujAllapot();
  let most = 1_000_000;
  let hivas = 0;
  const f = { fej: async () => 'oid-1', szamol: async () => (hivas++, eredmeny(91, ['jsonld-sameas'])), most: () => most };
  const [x, y] = await csendben(() => Promise.all([konzolKereshetoseg(f, a), konzolKereshetoseg(f, a)]));
  assert.equal(hivas, 1, 'concurrent queries share one computation');
  assert.deepEqual(x.kereshetoseg, y.kereshetoseg);
  most += MAX_KOR_MS - 1;
  await csendben(() => konzolKereshetoseg(f, a));
  assert.equal(hivas, 1);
  most += 2;
  await csendben(() => konzolKereshetoseg(f, a));
  assert.equal(hivas, 2, 'older than 15 minutes: computed again');
  await csendben(() => konzolKereshetoseg({ ...f, fej: async () => 'oid-2' }, a));
  assert.equal(hivas, 3, 'a new head: computed again');
});

test('KU-14 a slow computation answers "szamol" within the budget, then the next query has the score', async () => {
  const a = ujAllapot();
  let enged!: () => void;
  const kapu = new Promise<void>((r) => (enged = r));
  const f = { fej: async () => 'oid-1', szamol: async () => (await kapu, eredmeny(70, ['robots'])), keretMs: 5 };
  const elso = await csendben(() => konzolKereshetoseg(f, a));
  assert.deepEqual(elso.kereshetoseg, { nincs: 'szamol' });
  assert.ok(elso.folytat, 'the running computation is handed to after()');
  enged();
  await csendben(() => elso.folytat!);
  const masodik = await csendben(() => konzolKereshetoseg(f, a));
  assert.equal((masodik.kereshetoseg as { pont: number }).pont, 70);
  assert.equal(masodik.folytat, null);
});

test('KU-15 after a publish, a slow new computation answers the previous score with its own time', async () => {
  const a = ujAllapot();
  await csendben(() => konzolKereshetoseg({ fej: async () => 'oid-1', szamol: async () => eredmeny(60, []) }, a));
  const lassu = { fej: async () => 'oid-2', szamol: () => new Promise<AiEredmeny>(() => {}), keretMs: 5 };
  const r = await csendben(() => konzolKereshetoseg(lassu, a));
  assert.equal((r.kereshetoseg as { pont: number }).pont, 60);
});

test('KU-16 a failing computation or head answers "hiba" and never throws', async () => {
  const a = ujAllapot();
  const hibas = await csendben(() => konzolKereshetoseg({ fej: async () => 'oid-1', szamol: async () => Promise.reject(new TypeError('x')) }, a));
  assert.deepEqual(hibas.kereshetoseg, { nincs: 'hiba' });
  const fej = await csendben(() => konzolKereshetoseg({ fej: async () => Promise.reject(new Error('GitHub')), szamol: async () => eredmeny(1, []) }, a));
  assert.deepEqual(fej.kereshetoseg, { nincs: 'hiba' });
  assert.ok(KERET_MS <= 1500, 'the budget leaves the console room inside its 4-second timeout');
});
