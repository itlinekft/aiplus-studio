import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ContentStoreConflictError, type ContentStore, type ContentVersion } from '../content-store/contract.ts';
import { createEditorStore, parseEditorsDoc, EditorStoreInvalidError } from './editors/store.ts';
import { createThrottle } from './login-throttle.ts';
import { MAGIC_LINK_TTL_SECONDS, redeemMagicLink, redeemSignInCode, requestMagicLink, type LoginDeps } from './login.ts';
import { issueSignInCode, normalizeSignInCode, signInCodeMatches, SIGN_IN_CODE_STEP_SECONDS } from './sign-in-code.ts';
import type { Editor } from './types.ts';

// `studio-sign-in-code`: the link activates an invited editor; the code beside it signs in the
// browser where it is typed, once. Invented data only; the store is in memory with a real CAS anchor.

const SECRET = 'kitalalt-session-titok-a-tesztre-0123456789';
const NOW = new Date('2026-12-03T12:00:00Z');
const KEY = 'editors.json';

const editor = (over: Partial<Editor> = {}): Editor => ({
  id: 'e1',
  kind: 'human',
  email: 'Szerk@Pelda.hu',
  displayName: 'Szerk',
  role: 'admin',
  status: 'active',
  tokenVersion: 3,
  secrets: [],
  ...over,
});

/** An in-memory content store with a version anchor; `conflicts` makes the next N commits fail as a race would. */
function memoryStore(editors: readonly Editor[], opts: { conflicts?: number } = {}) {
  let bytes: Uint8Array = new TextEncoder().encode(JSON.stringify({ schema: 1, editors }));
  let oid = 1;
  let conflicts = opts.conflicts ?? 0;
  const commits: string[] = [];
  const store: ContentStore = {
    async read(path) {
      return path === KEY ? { bytes, version: { oid: `v${oid}` } as ContentVersion } : null;
    },
    async list() {
      return [KEY];
    },
    async head() {
      return { oid: `v${oid}` } as ContentVersion;
    },
    async commit(writes, options) {
      if (conflicts > 0) {
        conflicts -= 1;
        oid += 1; // someone else wrote meanwhile
        throw new ContentStoreConflictError([KEY]);
      }
      if (options.expectedVersion?.oid !== `v${oid}`) throw new ContentStoreConflictError([KEY]);
      const w = writes[0]!;
      if (w.op !== 'put') throw new Error('unexpected op');
      bytes = w.bytes;
      oid += 1;
      commits.push(options.message);
      return { oid: `v${oid}` } as ContentVersion;
    },
  };
  const editorStore = createEditorStore(store, KEY);
  return { editorStore, commits, current: () => parseEditorsDoc(bytes).editors };
}

function deps(m: ReturnType<typeof memoryStore>, over: Partial<LoginDeps> = {}) {
  const sent: { to: string; url: string; lang: string; code: string }[] = [];
  const d: LoginDeps = {
    editors: m.editorStore,
    throttle: createThrottle({ mode: 'memory', limit: 100, windowSeconds: 300 }),
    sessionSecret: SECRET,
    publicOrigin: 'https://studio.pelda.hu',
    sendMagicLink: async (to, url, lang, code) => {
      sent.push({ to, url, lang, code });
    },
    now: () => NOW,
    ...over,
  };
  return { d, sent };
}

const later = (seconds: number) => () => new Date(NOW.getTime() + seconds * 1000);
const tokenOf = (url: string) => new URL(url).searchParams.get('token')!;
const invited = () => editor({ status: 'invited', invite: { hash: 'a'.repeat(64), expiresAt: '2026-11-05T00:00:00.000Z' } });

// ── 1. the link activates an invited editor ─────────────────────────────────

test('SC-1a an invited editor (expired invitation) is activated by the link, invite cleared, tokenVersion kept', async () => {
  const m = memoryStore([invited()]);
  const { d, sent } = deps(m);
  await requestMagicLink('szerk@pelda.hu', d);
  const claims = await redeemMagicLink(tokenOf(sent[0]!.url), d);
  assert.equal(claims?.purpose, 'session');
  assert.equal(claims?.tokenVersion, 3);
  const e = m.current()[0]!;
  assert.equal(e.status, 'active');
  assert.equal('invite' in e, false);
  assert.equal(e.tokenVersion, 3);
  assert.equal(m.commits.length, 1);
});

test('SC-1b a revoked editor is refused, nothing written', async () => {
  const before = memoryStore([invited()]);
  const { d, sent } = deps(before);
  await requestMagicLink('szerk@pelda.hu', d);
  const m = memoryStore([editor({ status: 'revoked' })]);
  assert.equal(await redeemMagicLink(tokenOf(sent[0]!.url), deps(m).d), null);
  assert.equal(m.commits.length, 0);
});

test('SC-1c a stale tokenVersion is refused, nothing written', async () => {
  const before = memoryStore([invited()]);
  const { d, sent } = deps(before);
  await requestMagicLink('szerk@pelda.hu', d);
  const m = memoryStore([{ ...invited(), tokenVersion: 4 }]);
  assert.equal(await redeemMagicLink(tokenOf(sent[0]!.url), deps(m).d), null);
  assert.equal(m.commits.length, 0);
  assert.equal(m.current()[0]!.status, 'invited');
});

test('SC-1d a write conflict re-reads and writes once more', async () => {
  const m = memoryStore([invited()], { conflicts: 1 });
  const { d, sent } = deps(m);
  await requestMagicLink('szerk@pelda.hu', d);
  assert.notEqual(await redeemMagicLink(tokenOf(sent[0]!.url), d), null);
  assert.equal(m.current()[0]!.status, 'active');
  assert.equal(m.commits.length, 1);
});

test('SC-1e an active editor causes no write', async () => {
  const m = memoryStore([editor()]);
  const { d, sent } = deps(m);
  await requestMagicLink('szerk@pelda.hu', d);
  assert.notEqual(await redeemMagicLink(tokenOf(sent[0]!.url), d), null);
  assert.equal(m.commits.length, 0);
});

test('SC-1f an editor revoked between the read and the write is refused by the re-check', async () => {
  const m = memoryStore([invited()]);
  const { d, sent } = deps(m);
  await requestMagicLink('szerk@pelda.hu', d);
  // The first read sees `invited`; the transformer then runs on a list where the editor is revoked.
  const racing: LoginDeps = {
    ...d,
    editors: {
      ...m.editorStore,
      async mutate(msg, fn) {
        return m.editorStore.mutate(msg, (list) => fn(list.map((e) => ({ ...e, status: 'revoked' as const }))));
      },
    },
  };
  assert.equal(await redeemMagicLink(tokenOf(sent[0]!.url), racing), null);
  assert.equal(m.commits.length, 0);
});

// ── 3. the code ─────────────────────────────────────────────────────────────

test('SC-3a the mail carries an XXXX-XXXX code; typed into another browser it signs in and activates', async () => {
  const m = memoryStore([invited()]);
  const { d, sent } = deps(m);
  await requestMagicLink('szerk@pelda.hu', d);
  assert.match(sent[0]!.code, /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  const r = await redeemSignInCode(' SZERK@pelda.hu ', sent[0]!.code.toLowerCase().replace('-', ' '), { ...d, now: later(300) });
  assert.equal(r.ok, true, JSON.stringify(r));
  if (r.ok) assert.deepEqual([r.claims.purpose, r.claims.editorId, r.claims.tokenVersion], ['session', 'e1', 3]);
  const e = m.current()[0]!;
  assert.deepEqual([e.status, 'invite' in e, e.signInCodeUses, e.tokenVersion], ['active', false, 1, 3]);
  assert.equal(m.commits.length, 1);
});

test('SC-3b the code works once; the second use is refused and writes nothing', async () => {
  const m = memoryStore([editor()]);
  const { d, sent } = deps(m);
  await requestMagicLink('szerk@pelda.hu', d);
  assert.equal((await redeemSignInCode('szerk@pelda.hu', sent[0]!.code, d)).ok, true);
  const again = await redeemSignInCode('szerk@pelda.hu', sent[0]!.code, d);
  assert.equal(again.ok, false);
  assert.equal(m.commits.length, 1);
  // The link in the same mail keeps working: it is not bound to the counter.
  assert.notEqual(await redeemMagicLink(tokenOf(sent[0]!.url), d), null);
});

test('SC-3c two concurrent uses of one code: only one writes', async () => {
  const m = memoryStore([editor()]);
  const { d, sent } = deps(m);
  await requestMagicLink('szerk@pelda.hu', d);
  const rs = await Promise.all([
    redeemSignInCode('szerk@pelda.hu', sent[0]!.code, d),
    redeemSignInCode('szerk@pelda.hu', sent[0]!.code, d),
  ]);
  assert.deepEqual(rs.map((r) => r.ok).sort(), [false, true]);
  assert.equal(m.current()[0]!.signInCodeUses, 1);
});

test('SC-3d a code past the link lifetime is refused; one just inside it is accepted', async () => {
  const m = memoryStore([editor()]);
  const { d, sent } = deps(m);
  await requestMagicLink('szerk@pelda.hu', d);
  assert.equal((await redeemSignInCode('szerk@pelda.hu', sent[0]!.code, { ...d, now: later(MAGIC_LINK_TTL_SECONDS) })).ok, false);
  assert.equal((await redeemSignInCode('szerk@pelda.hu', sent[0]!.code, { ...d, now: later(MAGIC_LINK_TTL_SECONDS - SIGN_IN_CODE_STEP_SECONDS - 1) })).ok, true);
});

test('SC-3e the code never outlives the link: for every request second, the window closes by the TTL', () => {
  const s = editor();
  for (let off = 0; off < SIGN_IN_CODE_STEP_SECONDS; off += 7) {
    const at = new Date(NOW.getTime() + off * 1000);
    const code = normalizeSignInCode(issueSignInCode(SECRET, s, at));
    const after = (sec: number) => new Date(at.getTime() + sec * 1000);
    assert.equal(signInCodeMatches(SECRET, s, code, after(MAGIC_LINK_TTL_SECONDS), MAGIC_LINK_TTL_SECONDS), false, `offset ${off}`);
    assert.equal(signInCodeMatches(SECRET, s, code, after(MAGIC_LINK_TTL_SECONDS - SIGN_IN_CODE_STEP_SECONDS), MAGIC_LINK_TTL_SECONDS), true, `offset ${off}`);
  }
});

test('SC-3f unknown address, revoked editor, wrong code and malformed code all give the same refusal, no write', async () => {
  const m = memoryStore([editor(), editor({ id: 'e2', email: 'vissza@pelda.hu', status: 'revoked' })]);
  const { d, sent } = deps(m);
  await requestMagicLink('szerk@pelda.hu', d);
  await requestMagicLink('vissza@pelda.hu', d);
  assert.equal(sent.length, 1, 'no mail to a revoked editor');
  const code = sent[0]!.code;
  const revokedCode = issueSignInCode(SECRET, editor({ id: 'e2', status: 'revoked' }), NOW);
  for (const [email, c] of [
    ['nincs@pelda.hu', code],
    ['vissza@pelda.hu', revokedCode],
    ['szerk@pelda.hu', code === 'AAAA-AAAA' ? 'BBBB-BBBB' : 'AAAA-AAAA'],
    ['szerk@pelda.hu', 'not a code'],
    ['szerk@pelda.hu', 42],
    ['', code],
  ] as const) {
    const r = await redeemSignInCode(email, c, d);
    assert.equal(r.ok, false, `${email} ${String(c)}`);
  }
  assert.equal(m.commits.length, 0);
});

test('SC-3g a code is bound to tokenVersion: stepped after the mail, the code dies', async () => {
  const before = memoryStore([editor()]);
  const { d, sent } = deps(before);
  await requestMagicLink('szerk@pelda.hu', d);
  const m = memoryStore([editor({ tokenVersion: 4 })]);
  assert.equal((await redeemSignInCode('szerk@pelda.hu', sent[0]!.code, deps(m).d)).ok, false);
});

test('SC-3h the shared throttle stops code guessing, also for the right code', async () => {
  const m = memoryStore([editor()]);
  const { d, sent } = deps(m, { throttle: createThrottle({ mode: 'memory', limit: 2, windowSeconds: 300 }) });
  await requestMagicLink('szerk@pelda.hu', d); // 1
  assert.equal((await redeemSignInCode('szerk@pelda.hu', 'AAAA-AAAA', d)).ok, false); // 2
  const r = await redeemSignInCode('szerk@pelda.hu', sent[0]!.code, d); // 3: over the limit
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.log, 'throttled');
  assert.equal(m.commits.length, 0);
});

test('SC-3i the code never reaches a log line, the URL or the store', async () => {
  const lines: string[] = [];
  const orig = { log: console.log, warn: console.warn, info: console.info, error: console.error };
  for (const k of ['log', 'warn', 'info', 'error'] as const) console[k] = (...a: unknown[]) => lines.push(a.map(String).join(' '));
  try {
    const m = memoryStore([invited()]);
    const { d, sent } = deps(m);
    await requestMagicLink('szerk@pelda.hu', d);
    const code = sent[0]!.code;
    const ok = await redeemSignInCode('szerk@pelda.hu', code, d);
    const bad = await redeemSignInCode('szerk@pelda.hu', code, d);
    const raw = code.replace('-', '');
    for (const text of [...lines, sent[0]!.url, JSON.stringify(m.current()), JSON.stringify(ok), JSON.stringify(bad), ...m.commits]) {
      assert.ok(!text.includes(code) && !text.includes(raw), `the code leaked: ${text.slice(0, 80)}`);
    }
  } finally {
    Object.assign(console, orig);
  }
});

test('SC-3j normalisation: case, spaces, hyphens and Crockford look-alikes; garbage is null', () => {
  assert.equal(normalizeSignInCode('ab0c-1d2e'), 'AB0C1D2E');
  assert.equal(normalizeSignInCode(' abOc 1d2e '), 'AB0C1D2E');
  assert.equal(normalizeSignInCode('ABIC-LD2E'), 'AB1C1D2E');
  for (const bad of ['', 'ABCD', 'ABCD-EFGU', 'ABCDEFGHJ', null, undefined, 12345678, 'x'.repeat(100)]) {
    assert.equal(normalizeSignInCode(bad), null, String(bad));
  }
});

test('SC-3k a code is bound to the editor and the secret', () => {
  const a = issueSignInCode(SECRET, editor(), NOW);
  assert.notEqual(issueSignInCode(SECRET, editor({ id: 'e2' }), NOW), a);
  assert.notEqual(issueSignInCode(`${SECRET}x`, editor(), NOW), a);
  assert.notEqual(issueSignInCode(SECRET, editor({ signInCodeUses: 1 }), NOW), a);
  assert.equal(signInCodeMatches(SECRET, null, normalizeSignInCode(a), NOW, MAGIC_LINK_TTL_SECONDS), false);
  assert.throws(() => issueSignInCode('', editor(), NOW), /secret is empty/);
});

// ── D4: the editor field ────────────────────────────────────────────────────

test('SC-4 signInCodeUses: absent is fine, a valid value is kept, a broken one stops the document', () => {
  const doc = (e: Record<string, unknown>) => new TextEncoder().encode(JSON.stringify({ schema: 1, editors: [{ ...editor(), ...e }] }));
  assert.equal('signInCodeUses' in parseEditorsDoc(doc({}))!.editors[0]!, false);
  assert.equal(parseEditorsDoc(doc({ signInCodeUses: 2 })).editors[0]!.signInCodeUses, 2);
  for (const bad of [-1, 1.5, '2', null]) {
    assert.throws(() => parseEditorsDoc(doc({ signInCodeUses: bad })), EditorStoreInvalidError, String(bad));
  }
});
