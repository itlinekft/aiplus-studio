import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readFileSync } from 'node:fs';

import { ContentStoreConflictError, type ContentStore, type ContentVersion } from '../../content-store/contract.ts';
import { createMemoryAuditBackend } from '../audit/index.ts';
import { meghivoHash, meghivotKeres } from '../meghivo.ts';
import type { Editor, EditorRole, Subject } from '../types.ts';
import {
  MAX_INVITED_EDITORS,
  bareOrigin,
  editorDisplayNames,
  editorSummary,
  inviteColleague,
  linkOrigin,
  listEditors,
  listEditorsAnswer,
  listEditorsFor,
  reissueInvitation,
  revokeColleague,
  type InviteDeps,
} from './colleague-invite.ts';
import { MissingCapabilityError } from '../authz.ts';
import { AKCIO_HIBA_KODOK } from '../error-codes.ts';
import { createEditorStore, serializeEditorsDoc } from './store.ts';
import { stepUpFor } from './invite-step-up.ts';
import { createThrottle } from '../login-throttle.ts';
import { hashPassword } from '../password.ts';
import { studioToolSource } from '../mcp-register/__fixtures__/source.ts';

/*
 * SELFTEST — `invite-colleague` D2–D5, D7. The claims: only a human admin acts; the token appears only in the
 * returned link (never in the store, the audit, the log or the commit message); a re-issue kills the old link; the
 * last active admin stays; a refusal writes nothing.
 */

const NOW = new Date('2026-11-27T10:00:00.000Z');
const ORIGIN = 'https://studio.pelda.hu';

const editor = (over: Partial<Editor> = {}): Editor => ({
  id: 'admin-1',
  kind: 'human',
  email: 'admin@pelda.hu',
  displayName: 'Admin',
  role: 'admin',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

/**
 * `onCommit` runs before a commit lands; returning a list replaces the stored one underneath and makes that commit a
 * conflict (another admin wrote first), `'conflict'` refuses without a change, `'fail'` throws a plain store error.
 */
type CommitHook = (attempt: number) => readonly Editor[] | 'conflict' | 'fail' | undefined;

function memoryStore(initial: readonly Editor[], onCommit?: CommitHook) {
  let bytes = serializeEditorsDoc({ schema: 1, editors: initial });
  let n = 0;
  let attempts = 0;
  const messages: string[] = [];
  const store = {
    async read() {
      return { bytes, version: { oid: `h${n}` } as ContentVersion };
    },
    async list() {
      return [];
    },
    async head() {
      return { oid: `h${n}` };
    },
    async commit(writes: readonly { op: string; bytes?: Uint8Array }[], opts: { message: string }) {
      attempts += 1;
      const hook = onCommit?.(attempts);
      if (hook === 'fail') throw new Error('store down');
      if (hook === 'conflict') throw new ContentStoreConflictError(['content/editors.json']);
      if (hook !== undefined) {
        bytes = serializeEditorsDoc({ schema: 1, editors: hook });
        throw new ContentStoreConflictError(['content/editors.json']);
      }
      const put = writes.find((w) => w.op === 'put');
      if (put?.bytes !== undefined) bytes = put.bytes;
      messages.push(opts.message);
      n += 1;
      return { oid: `h${n}` };
    },
  };
  return { store: store as unknown as ContentStore, text: () => new TextDecoder().decode(bytes), commits: () => n, messages };
}

function setup(initial: readonly Editor[] = [editor()], subject: Subject = { editor: editor(), origin: 'human' }, onCommit?: CommitHook) {
  const mem = memoryStore(initial, onCommit);
  const backend = createMemoryAuditBackend();
  let token = 0;
  const deps: InviteDeps = {
    editors: createEditorStore(mem.store),
    subject,
    audit: { backend, now: () => NOW },
    origin: ORIGIN,
    now: () => NOW,
    newId: () => 'new-1',
    newToken: () => `T${String((token += 1)).padStart(42, '0')}`,
    // The step-up has its own tests (IC-21, `invite-step-up.test.ts`); here it lets every try through.
    stepUp: async () => 'ok',
  };
  return { mem, backend, deps };
}

/** Collects console.info / console.warn while `run` runs. */
async function capture<T>(run: () => Promise<T>): Promise<{ value: T; lines: string[] }> {
  const lines: string[] = [];
  const info = console.info;
  const warn = console.warn;
  console.info = (...a: unknown[]) => void lines.push(a.join(' '));
  console.warn = (...a: unknown[]) => void lines.push(a.join(' '));
  try {
    return { value: await run(), lines };
  } finally {
    console.info = info;
    console.warn = warn;
  }
}

test('IC-1 an admin invites a colleague: invited, hash + 7-day expiry stored, the link redeems once', async () => {
  const { mem, deps } = setup();
  const r = await inviteColleague(deps, { displayName: ' Anna ', email: 'anna@pelda.hu', role: 'szerkeszto' });
  assert.equal(r.ok, true, JSON.stringify(r));
  if (!r.ok) return;
  const token = new URL(r.link).searchParams.get('token')!;
  assert.equal(r.link, `${ORIGIN}/studio/meghivo/?token=${token}`);
  assert.equal(r.expiresAt, '2026-12-04T10:00:00.000Z');
  assert.deepEqual(r.editor, { id: 'new-1', displayName: 'Anna', email: 'anna@pelda.hu', role: 'szerkeszto', status: 'invited', invitationExpiresAt: r.expiresAt, invitationExpired: false });
  const stored = (JSON.parse(mem.text()) as { editors: Editor[] }).editors;
  assert.equal(stored[1]?.invite?.hash, meghivoHash(token));
  assert.equal(meghivotKeres(stored, token, NOW).ok, true);
});

test('IC-2 the token is never in the store, the audit, the log or the commit message; nor the e-mail in the log or audit', async () => {
  const { mem, backend, deps } = setup();
  const { value: r, lines } = await capture(() => inviteColleague(deps, { displayName: 'Anna', email: 'anna@pelda.hu', role: 'szerkeszto' }));
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const token = new URL(r.link).searchParams.get('token')!;
  const audit = JSON.stringify(await backend.list({}));
  for (const [where, text] of [
    ['store', mem.text()],
    ['audit', audit],
    ['log', lines.join('\n')],
    ['commit message', mem.messages.join('\n')],
  ] as const) {
    assert.equal(text.includes(token), false, `the token is in the ${where}`);
  }
  for (const [where, text] of [
    ['audit', audit],
    ['log', lines.join('\n')],
    ['commit message', mem.messages.join('\n')],
  ] as const) {
    assert.equal(text.includes('anna@pelda.hu'), false, `the e-mail is in the ${where}`);
  }
  assert.ok(audit.includes('editor.invite'));
});

for (const [name, subject] of [
  ['a machine subject with an admin token', { editor: editor(), origin: 'machine' }],
  ['a human publisher', { editor: editor({ role: 'publikalo' as EditorRole }), origin: 'human' }],
  ['a human editor', { editor: editor({ role: 'szerkeszto' as EditorRole }), origin: 'human' }],
] as const) {
  test(`IC-3 ${name} is refused, and nothing is written`, async () => {
    const { mem, deps } = setup([editor()], subject as Subject);
    assert.deepEqual(await inviteColleague(deps, { displayName: 'Anna', email: 'anna@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'not_allowed' });
    assert.deepEqual(await reissueInvitation(deps, { editorId: 'admin-1' }), { ok: false, error: 'not_allowed' });
    assert.deepEqual(await revokeColleague(deps, { editorId: 'admin-1' }), { ok: false, error: 'not_allowed' });
    assert.equal(mem.commits(), 0);
  });
}

test('IC-4 an active or revoked address is refused by name; bad input is refused before any write', async () => {
  const { mem, deps } = setup([editor(), editor({ id: 'r1', email: 'regi@pelda.hu', status: 'revoked', role: 'szerkeszto' })]);
  assert.deepEqual(await inviteColleague(deps, { displayName: 'A', email: 'ADMIN@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'editor_exists', editorId: 'admin-1' });
  assert.deepEqual(await inviteColleague(deps, { displayName: 'R', email: 'regi@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'editor_exists', editorId: 'r1' });
  assert.equal((await inviteColleague(deps, { displayName: '', email: 'x@pelda.hu', role: 'szerkeszto' })).ok, false);
  assert.deepEqual(await inviteColleague(deps, { displayName: 'X', email: 'nem-cim', role: 'szerkeszto' }), { ok: false, error: 'invalid_email' });
  assert.deepEqual(await inviteColleague(deps, { displayName: 'X', email: 'x@pelda.hu', role: 'owner' }), { ok: false, error: 'invalid_role' });
  assert.deepEqual(await inviteColleague(deps, { displayName: 'a\nb', email: 'x@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'invalid_name' });
  assert.equal(mem.commits(), 0);
});

test('IC-5 a re-issue gives a new link and the old one stops redeeming', async () => {
  const { mem, deps } = setup();
  const first = await inviteColleague(deps, { displayName: 'Anna', email: 'anna@pelda.hu', role: 'szerkeszto' });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  const again = await reissueInvitation(deps, { editorId: 'new-1' });
  assert.equal(again.ok, true, JSON.stringify(again));
  if (!again.ok) return;
  assert.equal(again.reissued, true);
  const oldToken = new URL(first.link).searchParams.get('token')!;
  const newToken = new URL(again.link).searchParams.get('token')!;
  assert.notEqual(oldToken, newToken);
  const stored = (JSON.parse(mem.text()) as { editors: Editor[] }).editors;
  assert.equal(meghivotKeres(stored, oldToken, NOW).ok, false, 'the old link still redeems');
  assert.equal(meghivotKeres(stored, newToken, NOW).ok, true);
  assert.deepEqual(await reissueInvitation(deps, { editorId: 'admin-1' }), { ok: false, error: 'not_invited', editorId: 'admin-1' });
  assert.deepEqual(await reissueInvitation(deps, { editorId: 'nincs' }), { ok: false, error: 'unknown_editor' });
});

test('IC-6 revoke ends an invited colleague; the last active admin is refused and nothing changes', async () => {
  const { mem, deps } = setup([editor(), editor({ id: 'e2', email: 'b@pelda.hu', role: 'szerkeszto', status: 'invited', invite: { hash: 'a'.repeat(64), expiresAt: '2026-12-01T00:00:00.000Z' } })]);
  const r = await revokeColleague(deps, { editorId: 'e2' });
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.editor.status, 'revoked');
  const before = mem.commits();
  assert.deepEqual(await revokeColleague(deps, { editorId: 'admin-1' }), { ok: false, error: 'last_active_admin', editorId: 'admin-1' });
  assert.equal(mem.commits(), before, 'a refused revoke committed');
  assert.deepEqual(await revokeColleague(deps, { editorId: 'nincs' }), { ok: false, error: 'unknown_editor' });
});

test('IC-7 at most MAX_INVITED_EDITORS open invitations; a re-issue is still allowed at the cap', async () => {
  const open = Array.from({ length: MAX_INVITED_EDITORS }, (_, i) =>
    editor({ id: `i${i}`, email: `i${i}@pelda.hu`, role: 'szerkeszto', status: 'invited', invite: { hash: 'a'.repeat(64), expiresAt: '2026-12-01T00:00:00.000Z' } }),
  );
  open[0] = { ...open[0]!, invite: { hash: 'a'.repeat(64), expiresAt: '2026-11-01T00:00:00.000Z' } }; // an expired one counts too
  const { deps } = setup([editor(), ...open]);
  assert.deepEqual(await inviteColleague(deps, { displayName: 'X', email: 'x@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'too_many_invitations' });
  assert.equal((await reissueInvitation(deps, { editorId: 'i0' })).ok, true);
});

test('IC-8 the link origin: configured wins, an own host is used, a forged host falls back to the site URL', () => {
  const own = ['studio.pelda.hu', 'pelda.hu'];
  assert.equal(linkOrigin({ configured: 'https://studio.pelda.hu/', requestHost: 'evil.test', ownHosts: own, siteUrl: 'https://pelda.hu' }), 'https://studio.pelda.hu');
  assert.equal(linkOrigin({ requestHost: 'Studio.Pelda.hu', ownHosts: own, siteUrl: 'https://pelda.hu' }), 'https://studio.pelda.hu');
  assert.equal(linkOrigin({ requestHost: 'evil.test', ownHosts: own, siteUrl: 'https://pelda.hu/' }), 'https://pelda.hu');
  // `sajatHostok()` gives bare names (no port): a dev server's host:port and an own host with a port still match.
  assert.equal(linkOrigin({ requestHost: 'localhost:3000', ownHosts: ['pelda.hu'], siteUrl: 'https://pelda.hu', allowLoopback: true }), 'http://localhost:3000');
  // On production a loopback host is not ours (security review L-2).
  assert.equal(linkOrigin({ requestHost: 'localhost:8080', ownHosts: ['pelda.hu'], siteUrl: 'https://pelda.hu' }), 'https://pelda.hu');
  assert.equal(linkOrigin({ requestHost: 'studio.pelda.hu:8443', ownHosts: own, siteUrl: 'https://pelda.hu' }), 'https://studio.pelda.hu:8443');
  assert.equal(linkOrigin({ requestHost: 'localhost.evil.test', ownHosts: own, siteUrl: 'https://pelda.hu' }), 'https://pelda.hu');
});

test('IC-9 the editor list carries no secret field', async () => {
  const secretive = editor({
    passwordHash: 'scrypt$secret',
    passwordSetAt: '2026-01-01T00:00:00.000Z',
    secrets: [{ id: 'k1', hash: 'h'.repeat(64), createdAt: 'c', expiresAt: 'x' }],
  });
  const invited = editor({ id: 'e2', email: 'b@pelda.hu', status: 'invited', invite: { hash: 'f'.repeat(64), expiresAt: '2026-11-01T00:00:00.000Z' } });
  const { deps } = setup([secretive, invited]);
  const list = await listEditors(deps.editors, NOW);
  const text = JSON.stringify(list);
  for (const bad of ['scrypt$secret', 'h'.repeat(64), 'f'.repeat(64), 'tokenVersion', 'secrets', 'passwordHash']) assert.equal(text.includes(bad), false, bad);
  assert.equal(list[1]?.invitationExpired, true);
  assert.deepEqual(Object.keys(editorSummary(secretive, NOW)).sort(), ['displayName', 'email', 'id', 'role', 'status']);
});

test('IC-10 the read tool lists editors to an admin (a connector subject too) and refuses every other role', async () => {
  const { deps } = setup([editor(), editor({ id: 'e2', email: 'b@pelda.hu', role: 'szerkeszto' })]);
  assert.equal((await listEditorsFor({ editor: editor(), origin: 'machine' }, deps.editors, NOW)).length, 2);
  for (const role of ['publikalo', 'szerkeszto', 'olvaso'] as const) {
    await assert.rejects(() => listEditorsFor({ editor: editor({ role }), origin: 'machine' }, deps.editors, NOW), MissingCapabilityError, role);
  }
});

test('IC-11 the form re-invites an invited address: audited as a re-issue of that record, the entered role and name win, the old link dies', async () => {
  const { mem, backend, deps } = setup();
  const first = await inviteColleague(deps, { displayName: 'Anna', email: 'anna@pelda.hu', role: 'publikalo' });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  const again = await inviteColleague({ ...deps, newId: () => 'new-2' }, { displayName: 'Anna Kiss', email: 'ANNA@pelda.hu', role: 'olvaso' });
  assert.equal(again.ok, true, JSON.stringify(again));
  if (!again.ok) return;
  assert.equal(again.reissued, true);
  assert.equal(again.editor.id, 'new-1');
  assert.equal(again.editor.role, 'olvaso', 'the role the admin just entered was dropped');
  assert.equal(again.editor.displayName, 'Anna Kiss');
  const stored = (JSON.parse(mem.text()) as { editors: Editor[] }).editors;
  assert.equal(stored.length, 2);
  assert.equal(stored[1]?.role, 'olvaso');
  assert.equal(meghivotKeres(stored, new URL(first.link).searchParams.get('token')!, NOW).ok, false, 'the old link still redeems');
  const entries = (await backend.list({})) as unknown as { action: string; resource: string }[];
  assert.deepEqual(
    [...new Set(entries.map((e) => `${e.action} ${e.resource}`))], // the audit writes an attempt and an outcome
    ['editor.invite editor/new-1', 'editor.invite-reissue editor/new-1'],
  );
  assert.ok(mem.messages.at(-1)?.includes('editor.invite-reissue'));
});

test('IC-12 a malformed pinned origin stops the action; a revoke of an unknown or non-string id writes and audits nothing', async () => {
  assert.throws(() => linkOrigin({ configured: 'studio.pelda.hu', ownHosts: [], siteUrl: 'https://pelda.hu' }), /bare http\(s\) origin/);
  assert.throws(() => linkOrigin({ configured: 'https://studio.pelda.hu/x?y=1', ownHosts: [], siteUrl: 'https://pelda.hu' }), /bare http\(s\) origin/);
  assert.equal(bareOrigin(' https://studio.pelda.hu/ '), 'https://studio.pelda.hu');
  const { mem, backend, deps } = setup();
  assert.deepEqual(await revokeColleague(deps, { editorId: 'nincs' }), { ok: false, error: 'unknown_editor' });
  assert.deepEqual(await revokeColleague(deps, { editorId: 42 as unknown as string }), { ok: false, error: 'unknown_editor' });
  assert.deepEqual(await inviteColleague(deps, { displayName: 1 as unknown as string, email: 'x@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'invalid_name' });
  assert.equal(mem.commits(), 0);
  assert.equal((await backend.list({})).length, 0);
});

test('IC-13 no admin link from the pane (security review H-1): an admin invite and an admin record\'s „Új link” are refused, nothing written', async () => {
  const invitedAdmin = editor({ id: 'a2', email: 'masik@pelda.hu', status: 'invited', invite: { hash: 'a'.repeat(64), expiresAt: '2026-12-01T00:00:00.000Z' } });
  const { mem, backend, deps } = setup([editor(), invitedAdmin]);
  assert.deepEqual(await inviteColleague(deps, { displayName: 'X', email: 'x@pelda.hu', role: 'admin' }), { ok: false, error: 'admin_not_from_pane' });
  assert.deepEqual(await reissueInvitation(deps, { editorId: 'a2' }), { ok: false, error: 'admin_not_from_pane', editorId: 'a2' });
  assert.deepEqual(await inviteColleague(deps, { displayName: 'M', email: 'masik@pelda.hu', role: 'admin' }), { ok: false, error: 'admin_not_from_pane' });
  assert.equal(mem.commits(), 0);
  assert.equal((await backend.list({})).length, 0);
  // The form may still lower an invited admin's role: the new link then grants that role only.
  const lowered = await inviteColleague(deps, { displayName: 'M', email: 'masik@pelda.hu', role: 'szerkeszto' });
  assert.equal(lowered.ok, true, JSON.stringify(lowered));
  if (lowered.ok) assert.equal(lowered.editor.role, 'szerkeszto');
});

const invitedEd = (id: string, over: Partial<Editor> = {}): Editor =>
  editor({ id, email: `${id}@pelda.hu`, role: 'szerkeszto', status: 'invited', invite: { hash: 'a'.repeat(64), expiresAt: '2026-12-01T00:00:00.000Z' }, ...over });

const tokenOf = (link: string): string => new URL(link).searchParams.get('token')!;

test('IC-14 no token, e-mail or hash in the log, audit or commit message on every path: re-issue, revoke, each refusal, a failed write', async () => {
  const { mem, backend, deps } = setup([editor(), invitedEd('i1'), editor({ id: 'a1', email: 'aktiv@pelda.hu', role: 'szerkeszto' })]);
  const tokens: string[] = [];
  const { lines } = await capture(async () => {
    const r1 = await reissueInvitation(deps, { editorId: 'i1' });
    if (r1.ok) tokens.push(tokenOf(r1.link));
    const r2 = await inviteColleague(deps, { displayName: 'I', email: 'i1@pelda.hu', role: 'olvaso' });
    if (r2.ok) tokens.push(tokenOf(r2.link));
    await inviteColleague(deps, { displayName: 'A', email: 'aktiv@pelda.hu', role: 'szerkeszto' }); // editor_exists
    await revokeColleague(deps, { editorId: 'admin-1' }); // last_active_admin
    await revokeColleague(deps, { editorId: 'a1' });
  });
  assert.equal(tokens.length, 2);
  const failing = setup([editor()], undefined, () => 'fail');
  const { lines: failLines } = await capture(() => inviteColleague(failing.deps, { displayName: 'F', email: 'fail@pelda.hu', role: 'szerkeszto' }).catch(() => null));
  const stored = (JSON.parse(mem.text()) as { editors: Editor[] }).editors;
  const hashes = stored.flatMap((e) => (e.invite ? [e.invite.hash] : []));
  const audit = JSON.stringify(await backend.list({})) + JSON.stringify(await failing.backend.list({}));
  const text = { log: [...lines, ...failLines].join('\n'), audit, 'commit message': mem.messages.join('\n') };
  for (const [where, t] of Object.entries(text)) {
    for (const secret of [...tokens, ...hashes, 'i1@pelda.hu', 'aktiv@pelda.hu', 'admin@pelda.hu', 'fail@pelda.hu']) {
      assert.equal(t.includes(secret), false, `${secret.slice(0, 12)}… is in the ${where}`);
    }
  }
  // Every refused or failed attempt is recorded as such, on a record id (D7).
  const outcomes = (await backend.list({})) as unknown as { action: string; resource: string; outcome: string }[];
  assert.ok(outcomes.some((e) => e.action === 'editor.revoke' && e.resource === 'editor/admin-1' && e.outcome === 'failed'));
  assert.ok(outcomes.some((e) => e.action === 'editor.invite-reissue' && e.resource === 'editor/i1' && e.outcome === 'ok'));
  assert.ok(outcomes.some((e) => e.action === 'editor.invite' && e.outcome === 'failed'), 'editor_exists left no failed attempt');
});

test('IC-15 the last-admin guard counts only ACTIVE admins: an invited or a revoked admin does not keep the site open', async () => {
  const { mem, deps } = setup([editor(), invitedEd('ia', { role: 'admin' }), editor({ id: 'ra', email: 'ra@pelda.hu', status: 'revoked' })]);
  assert.deepEqual(await revokeColleague(deps, { editorId: 'admin-1' }), { ok: false, error: 'last_active_admin', editorId: 'admin-1' });
  assert.equal(mem.commits(), 0);
  // With a second ACTIVE admin the first may go.
  const two = setup([editor(), editor({ id: 'admin-2', email: 'b@pelda.hu' })]);
  assert.equal((await revokeColleague(two.deps, { editorId: 'admin-1' })).ok, true);
  // Revoking twice answers `already`, without a write.
  const before = two.mem.commits();
  const again = await revokeColleague(two.deps, { editorId: 'admin-1' });
  assert.equal(again.ok && again.already, true);
  assert.equal(two.mem.commits(), before);
});

test('IC-16 the cap boundary: the 20th invitation is made, the 21st refused; a form re-invite at the cap still works', async () => {
  const nineteen = Array.from({ length: MAX_INVITED_EDITORS - 1 }, (_, i) => invitedEd(`i${i}`));
  const { deps } = setup([editor(), ...nineteen]);
  assert.equal((await inviteColleague(deps, { displayName: 'X', email: 'x@pelda.hu', role: 'szerkeszto' })).ok, true);
  assert.deepEqual(await inviteColleague({ ...deps, newId: () => 'new-2' }, { displayName: 'Y', email: 'y@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'too_many_invitations' });
  const re = await inviteColleague(deps, { displayName: 'I0', email: 'i0@pelda.hu', role: 'olvaso' });
  assert.equal(re.ok, true, JSON.stringify(re));
});

test('IC-17 a conflict retry re-checks on the fresh list: the address, the cap and the re-issue target', async () => {
  // (a) the address was invited underneath → the retry re-issues nothing for us: editor_exists, no link
  const a = setup([editor()], undefined, (n) => (n === 1 ? [editor(), invitedEd('mas', { email: 'anna@pelda.hu' })] : undefined));
  assert.deepEqual(await inviteColleague(a.deps, { displayName: 'Anna', email: 'anna@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'editor_exists', editorId: 'mas' });
  // (b) the 20th invitation appeared underneath → too_many_invitations
  const full = Array.from({ length: MAX_INVITED_EDITORS }, (_, i) => invitedEd(`i${i}`));
  const b = setup([editor(), ...full.slice(1)], undefined, (n) => (n === 1 ? [editor(), ...full] : undefined));
  assert.deepEqual(await inviteColleague(b.deps, { displayName: 'X', email: 'x@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'too_many_invitations' });
  // (c) the re-issue target was redeemed underneath → not_invited, it stays active with no new hash
  const c = setup([editor(), invitedEd('i1')], undefined, (n) => (n === 1 ? [editor(), editor({ id: 'i1', email: 'i1@pelda.hu', role: 'szerkeszto' })] : undefined));
  assert.deepEqual(await reissueInvitation(c.deps, { editorId: 'i1' }), { ok: false, error: 'not_invited', editorId: 'i1' });
  const after = (JSON.parse(c.mem.text()) as { editors: Editor[] }).editors.find((e) => e.id === 'i1');
  assert.equal(after?.status, 'active');
  assert.equal(after?.invite, undefined);
  //     … or replaced by another record → unknown_editor
  const d = setup([editor(), invitedEd('i1')], undefined, (n) => (n === 1 ? [editor(), invitedEd('i2', { email: 'i1@pelda.hu' })] : undefined));
  assert.equal((await reissueInvitation(d.deps, { editorId: 'i1' })).ok, false);
  // Retries exhausted: the call throws, and no link is returned.
  const e = setup([editor()], undefined, () => 'conflict');
  await assert.rejects(() => inviteColleague(e.deps, { displayName: 'X', email: 'x@pelda.hu', role: 'szerkeszto' }), ContentStoreConflictError);
  assert.equal(e.mem.commits(), 0);
});

test('IC-18 input boundaries: 80 code points pass and 81 fail (a non-BMP character counts once); e-mail 254 passes, 255 fails; spaces are trimmed', async () => {
  const { deps } = setup();
  const name80 = '😀' + 'a'.repeat(79);
  assert.equal((await inviteColleague(deps, { displayName: name80, email: 'n80@pelda.hu', role: 'szerkeszto' })).ok, true);
  assert.deepEqual(await inviteColleague(deps, { displayName: name80 + 'b', email: 'n81@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'invalid_name' });
  const at = (len: number) => `${'e'.repeat(len - '@pelda.hu'.length)}@pelda.hu`;
  assert.equal(at(254).length, 254);
  assert.equal((await inviteColleague({ ...deps, newId: () => 'new-2' }, { displayName: 'E', email: at(254), role: 'szerkeszto' })).ok, true);
  assert.deepEqual(await inviteColleague(deps, { displayName: 'E', email: at(255), role: 'szerkeszto' }), { ok: false, error: 'invalid_email' });
  assert.deepEqual(await inviteColleague(deps, { displayName: 'E', email: '', role: 'szerkeszto' }), { ok: false, error: 'invalid_email' });
  const spaced = await inviteColleague({ ...deps, newId: () => 'new-3' }, { displayName: ' S ', email: '  s@pelda.hu ', role: 'szerkeszto' });
  assert.equal(spaced.ok && spaced.editor.email, 's@pelda.hu');
});

test('IC-19 studio_list_editors answers through listEditorsAnswer: an admin gets the closed list and a next step, an editor is refused', async () => {
  const { deps } = setup([editor({ passwordHash: 'scrypt$x' }), invitedEd('i1')]);
  const answer = await listEditorsAnswer({ editor: editor(), origin: 'machine' }, deps.editors, 'NEXT', NOW);
  assert.equal(answer.ok, true);
  assert.equal(answer.nextStep, 'NEXT');
  assert.equal(answer.editors.length, 2);
  assert.equal(JSON.stringify(answer).includes('scrypt$x'), false);
  await assert.rejects(() => listEditorsAnswer({ editor: editor({ role: 'szerkeszto' }), origin: 'machine' }, deps.editors, 'NEXT', NOW), MissingCapabilityError);
  // The route's handler calls the gated answer, never the ungated list (a swap would list everyone to any editor).
  const block = studioToolSource('studio_list_editors');
  assert.ok(block.includes('listEditorsAnswer('), 'the tool does not call listEditorsAnswer');
  assert.equal(/\blistEditors\(/.test(block), false, 'the tool calls the ungated listEditors');
});

test('IC-20 every refusal code has hu and en pane copy, is registered, and the pane knows it', () => {
  const codes = ['not_allowed', 'invalid_name', 'invalid_email', 'invalid_role', 'admin_not_from_pane', 'editor_exists', 'not_invited', 'unknown_editor', 'last_active_admin', 'too_many_invitations', 'wrong_password', 'password_required'] as const;
  const src = readFileSync(new URL('./colleague-invite.ts', import.meta.url), 'utf8');
  const union = src.slice(src.indexOf('export type InviteErrorCode'), src.indexOf(';', src.indexOf('export type InviteErrorCode')));
  assert.deepEqual([...union.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort(), [...codes].sort(), 'the test list drifted from InviteErrorCode');
  const panel = readFileSync(new URL('../../../components/studio/editors-panel.tsx', import.meta.url), 'utf8');
  for (const lang of ['hu', 'en']) {
    const cat = JSON.parse(readFileSync(new URL(`../../../../messages/mag/${lang}.json`, import.meta.url), 'utf8')) as { studio: { editors: { error: Record<string, string> } } };
    for (const code of codes) {
      assert.ok(cat.studio.editors.error[code], `${lang} studio.editors.error.${code} missing`);
      if (lang === 'hu') {
        assert.ok((AKCIO_HIBA_KODOK as readonly string[]).includes(code), `${code} not in AKCIO_HIBA_KODOK`);
        assert.ok(panel.includes(`'${code}'`), `${code} not in the pane's KNOWN_ERRORS`);
      }
    }
  }
});

test('IC-21 every link needs the admin\'s own password; a refusal writes nothing, is audited as failed and never carries the password', async () => {
  const PASSWORD = 'Helyes-Jelszo-2026';
  const hash = await hashPassword(PASSWORD);
  const throttle = createThrottle({ mode: 'memory', limit: 50, windowSeconds: 300 });
  const { mem, backend, deps: base } = setup([editor({ passwordHash: hash }), invitedEd('i1')]);
  const deps = { ...base, stepUp: stepUpFor({ editorId: 'admin-1', passwordHash: hash, throttle }) };
  const { value: wrong, lines } = await capture(() => inviteColleague(deps, { displayName: 'Anna', email: 'anna@pelda.hu', role: 'szerkeszto', password: 'rossz-jelszo' }));
  assert.deepEqual(wrong, { ok: false, error: 'wrong_password' });
  assert.deepEqual(await inviteColleague(deps, { displayName: 'Anna', email: 'anna@pelda.hu', role: 'szerkeszto' }), { ok: false, error: 'wrong_password' });
  assert.deepEqual(await reissueInvitation(deps, { editorId: 'i1', password: 'rossz-jelszo' }), { ok: false, error: 'wrong_password', editorId: 'i1' });
  assert.equal(mem.commits(), 0);
  const failed = ((await backend.list({})) as unknown as { action: string; outcome: string }[]).filter((e) => e.outcome === 'failed');
  assert.ok(failed.some((e) => e.action === 'editor.invite') && failed.some((e) => e.action === 'editor.invite-reissue'), 'a refused step-up was not audited');
  const ok = await inviteColleague(deps, { displayName: 'Anna', email: 'anna@pelda.hu', role: 'szerkeszto', password: PASSWORD });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal((await reissueInvitation(deps, { editorId: 'i1', password: PASSWORD })).ok, true);
  // Revoke asks for no password.
  assert.equal((await revokeColleague({ ...deps, stepUp: undefined }, { editorId: 'i1' })).ok, true);
  const outside = { log: lines.join('\n'), audit: JSON.stringify(await backend.list({})), 'commit message': mem.messages.join('\n') };
  for (const [where, text] of Object.entries(outside)) {
    for (const secret of [PASSWORD, 'rossz-jelszo', hash]) assert.equal(text.includes(secret), false, `a password or the hash is in the ${where}`);
  }
  assert.equal(mem.text().includes(PASSWORD), false, 'the password is in the store');
});

test('IC-22 no password set → password_required; no step-up wired → the call throws and makes no link', async () => {
  const { mem, deps: base } = setup();
  const throttle = createThrottle({ mode: 'memory', limit: 5, windowSeconds: 300 });
  const none = { ...base, stepUp: stepUpFor({ editorId: 'admin-1', passwordHash: undefined, throttle }) };
  assert.deepEqual(await inviteColleague(none, { displayName: 'A', email: 'a@pelda.hu', role: 'szerkeszto', password: 'barmi' }), { ok: false, error: 'password_required' });
  await assert.rejects(() => inviteColleague({ ...base, stepUp: undefined }, { displayName: 'A', email: 'a@pelda.hu', role: 'szerkeszto', password: 'x' }), /no step-up check is wired/);
  assert.equal(mem.commits(), 0);
});

test('studio-ui-gaps D3 editorDisplayNames: only the asked ids, only the display name, an unknown id is absent', async () => {
  const store = createEditorStore(
    memoryStore([
      editor({ id: 'admin-1', displayName: 'Admin Anna', email: 'admin@pelda.hu' }),
      editor({ id: 'ed-2', displayName: 'Szerkesztő Béla', email: 'bela@pelda.hu', role: 'szerkeszto' }),
      editor({ id: 'ed-3', displayName: 'Harmadik Cili', email: 'cili@pelda.hu', role: 'olvaso' }),
    ]).store,
  );
  const names = await editorDisplayNames(store, ['ed-2', 'ismeretlen', 'admin-1']);
  assert.deepEqual([...names.entries()].sort(), [['admin-1', 'Admin Anna'], ['ed-2', 'Szerkesztő Béla']]);
  assert.equal(names.has('ed-3'), false, 'an id nobody asked for stays out');
  assert.equal(names.has('ismeretlen'), false, 'an unknown id is absent, never an invented name');
  assert.ok(!JSON.stringify([...names]).includes('@'), 'no e-mail address comes back');
  assert.equal((await editorDisplayNames(store, [])).size, 0);
});
