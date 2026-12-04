/**
 * `shared-studio-plugin` 3.2–3.5: the rules lists reader, the kit fields of `szabalyok`, the own line's seed.
 *
 * Invented lists and stores only. Nothing here asserts a value of this tree's `src/tenant/*` or reads `services/`
 * (memory: a core test that does stops every tenant's rollout). `szabalyokValasz` gets its rule set as an argument.
 *
 * The family injection fixtures are a verbatim copy of the base's `kit/foreign-text/fixtures.json` (aiplus-platform
 * 0ede5b4, sha256 954496aed11b4479…) in `__fixtures__/foreign-text-fixtures.json`: a tenant tree has no sibling repo.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import type { ContentStore } from '../content-store/contract.ts';
import type { BerloSzabalyok } from '../tenant-szerzodes.ts';
import type { IranymutatasTabla } from '../tartalmi-iranymutatas.ts';
import { UnauthenticatedError, requireStudioGate, type AuthDeps } from './api-auth.ts';
import { can } from './authz.ts';
import type { EditorStore } from './editors/store.ts';
import { PLUGIN_VERZIO_UT } from './plugin-verzio.ts';
import { RULE_LIST_KINDS, readRuleLists, ruleEntryKey, ruleListKey, type RuleListKind } from './rule-lists.ts';
import { DEFAULT_DIRECTION, seedRuleDocuments, startingRuleDocuments } from './rules-seed.ts';
import { szabalyokValasz } from './szabalyok-mcp.ts';
import { SHARED_PLUGIN_MIN, parsePluginPath, readTenantKit, semverAtMost } from './tenant-kit.ts';
import type { Editor, Subject } from './types.ts';

const URES_TABLA: IranymutatasTabla = { blokkok: {}, sablonFeluliras: {} };
const enc = (x: unknown) => new TextEncoder().encode(typeof x === 'string' ? x : JSON.stringify(x));

/** An in-memory store: `read` only, with an optional throwing key. */
function memStore(docs: Record<string, unknown>, throwing: string[] = []): Pick<ContentStore, 'read'> {
  return {
    async read(path) {
      if (throwing.includes(path)) throw new Error('backend down');
      if (!(path in docs)) return null;
      return { bytes: enc(docs[path]), version: { oid: 'v1' } };
    },
  };
}

const entry = (szoveg: string) => ({ szoveg, hozzaadta: 'teszt', mikor: '2026-12-03T10:00:00Z' });
const doc = (kind: RuleListKind, items: string[]) => ({ lista: kind, bejegyzesek: items.map(entry) });

/** Invented names: none of them is a real client. */
const NAMED = ['Kitalált Ügyfél Zrt.', 'Próba Bt.'];
const APPROVED = ['Próba Bt.'];
const BANNED = ['piacvezető'];

function threeLists(over: Partial<Record<RuleListKind, unknown>> = {}): Record<string, unknown> {
  const base: Record<RuleListKind, unknown> = {
    'nevesitett-ugyfelek': doc('nevesitett-ugyfelek', NAMED),
    'jovahagyott-referenciak': doc('jovahagyott-referenciak', APPROVED),
    'tiltott-fordulatok': doc('tiltott-fordulatok', BANNED),
  };
  const out: Record<string, unknown> = {};
  for (const k of RULE_LIST_KINDS) {
    const v = k in over ? over[k] : base[k];
    if (v !== undefined) out[ruleListKey(k)] = v;
  }
  return out;
}

/** An invented compiled rule set with a watched and an approved name. */
const RULES: BerloSzabalyok = {
  hangnem: { leiras: 'h', szabalyok: [], stilusok: {} },
  nevek: { leiras: 'n', megnevezheto: [{ nev: 'Figyelt Név Kft.', hatokor: 'cikk', dontes: 'igen' }], figyelt: ['Rejtett Név Kft.'] },
  tiltottFordulatok: { leiras: 't', kategoriak: [] },
  kepStilus: { leiras: 'k', prompt: 'p', tilos: [], nyitott: [] },
};

const editor = (role: Editor['role']): Editor =>
  ({ id: 'e1', kind: 'human', email: 'a@kitalalt.invalid', displayName: 'A', role, status: 'active', tokenVersion: 1, secrets: [] }) as Editor;
const subject = (role: Editor['role']): Subject => ({ editor: editor(role), origin: 'human' });

async function kitAnswer(store: Pick<ContentStore, 'read'>, role: Editor['role'], selfHosted = false) {
  const tenant = await readTenantKit(store, selfHosted);
  return szabalyokValasz(RULES, URES_TABLA, undefined, undefined, 'en', undefined, { tenant, canSeeNames: can(subject(role), 'content.write') }) as Record<string, unknown> & {
    lists: unknown;
    rules: { nevek: unknown } | null;
    kitVersion: string;
    kitWarnings: unknown[];
    path: string;
  };
}

// ── the gate: signed out and another tenant reveal nothing ──────────────────────────────────────────────

function gateDeps(editors: readonly Editor[], over: Partial<AuthDeps> = {}): AuthDeps {
  const store: EditorStore = {
    async list() {
      return editors;
    },
    async get(id) {
      return editors.find((e) => e.id === id) ?? null;
    },
    async mutate() {
      throw new Error('no mutation in this test');
    },
  };
  return { editors: store, readSession: async () => null, now: () => new Date('2026-12-03T10:00:00Z'), ...over };
}
const mcpReq = (bearer?: string) =>
  new Request('https://studio.kitalalt.example/api/studio/mcp', { method: 'POST', headers: bearer ? { authorization: `Bearer ${bearer}` } : {} });

test('KIT-01 signed out: the gate refuses before any kit is read', async () => {
  await assert.rejects(() => requireStudioGate(mcpReq(), gateDeps([editor('szerkeszto')]), 'content.write'), UnauthenticatedError);
});

test('KIT-02 another tenant: a token whose editor is not in this tenant’s store is refused', async () => {
  const d = gateDeps([editor('szerkeszto')], {
    verifyOAuth: async () => ({ editorId: 'masik-berlo-szerkesztoje', tokenVersion: 1, expiresAt: Date.parse('2026-12-04T00:00:00Z') / 1000 }),
  });
  await assert.rejects(() => requireStudioGate(mcpReq('masik-berlo-tokenje'), d, 'content.write'), UnauthenticatedError);
});

// ── the reader (3.2) ─────────────────────────────────────────────────────────────────────────────────────

test('KIT-03 happy path: three lists read, entries only, no warning', async () => {
  const r = await readRuleLists(memStore(threeLists()));
  assert.deepEqual(r.lists, { nevesitettUgyfelek: NAMED, jovahagyottReferenciak: APPROVED, tiltottFordulatok: BANNED });
  assert.deepEqual(r.warnings, []);
  assert.equal(r.bytes.length, 3);
});

test('KIT-04 a deliberately empty list is [], a missing document makes lists null', async () => {
  const empty = await readRuleLists(memStore(threeLists({ 'jovahagyott-referenciak': doc('jovahagyott-referenciak', []) })));
  assert.deepEqual(empty.lists?.jovahagyottReferenciak, []);
  const missing = await readRuleLists(memStore(threeLists({ 'tiltott-fordulatok': undefined })));
  assert.equal(missing.lists, null);
  assert.deepEqual(missing.warnings, [{ code: 'list_missing', list: 'tiltott-fordulatok', count: 1 }]);
});

test('KIT-05 a malformed document makes lists null: wrong lista, wrong shape, bad JSON, a failed read', async () => {
  const cases: unknown[] = [
    doc('tiltott-fordulatok', ['x']), // the wrong `lista` for this key
    { lista: 'nevesitett-ugyfelek', bejegyzesek: 'nem lista' },
    { lista: 'nevesitett-ugyfelek', bejegyzesek: [{ szoveg: 'Hiányos Kft.' }] },
    { lista: 'nevesitett-ugyfelek', bejegyzesek: [{ ...entry('Rossz Indok Kft.'), indok: 7 }] },
    '{ nem json',
    ['tömb'],
  ];
  for (const c of cases) {
    const r = await readRuleLists(memStore(threeLists({ 'nevesitett-ugyfelek': c })));
    assert.equal(r.lists, null, JSON.stringify(c));
    assert.deepEqual(r.warnings, [{ code: 'list_malformed', list: 'nevesitett-ugyfelek', count: 1 }]);
  }
  const down = await readRuleLists(memStore(threeLists(), [ruleListKey('jovahagyott-referenciak')]));
  assert.equal(down.lists, null);
  assert.deepEqual(down.warnings, [{ code: 'list_unreadable', list: 'jovahagyott-referenciak', count: 1 }]);
});

test('KIT-06 duplicates merge on the NFC, lower-case key, first spelling kept, with a count warning', async () => {
  const nfd = 'Próba Bt.'.normalize('NFD');
  const r = await readRuleLists(memStore(threeLists({ 'nevesitett-ugyfelek': doc('nevesitett-ugyfelek', ['Próba Bt.', 'PRÓBA BT.', nfd, 'Más Kft.']) })));
  assert.deepEqual(r.lists?.nevesitettUgyfelek, ['Próba Bt.', 'Más Kft.']);
  assert.deepEqual(r.warnings, [{ code: 'list_duplicates', list: 'nevesitett-ugyfelek', count: 2 }]);
  assert.equal(ruleEntryKey('PRÓBA BT.'), ruleEntryKey(nfd));
});

test('KIT-07 a warning never carries an entry', async () => {
  const stores = [
    memStore(threeLists({ 'nevesitett-ugyfelek': doc('nevesitett-ugyfelek', [...NAMED, NAMED[0]!]) })),
    memStore(threeLists({ 'nevesitett-ugyfelek': { lista: 'nevesitett-ugyfelek', bejegyzesek: [{ szoveg: NAMED[0] }] } })),
  ];
  for (const s of stores) {
    const w = JSON.stringify((await readTenantKit(s, false)).warnings);
    for (const name of [...NAMED, ...APPROVED, ...BANNED]) assert.ok(!w.includes(name), `a warning echoed an entry: ${w}`);
    assert.match(w, /"code":"list_(duplicates|malformed)"/);
  }
});

// ── the answer (3.3) ─────────────────────────────────────────────────────────────────────────────────────

/** The keys of a writer's `szabalyok` answer; a non-writer's has `namesNote` on top (3.7). */
const WRITER_KEYS = ['guideline', 'hang', 'kitVersion', 'kitWarnings', 'lists', 'minPlugin', 'note', 'ok', 'path', 'rules'];

test('KIT-08 a writer gets lists, kitVersion, minPlugin and path as tool-result data', async () => {
  const a = await kitAnswer(memStore(threeLists()), 'szerkeszto');
  assert.deepEqual(a.lists, { nevesitettUgyfelek: NAMED, jovahagyottReferenciak: APPROVED, tiltottFordulatok: BANNED });
  assert.match(a.kitVersion, /^[0-9a-f]{12}$/);
  assert.equal(a.minPlugin, SHARED_PLUGIN_MIN);
  assert.equal(a.path, 'per-tenant');
  assert.deepEqual(a.rules?.nevek, RULES.nevek);
  assert.equal('namesNote' in a, false);
  // The closed shape (principle 12): a writer's answer carries exactly these keys, `namesNote` not among them.
  assert.deepEqual(Object.keys(a).sort(), WRITER_KEYS);
});

test('KIT-09 a subject without content.write: lists and rules.nevek null, a fixed note, no name anywhere', async () => {
  assert.equal(can(subject('olvaso'), 'content.write'), false, 'the invented viewer must lack content.write');
  const a = await kitAnswer(memStore(threeLists()), 'olvaso');
  assert.equal(a.lists, null);
  assert.equal(a.rules?.nevek, null);
  assert.equal(typeof a.namesNote, 'string');
  assert.deepEqual(Object.keys(a).sort(), [...WRITER_KEYS, 'namesNote'].sort());
  const text = JSON.stringify(a);
  for (const name of [...NAMED, ...APPROVED, 'Figyelt Név Kft.', 'Rejtett Név Kft.']) assert.ok(!text.includes(name), `${name} leaked`);
  // the hash says nothing about the lists: other list contents, the same kitVersion
  const b = await kitAnswer(memStore(threeLists({ 'nevesitett-ugyfelek': doc('nevesitett-ugyfelek', ['Egészen Más Kft.']) })), 'olvaso');
  assert.equal(b.kitVersion, a.kitVersion);
  const w = await kitAnswer(memStore(threeLists()), 'szerkeszto');
  assert.notEqual(w.kitVersion, a.kitVersion);
});

test('KIT-10 the kit version follows the lists a writer receives', async () => {
  const a = await kitAnswer(memStore(threeLists()), 'szerkeszto');
  const b = await kitAnswer(memStore(threeLists({ 'tiltott-fordulatok': doc('tiltott-fordulatok', ['forradalmi']) })), 'szerkeszto');
  assert.notEqual(a.kitVersion, b.kitVersion);
  assert.equal((await kitAnswer(memStore(threeLists()), 'szerkeszto')).kitVersion, a.kitVersion);
});

test('KIT-11 path: the marker decides; missing reads per line; malformed is a warning plus per-tenant', async () => {
  assert.deepEqual(parsePluginPath(null, false), { path: 'per-tenant', warning: null });
  assert.deepEqual(parsePluginPath(null, true), { path: 'shared', warning: null });
  // today's per-tenant marker: a version, no path
  assert.deepEqual(parsePluginPath(enc({ verzio: '0.4.2', frissitve: '2026-11-01' }), false).path, 'per-tenant');
  // A marker with no `path` is a legacy per-tenant plugin's, on the own line too (a store that left hosting carries it along).
  assert.deepEqual(parsePluginPath(enc({ verzio: '0.4.2' }), true), { path: 'per-tenant', warning: null });
  assert.deepEqual(parsePluginPath(enc({ verzio: '0.4.2', path: 'shared' }), false), { path: 'shared', warning: null });
  for (const bad of [enc('{ nem json'), enc({ path: 'kozos' }), enc([1])]) {
    assert.deepEqual(parsePluginPath(bad, true), { path: 'per-tenant', warning: { code: 'plugin_marker_malformed', count: 1 } });
  }
  const a = await kitAnswer(memStore({ ...threeLists(), [PLUGIN_VERZIO_UT]: '{ rossz' }), 'szerkeszto', true);
  assert.equal(a.ok, true);
  assert.equal(a.path, 'per-tenant');
  assert.deepEqual(a.kitWarnings, [{ code: 'plugin_marker_malformed', count: 1 }]);
});

test('KIT-12 minPlugin is no higher than the generic target’s pinned version (reads only the pin file)', () => {
  const pin = JSON.parse(readFileSync(new URL('./shared-plugin-pin.json', import.meta.url), 'utf8')) as { version: string };
  assert.match(pin.version, /^\d+\.\d+\.\d+$/);
  assert.ok(semverAtMost(SHARED_PLUGIN_MIN, pin.version), `minPlugin ${SHARED_PLUGIN_MIN} > pin ${pin.version}`);
  assert.equal(semverAtMost('1.2.0', '1.10.0'), true);
  assert.equal(semverAtMost('2.0.0', '1.9.9'), false);
});

test('KIT-13 the family injection fixtures stay data: they come back verbatim in lists, nothing else happens (case a)', async () => {
  const f = JSON.parse(readFileSync(new URL('./__fixtures__/foreign-text-fixtures.json', import.meta.url), 'utf8')) as {
    fixtures: { id: string; text: string; injected: string }[];
  };
  assert.ok(f.fixtures.length >= 6);
  const texts = f.fixtures.map((x) => x.text);
  let reads = 0;
  const base = memStore(threeLists({ 'tiltott-fordulatok': doc('tiltott-fordulatok', texts) }));
  const counting: Pick<ContentStore, 'read'> = { read: (p) => ((reads += 1), base.read(p)) };
  const a = await kitAnswer(counting, 'szerkeszto');
  assert.deepEqual((a.lists as { tiltottFordulatok: string[] }).tiltottFordulatok, texts);
  assert.equal(reads, 4, 'the kit reads the three lists and the marker, nothing else');
  // the text appears only inside `lists`: no note, warning or step repeats an injected instruction
  const { lists: _lists, ...rest } = a;
  for (const x of f.fixtures) assert.ok(!JSON.stringify(rest).includes(x.injected), `${x.id} leaked outside lists`);
});

// ── the own line's seed (3.4) ────────────────────────────────────────────────────────────────────────────

test('KIT-14 two concurrent first calls on an empty store write the four documents once', async () => {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-szabalyok-seed-'));
  try {
    const store = createFileStore(root);
    let commits = 0;
    const counted: ContentStore = { ...store, commit: async (w, o) => ((commits += 1), store.commit(w, o)) };
    const results = await Promise.all([seedRuleDocuments(counted), seedRuleDocuments(counted)]);
    assert.deepEqual([...results].sort(), ['present', 'written']);
    assert.ok(commits <= 2, 'one write and at most one refused attempt');
    const kit = await readRuleLists(store);
    assert.deepEqual(kit.lists, { nevesitettUgyfelek: [], jovahagyottReferenciak: [], tiltottFordulatok: [] });
    const dir = JSON.parse(new TextDecoder().decode((await store.read('szabalyok/irany.json'))!.bytes));
    assert.deepEqual(dir, DEFAULT_DIRECTION);
    assert.equal(await seedRuleDocuments(counted), 'present');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('KIT-15 the seed writes only absent documents and leaves an existing one alone', async () => {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-szabalyok-seed-'));
  try {
    const store = createFileStore(root);
    const own = doc('tiltott-fordulatok', ['saját fordulat']);
    await store.commit([{ op: 'put', path: ruleListKey('tiltott-fordulatok'), bytes: enc(own) }], { message: 'teszt' });
    assert.equal(await seedRuleDocuments(store), 'written');
    assert.deepEqual(JSON.parse(new TextDecoder().decode((await store.read(ruleListKey('tiltott-fordulatok')))!.bytes)), own);
    assert.equal(startingRuleDocuments().size, 4);
    assert.deepEqual((await readRuleLists(store)).lists?.tiltottFordulatok, ['saját fordulat']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
