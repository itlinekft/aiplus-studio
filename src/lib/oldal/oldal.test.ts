import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { ContentStore } from '../content-store/contract.ts';
import { createFileStore } from '../content-store/store-file.ts';

import { OLDAL_KULCS, UJ_OLDAL, oldalHibai, oldalJson, validateOldal } from './allapot.ts';
import { readOldal } from './read.ts';

// SELFTEST — `first-run-in-desktop` 1.1: the closed validator, and the fail-closed reader.

const tar = (tartalom?: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'oldal-'));
  if (tartalom !== undefined) writeFileSync(join(dir, OLDAL_KULCS), tartalom);
  return { store: createFileStore(dir), done: () => rmSync(dir, { recursive: true, force: true }) };
};

const csendben = async <T>(f: () => Promise<T>): Promise<{ ertek: T; figyelmeztetes: string[] }> => {
  const figyelmeztetes: string[] = [];
  const eredeti = console.warn;
  console.warn = (...a: unknown[]) => void figyelmeztetes.push(a.join(' '));
  try {
    return { ertek: await f(), figyelmeztetes };
  } finally {
    console.warn = eredeti;
  }
};

test('a valid document passes, with or without the two times', () => {
  assert.deepEqual(oldalHibai({ v: 1, allapot: 'epul' }), []);
  assert.deepEqual(oldalHibai({ v: 1, allapot: 'elo', elesitve: '2026-10-27T22:00:00.000Z', elsoKapcsolat: '2026-10-27T21:00:00+01:00' }), []);
});

test('the fields are closed, and a fault names the field, never the value', () => {
  const hibak = oldalHibai({ v: 1, allapot: 'kesz', titok: 'MINTA: 06 1 234 5678', elesitve: 'tegnap' });
  assert.equal(hibak.length, 3);
  assert.ok(hibak.some((h) => h.includes('"titok"')));
  assert.ok(hibak.some((h) => h.includes('"allapot"')));
  assert.ok(hibak.some((h) => h.includes('"elesitve"')));
  assert.ok(!hibak.join(' ').includes('MINTA'), 'a value is never echoed');
  assert.ok(!hibak.join(' ').includes('tegnap'));
  assert.deepEqual(oldalHibai({ v: 2, allapot: 'elo' }), ['a "v" 1 kell legyen']);
  assert.deepEqual(oldalHibai(['elo']), ['a dokumentum nem objektum']);
  assert.throws(() => validateOldal({ allapot: 'elo' }, 'x'), /\[oldal\] érvénytelen oldal\.json — x:/);
});

test('the written bytes are stable and refuse an invalid state', () => {
  assert.equal(oldalJson(UJ_OLDAL), '{"v":1,"allapot":"epul"}\n');
  assert.equal(oldalJson({ v: 1, allapot: 'elo', elesitve: '2026-10-27T22:00:00.000Z' }), '{"v":1,"allapot":"elo","elesitve":"2026-10-27T22:00:00.000Z"}\n');
  assert.throws(() => oldalJson({ v: 1, allapot: 'nyitva' as 'elo' }));
});

test('a valid file is read as it is', async () => {
  const t = tar('{"v":1,"allapot":"elo"}\n');
  try {
    const { ertek, figyelmeztetes } = await csendben(() => readOldal(t.store));
    assert.deepEqual(ertek, { v: 1, allapot: 'elo', hiba: null });
    assert.deepEqual(figyelmeztetes, []);
  } finally {
    t.done();
  }
});

for (const [nev, tartalom, hiba] of [
  ['missing', undefined, 'hianyzik'],
  ['not JSON', '{"v":1,', 'olvashatatlan'],
  ['invalid', '{"v":1,"allapot":"elo","extra":true}', 'ervenytelen'],
] as const) {
  test(`a ${nev} file reads as epul, with a warning that names the fix`, async () => {
    const t = tar(tartalom);
    try {
      const { ertek, figyelmeztetes } = await csendben(() => readOldal(t.store));
      assert.equal(ertek.allapot, 'epul');
      assert.equal(ertek.hiba, hiba);
      assert.equal(figyelmeztetes.length, 1);
      assert.match(figyelmeztetes[0]!, /Élesítem az oldalt/);
      assert.match(figyelmeztetes[0]!, /oldal-allapot <id> elo/);
    } finally {
      t.done();
    }
  });
}

test('a store that throws reads as epul too', async () => {
  const hibas = { read: async () => { throw new Error('network'); } } as unknown as ContentStore;
  const { ertek } = await csendben(() => readOldal(hibas));
  assert.deepEqual(ertek, { v: 1, allapot: 'epul', hiba: 'olvashatatlan' });
});

// ── 2.1: the gate's decision ─────────────────────────────────────────────────

test('the gate stands only on the public host, and only while the site is not elo', async () => {
  const { kapuAktiv, nyilvanosHoszt } = await import('./kapu.ts');
  assert.equal(nyilvanosHoszt({}), true, 'Production has no STUDIO_ENABLED');
  assert.equal(nyilvanosHoszt({ STUDIO_ENABLED: '' }), true);
  assert.equal(nyilvanosHoszt({ STUDIO_ENABLED: 'false' }), true);
  assert.equal(nyilvanosHoszt({ STUDIO_ENABLED: ' true ' }), false, 'the Studio branch');
  assert.equal(kapuAktiv('epul', {}), true);
  assert.equal(kapuAktiv('elo', {}), false);
  assert.equal(kapuAktiv('epul', { STUDIO_ENABLED: 'true' }), false, 'the Studio host shows the real pages');
});

// ── 5.2: the first connection, written once ─────────────────────────────────

test('the first connection is stamped once; missing or invalid files are left alone', async () => {
  const { elsoKapcsolatRogzit } = await import('./elso-kapcsolat.ts');
  const t = tar('{"v":1,"allapot":"epul"}\n');
  try {
    const { ertek: e1 } = await csendben(() => elsoKapcsolatRogzit(t.store, new Date('2026-10-28T08:00:00.000Z')));
    const { ertek: e2 } = await csendben(() => elsoKapcsolatRogzit(t.store, new Date('2026-10-29T08:00:00.000Z')));
    assert.deepEqual([e1, e2], ['irva', 'megvan']);
    const { ertek: most } = await csendben(() => readOldal(t.store));
    assert.equal(most.elsoKapcsolat, '2026-10-28T08:00:00.000Z', 'the second call did not move the time');
    assert.equal(most.allapot, 'epul');
  } finally {
    t.done();
  }
  for (const tartalom of [undefined, '{"v":1,"allapot":"nyitva"}']) {
    const u = tar(tartalom);
    try {
      const { ertek } = await csendben(() => elsoKapcsolatRogzit(u.store));
      assert.equal(ertek, 'kihagyva');
      assert.equal((await u.store.read(OLDAL_KULCS))?.bytes ? 'van' : 'nincs', tartalom === undefined ? 'nincs' : 'van');
    } finally {
      u.done();
    }
  }
});
