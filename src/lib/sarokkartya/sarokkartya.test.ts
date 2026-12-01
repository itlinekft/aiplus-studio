import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';

import { JEL_NEVEK, kartyaHibai, validateBeallitas, type Sarokkartya } from './kartya.ts';
import { listKartyaKulcsok, listKartyak, readBeallitas, readKartya } from './read.ts';
import { resolveSarokkartya, tarUtNyilvanosbol, type FeloldasFuggosegek } from './resolve.ts';

// SELFTEST — `sarokkartya` 1.1–1.3. A mutációs bizonyítás a commit-üzenetben.

const EXCEL: Sarokkartya = {
  kulcs: 'excel',
  felirat: 'Szabadulnál az Exceltől?',
  alcim: 'Nézd meg, mit javaslunk',
  cel: '/excel-helyett',
  jel: 'tablazat-rendszer',
  bezar: 'Elrejtés',
};

// ── 1.1 validálás ────────────────────────────────────────────────────────────

test('SK-1.1 érvényes kártya: nincs hiba', () => {
  assert.deepEqual(kartyaHibai(EXCEL, 'excel'), []);
});

test('SK-1.1 ismeretlen jel → SK-JEL', () => {
  const h = kartyaHibai({ ...EXCEL, jel: 'excel-logo' }, 'excel');
  assert.deepEqual(h.map((x) => x.kod), ['SK-JEL']);
});

test('SK-1.1 üres felirat, hiányzó alcím → SK-MEZO mindkettőre', () => {
  const { alcim: _a, ...nincsAlcim } = EXCEL;
  const h = kartyaHibai({ ...nincsAlcim, felirat: '  ' }, 'excel');
  assert.equal(h.filter((x) => x.kod === 'SK-MEZO').length, 2);
});

test('SK-1.1 a cél vezető / nélkül → SK-MEZO', () => {
  assert.deepEqual(kartyaHibai({ ...EXCEL, cel: 'excel-helyett' }, 'excel').map((x) => x.kod), ['SK-MEZO']);
});

test('SK-1.1 a kulcs eltér a fájlnévtől → SK-KULCS', () => {
  assert.deepEqual(kartyaHibai(EXCEL, 'adps').map((x) => x.kod), ['SK-KULCS']);
});

test('SK-1.1 a jel-készlet nem üres', () => {
  assert.ok(JEL_NEVEK.length > 0);
});

test('SK-1.1 oldal-beállítás: kulcs, null — és az érvénytelen dob', () => {
  assert.deepEqual(validateBeallitas({ alap: 'excel' }, 'x'), { alap: 'excel' });
  assert.deepEqual(validateBeallitas({ alap: null }, 'x'), { alap: null });
  assert.throws(() => validateBeallitas({ alap: 'Nagy Betű' }, 'x'), /érvénytelen oldal-beállítás/);
  assert.throws(() => validateBeallitas({}, 'x'), /érvénytelen oldal-beállítás/);
});

// ── 1.2 olvasás a tár-szerződésen ────────────────────────────────────────────

function tar(fajlok: Record<string, unknown>) {
  const gyoker = mkdtempSync(join(tmpdir(), 'sarokkartya-'));
  for (const [k, v] of Object.entries(fajlok)) {
    mkdirSync(join(gyoker, k, '..'), { recursive: true });
    writeFileSync(join(gyoker, k), JSON.stringify(v));
  }
  return { store: createFileStore(gyoker), takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

test('SK-1.2 kártya olvasása, listázás, hiányzó nyelv kimarad', async () => {
  const t = tar({
    'sarokkartyak/excel.hu.json': EXCEL,
    'sarokkartyak/excel.en.json': { ...EXCEL, felirat: 'Get rid of Excel' },
    'sarokkartyak/adps.hu.json': { ...EXCEL, kulcs: 'adps', cel: '/megoldasok/adps' },
  });
  try {
    assert.equal((await readKartya(t.store, 'excel', 'en'))?.felirat, 'Get rid of Excel');
    assert.equal(await readKartya(t.store, 'nincs', 'hu'), null);
    assert.deepEqual(await listKartyaKulcsok(t.store), ['adps', 'excel']);
    assert.deepEqual((await listKartyak(t.store, 'en')).map((k) => k.kulcs), ['excel']);
  } finally {
    t.takarit();
  }
});

test('SK-1.2 érvénytelen kártya-dokumentum olvasáskor DOB', async () => {
  const t = tar({ 'sarokkartyak/excel.hu.json': { ...EXCEL, jel: 'x' } });
  try {
    await assert.rejects(readKartya(t.store, 'excel', 'hu'), /SK-JEL/);
  } finally {
    t.takarit();
  }
});

test('SK-1.2 hiányzó oldal-beállítás → alap: null (nem dob)', async () => {
  const t = tar({});
  try {
    assert.deepEqual(await readBeallitas(t.store), { alap: null });
  } finally {
    t.takarit();
  }
});

// ── 1.3 feloldás ─────────────────────────────────────────────────────────────

const ADPS: Sarokkartya = { ...EXCEL, kulcs: 'adps', cel: '/megoldasok/adps' };

function fuggosegek(opts: { alap?: string | null; publikalt?: string[] } = {}): FeloldasFuggosegek {
  const kartyak: Record<string, Sarokkartya> = { excel: EXCEL, adps: ADPS };
  const publikalt = new Set(opts.publikalt ?? ['excel-helyett', 'megoldasok/adps']);
  return {
    alap: async () => (opts.alap === undefined ? 'excel' : opts.alap),
    kartya: async (k) => kartyak[k] ?? null,
    publikalt: async (u) => publikalt.has(u),
  };
}

test('SK-1.3 hiányzó mező → az alapértelmezés', async () => {
  const r = await resolveSarokkartya(undefined, 'termekek/erp', fuggosegek());
  assert.equal(r.kartya?.kulcs, 'excel');
  assert.equal(r.forras, 'alap');
});

test('SK-1.3 null → nincs kártya, alapértelmezés mellett is', async () => {
  const r = await resolveSarokkartya(null, 'termekek/erp', fuggosegek());
  assert.equal(r.kartya, null);
  assert.equal(r.kartya === null && r.ok, 'kikapcsolva');
});

test('SK-1.3 kulcs → az a kártya, az alapértelmezés helyett', async () => {
  const r = await resolveSarokkartya('adps', 'termekek/erp', fuggosegek());
  assert.equal(r.kartya?.kulcs, 'adps');
  assert.equal(r.forras, 'lap');
});

test('SK-1.3 ismeretlen kulcs → nincs kártya, nevesített okkal', async () => {
  const r = await resolveSarokkartya('nincs', 'termekek/erp', fuggosegek());
  assert.equal(r.kartya === null && r.ok, 'ismeretlen-kulcs');
});

test('SK-1.3 nincs alapértelmezés → nincs kártya', async () => {
  const r = await resolveSarokkartya(undefined, 'termekek/erp', fuggosegek({ alap: null }));
  assert.equal(r.kartya === null && r.ok, 'nincs-alap');
});

test('SK-1.3 rejtett cél → nincs kártya', async () => {
  const r = await resolveSarokkartya(undefined, 'termekek/erp', fuggosegek({ publikalt: [] }));
  assert.equal(r.kartya === null && r.ok, 'rejtett-cel');
});

test('SK-1.3 a saját cél-lapján → nincs kártya', async () => {
  const r = await resolveSarokkartya(undefined, 'excel-helyett', fuggosegek());
  assert.equal(r.kartya === null && r.ok, 'sajat-cel');
});

test('SK-1.3 nyilvános → tár-út: route-hosztolt és záró perjel', () => {
  assert.equal(tarUtNyilvanosbol('/'), 'landing');
  assert.equal(tarUtNyilvanosbol('/mcp/'), 'mcp');
  assert.equal(tarUtNyilvanosbol('/megoldasok/adps'), 'megoldasok/adps');
});
