import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ContentStoreConflictError, type ContentStore, type ContentVersion, type ContentWrite } from '../content-store/contract.ts';
import {
  AUTO_CONNECT_KEY,
  AUTO_CONNECT_MAX_ISSUERS,
  AutoConnectInvalidError,
  autoConnectOriginPinned,
  getAutoConnect,
  isClaudeIssuer,
  parseAutoConnect,
  readAutoConnect,
  serializeAutoConnect,
  setAutoConnect,
} from './auto-connect.ts';
import type { Editor, EditorRole, Subject } from './types.ts';

// SELFTEST — `studio-auto-connect` group 3 (D4): the trusted-issuer setting. Only an admin writes it, only Claude issuers
// are accepted, at most five, off by default, turning on needs a pinned origin (D11), the write is a head compare-and-swap.

const ISSUER = 'https://identity.anthropic.com/issuers/iss_42fi5a3dfq72cgcfawtnft';
const ISSUER_2 = 'https://identity.anthropic.com/issuers/iss_second';
const PINNED = { STUDIO_PUBLIC_ORIGIN: 'https://site.example' } as const;

const editor = (role: EditorRole, id = 'e1'): Editor => ({
  id,
  kind: 'human',
  email: `${id}@b.hu`,
  displayName: id,
  role,
  status: 'active',
  tokenVersion: 1,
  secrets: [],
});
const subject = (role: EditorRole, id = 'e1'): Subject => ({ editor: editor(role, id), origin: 'human' });

/** An in-memory content store with a real head compare-and-swap. */
function memStore(initial?: string): ContentStore & { commits: string[]; writes: ContentWrite[][]; head0: () => number } {
  let n = 0;
  let content: Uint8Array | null = initial === undefined ? null : new TextEncoder().encode(initial);
  const commits: string[] = [];
  const writes: ContentWrite[][] = [];
  const version = (): ContentVersion => ({ oid: `h${n}` });
  const store = {
    commits,
    writes,
    head0: () => n,
    async read(path: string) {
      if (path !== AUTO_CONNECT_KEY || content === null) return null;
      return { bytes: content, version: version() };
    },
    async list() {
      return [];
    },
    async head() {
      return version();
    },
    async commit(list: readonly ContentWrite[], options: { message: string; expectedVersion?: ContentVersion }) {
      if (options.expectedVersion && options.expectedVersion.oid !== version().oid) throw new ContentStoreConflictError([AUTO_CONNECT_KEY]);
      for (const w of list) {
        assert.equal(w.path, AUTO_CONNECT_KEY, 'only the setting key is written');
        if (w.op === 'put') content = w.bytes;
        else content = null;
      }
      n += 1;
      commits.push(options.message);
      writes.push([...list]);
      return version();
    },
  };
  return store as unknown as ContentStore & { commits: string[]; writes: ContentWrite[][]; head0: () => number };
}

test('AC-1 the Claude issuer form: https, host identity.anthropic.com, /issuers/<one segment>', () => {
  assert.equal(isClaudeIssuer(ISSUER), true);
  for (const bad of [
    'http://identity.anthropic.com/issuers/iss_a',
    'https://identity.anthropic.com.evil.example/issuers/iss_a',
    'https://evil.example/issuers/iss_a',
    'https://identity.anthropic.com/issuers/',
    'https://identity.anthropic.com/issuers/a/b',
    'https://identity.anthropic.com/issuers/iss_a/',
    'https://identity.anthropic.com/other/iss_a',
    'https://identity.anthropic.com/issuers/iss_a?x=1',
    'https://identity.anthropic.com/issuers/iss_a#x',
    'https://user@identity.anthropic.com/issuers/iss_a',
    'https://identity.anthropic.com:8443/issuers/iss_a',
    'https://IDENTITY.anthropic.com/issuers/iss_a',
    'https://identity.anthropic.com/issuers/iss a',
    'https://identity.anthropic.com/issuers/iss_a\n',
    '',
    42,
    null,
  ]) {
    assert.equal(isClaudeIssuer(bad), false, `accepted: ${String(bad)}`);
  }
});

test('AC-2 off by default: a missing document reads as off with no issuers', async () => {
  const s = await readAutoConnect(memStore());
  assert.deepEqual(s, { enabled: false, issuers: [], updatedAt: null, updatedBy: null });
});

test('AC-3 a malformed document throws (fail closed), a foreign issuer in it too', () => {
  const doc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o));
  for (const bad of [
    new TextEncoder().encode('not json'),
    doc([]),
    doc({ enabled: 'yes', issuers: [], updatedAt: null, updatedBy: null }),
    doc({ enabled: true, issuers: 'x', updatedAt: null, updatedBy: null }),
    doc({ enabled: true, issuers: ['https://evil.example/issuers/x'], updatedAt: null, updatedBy: null }),
    doc({ enabled: true, issuers: [ISSUER, ISSUER], updatedAt: null, updatedBy: null }),
    doc({ enabled: true, issuers: Array.from({ length: 6 }, (_, i) => `https://identity.anthropic.com/issuers/i${i}`), updatedAt: null, updatedBy: null }),
    doc({ enabled: true, issuers: [], updatedAt: 5, updatedBy: null }),
  ]) {
    assert.throws(() => parseAutoConnect(bad), AutoConnectInvalidError);
  }
  const ok = parseAutoConnect(serializeAutoConnect({ enabled: true, issuers: [ISSUER], updatedAt: '2026-12-03T10:00:00.000Z', updatedBy: 'e1' }));
  assert.deepEqual(ok, { enabled: true, issuers: [ISSUER], updatedAt: '2026-12-03T10:00:00.000Z', updatedBy: 'e1' });
});

test('AC-4 the admin turns it on with an issuer; the write goes to the setting key only, with the head as anchor', async () => {
  const store = memStore();
  const r = await setAutoConnect({ store, subject: subject('admin'), env: PINNED, now: () => new Date('2026-12-03T10:00:00Z') }, { enabled: true, issuers: [ISSUER] });
  assert.equal(r.ok, true);
  assert.deepEqual(await readAutoConnect(store), { enabled: true, issuers: [ISSUER], updatedAt: '2026-12-03T10:00:00.000Z', updatedBy: 'e1' });
  assert.equal(store.commits.length, 1);
  assert.match(store.commits[0]!, /auto-connect/i);
});

test('AC-5 a szerkeszto, publikalo and olvaso are refused with the admin as the way out; nothing is written', async () => {
  for (const role of ['szerkeszto', 'publikalo', 'olvaso'] as const) {
    const store = memStore();
    const r = await setAutoConnect({ store, subject: subject(role), env: PINNED }, { enabled: true, issuers: [ISSUER] });
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.error, 'not_allowed', role);
    assert.equal(store.commits.length, 0, `${role} wrote`);
  }
});

test('AC-6 an issuer that is not Claude\'s is refused and the list is unchanged', async () => {
  const store = memStore();
  const deps = { store, subject: subject('admin'), env: PINNED };
  await setAutoConnect(deps, { enabled: true, issuers: [ISSUER] });
  for (const bad of ['https://evil.example/issuers/x', 'http://identity.anthropic.com/issuers/x', 'https://identity.anthropic.com/other/x']) {
    const r = await setAutoConnect(deps, { issuers: [ISSUER_2, bad] });
    assert.equal(!r.ok && r.error, 'invalid_issuer', bad);
  }
  assert.deepEqual((await readAutoConnect(store)).issuers, [ISSUER]);
  assert.equal(store.commits.length, 1);
});

test('AC-7 at most five issuers; duplicates collapse; surrounding space is trimmed', async () => {
  const store = memStore();
  const deps = { store, subject: subject('admin'), env: PINNED };
  const many = Array.from({ length: AUTO_CONNECT_MAX_ISSUERS + 1 }, (_, i) => `https://identity.anthropic.com/issuers/i${i}`);
  const over = await setAutoConnect(deps, { enabled: true, issuers: many });
  assert.equal(!over.ok && over.error, 'too_many_issuers');
  assert.equal(store.commits.length, 0);
  const five = many.slice(0, AUTO_CONNECT_MAX_ISSUERS);
  assert.equal((await setAutoConnect(deps, { enabled: true, issuers: five })).ok, true);
  const dup = await setAutoConnect(deps, { issuers: [`  ${ISSUER} `, ISSUER] });
  assert.equal(dup.ok, true);
  assert.deepEqual((await readAutoConnect(store)).issuers, [ISSUER]);
});

test('AC-8 turning on refuses without a pinned origin and names STUDIO_PUBLIC_ORIGIN; off and issuer edits do not need it', async () => {
  const store = memStore();
  const deps = { store, subject: subject('admin'), env: {} as Record<string, string | undefined> };
  const r = await setAutoConnect(deps, { enabled: true, issuers: [ISSUER] });
  assert.equal(!r.ok && r.error, 'no_pinned_origin');
  assert.match(!r.ok ? r.message : '', /STUDIO_PUBLIC_ORIGIN/);
  assert.equal(store.commits.length, 0);
  // an issuer edit with the setting staying off needs no origin
  assert.equal((await setAutoConnect(deps, { issuers: [ISSUER] })).ok, true);
  // off needs none either
  assert.equal((await setAutoConnect(deps, { enabled: false })).ok, true);
});

test('AC-9 the pinned origin: a bare http(s) STUDIO_PUBLIC_ORIGIN, or Vercel; a malformed pin is not a pin', () => {
  assert.equal(autoConnectOriginPinned({ STUDIO_PUBLIC_ORIGIN: 'https://site.example' }), true);
  assert.equal(autoConnectOriginPinned({ VERCEL: '1' }), true);
  assert.equal(autoConnectOriginPinned({}), false);
  assert.equal(autoConnectOriginPinned({ STUDIO_PUBLIC_ORIGIN: 'not a url' }), false);
  assert.equal(autoConnectOriginPinned({ STUDIO_PUBLIC_ORIGIN: 'https://site.example/path' }), false);
  assert.equal(autoConnectOriginPinned({ STUDIO_PUBLIC_ORIGIN: '  ' }), false);
});

test('AC-10 nothing to change writes nothing; the same value again writes nothing', async () => {
  const store = memStore();
  const deps = { store, subject: subject('admin'), env: PINNED };
  const none = await setAutoConnect(deps, {});
  assert.equal(!none.ok && none.error, 'nothing_to_change');
  await setAutoConnect(deps, { enabled: true, issuers: [ISSUER] });
  const again = await setAutoConnect(deps, { enabled: true, issuers: [ISSUER] });
  assert.equal(again.ok, true);
  assert.equal(again.ok && again.changed, false);
  assert.equal(store.commits.length, 1);
});

test('AC-11 a head conflict is retried on a fresh read; a persistent conflict is a named refusal', async () => {
  const store = memStore();
  const real = store.commit.bind(store);
  let conflicts = 1;
  (store as { commit: ContentStore['commit'] }).commit = async (list, options) => {
    if (conflicts > 0) {
      conflicts -= 1;
      throw new ContentStoreConflictError([AUTO_CONNECT_KEY]);
    }
    return real(list, options);
  };
  const deps = { store, subject: subject('admin'), env: PINNED };
  assert.equal((await setAutoConnect(deps, { enabled: true, issuers: [ISSUER] })).ok, true);
  conflicts = 99;
  const r = await setAutoConnect(deps, { issuers: [ISSUER_2] });
  assert.equal(!r.ok && r.error, 'conflict');
});

test('AC-12 every editor reads the setting; the read returns the issuers and the state, no secret', async () => {
  const store = memStore();
  await setAutoConnect({ store, subject: subject('admin'), env: PINNED }, { enabled: true, issuers: [ISSUER, ISSUER_2] });
  for (const role of ['admin', 'publikalo', 'szerkeszto', 'olvaso'] as const) {
    const a = await getAutoConnect({ store, subject: subject(role), env: PINNED });
    assert.equal(a.ok, true);
    assert.equal(a.autoConnect.enabled, true);
    assert.deepEqual(a.autoConnect.issuers, [ISSUER, ISSUER_2]);
    assert.equal(a.autoConnect.originPinned, true);
  }
  const off = await getAutoConnect({ store: memStore(), subject: subject('olvaso'), env: {} });
  assert.deepEqual(off.autoConnect, { enabled: false, issuers: [], updatedAt: null, updatedBy: null, originPinned: false });
});

test('AC-13 a machine-origin subject, even with the admin role, is refused: the trust anchor is a person\'s act', async () => {
  const store = memStore();
  const machine: Subject = { editor: { ...editor('admin'), kind: 'machine' }, origin: 'machine' };
  const r = await setAutoConnect({ store, subject: machine, env: PINNED }, { enabled: true, issuers: [ISSUER] });
  assert.equal(!r.ok && r.error, 'not_allowed');
  assert.equal(store.commits.length, 0);
});

test('AC-15 a malformed stored document does not lock the admin out: the write overwrites it, the reader still throws before', async () => {
  const store = memStore('{"enabled":true,"issuers":["https://evil.example/issuers/x"],"updatedAt":null,"updatedBy":null}');
  await assert.rejects(readAutoConnect(store), AutoConnectInvalidError);
  const r = await setAutoConnect({ store, subject: subject('admin'), env: PINNED }, { enabled: true, issuers: [ISSUER] });
  assert.equal(r.ok, true);
  assert.deepEqual((await readAutoConnect(store)).issuers, [ISSUER]);
});

test('AC-14 the serialized document is the closed four-field shape', () => {
  const text = new TextDecoder().decode(serializeAutoConnect({ enabled: false, issuers: [], updatedAt: null, updatedBy: null }));
  assert.deepEqual(Object.keys(JSON.parse(text)).sort(), ['enabled', 'issuers', 'updatedAt', 'updatedBy']);
  assert.ok(text.endsWith('\n'));
});

// studio-auto-connect 8.3 (security S1): the MCP tool only narrows trust. Switching on and adding an issuer are a
// person's approval on a page (the pane, the express setup); the tool refuses them with `needs_pane`.
async function seeded(issuers: string[], enabled: boolean) {
  const store = memStore();
  const admin = { store, subject: subject('admin'), env: PINNED } as const;
  assert.equal((await setAutoConnect(admin, { enabled: true, issuers })).ok, true);
  if (!enabled) assert.equal((await setAutoConnect(admin, { enabled: false })).ok, true);
  return { store, tool: { ...admin, narrowOnly: true } as const };
}

test('AC-16 narrow-only: the tool switches auto-connect off', async () => {
  const { store, tool } = await seeded([ISSUER], true);
  const r = await setAutoConnect(tool, { enabled: false });
  assert.equal(r.ok && r.changed, true);
  assert.equal((await readAutoConnect(store)).enabled, false);
});

test('AC-17 narrow-only: the tool takes an issuer out, or empties the list', async () => {
  const { store, tool } = await seeded([ISSUER, ISSUER_2], true);
  assert.equal((await setAutoConnect(tool, { issuers: [ISSUER] })).ok, true);
  assert.deepEqual((await readAutoConnect(store)).issuers, [ISSUER]);
  assert.equal((await setAutoConnect(tool, { issuers: [] })).ok, true);
  assert.deepEqual((await readAutoConnect(store)).issuers, []);
});

test('AC-18 narrow-only: turning it on is refused with needs_pane, also with an unchanged list, and nothing is written', async () => {
  const { store, tool } = await seeded([ISSUER], false);
  const before = store.commits.length;
  for (const input of [{ enabled: true }, { enabled: true, issuers: [ISSUER] }]) {
    const r = await setAutoConnect(tool, input);
    assert.equal(!r.ok && r.error, 'needs_pane', JSON.stringify(input));
  }
  assert.equal(store.commits.length, before);
  assert.equal((await readAutoConnect(store)).enabled, false);
});

test('AC-19 narrow-only: adding an issuer, or swapping one, is refused with needs_pane; nothing is written', async () => {
  const { store, tool } = await seeded([ISSUER], true);
  const before = store.commits.length;
  for (const issuers of [[ISSUER, ISSUER_2], [ISSUER_2]]) {
    const r = await setAutoConnect(tool, { issuers });
    assert.equal(!r.ok && r.error, 'needs_pane', JSON.stringify(issuers));
  }
  assert.equal(store.commits.length, before);
  assert.deepEqual((await readAutoConnect(store)).issuers, [ISSUER]);
});

test('AC-20 narrow-only: an invalid issuer still says invalid_issuer, and a non-admin still says not_allowed', async () => {
  const { store, tool } = await seeded([ISSUER], true);
  assert.equal((await setAutoConnect(tool, { issuers: ['https://evil.example/issuers/x'] }) as { error?: string }).error, 'invalid_issuer');
  const r = await setAutoConnect({ ...tool, subject: subject('szerkeszto') }, { enabled: false });
  assert.equal(!r.ok && r.error, 'not_allowed');
  assert.equal((await readAutoConnect(store)).enabled, true);
});

test('AC-21 the tool is registered narrow-only and annotated destructive; the pane’s action is not narrow-only', async () => {
  const { readFileSync } = await import('node:fs');
  const tool = readFileSync(new URL('./mcp-register/studio-core.ts', import.meta.url), 'utf8');
  const at = tool.indexOf("'studio_set_auto_connect'");
  assert.match(tool.slice(at, at + 1200), /narrowOnly: true/);
  const pane = readFileSync(new URL('../../app/[locale]/(studio)/studio/actions.ts', import.meta.url), 'utf8');
  assert.ok(pane.includes('setAutoConnectAction'), 'the pane action exists');
  assert.doesNotMatch(pane.slice(pane.indexOf('setAutoConnectAction')), /narrowOnly/);
  const { STUDIO_TOOLS } = await import('./tool-katalogus.ts');
  const spec = STUDIO_TOOLS.find((t) => t.name === 'studio_set_auto_connect');
  assert.equal(spec?.annotations.destructiveHint, true);
  assert.match(spec?.description ?? '', /pane|panel/i, 'the description names the pane');
});
