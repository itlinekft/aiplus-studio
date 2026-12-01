import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AuditWriteError, createMemoryAuditBackend, readAuditLog, withAudit, type AuditBackend, type AuditEntry } from './index.ts';
import { MissingCapabilityError } from '../authz.ts';
import type { Editor, EditorRole, Subject, SubjectOrigin } from '../types.ts';

// SELFTEST — `studio-editor-identity` 6.3–6.5.
//
// A tárgy: az append-only napló. A legfontosabb állítás: a SIKERTELEN NAPLÓZÁS
// MEGÁLLÍTJA A MŰVELETET — a `fn` meg sem hívódik.

const NOW = new Date('2026-09-24T12:00:00Z');

const editor = (over: Partial<Editor> = {}): Editor => ({
  id: 'e1',
  kind: 'human',
  email: 'a@b.hu',
  displayName: 'A',
  role: 'admin',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

const subject = (origin: SubjectOrigin = 'human', role: EditorRole = 'admin'): Subject => ({
  editor: editor({ role }),
  origin,
});

const ctx = (backend: AuditBackend) => ({ backend, now: () => NOW, newId: () => 'corr-1' });

test('a sikeres művelet PENDING + OK bejegyzést hagy, azonos korrelációval', async () => {
  const backend = createMemoryAuditBackend();
  const out = await withAudit(subject(), { action: 'page.write', resource: 'pages/x.hu.json' }, ctx(backend), async () => 42);
  assert.equal(out, 42);
  assert.deepEqual(backend.entries.map((e) => e.outcome), ['pending', 'ok']);
  assert.equal(new Set(backend.entries.map((e) => e.correlationId)).size, 1);
});

test('⚠⚠ a SIKERTELEN NAPLÓZÁS megállítja a műveletet — a fn MEG SEM HÍVÓDIK', async () => {
  let called = false;
  const broken: AuditBackend = {
    async append() {
      throw new Error('a napló nem elérhető');
    },
    async list() {
      return [];
    },
  };
  await assert.rejects(
    () =>
      withAudit(subject(), { action: 'page.write', resource: 'pages/x.hu.json' }, ctx(broken), async () => {
        called = true;
        return 1;
      }),
    AuditWriteError,
  );
  assert.equal(called, false, 'a művelet lefutott, pedig a naplózás bukott');
});

test('az AuditWriteError megmondja, MIÉRT szigorú', async () => {
  const broken: AuditBackend = {
    async append() {
      throw new Error('disk full');
    },
    async list() {
      return [];
    },
  };
  await assert.rejects(() => withAudit(subject(), { action: 'a', resource: 'r' }, ctx(broken), async () => 1), (err: unknown) => {
    assert.ok(err instanceof AuditWriteError);
    assert.match(err.message, /unaudited write/);
    assert.match(err.message, /disk full/, 'az eredeti ok elveszett');
    return true;
  });
});

test('⚠ a bukó művelet FAILED bejegyzést kap, és az EREDETI hiba száll fel', async () => {
  const backend = createMemoryAuditBackend();
  await assert.rejects(
    () => withAudit(subject(), { action: 'page.write', resource: 'r' }, ctx(backend), async () => {
      throw new Error('a tár konfliktust adott');
    }),
    /a tár konfliktust adott/,
  );
  assert.deepEqual(backend.entries.map((e) => e.outcome), ['pending', 'failed']);
});

test('⚠ a kimenet naplózásának bukása NEM nyeli el az eredeti hibát', async () => {
  let calls = 0;
  const flaky: AuditBackend = {
    async append() {
      calls += 1;
      if (calls > 1) throw new Error('a második írás bukott');
    },
    async list() {
      return [];
    },
  };
  await assert.rejects(
    () => withAudit(subject(), { action: 'a', resource: 'r' }, ctx(flaky), async () => {
      throw new Error('AZ IGAZI HIBA');
    }),
    /AZ IGAZI HIBA/,
  );
});

test('⚠⚠ a napló hordozza a SZÁRMAZTATOTT eredetet, és a megbízó embert', async () => {
  const backend = createMemoryAuditBackend();
  await withAudit(subject('machine'), { action: 'page.write', resource: 'r' }, ctx(backend), async () => 1);
  const e = backend.entries[0] as AuditEntry;
  assert.equal(e.origin, 'machine');
  assert.equal(e.subjectId, 'e1', 'nem a megbízó embert rögzítette');
});

test('⚠ 4.5 a TERV-AZONOSÍTÓ a soron van, ha a művelet kétfázisú volt', async () => {
  const backend = createMemoryAuditBackend();
  await withAudit(subject('machine'), { action: 'lap.lathatova', resource: 'x', tervAzonosito: 'terv-42' }, ctx(backend), async () => 1);
  const sorok = await backend.list();
  assert.ok(sorok.length > 0);
  for (const s of sorok) assert.equal(s.tervAzonosito, 'terv-42');
});

test('⚠ 4.5 terv NÉLKÜL a mező NINCS a soron — nem `undefined` értékkel van ott', async () => {
  // ⚠ A kihagyás és az `undefined` a JSON-ba sorosított naplóban ugyanúgy „nincs" — de a
  // MEMÓRIA-hátteret olvasva már nem: egy jelen lévő, üres mező azt a látszatot kelti, hogy
  // volt terv, csak elveszett. A `...(x === undefined ? {} : {x})` alak épp ezt zárja ki.
  const backend = createMemoryAuditBackend();
  await withAudit(subject('human'), { action: 'lap.lathatova', resource: 'x' }, ctx(backend), async () => 1);
  const sorok = await backend.list();
  assert.ok(sorok.length > 0);
  for (const s of sorok) {
    assert.ok(!('tervAzonosito' in s), 'terv nélkül is KIKERÜLT a terv-azonosító mező a naplósorra');
  }
});

test('a napló ERŐFORRÁSRA és alanyra szűrhető', async () => {
  const backend = createMemoryAuditBackend();
  await withAudit(subject(), { action: 'w', resource: 'pages/a.json' }, ctx(backend), async () => 1);
  await withAudit(subject(), { action: 'w', resource: 'pages/b.json' }, ctx(backend), async () => 1);
  const s = subject();
  assert.equal((await readAuditLog(s, { resource: 'pages/a.json' }, ctx(backend))).length, 2);
  assert.equal((await readAuditLog(s, { subjectId: 'e1' }, ctx(backend))).length, 4);
  assert.equal((await readAuditLog(s, { resource: 'nincs' }, ctx(backend))).length, 0);
});

test('⚠ a napló olvasása audit.read képességhez kötött', async () => {
  const backend = createMemoryAuditBackend();
  await assert.rejects(() => readAuditLog(subject('human', 'szerkeszto'), undefined, ctx(backend)), MissingCapabilityError);
  await assert.rejects(() => readAuditLog(subject('human', 'publikalo'), undefined, ctx(backend)), MissingCapabilityError);
  await assert.doesNotReject(() => readAuditLog(subject('human', 'admin'), undefined, ctx(backend)));
});

test('⚠ a napló APPEND-ONLY — a háttérnek nincs update/delete felülete', () => {
  const backend = createMemoryAuditBackend();
  assert.deepEqual(Object.keys(backend).filter((k) => k !== 'entries').sort(), ['append', 'list']);
});

// ── A blob-háttér és a feloldás (6.3) ────────────────────────────────────────

import { createBlobAuditBackend, entryName, type AuditBlobTransport } from './backend-blob.ts';
import { resolveAuditBackend } from './resolve.ts';

function fakeBlob(): AuditBlobTransport & { store: Map<string, Uint8Array> } {
  const store = new Map<string, Uint8Array>();
  return {
    store,
    async put(name, bytes) {
      store.set(name, bytes);
    },
    async list(prefix) {
      return [...store.keys()].filter((k) => k.startsWith(prefix));
    },
    async get(name) {
      return store.get(name) ?? null;
    },
  };
}

const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  at: '2026-09-24T12:00:00.000Z',
  subjectId: 'e1',
  origin: 'human',
  action: 'page.write',
  resource: 'pages/a.json',
  outcome: 'pending',
  correlationId: 'c1',
  ...over,
});

test('blob: az írás körbejár, és a listázás IDŐRENDBEN ad vissza', async () => {
  const t = fakeBlob();
  const backend = createBlobAuditBackend(t);
  await backend.append(entry({ at: '2026-09-24T12:00:02.000Z', correlationId: 'c2' }));
  await backend.append(entry({ at: '2026-09-24T12:00:01.000Z', correlationId: 'c1' }));
  const list = await backend.list();
  assert.deepEqual(list.map((e) => e.correlationId), ['c1', 'c2'], 'nem időrendben jött vissza');
});

test('⚠ blob: EGY BLOB EGY BEJEGYZÉS — a pending és az ok nem írja felül egymást', async () => {
  const t = fakeBlob();
  const backend = createBlobAuditBackend(t);
  await backend.append(entry({ outcome: 'pending' }));
  await backend.append(entry({ outcome: 'ok' }));
  assert.equal(t.store.size, 2, 'a második bejegyzés felülírta az elsőt');
  assert.deepEqual((await backend.list()).map((e) => e.outcome).sort(), ['ok', 'pending']);
});

test('⚠ blob: a TÖRÖTT bejegyzés nem dob, de LÁTSZIK', async () => {
  const t = fakeBlob();
  const backend = createBlobAuditBackend(t);
  await backend.append(entry());
  t.store.set('audit/2026-09-24T99-rossz.json', new TextEncoder().encode('{nem json'));
  const list = await backend.list();
  assert.equal(list.length, 2);
  assert.ok(list.some((e) => e.action.includes('olvashatatlan')), 'a törött bejegyzés némán eltűnt');
});

test('blob: a listázás erőforrásra szűr, és a hiányzó objektum kimarad', async () => {
  const t = fakeBlob();
  const backend = createBlobAuditBackend(t);
  await backend.append(entry({ resource: 'pages/a.json' }));
  await backend.append(entry({ resource: 'pages/b.json', correlationId: 'c2' }));
  assert.equal((await backend.list({ resource: 'pages/a.json' })).length, 1);
  // A listázás és az olvasás között eltűnt objektum nem borítja a naplót.
  const name = entryName('audit', entry({ resource: 'pages/a.json' }));
  t.store.delete(name);
  assert.equal((await backend.list()).length, 1);
});

test('⚠ a feloldás ELGÉPELT értékre DOB — nem esik vissza memóriára', () => {
  assert.throws(() => resolveAuditBackend({ STUDIO_AUDIT_BACKEND: 'blobb' }), /STUDIO_AUDIT_BACKEND/);
  assert.equal(resolveAuditBackend({}).kind, 'memory');
  assert.equal(resolveAuditBackend({ STUDIO_AUDIT_BACKEND: '' }).kind, 'memory');
});

test('⚠⚠ a deklarált blob transport NÉLKÜL DOB — nem esik vissza memóriára', () => {
  assert.throws(() => resolveAuditBackend({ STUDIO_AUDIT_BACKEND: 'blob' }), /does NOT fall back to memory/);
  assert.equal(resolveAuditBackend({ STUDIO_AUDIT_BACKEND: 'blob' }, { blobTransport: fakeBlob() }).kind, 'blob');
});
