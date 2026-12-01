import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

import { createMemoryAuditBackend } from './audit/index.ts';
import { AuditWriteError, type AuditBackend, type AuditEntry } from './audit/entry.ts';
import { iro, olvaso, STUDIO_TOOLS, type ToolLeirat } from './tool-katalogus.ts';
import { irE, naploAction, NAPLO_PREFIX, toolFutas } from './tool-naplo.ts';
import type { Subject } from './types.ts';

// SELFTEST — `studio-mcp-surface` 2.2, 2.4, 3.7.
//
// A tárgy: hogy az „ír-e" kérdésre a KATALÓGUS feleljen, és ne egy külön lista. A
// legfontosabb állítás nem az, hogy az olvasó tool nem naplóz — hanem hogy az ISMERETLEN
// név DOB. Egy „nem tudom ⇒ olvasó" alapértelmezés pontosan azt a néma, naplózatlan
// futást adná, ami miatt a katalógus egyáltalán létezik.

const ALANY: Subject = {
  origin: 'machine',
  editor: {
    id: 'ember-1',
    kind: 'human',
    email: 'a@pelda.hu',
    displayName: 'Próba Szerkesztő',
    role: 'admin',
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  },
};

// ⚠ SAJÁT katalógus, hogy a teszt ne a mai STUDIO_TOOLS tartalmától függjön: ma egyetlen
// olvasó sor van benne, és egy író toollal szemben állítani semmit nem tudnánk.
const probaSor = (name: string, annotations: ReturnType<typeof olvaso>): ToolLeirat => ({
  name,
  readOnly: annotations.readOnlyHint,
  summary: { hu: 'ö', en: 's' },
  leiras: { visszaad: 'v', mikor: 'm', nemTud: 'n', utana: 'u' },
  description: 'v\n\nm\n\nn\n\nu',
  atfedes: [],
  annotations,
});

const PROBA: readonly ToolLeirat[] = [
  probaSor('proba_olvas', olvaso()),
  probaSor('proba_ir', iro({ destructive: true })),
];

// ── az osztályozás ──────────────────────────────────────────────────────────

test('az olvasó tool NEM ír, az író IGEN — és mindkettő a katalógusból', () => {
  assert.equal(irE('proba_olvas', PROBA), false);
  assert.equal(irE('proba_ir', PROBA), true);
});

test('⚠⚠ az ISMERETLEN tool-név DOB — nem minősül olvasónak', () => {
  assert.throws(() => irE('nincs_ilyen', PROBA), /is not in the tool catalogue/);
});

test('⚠ ÜRES katalóguson MINDEN név dob — a néma zöld itt sem elfogadható', () => {
  assert.throws(() => irE('proba_olvas', []), /is not in the tool catalogue/);
});

test('a MAI katalógus minden sora osztályozható', () => {
  assert.ok(STUDIO_TOOLS.length > 0, 'üres katalóguson ez semmit nem bizonyítana');
  for (const t of STUDIO_TOOLS) assert.equal(irE(t.name), !t.readOnly);
});

test('a napló-action a tool nevét a prefix mögé teszi', () => {
  assert.equal(naploAction('proba_ir'), `${NAPLO_PREFIX}proba_ir`);
  // ⚠ Nem ütközhet a Studio-felület pontos action-jeivel (`page.write`, `editor.invite`).
  assert.ok(!naploAction('proba_ir').includes('.'));
});

// ── a futtatás ──────────────────────────────────────────────────────────────

test('2.4 — az OLVASÓ tool hívása NEM ír naplósort', async () => {
  const backend = createMemoryAuditBackend();
  const r = await toolFutas('proba_olvas', ALANY, { resource: 'pages/a' }, { backend }, async () => 'ok', PROBA);
  assert.equal(r, 'ok');
  assert.deepEqual(await backend.list(), []);
});

test('az ÍRÓ tool hívása naplósort ír — művelettel, erőforrással, megbízóval', async () => {
  const backend = createMemoryAuditBackend();
  const r = await toolFutas('proba_ir', ALANY, { resource: 'pages/a' }, { backend }, async () => 'ok', PROBA);
  assert.equal(r, 'ok');

  const sorok = await backend.list();
  assert.deepEqual(
    sorok.map((s) => s.outcome),
    ['pending', 'ok'],
    'a pending bejegyzés ELŐBB megy ki — l. audit/entry.ts',
  );
  assert.equal(sorok[0]!.action, `${NAPLO_PREFIX}proba_ir`);
  assert.equal(sorok[0]!.resource, 'pages/a');
  assert.equal(sorok[0]!.subjectId, 'ember-1');
  assert.equal(sorok[0]!.origin, 'machine');
});

test('⚠ a bukott ÍRÓ hívás `failed` sort hagy, és az EREDETI hiba száll fel', async () => {
  const backend = createMemoryAuditBackend();
  await assert.rejects(
    () =>
      toolFutas('proba_ir', ALANY, { resource: 'pages/a' }, { backend }, async () => {
        throw new Error('a tár elromlott');
      }, PROBA),
    /a tár elromlott/,
  );
  assert.deepEqual((await backend.list()).map((s) => s.outcome), ['pending', 'failed']);
});

test('⚠⚠ ha a NAPLÓZÁS bukik, az ÍRÓ tool MEG SEM INDUL', async () => {
  const rossz: AuditBackend = {
    async append() {
      throw new Error('a napló nem írható');
    },
    async list(): Promise<readonly AuditEntry[]> {
      return [];
    },
  };
  let futott = false;
  await assert.rejects(
    () =>
      toolFutas('proba_ir', ALANY, { resource: 'pages/a' }, { backend: rossz }, async () => {
        futott = true;
        return null;
      }, PROBA),
    (e: unknown) => e instanceof AuditWriteError,
  );
  assert.equal(futott, false, 'naplózatlan írás futott le');
});

test('⚠ az OLVASÓ tool akkor is lefut, ha a napló elromlott — nincs mit írnia', async () => {
  // Ez nem engedmény: egy olvasó hívás megtagadása egy naplóhiba miatt olyan szigorítás
  // volna, amit semmi nem indokol — nincs olyan írás, ami naplózatlan maradna.
  const rossz: AuditBackend = {
    async append() {
      throw new Error('a napló nem írható');
    },
    async list(): Promise<readonly AuditEntry[]> {
      return [];
    },
  };
  assert.equal(
    await toolFutas('proba_olvas', ALANY, { resource: 'x' }, { backend: rossz }, async () => 'ok', PROBA),
    'ok',
  );
});

test('az ISMERETLEN név a FUTTATÁSNÁL is dob, és a művelet nem fut le', async () => {
  const backend = createMemoryAuditBackend();
  let futott = false;
  await assert.rejects(
    () =>
      toolFutas('nincs_ilyen', ALANY, { resource: 'x' }, { backend }, async () => {
        futott = true;
        return null;
      }, PROBA),
    /is not in the tool catalogue/,
  );
  assert.equal(futott, false);
  assert.deepEqual(await backend.list(), []);
});

// ── a szerkezet ─────────────────────────────────────────────────────────────

test('⚠⚠ az osztályozás a KATALÓGUSBÓL jön — a forrásban nincs külön névlista', () => {
  // Ha valaki ide egy saját `const IROK = [...]`-t vesz fel, a 3.7 lényege veszett el:
  // a sodródás pontosan onnan jött a referencián, hogy a besorolás több helyen állt.
  const forras = readFileSync(new URL('./tool-naplo.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  assert.ok(forras.includes('readOnlyNames'), 'nem a katalógus readOnlyNames-éből dönt');
  assert.ok(
    !/\b(const|let)\s+[A-Z_]*(IRO|IROK|WRITE|WRITERS|READ_ONLY)[A-Z_]*\s*(:|=)/.test(forras),
    'saját név-lista került a modulba — a katalógus már nem az egyetlen forrás',
  );
});

test('⚠ az `audit/` réteg NEM importálja a tool-katalógust — a híd egyirányú', () => {
  // A `withAudit`-ot a szerkesztő-műveletek is hívják; ha az általános naplózó függene a
  // Studio MCP tool-listájától, a függés rossz irányba mutatna.
  for (const f of ['./audit/index.ts', './audit/entry.ts', './audit/resolve.ts']) {
    const forras = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.ok(!forras.includes('tool-katalogus'), `${f} importálja a tool-katalógust`);
  }
});
