import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { irSarokkartyat, kartyaLista, sarokkartyaBeallit } from './sarokkartya-beallitas.ts';
import { resolveCopy } from '../copy-resolver.ts';
import type { Subject } from './types.ts';
import type { Locale } from '../../i18n/routing.ts';
import { locales } from '../../tenant/nyelvek.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// ── Nyelv-követő állítások (hosted-tenants 1.6a) ────────────────────────────────────────
// A fixtúra a bérlő `locales`-én épül, a lista-állítás MINDEN bérlő-nyelven fut, az elvárt
// felirat a kártya ugyanazon nyelvű fixtúrájából — csak-magyar bérlőn (D12) is, kihagyás nélkül.
const NYELVEK = [...locales].sort() as Locale[];

// SELFTEST — `sarokkartya` 4.1. A valódi tükör lapjai és kártyái egy eldobható tárban.

const ember: Subject = {
  origin: 'human',
  editor: { id: 'ember-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};

const LAPOK = ['termekek__erp', 'excel-helyett'];

function kornyezet() {
  const gyoker = mkdtempSync(join(tmpdir(), 'sk-beallit-'));
  mkdirSync(join(gyoker, 'pages'));
  mkdirSync(join(gyoker, 'sarokkartyak'));
  for (const lap of LAPOK) for (const l of NYELVEK) {
    // publikáltként: a teszt a választást méri, nem a valódi lapok láthatóságát
    const { publishAt: _p, ...doc } = JSON.parse(readFileSync(`tests/fixtures/tar/pages/${lap}.${l}.json`, 'utf8'));
    writeFileSync(join(gyoker, 'pages', `${lap}.${l}.json`), JSON.stringify(doc));
  }
  for (const l of NYELVEK) writeFileSync(join(gyoker, 'sarokkartyak', `excel.${l}.json`), readFileSync(`tests/fixtures/tar/sarokkartyak/excel.${l}.json`));
  writeFileSync(join(gyoker, 'sarokkartya.json'), JSON.stringify({ alap: 'excel' }));
  const store = createFileStore(gyoker);
  const f = { store, subject: ember, audit: { backend: createMemoryAuditBackend() } };
  const draft = (lap: string, l = 'hu') => {
    const p = join(gyoker, 'pages-draft', `${lap}.${l}.json`);
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
  };
  const publikalt = (lap: string, l = 'hu') => JSON.parse(readFileSync(join(gyoker, 'pages', `${lap}.${l}.json`), 'utf8'));
  return { f, draft, publikalt, gyoker, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

test('SK-4.1 kulcs → a DRAFTBA kerül, a publikált lap változatlan', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const v = await sarokkartyaBeallit(k.f, { path: 'termekek/erp', kartya: 'excel' });
    assert.equal(v.ok, true, JSON.stringify(v));
    assert.equal(k.draft('termekek__erp').sarokkartya, 'excel');
    assert.equal('sarokkartya' in k.publikalt('termekek__erp'), false);
    assert.equal(v.ok && v.megjelenik, 'excel');
  } finally {
    k.takarit();
  }
});

test('SK-4.1 none → null a draftban', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const v = await sarokkartyaBeallit(k.f, { path: 'termekek/erp', kartya: 'none' });
    assert.equal(v.ok, true);
    assert.equal(k.draft('termekek__erp').sarokkartya, null);
    assert.equal(v.ok && v.megjelenik, null);
  } finally {
    k.takarit();
  }
});

test('SK-4.1 default → a mező HIÁNYZIK a draftból', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    await sarokkartyaBeallit(k.f, { path: 'termekek/erp', kartya: 'none' });
    const v = await sarokkartyaBeallit(k.f, { path: 'termekek/erp', kartya: 'default' });
    assert.equal(v.ok, true);
    assert.equal('sarokkartya' in k.draft('termekek__erp'), false);
    assert.equal(v.ok && v.megjelenik, 'excel');
  } finally {
    k.takarit();
  }
});

test('SK-4.1 ismeretlen kulcs → ismeretlen_kartya, és NINCS írás', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const v = await sarokkartyaBeallit(k.f, { path: 'termekek/erp', kartya: 'nincs-ilyen' });
    assert.equal(v.ok, false);
    assert.equal(!v.ok && v.error, 'ismeretlen_kartya');
    assert.deepEqual(!v.ok && v.kartyak, ['excel', 'none', 'default']);
    assert.equal(k.draft('termekek__erp'), null, 'írt a tárba');
  } finally {
    k.takarit();
  }
});

test('SK-4.1 a saját cél-lapon: ír, de kimondja, hogy nem jelenik meg', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const v = await sarokkartyaBeallit(k.f, { path: 'excel-helyett', kartya: 'excel' });
    assert.equal(v.ok, true);
    assert.equal(v.ok && v.megjelenik, null);
    assert.match(v.ok ? v.figyelmeztetes ?? '' : '', /saját cél-lapja/);
  } finally {
    k.takarit();
  }
});

test('SK-4.1 nem létező lap → no_such_page', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const v = await sarokkartyaBeallit(k.f, { path: 'nincs/ilyen', kartya: 'excel' });
    assert.equal(!v.ok && v.error, 'no_such_page');
  } finally {
    k.takarit();
  }
});

test('SK-4.1 lista: kulcs, felirat, cél, jel, alapértelmezett', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    for (const ny of NYELVEK) {
      const elvart = JSON.parse(readFileSync(`tests/fixtures/tar/sarokkartyak/excel.${ny}.json`, 'utf8')).felirat as string;
      const l = await kartyaLista(k.f, ny);
      assert.equal(l.alap, 'excel');
      assert.deepEqual(l.kartyak.map((x) => [x.kulcs, x.felirat, x.cel, x.jel, x.alapertelmezett, x.celPublikalt]), [
        ['excel', elvart, '/excel-helyett', 'tablazat-rendszer', true, true],
      ], `${ny}: a lista nem a kártya saját nyelvű feliratát adja`);
    }
  } finally {
    k.takarit();
  }
});

test('SK-4.1 irSarokkartyat: tiszta — a bemenetet nem módosítja', () => {
  const lap = { path: 'x', template: 'l2-solution', allow: [], blocks: [], sarokkartya: 'excel' } as never;
  const uj = irSarokkartyat(lap, 'default');
  assert.equal('sarokkartya' in uj, false);
  assert.equal((lap as { sarokkartya: string }).sarokkartya, 'excel');
});

test('CORNER-CARD-EN: the refusal and warning sentences are English, and the Hungarian is pinned byte for byte', () => {
  const k = (key: string, lang: 'hu' | 'en', v: Record<string, string> = {}) => resolveCopy(`mcp.cornerCard.${key}`, v, lang);
  assert.equal(k('unknownLocale', 'hu', { locale: 'xx', known: 'hu, en' }), 'Ismeretlen nyelv: xx. Ismert: hu, en.');
  assert.equal(k('unknownCard', 'hu', { kartya: 'a', locale: 'hu', choices: 'b, c' }), 'Nincs "a" sarokkártya ezen a nyelven (hu). Választható: b, c.');
  assert.equal(k('noSuchPage', 'hu', { path: 'p', locale: 'hu' }), 'Nincs "p" lap (hu).');
  assert.equal(k('noDefault', 'hu'), 'Nincs oldal-alapértelmezés: ezen a lapon nem jelenik meg kártya.');
  assert.equal(k('ownTarget', 'hu'), 'Ez a lap a kártya saját cél-lapja: itt a kártya nem jelenik meg.');
  assert.equal(k('targetUnpublished', 'hu', { cel: '/x' }), 'A kártya célja (/x) nincs publikálva: a kártya addig egyetlen lapon sem jelenik meg.');
  for (const key of ['unknownLocale', 'unknownCard', 'noSuchPage', 'noDefault', 'ownTarget', 'targetUnpublished']) {
    const en = k(key, 'en', { locale: 'xx', known: 'hu', kartya: 'a', choices: 'b', path: 'p', cel: '/x' });
    assert.ok(en.length > 0 && !/[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/.test(en), `en: ${key}: ${en}`);
  }
});

test('CORNER-CARD-EN a refusal through the function speaks the deps language', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sarok-en-'));
  try {
    const store = createFileStore(dir);
    const f = { store, subject: ember, audit: createMemoryAuditBackend(), lang: 'en' as const } as never;
    const r = await sarokkartyaBeallit(f, { path: 'x', kartya: 'default', locale: 'xx' });
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.message, /^Unknown locale: xx\. Known: /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
