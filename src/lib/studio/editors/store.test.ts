import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ContentStoreConflictError, type ContentStore, type ContentVersion } from '../../content-store/contract.ts';
import {
  EditorStoreInvalidError,
  EditorStoreMissingError,
  createEditorStore,
  parseEditorsDoc,
  serializeEditorsDoc,
} from './store.ts';
import type { Editor } from '../types.ts';

// SELFTEST — `studio-editor-identity` 1.2–1.4, D1.
//
// A tárgy: a szerkesztő-tár a tartalom-tár szerződésén, CAS-sal. Két állítás a
// legfontosabb: a HIÁNYZÓ tár HIBA (nem üres), és az ütközés FRISS olvasással próbál újra.

const editor = (over: Partial<Editor> = {}): Editor => ({
  id: 'e1',
  kind: 'human',
  email: 'a@b.hu',
  displayName: 'A',
  role: 'szerkeszto',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

const docBytes = (editors: readonly Editor[]) => serializeEditorsDoc({ schema: 1, editors });

/** Egy tár-attrapp: sorban megadott fejekkel és commit-viselkedéssel. */
function fakeStore(opts: {
  content?: Uint8Array | null;
  heads?: string[];
  conflictsBeforeSuccess?: number;
}): ContentStore & { commits: { message: string; anchor?: string }[]; reads: number } {
  let remainingConflicts = opts.conflictsBeforeSuccess ?? 0;
  const heads = opts.heads ?? ['h1', 'h2', 'h3', 'h4'];
  let readIndex = 0;
  const commits: { message: string; anchor?: string }[] = [];

  const store = {
    commits,
    get reads() {
      return readIndex;
    },
    async read(path: string) {
      const version: ContentVersion = { oid: heads[Math.min(readIndex, heads.length - 1)] ?? 'h' };
      readIndex += 1;
      if (opts.content === null || opts.content === undefined) return null;
      void path;
      return { bytes: opts.content, version };
    },
    async list() {
      return [];
    },
    async head() {
      return { oid: heads[0] ?? 'h' };
    },
    async commit(writes: readonly { op: string; path: string }[], options: { message: string; expectedVersion?: ContentVersion }) {
      commits.push({ message: options.message, anchor: options.expectedVersion?.oid });
      if (remainingConflicts > 0) {
        remainingConflicts -= 1;
        throw new ContentStoreConflictError(writes.map((w) => w.path));
      }
      return { oid: 'committed' };
    },
  };
  return store as unknown as ContentStore & { commits: { message: string; anchor?: string }[]; reads: number };
}

test('⚠ a HIÁNYZÓ szerkesztő-tár HIBA, nem üres tár', async () => {
  const store = createEditorStore(fakeStore({ content: null }));
  await assert.rejects(() => store.list(), EditorStoreMissingError);
  // ⚠ Az üres lista azt jelentené: „nincs egyetlen admin sem" — és az arra épülő
  // bootstrap pontosan az önregisztráció, amit a spec tilt.
  await assert.rejects(() => store.get('e1'), EditorStoreMissingError);
});

test('a hiányzó tár hibája megnevezi a kilábalást', async () => {
  const store = createEditorStore(fakeStore({ content: null }));
  await assert.rejects(() => store.list(), (err: unknown) => {
    assert.ok(err instanceof EditorStoreMissingError);
    assert.match(err.message, /out of band/);
    return true;
  });
});

test('olvasás és keresés', async () => {
  const store = createEditorStore(fakeStore({ content: docBytes([editor(), editor({ id: 'e2', role: 'admin' })]) }));
  assert.equal((await store.list()).length, 2);
  assert.equal((await store.get('e2'))?.role, 'admin');
  assert.equal(await store.get('nincs-ilyen'), null);
});

test('⚠ a mutáció EGY commit, a CAS-horgony az OLVASOTT fej', async () => {
  const fake = fakeStore({ content: docBytes([editor()]), heads: ['h7'] });
  const store = createEditorStore(fake);
  await store.mutate('teszt', (es) => es.map((e) => ({ ...e, role: 'admin' as const })));
  assert.equal(fake.commits.length, 1);
  assert.equal(fake.commits[0]?.anchor, 'h7', 'a commit nem az olvasott fejre horgonyzott');
  assert.equal(fake.commits[0]?.message, 'teszt');
});

test('⚠ ütközésnél FRISS olvasással próbál újra, és a második horgony MÁS', async () => {
  const fake = fakeStore({ content: docBytes([editor()]), heads: ['h1', 'h2'], conflictsBeforeSuccess: 1 });
  const store = createEditorStore(fake);
  await store.mutate('teszt', (es) => es);
  assert.equal(fake.commits.length, 2, 'nem próbálta újra');
  assert.notEqual(fake.commits[0]?.anchor, fake.commits[1]?.anchor, 'ugyanarra a fejre horgonyzott újra — az nem friss olvasás');
});

test('⚠ a újrapróbálás KORLÁTOZOTT — nem livelock', async () => {
  const fake = fakeStore({ content: docBytes([editor()]), conflictsBeforeSuccess: 99 });
  const store = createEditorStore(fake);
  await assert.rejects(() => store.mutate('teszt', (es) => es), ContentStoreConflictError);
  assert.equal(fake.commits.length, 3, 'nem pontosan három kísérlet történt');
});

test('⚠ a NEM-ütközéses hiba NEM próbálkozik újra — átengedi', async () => {
  const fake = fakeStore({ content: docBytes([editor()]) });
  const boom = new Error('hálózat');
  (fake as unknown as { commit: () => Promise<never> }).commit = async () => {
    throw boom;
  };
  const store = createEditorStore(fake);
  await assert.rejects(() => store.mutate('teszt', (es) => es), /hálózat/);
});

test('a validáció a BETÖLTŐBEN van — a törött rekord itt dob, nem a jogosultságnál', () => {
  const bad: [string, string][] = [
    ['{"schema":2,"editors":[]}', 'unknown schema'],
    ['{"schema":1}', 'not an array'],
    ['{"schema":1,"editors":[{"id":""}]}', 'is missing'],
    ['nem json', 'invalid JSON'],
    ['[]', 'the root is not an object'],
  ];
  for (const [json, needle] of bad) {
    assert.throws(
      () => parseEditorsDoc(new TextEncoder().encode(json)),
      (err: unknown) => {
        assert.ok(err instanceof EditorStoreInvalidError, `nem EditorStoreInvalidError: ${json}`);
        assert.match(err.message, new RegExp(needle));
        return true;
      },
      json,
    );
  }
});

test('⚠ az ismeretlen SZEREP a betöltőnél dob — nem undefined joggal megy tovább', () => {
  const json = JSON.stringify({
    schema: 1,
    editors: [{ ...editor(), role: 'fonok' }],
  });
  assert.throws(() => parseEditorsDoc(new TextEncoder().encode(json)), /role.*unknown/);
});

test('⚠ az ISMÉTLŐDŐ azonosító dob — némán felülírna egy rekordot', () => {
  const json = JSON.stringify({ schema: 1, editors: [editor(), editor({ role: 'admin' })] });
  assert.throws(() => parseEditorsDoc(new TextEncoder().encode(json)), /duplicate id: e1/);
});

test('a szerializálás körbejár', () => {
  const editors = [editor(), editor({ id: 'e2', kind: 'machine', role: 'olvaso', status: 'revoked' })];
  assert.deepEqual(parseEditorsDoc(serializeEditorsDoc({ schema: 1, editors })).editors, editors);
});

// ── A JELSZÓ-MEZŐK — `studio-password-login` 1.2–1.4 ─────────────────────────

/**
 * ⚠ A TÁR MAI `editors.json`-jának ALAKJA, bájtra (2026-09-25, a tár-repó `bd559d7`-je) —
 * a cím és a név helyettesítve. A két jelszó-mező NINCS benne; ennek kell betöltődnie.
 */
const MAI_TAR = `{
  "schema": 1,
  "editors": [
    {
      "id": "andras",
      "kind": "human",
      "email": "admin@pelda.hu",
      "displayName": "Admin",
      "role": "admin",
      "status": "active",
      "tokenVersion": 1,
      "secrets": []
    }
  ]
}
`;

test('⚠ a MAI tár-alak (jelszó-mezők nélkül) betöltődik, és a szerkesztő jelszó NÉLKÜLI', () => {
  const [e] = parseEditorsDoc(new TextEncoder().encode(MAI_TAR)).editors;
  assert.ok(e);
  assert.equal(e.passwordHash ?? null, null);
  assert.equal('passwordHash' in e, false, 'a hiányzó mező NEM kap undefined kulcsot');
});

test('⚠ a mai tár-alak újraszerializálva BÁJTRA egyezik — a mutate() nem formázza át', () => {
  const bytes = serializeEditorsDoc(parseEditorsDoc(new TextEncoder().encode(MAI_TAR)));
  assert.equal(new TextDecoder().decode(bytes), MAI_TAR);
});

test('a jelszó-mezős rekord betöltődik, és a null a „nincs jelszó"', () => {
  const json = JSON.stringify({
    schema: 1,
    editors: [
      { ...editor(), passwordHash: 'scrypt$16384$8$1$c2FsdA==$aGFzaA==', passwordSetAt: '2026-09-25T10:00:00.000Z' },
      { ...editor({ id: 'e2' }), passwordHash: null, passwordSetAt: null },
    ],
  });
  const [a, b] = parseEditorsDoc(new TextEncoder().encode(json)).editors;
  assert.equal(a?.passwordHash, 'scrypt$16384$8$1$c2FsdA==$aGFzaA==');
  assert.equal(a?.passwordSetAt, '2026-09-25T10:00:00.000Z');
  assert.equal(b?.passwordHash, null);
});

// ⭐ A MUTÁCIÓ ITT ÉL (1.3): a `passwordHash` SZÁM ⇒ a betöltő dob, és a mezőt NEVEZI MEG.
test('⚠ a nem-string passwordHash a betöltőnél dob, és a MEZŐT nevezi meg', () => {
  const json = JSON.stringify({ schema: 1, editors: [{ ...editor(), passwordHash: 42 }] });
  assert.throws(
    () => parseEditorsDoc(new TextEncoder().encode(json)),
    (err: unknown) =>
      err instanceof EditorStoreInvalidError && /field "passwordHash"/.test(err.message) && !/42/.test(err.message),
  );
});

test('⚠ az ÜRES passwordHash is dob — különben az a cím gyorsabban bukna, mint a többi', () => {
  const json = JSON.stringify({ schema: 1, editors: [{ ...editor(), passwordHash: '' }] });
  assert.throws(() => parseEditorsDoc(new TextEncoder().encode(json)), /field "passwordHash".*empty string/);
});

test('⚠ a nem-string passwordSetAt is dob', () => {
  const json = JSON.stringify({ schema: 1, editors: [{ ...editor(), passwordSetAt: 1 }] });
  assert.throws(() => parseEditorsDoc(new TextEncoder().encode(json)), /field "passwordSetAt"/);
});

test('⚠ a jelszó-mezős dokumentum újraszerializálva BÁJTRA egyezik önmagával (1.4)', () => {
  const editors: Editor[] = [
    editor({ passwordHash: 'scrypt$16384$8$1$c2FsdA==$aGFzaA==', passwordSetAt: '2026-09-25T10:00:00.000Z' }),
    editor({ id: 'e2' }),
  ];
  const once = serializeEditorsDoc({ schema: 1, editors });
  const twice = serializeEditorsDoc(parseEditorsDoc(once));
  assert.equal(new TextDecoder().decode(twice), new TextDecoder().decode(once));
});

// ── A MEGHÍVÓ — `hosted-tenants` D20, 6.4b ───────────────────────────────────

/** A felállító által írt alak: sha256 hex + `toISOString()`. */
const MEGHIVO = { hash: 'a'.repeat(64), expiresAt: '2026-10-11T23:22:00.000Z' };

// ⭐ A MUTÁCIÓ (3) ITT ÉL: ha a betöltő újra eldobja az `invite`-ot, ez az állítás bukik.
test('MH-korbejaras: parse+serialize megtartja az invite-ot — egy mutate() nem törli a meghívót', () => {
  const json = `${JSON.stringify(
    { schema: 1, editors: [{ ...editor({ status: 'invited' }), invite: MEGHIVO }, editor({ id: 'e2' })] },
    null,
    2,
  )}\n`;
  const [e, e2] = parseEditorsDoc(new TextEncoder().encode(json)).editors;
  assert.deepEqual(e?.invite, MEGHIVO);
  assert.equal('invite' in (e2 ?? {}), false, 'a meghívó nélküli rekord NEM kap invite kulcsot');
  // Bájtra egyezik: a mutate() a betöltött alakot írja vissza.
  const ujra = serializeEditorsDoc(parseEditorsDoc(new TextEncoder().encode(json)));
  assert.equal(new TextDecoder().decode(ujra), json);
});

test('MH-korbejaras-mutate: egy MÁSIK szerkesztő írása is megtartja a meghívót', async () => {
  const s = fakeStore({ content: docBytes([editor({ status: 'invited', invite: MEGHIVO }), editor({ id: 'e2' })]) });
  let irt: Uint8Array | null = null;
  const orig = s.commit.bind(s);
  s.commit = async (ops, opts) => {
    const op = ops[0];
    if (op !== undefined && op.op === 'put') irt = op.bytes;
    return orig(ops, opts);
  };
  await createEditorStore(s).mutate('más írás', (list) =>
    list.map((x) => (x.id === 'e2' ? { ...x, displayName: 'B' } : x)),
  );
  assert.ok(irt !== null);
  assert.deepEqual(parseEditorsDoc(irt).editors[0]?.invite, MEGHIVO);
});

test('⚠ MH-hibas: a törött meghívó DOB (nem esik ki csendben), a mezőt nevezi meg — az értéket nem', () => {
  const esetek: [unknown, RegExp][] = [
    ['x', /field "invite" is not an object/],
    [null, /field "invite" is not an object/],
    [[], /field "invite" is not an object/],
    [{ hash: MEGHIVO.hash }, /keys must be only hash and expiresAt/],
    [{ ...MEGHIVO, token: 'nyers' }, /keys must be only hash and expiresAt/],
    [{ ...MEGHIVO, hash: 'A'.repeat(64) }, /field "invite\.hash" is not 64 lowercase hex/],
    [{ ...MEGHIVO, hash: 'a'.repeat(63) }, /field "invite\.hash" is not 64 lowercase hex/],
    [{ ...MEGHIVO, expiresAt: 'holnap' }, /field "invite\.expiresAt" is not a valid ISO/],
    [{ ...MEGHIVO, expiresAt: '2026-10-11' }, /field "invite\.expiresAt" is not a valid ISO/],
    [{ ...MEGHIVO, expiresAt: '2026-13-45T99:00:00Z' }, /field "invite\.expiresAt" is not a valid ISO/],
    [{ ...MEGHIVO, expiresAt: 1 }, /field "invite\.expiresAt" is not a valid ISO/],
  ];
  for (const [invite, re] of esetek) {
    const json = JSON.stringify({ schema: 1, editors: [{ ...editor({ status: 'invited' }), invite }] });
    assert.throws(
      () => parseEditorsDoc(new TextEncoder().encode(json)),
      (err: unknown) => {
        assert.ok(err instanceof EditorStoreInvalidError, JSON.stringify(invite));
        assert.match(err.message, re, JSON.stringify(invite));
        assert.ok(!err.message.includes('a'.repeat(32)), 'a hash értéke nem kerül a hibába');
        return true;
      },
    );
  }
});

// ── uiLang — the editor's Studio language ────────────────────────────────────

test('uiLang survives a mutate() of another record', async () => {
  const s = fakeStore({ content: docBytes([editor({ uiLang: 'en' }), editor({ id: 'e2' })]) });
  let written: Uint8Array | null = null;
  const orig = s.commit.bind(s);
  s.commit = async (ops, opts) => {
    const op = ops[0];
    if (op !== undefined && op.op === 'put') written = op.bytes;
    return orig(ops, opts);
  };
  await createEditorStore(s).mutate('other write', (list) =>
    list.map((x) => (x.id === 'e2' ? { ...x, displayName: 'B' } : x)),
  );
  assert.ok(written !== null);
  assert.equal(parseEditorsDoc(written).editors[0]?.uiLang, 'en');
});

test('a record without uiLang is byte-identical after a mutate() of another record', async () => {
  const before = docBytes([editor(), editor({ id: 'e2' })]);
  const s = fakeStore({ content: before });
  let written: Uint8Array | null = null;
  const orig = s.commit.bind(s);
  s.commit = async (ops, opts) => {
    const op = ops[0];
    if (op !== undefined && op.op === 'put') written = op.bytes;
    return orig(ops, opts);
  };
  await createEditorStore(s).mutate('no-op write', (list) => list);
  assert.ok(written !== null);
  assert.equal(new TextDecoder().decode(written), new TextDecoder().decode(before));
  assert.equal('uiLang' in (parseEditorsDoc(written).editors[0] ?? {}), false);
});

test('an unknown uiLang is refused with the field named', () => {
  for (const uiLang of ['de', '', null, 5]) {
    const json = JSON.stringify({ schema: 1, editors: [{ ...editor(), uiLang }] });
    assert.throws(
      () => parseEditorsDoc(new TextEncoder().encode(json)),
      (err: unknown) => err instanceof EditorStoreInvalidError && /field "uiLang"/.test(err.message),
      JSON.stringify(uiLang),
    );
  }
});
