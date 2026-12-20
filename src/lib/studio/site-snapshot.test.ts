import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  ContentHistoryTruncatedError,
  ContentStoreConflictError,
  ContentStoreOutcomeUnknownError,
  type ContentStore,
  type ContentVersion,
  type ContentWrite,
} from '../content-store/contract.ts';
import { TESZT_TAR, TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';
import { failingWrites, githubInternalError } from './__fixtures__/store-host-error.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import {
  RESTORE_MAX_CHANGES,
  SNAPSHOTS_PREFIX,
  createSiteSnapshot,
  diffSiteTrees,
  isSnapshotId,
  inSiteScope,
  listSiteSnapshots,
  parseSnapshot,
  restoreSiteSnapshot,
  siteDocKind,
  snapshotId,
  snapshotKey,
  type SnapshotDeps,
} from './site-snapshot.ts';
import { mcpNext } from './mcp-copy.ts';
import { createSiteSnapshotAnswer, listSiteSnapshotsAnswer, restoreSiteSnapshotAnswer } from './site-snapshot-mcp.ts';
import type { Subject } from './types.ts';

// The retired subscription-lock variable (`studio-no-licence`): set on purpose to prove it changes nothing. A computed
// key, so the env gate does not count it as a read the env contract must list.
const RETIRED_LOCK_VAR = ['STUDIO', 'ELOFIZETES'].join('_');

// `r2-site-snapshot` 3.3 — the snapshot core on an in-memory, git-like store: every commit keeps its whole tree, so
// `history.treeAt` / `readAt` behave like the git store's. Invented data, plus core fixture pages for the page
// validator (skipped where the fixture store is not shipped). No tenant-owned file is read.

const enc = (d: unknown) => new TextEncoder().encode(JSON.stringify(d));
const dec = (b: Uint8Array) => new TextDecoder().decode(b);
const blobId = (b: Uint8Array) => createHash('sha1').update(b).digest('hex');

function memoryGitStore(initial: Record<string, unknown>) {
  const commits = new Map<string, Map<string, Uint8Array>>();
  const messages: string[] = [];
  let n = 0;
  const newOid = () => createHash('sha1').update(`commit-${n++}`).digest('hex');
  let head = newOid();
  commits.set(head, new Map(Object.entries(initial).map(([k, v]) => [k, enc(v)])));
  const files = () => commits.get(head)!;
  const changedBetween = (a: string, b: string) => {
    const fa = commits.get(a)!;
    const fb = commits.get(b)!;
    const out = new Set<string>();
    for (const k of new Set([...fa.keys(), ...fb.keys()])) {
      const x = fa.get(k);
      const y = fb.get(k);
      if (x === undefined || y === undefined || dec(x) !== dec(y)) out.add(k);
    }
    return out;
  };
  const store: ContentStore = {
    async read(path) {
      const b = files().get(path);
      return b === undefined ? null : { bytes: b, version: { oid: head } };
    },
    async list(prefix) {
      return [...files().keys()].filter((k) => k.startsWith(prefix)).sort();
    },
    async head() {
      return { oid: head };
    },
    async commit(writes: readonly ContentWrite[], options): Promise<ContentVersion> {
      if (options.expectedVersion && options.expectedVersion.oid !== head) {
        const changed = changedBetween(options.expectedVersion.oid, head);
        const protectedPaths = [...writes.map((w) => w.path), ...(options.dependentPaths ?? [])];
        const contended = protectedPaths.filter((p) => changed.has(p));
        // Like the git store: a strict write takes no technical retry.
        if (contended.length > 0 || options.strict) throw new ContentStoreConflictError(contended);
      }
      const next = new Map(files());
      for (const w of writes) {
        if (w.op === 'put') next.set(w.path, w.bytes);
        else next.delete(w.path);
      }
      head = newOid();
      commits.set(head, next);
      messages.push(options.message);
      return { oid: head };
    },
    history: {
      async versionsOf() {
        throw new Error('not used by the site snapshot');
      },
      async readAt(key, oid) {
        const c = commits.get(oid);
        if (c === undefined) throw new Error('no such commit');
        return c.get(key) ?? null;
      },
      async treeAt(oid) {
        const c = commits.get(oid);
        if (c === undefined) throw new Error('no such commit');
        return new Map([...c].map(([k, b]) => [k, blobId(b)]));
      },
    },
  };
  /** Another editor's write, outside the snapshot code. */
  const write = (key: string, value: unknown | null) => {
    const next = new Map(files());
    if (value === null) next.delete(key);
    else next.set(key, enc(value));
    head = newOid();
    commits.set(head, next);
  };
  const json = (key: string) => {
    const b = files().get(key);
    return b === undefined ? undefined : JSON.parse(dec(b));
  };
  return { store, write, json, messages, commitCount: () => commits.size, keys: () => [...files().keys()].sort(), dropCommit: (oid: string) => commits.delete(oid) };
}

const subject = (role: 'admin' | 'szerkeszto' | 'olvaso'): Subject => ({
  origin: 'human',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role, status: 'active', tokenVersion: 1, secrets: [] },
});

let clock = Date.parse('2026-11-29T10:00:00Z');
const deps = (store: ContentStore, role: 'admin' | 'szerkeszto' | 'olvaso' = 'admin') => {
  const audit = createMemoryAuditBackend();
  const f: SnapshotDeps = { store, subject: subject(role), audit: { backend: audit }, now: () => new Date((clock += 1000)) };
  return { f, audit };
};

const NAV = { v: 1, entries: [] };
const BASE: Record<string, unknown> = {
  'nav.hu.json': NAV,
  'sarokkartya.json': { alap: null },
  'editors.json': { editors: [{ id: 'e-1', role: 'admin' }] },
  'integrations.json': { analytics: false },
  'social-posztok/p1.json': { status: 'draft' },
  'media/kep1.json': { alt: 'Egy műhely' },
};

test('3.1 the scope is a closed list: site content in, editors, settings, social posts and the records out', () => {
  for (const key of [
    'pages/a.hu.json',
    'pages-draft/a.hu.json',
    'pages-archive/a.hu.draft.json',
    'articles/x.json',
    'articles-draft/x.json',
    'articles-archive/x.json',
    'nav.hu.json',
    'ceg.json',
    'oldal-keret.hu.json',
    'oldal-keret-draft.en.json',
    'sarokkartya.json',
    'sarokkartyak/excel.hu.json',
    'media/kep1.json',
  ]) {
    assert.ok(inSiteScope(key), key);
  }
  for (const key of [
    'editors.json',
    'Editors.json',
    'integrations.json',
    'kereso.json',
    'oldal.json',
    'design/elo.json',
    'marka/marka.json',
    'social-posztok/p1.json',
    'szabalyok/irany.json',
    'ceg-javaslat.json',
    'site-snapshots/20261129-100000-abcdef1.json',
    'pages/sub/deeper.hu.json',
    'pages/a.hu.txt',
  ]) {
    assert.equal(siteDocKind(key), null, key);
  }
});

test('3.1 a record is a closed shape; anything else is not a record', () => {
  const ok = { v: 1, id: '20261129-100000-abcdef1', name: 'próba', oid: 'abcdef1234', at: '2026-11-29T10:00:00.000Z', kind: 'manual' };
  assert.deepEqual(parseSnapshot(enc(ok)), ok);
  assert.equal(parseSnapshot(enc({ ...ok, extra: 1 })), null);
  assert.equal(parseSnapshot(enc({ ...ok, kind: 'auto' })), null);
  assert.equal(parseSnapshot(enc({ ...ok, id: '../editors' })), null);
  assert.equal(parseSnapshot(enc({ ...ok, name: '' })), null);
  assert.equal(parseSnapshot(new TextEncoder().encode('{nem json')), null);
  assert.equal(snapshotId(new Date('2026-11-29T10:00:00Z'), 'ABCDEF1234'), '20261129-100000-abcdef1');
});

// `studio-ui-gaps-minors` 4.4: the person reads Budapest time; the record and the answer's `at` stay ISO.
test('4.4 the created message and the plan warning show the snapshot time in Budapest, not a UTC ISO string', async () => {
  const m = memoryGitStore(BASE);
  const { f } = deps(m.store);
  // 19:37 UTC on a winter day is 20:37 in Budapest.
  const snap = await createSiteSnapshot({ ...f, now: () => new Date('2026-12-19T19:37:00Z') }, { name: 'este' });
  assert.ok(snap.ok);
  assert.equal(snap.snapshot.at, '2026-12-19T19:37:00.000Z', 'the data field is unchanged');
  assert.match(snap.message, /ideje 2026\. 12\. 19\. 20:37\./);
  assert.doesNotMatch(snap.message, /\dT\d\d:\d\d|\dZ\b/);
  m.write('media/kep1.json', { alt: 'Átírt leírás' });
  const plan = await restoreSiteSnapshot(f, { id: snap.snapshot.id });
  assert.ok(plan.ok && plan.phase === 'plan');
  assert.match(plan.warning, /„este”, ideje 2026\. 12\. 19\. 20:37\.$/);
  assert.doesNotMatch(plan.warning, /\dT\d\d:\d\d|\dZ\b/);
});

test('3.1 create writes one record naming the head, changes no site content, and is audited', async () => {
  const m = memoryGitStore(BASE);
  const before = (await m.store.head()).oid;
  const { f, audit } = deps(m.store);
  const r = await createSiteSnapshot(f, { name: '  karácsony előtt  ' });
  assert.ok(r.ok);
  assert.equal(r.snapshot.name, 'karácsony előtt');
  const keys = m.keys().filter((k) => k.startsWith(SNAPSHOTS_PREFIX));
  assert.equal(keys.length, 1);
  assert.equal(m.json(keys[0]!).oid, before);
  for (const k of Object.keys(BASE)) assert.deepEqual(m.json(k), BASE[k]);
  const entries = audit.entries;
  assert.ok(entries.some((e) => e.action === 'site.snapshot' && e.outcome === 'ok'));
  assert.equal(createSiteSnapshotAnswer(r).nextStep !== undefined, true);
});

test('3.1 a bad name is refused and nothing is written', async () => {
  const m = memoryGitStore(BASE);
  const { f } = deps(m.store);
  const count = m.commitCount();
  for (const name of ['   ', 'x'.repeat(81), 'két\nsor']) {
    const r = await createSiteSnapshot(f, { name });
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.error, 'snapshot_name_invalid');
  }
  assert.equal(m.commitCount(), count);
});

test('3.1 a reader cannot take a snapshot', async () => {
  const m = memoryGitStore(BASE);
  const { f } = deps(m.store, 'olvaso');
  const r = await createSiteSnapshot(f, { name: 'próba' });
  assert.equal(!r.ok && r.error, 'nincs_jogosultsag');
});

test('3.1 the list is newest first, pages, and skips a malformed record', async () => {
  const m = memoryGitStore(BASE);
  const { f } = deps(m.store);
  for (const name of ['első', 'második', 'harmadik']) assert.ok((await createSiteSnapshot(f, { name })).ok);
  m.write(`${SNAPSHOTS_PREFIX}20200101-000000-0000000.json`, { v: 1, name: 'hamis' });
  const r = await listSiteSnapshots(m.store, { limit: 2 });
  assert.ok(r.ok);
  assert.deepEqual(r.snapshots.map((s) => s.name), ['harmadik', 'második']);
  assert.equal(r.more, true);
  assert.equal(r.skipped, 1);
  const p2 = await listSiteSnapshots(m.store, { limit: 2, page: 2 });
  assert.ok(p2.ok);
  assert.deepEqual(p2.snapshots.map((s) => s.name), ['első']);
  assert.equal(p2.more, false);
  assert.ok(listSiteSnapshotsAnswer(r).nextStep);
});

test('3.1 / D7 a store without history refuses every operation with nincs_elozmeny_tar', async () => {
  const m = memoryGitStore(BASE);
  const noHistory: ContentStore = { read: m.store.read, list: m.store.list, head: m.store.head, commit: m.store.commit };
  const { f } = deps(noHistory);
  const a = await createSiteSnapshot(f, { name: 'próba' });
  const b = await listSiteSnapshots(noHistory, {});
  const c = await restoreSiteSnapshot(f, { id: '20261129-100000-abcdef1' });
  for (const r of [a, b, c]) assert.equal(!r.ok && r.error, 'nincs_elozmeny_tar');
});

test('3.2 diffSiteTrees: restore, addBack, remove, only in scope', () => {
  const today = new Map([
    ['nav.hu.json', 'n2'],
    ['media/a.json', 'm1'],
    ['media/new.json', 'x'],
    ['editors.json', 'e2'],
  ]);
  const then = new Map([
    ['nav.hu.json', 'n1'],
    ['media/a.json', 'm1'],
    ['media/gone.json', 'g'],
    ['editors.json', 'e1'],
  ]);
  assert.deepEqual(diffSiteTrees(today, then), [
    { key: 'media/gone.json', kind: 'image', change: 'addBack', layer: 'live' },
    { key: 'media/new.json', kind: 'image', change: 'remove', layer: 'live' },
    { key: 'nav.hu.json', kind: 'menu', change: 'restore', layer: 'live' },
  ]);
});

test('3.2b each change names its layer: a published page is live, a draft is draft, an archived one is archive', () => {
  const today = new Map([
    ['pages/rolunk.hu.json', 'p2'],
    ['pages-draft/rolunk.hu.json', 'd2'],
    ['pages-archive/regi.hu.json', 'a2'],
    ['articles-draft/hir.hu.json', 'h2'],
    ['oldal-keret-draft.hu.json', 'k2'],
    ['oldal-keret.hu.json', 'k1'],
  ]);
  const then = new Map([
    ['pages/rolunk.hu.json', 'p1'],
    ['pages-draft/rolunk.hu.json', 'd1'],
    ['pages-archive/regi.hu.json', 'a1'],
    ['articles-draft/hir.hu.json', 'h1'],
    ['oldal-keret-draft.hu.json', 'k1'],
    ['oldal-keret.hu.json', 'k0'],
  ]);
  const layers = Object.fromEntries(diffSiteTrees(today, then).map((c) => [c.key, c.layer]));
  assert.deepEqual(layers, {
    'articles-draft/hir.hu.json': 'draft',
    'oldal-keret-draft.hu.json': 'draft',
    'oldal-keret.hu.json': 'live',
    'pages-archive/regi.hu.json': 'archive',
    'pages-draft/rolunk.hu.json': 'draft',
    'pages/rolunk.hu.json': 'live',
  });
});

/** A snapshot, then later edits by others: the in-scope ones a restore should undo, the out-of-scope ones it must keep. */
async function scenario(extra: Record<string, unknown> = {}) {
  const m = memoryGitStore({ ...BASE, ...extra });
  const { f, audit } = deps(m.store);
  const snap = await createSiteSnapshot(f, { name: 'karácsony előtt' });
  assert.ok(snap.ok);
  m.write('media/kep1.json', { alt: 'Átírt leírás' });
  m.write('media/kep2.json', { alt: 'Új kép' });
  m.write('sarokkartya.json', null);
  m.write('editors.json', { editors: [{ id: 'e-1', role: 'admin' }, { id: 'e-2', role: 'szerkeszto' }] });
  m.write('integrations.json', { analytics: true });
  m.write('social-posztok/p1.json', { status: 'sent' });
  return { m, f, audit, id: snap.snapshot.id };
}

test('3.2 the plan phase writes nothing, lists the in-scope changes and carries the server warning', async () => {
  const { m, f, id } = await scenario();
  const count = m.commitCount();
  const r = await restoreSiteSnapshot(f, { id });
  assert.ok(r.ok && r.phase === 'plan');
  assert.equal(m.commitCount(), count);
  assert.deepEqual(
    r.changes.map((c) => [c.key, c.change]),
    [
      ['media/kep1.json', 'restore'],
      ['media/kep2.json', 'remove'],
      ['sarokkartya.json', 'addBack'],
    ],
  );
  assert.ok(!r.changes.some((c) => ['editors.json', 'integrations.json', 'social-posztok/p1.json'].includes(c.key)));
  assert.match(r.warning, /élő oldal/);
  assert.match(r.warning, /karácsony előtt/);
  // The checker's major (plan review): the scheduled go-lives return to the snapshot's, and the warning says so.
  assert.match(r.warning, /ütemezett megjelenések/);
  assert.match(r.warning, /visszavonható/);
  // The breaker's major: the publish checks are not re-run, and the warning says so.
  assert.match(r.warning, /közzétételi ellenőrzéseket nem futtatja le újra/);
  assert.equal('live' in restoreSiteSnapshotAnswer(r), false, 'a plan writes nothing, so it says nothing about live');
});

test('3.2 the apply restores in one commit, keeps out-of-scope state, adds the before-restore snapshot, and is audited', async () => {
  const { m, f, audit, id } = await scenario();
  const plan = await restoreSiteSnapshot(f, { id });
  assert.ok(plan.ok && plan.phase === 'plan');
  const count = m.commitCount();
  const r = await restoreSiteSnapshot(f, { id, planId: plan.planId });
  assert.ok(r.ok && r.phase === 'applied', JSON.stringify(r));
  // The applied answer repeats the plan's list with each `layer`, the measured state Claude names.
  assert.deepEqual(
    r.changes.map((c) => [c.key, c.change, c.layer]),
    plan.changes.map((c) => [c.key, c.change, c.layer]),
  );
  assert.equal(m.commitCount(), count + 1);
  assert.deepEqual(m.json('media/kep1.json'), { alt: 'Egy műhely' });
  assert.equal(m.json('media/kep2.json'), undefined);
  assert.deepEqual(m.json('sarokkartya.json'), { alap: null });
  // Out of scope: kept as they are today.
  assert.equal(m.json('editors.json').editors.length, 2);
  assert.deepEqual(m.json('integrations.json'), { analytics: true });
  assert.deepEqual(m.json('social-posztok/p1.json'), { status: 'sent' });
  const before = m.json(snapshotKey(r.beforeRestore.id));
  assert.equal(before.kind, 'before-restore');
  assert.equal(before.restoredFrom, id);
  assert.match(m.messages.at(-1)!, /visszaállítva/);
  assert.ok(audit.entries.some((e) => e.action === 'site.restore' && e.tervAzonosito === plan.planId));
  assert.equal(restoreSiteSnapshotAnswer(r).live, true);
});

test('3.2 the restore is undone by restoring the before-restore snapshot', async () => {
  const { m, f, id } = await scenario();
  const changedState = { kep1: m.json('media/kep1.json'), kep2: m.json('media/kep2.json'), kartya: m.json('sarokkartya.json') };
  const plan = await restoreSiteSnapshot(f, { id });
  assert.ok(plan.ok && plan.phase === 'plan');
  const applied = await restoreSiteSnapshot(f, { id, planId: plan.planId });
  assert.ok(applied.ok && applied.phase === 'applied');
  const undoPlan = await restoreSiteSnapshot(f, { id: applied.beforeRestore.id });
  assert.ok(undoPlan.ok && undoPlan.phase === 'plan');
  const undone = await restoreSiteSnapshot(f, { id: applied.beforeRestore.id, planId: undoPlan.planId });
  assert.ok(undone.ok && undone.phase === 'applied');
  assert.deepEqual(m.json('media/kep1.json'), changedState.kep1);
  assert.deepEqual(m.json('media/kep2.json'), changedState.kep2);
  assert.equal(m.json('sarokkartya.json'), changedState.kartya);
  // Both snapshots and both automatic records survive every restore.
  assert.equal(m.keys().filter((k) => k.startsWith(SNAPSHOTS_PREFIX)).length, 3);
});

test('3.2 a second apply with the same plan id is stale, and nothing more is written', async () => {
  const { m, f, id } = await scenario();
  const plan = await restoreSiteSnapshot(f, { id });
  assert.ok(plan.ok && plan.phase === 'plan');
  assert.ok((await restoreSiteSnapshot(f, { id, planId: plan.planId })).ok);
  const count = m.commitCount();
  const again = await restoreSiteSnapshot(f, { id, planId: plan.planId });
  // After the restore the site matches: nothing to restore, no plan, no write.
  assert.ok(again.ok && again.phase === 'unchanged');
  assert.equal(m.commitCount(), count);
});

test('3.2 an edit after the plan makes the plan id stale, with a new plan, and nothing is written', async () => {
  const { m, f, id } = await scenario();
  const plan = await restoreSiteSnapshot(f, { id });
  assert.ok(plan.ok && plan.phase === 'plan');
  m.write('media/kep1.json', { alt: 'Még egyszer átírva' });
  const count = m.commitCount();
  const r = await restoreSiteSnapshot(f, { id, planId: plan.planId });
  assert.equal(!r.ok && r.error, 'elavult-terv');
  assert.ok(!r.ok && r.plan !== undefined && r.plan.planId !== plan.planId);
  assert.equal(m.commitCount(), count);
});

test('3.2 a document created after the plan is a new diff: the old plan id is stale', async () => {
  const { m, f, id } = await scenario();
  const plan = await restoreSiteSnapshot(f, { id });
  assert.ok(plan.ok && plan.phase === 'plan');
  m.write('media/kep3.json', { alt: 'Harmadik' });
  const r = await restoreSiteSnapshot(f, { id, planId: plan.planId });
  assert.equal(!r.ok && r.error, 'elavult-terv');
  assert.ok(!r.ok && r.plan!.changes.some((c) => c.key === 'media/kep3.json' && c.change === 'remove'));
});

test('3.2 an editor without content.publish is refused at the plan and at the apply, and nothing is written', async () => {
  const { m, f: admin, id } = await scenario();
  const plan = await restoreSiteSnapshot(admin, { id });
  assert.ok(plan.ok && plan.phase === 'plan');
  const { f } = deps(m.store, 'szerkeszto');
  const count = m.commitCount();
  assert.equal(((await restoreSiteSnapshot(f, { id })) as { error?: string }).error, 'nincs_jogosultsag');
  const r = await restoreSiteSnapshot(f, { id, planId: plan.planId });
  assert.equal(!r.ok && r.error, 'nincs_jogosultsag');
  assert.equal(m.commitCount(), count);
});

test('3.1 a record id taken in the same second on the same commit gets a suffix; no record is replaced', async () => {
  const m = memoryGitStore(BASE);
  const { f } = deps(m.store);
  const at = new Date('2026-12-01T08:00:00Z');
  // A record already sits at the id this call will take (as a before-restore record of the same anchor could).
  m.write('media/elotte.json', { alt: 'a fej mozdul' });
  const head = (await m.store.head()).oid;
  const taken = snapshotId(at, head);
  const blocker = { v: 1, id: taken, name: 'ütköző', oid: head, at: at.toISOString(), kind: 'manual' };
  // Written without moving the head: the memory store's `write` always commits, so build the record into the same tree.
  const store: ContentStore = {
    ...m.store,
    async read(path) {
      return path === snapshotKey(taken) ? { bytes: enc(blocker), version: { oid: head } } : m.store.read(path);
    },
  };
  const r = await createSiteSnapshot({ ...f, store, now: () => at }, { name: 'második' });
  assert.ok(r.ok);
  assert.equal(r.snapshot.id, `${taken}-2`);
});
test('3.2 an unknown or malformed id is snapshot_not_found', async () => {
  const { f } = await scenario();
  assert.equal(((await restoreSiteSnapshot(f, { id: '20201231-000000-0000000' })) as { error?: string }).error, 'snapshot_not_found');
  const bad = (await restoreSiteSnapshot(f, { id: '../editors' })) as { error?: string; message?: string };
  assert.equal(bad.error, 'snapshot_not_found');
  // Principle 6: the refusal names the way out and never echoes the request.
  assert.ok(!bad.message!.includes('editors'));
  assert.equal(isSnapshotId('../editors'), false);
});

test('3.2 a snapshot whose commit is gone is snapshot_unreachable, and nothing is written', async () => {
  const { m, f, id } = await scenario();
  m.dropCommit(m.json(snapshotKey(id)).oid);
  const count = m.commitCount();
  const r = await restoreSiteSnapshot(f, { id });
  assert.equal(!r.ok && r.error, 'snapshot_unreachable');
  assert.equal(m.commitCount(), count);
});

test('3.2 a site that already matches gives no plan', async () => {
  const m = memoryGitStore(BASE);
  const { f } = deps(m.store);
  const snap = await createSiteSnapshot(f, { name: 'most' });
  assert.ok(snap.ok);
  const r = await restoreSiteSnapshot(f, { id: snap.snapshot.id });
  assert.ok(r.ok && r.phase === 'unchanged');
});

test('3.2 more changes than the cap are refused with snapshot_too_large', async () => {
  const m = memoryGitStore(BASE);
  const { f } = deps(m.store);
  const snap = await createSiteSnapshot(f, { name: 'kevés kép' });
  assert.ok(snap.ok);
  for (let i = 0; i <= RESTORE_MAX_CHANGES; i += 1) m.write(`media/tomeg-${i}.json`, { alt: `kép ${i}` });
  const r = await restoreSiteSnapshot(f, { id: snap.snapshot.id });
  assert.equal(!r.ok && r.error, 'snapshot_too_large');
});

test('3.2 a concurrent write between the anchor and the commit is a conflict, never a partial restore', async () => {
  const { m, f, id } = await scenario();
  const plan = await restoreSiteSnapshot(f, { id });
  assert.ok(plan.ok && plan.phase === 'plan');
  // A store whose commit sees one foreign in-scope write land first (the millisecond window).
  const racing: ContentStore = {
    ...m.store,
    async commit(writes, options) {
      m.write('nav.hu.json', { v: 1, entries: [{ cimke: 'Új' }] });
      return m.store.commit(writes, options);
    },
  };
  const r = await restoreSiteSnapshot({ ...f, store: racing }, { id, planId: plan.planId });
  assert.equal(!r.ok && r.error, 'draft_conflict');
  assert.deepEqual(m.json('media/kep1.json'), { alt: 'Átírt leírás' });
});

test('3.2 a page from before a removed block type is refused, and nothing is written', { skip: TEST_STORE_SKIP }, async () => {
  const page = JSON.parse(readFileSync(join(TESZT_TAR, 'pages', 'kapcsolat.hu.json'), 'utf8'));
  const broken = { ...page, blocks: [{ ...page.blocks[0], type: 'megszunt-blokk' }, ...page.blocks.slice(1)] };
  const m = memoryGitStore({ ...BASE, 'pages/kapcsolat.hu.json': broken });
  const { f } = deps(m.store);
  const snap = await createSiteSnapshot(f, { name: 'régi' });
  assert.ok(snap.ok);
  m.write('pages/kapcsolat.hu.json', page);
  const plan = await restoreSiteSnapshot(f, { id: snap.snapshot.id });
  assert.ok(plan.ok && plan.phase === 'plan');
  const count = m.commitCount();
  const r = await restoreSiteSnapshot(f, { id: snap.snapshot.id, planId: plan.planId });
  assert.equal(!r.ok && r.error, 'snapshot_invalid_document');
  assert.match(!r.ok ? r.message : '', /pages\/kapcsolat\.hu\.json/);
  assert.equal(m.commitCount(), count);
});

test('3.2 a valid page comes back in the restore', { skip: TEST_STORE_SKIP }, async () => {
  const page = JSON.parse(readFileSync(join(TESZT_TAR, 'pages', 'kapcsolat.hu.json'), 'utf8'));
  const m = memoryGitStore({ ...BASE, 'pages/kapcsolat.hu.json': page });
  const { f } = deps(m.store);
  const snap = await createSiteSnapshot(f, { name: 'jó' });
  assert.ok(snap.ok);
  m.write('pages/kapcsolat.hu.json', { ...page, header: { ...page.header, lede: 'Átírt bevezető' } });
  const plan = await restoreSiteSnapshot(f, { id: snap.snapshot.id });
  assert.ok(plan.ok && plan.phase === 'plan');
  assert.deepEqual(plan.counts.byKind, { page: 1 });
  const r = await restoreSiteSnapshot(f, { id: snap.snapshot.id, planId: plan.planId });
  assert.ok(r.ok && r.phase === 'applied', JSON.stringify(r));
  assert.deepEqual(m.json('pages/kapcsolat.hu.json'), page);
});

test('3.2 the plan marks every served page or article whose visibility flips, and the warning counts them', async () => {
  // Invented documents: the plan phase reads only `publishAt` (validation runs at apply).
  const m = memoryGitStore({
    ...BASE,
    'pages/rejtett-lett.hu.json': { path: 'rejtett-lett' },
    'pages/utemezett.hu.json': { path: 'utemezett', publishAt: '2026-01-01T00:00:00.000Z' },
    'pages-draft/vazlat.hu.json': { path: 'vazlat' },
  });
  const { f } = deps(m.store);
  const snap = await createSiteSnapshot(f, { name: 'láthatóság' });
  assert.ok(snap.ok);
  m.write('pages/rejtett-lett.hu.json', { path: 'rejtett-lett', publishAt: null });
  m.write('pages/utemezett.hu.json', { path: 'utemezett', publishAt: null });
  m.write('pages/uj-elo.hu.json', { path: 'uj-elo' });
  m.write('pages-draft/vazlat.hu.json', { path: 'vazlat', title: 'más' });
  const r = await restoreSiteSnapshot(f, { id: snap.snapshot.id });
  assert.ok(r.ok && r.phase === 'plan');
  const vis = Object.fromEntries(r.changes.map((c) => [c.key, c.visibility ?? '-']));
  assert.equal(vis['pages/rejtett-lett.hu.json'], 'goesLive');
  assert.equal(vis['pages/utemezett.hu.json'], 'goesLive');
  assert.equal(vis['pages/uj-elo.hu.json'], 'goesHidden');
  assert.equal(vis['pages-draft/vazlat.hu.json'], '-');
  assert.equal(r.counts.goesLive, 2);
  assert.equal(r.counts.goesHidden, 1);
  assert.match(r.warning, /2 lap vagy cikk azonnal láthatóvá válik/);
});

test('3.2 a document CREATED between the apply anchor and its commit is a conflict, not a silent partial restore', async () => {
  const { m, f, id } = await scenario();
  const plan = await restoreSiteSnapshot(f, { id });
  assert.ok(plan.ok && plan.phase === 'plan');
  const racing: ContentStore = {
    ...m.store,
    async commit(writes, options) {
      m.write('media/kep9.json', { alt: 'közben született' });
      return m.store.commit(writes, options);
    },
  };
  const r = await restoreSiteSnapshot({ ...f, store: racing }, { id, planId: plan.planId });
  assert.equal(!r.ok && r.error, 'draft_conflict');
  assert.deepEqual(m.json('media/kep1.json'), { alt: 'Átírt leírás' });
});

test('3.2 a snapshot document that cannot be read at apply time refuses the whole restore', async () => {
  const { m, f, id } = await scenario();
  const plan = await restoreSiteSnapshot(f, { id });
  assert.ok(plan.ok && plan.phase === 'plan');
  const history = m.store.history!;
  const store: ContentStore = { ...m.store, history: { ...history, readAt: async (key, oid) => (key === 'media/kep1.json' ? null : history.readAt(key, oid)) } };
  const count = m.commitCount();
  const r = await restoreSiteSnapshot({ ...f, store }, { id, planId: plan.planId });
  assert.equal(!r.ok && r.error, 'snapshot_unreachable');
  assert.equal(m.commitCount(), count);
});

test('3.2 today tree that cannot be read whole is snapshot_too_large with its own sentence; another failure stays thrown', async () => {
  const { m, f, id } = await scenario();
  const history = m.store.history!;
  const head = (await m.store.head()).oid;
  const truncated: ContentStore = {
    ...m.store,
    history: {
      ...history,
      treeAt: async (oid) => {
        if (oid === head) throw new ContentHistoryTruncatedError();
        return history.treeAt(oid);
      },
    },
  };
  const r = await restoreSiteSnapshot({ ...f, store: truncated }, { id });
  assert.equal(!r.ok && r.error, 'snapshot_too_large');
  assert.equal(!r.ok && r.message, resolveCopy('mcp.siteSnapshot.treeTooLarge', {}, undefined));
  // A failure that only CARRIES the old wording is not the typed error: it stays thrown (no text match).
  const lookalike: ContentStore = {
    ...m.store,
    history: { ...history, treeAt: async () => { throw new Error('the tree at that commit is truncated or has no blob ids'); } },
  };
  await assert.rejects(restoreSiteSnapshot({ ...f, store: lookalike }, { id }), /truncated/);
  const offline: ContentStore = { ...m.store, history: { ...history, treeAt: async () => { throw new Error('network down'); } } };
  await assert.rejects(restoreSiteSnapshot({ ...f, store: offline }, { id }), /network down/);
});

test('3.2 a snapshot-side tree that cannot be read whole is snapshot_too_large, not snapshot_unreachable', async () => {
  const { m, f, id } = await scenario();
  const history = m.store.history!;
  const head = (await m.store.head()).oid;
  const count = m.commitCount();
  const store: ContentStore = {
    ...m.store,
    history: {
      ...history,
      treeAt: async (oid) => {
        if (oid !== head) throw new ContentHistoryTruncatedError();
        return history.treeAt(oid);
      },
    },
  };
  const r = await restoreSiteSnapshot({ ...f, store }, { id });
  assert.equal(!r.ok && r.error, 'snapshot_too_large');
  assert.equal(!r.ok && r.message, resolveCopy('mcp.siteSnapshot.treeTooLarge', {}, undefined));
  assert.equal(m.commitCount(), count);
});

test('3.2 the retired subscription variable locks nothing: the restore plan comes back as without it (studio-no-licence)', async () => {
  const { f, id } = await scenario();
  const before = process.env[RETIRED_LOCK_VAR];
  process.env[RETIRED_LOCK_VAR] = 'lejart';
  try {
    const r = await restoreSiteSnapshot(f, { id });
    assert.ok(r.ok && r.phase === 'plan', JSON.stringify(r));
  } finally {
    if (before === undefined) delete process.env[RETIRED_LOCK_VAR];
    else process.env[RETIRED_LOCK_VAR] = before;
  }
});

test('3.2 the invalid-document refusal caps the key it names at 120 characters', async () => {
  const long = `pages/${'hosszu-nev-'.repeat(30)}.hu.json`;
  const m = memoryGitStore({ ...BASE, [long]: { path: 'hibas' } });
  const { f } = deps(m.store);
  const snap = await createSiteSnapshot(f, { name: 'hosszú kulcs' });
  assert.ok(snap.ok);
  m.write(long, null);
  const plan = await restoreSiteSnapshot(f, { id: snap.snapshot.id });
  assert.ok(plan.ok && plan.phase === 'plan');
  const r = await restoreSiteSnapshot(f, { id: snap.snapshot.id, planId: plan.planId });
  assert.equal(!r.ok && r.error, 'snapshot_invalid_document');
  assert.ok(!r.ok && r.message.includes(long.slice(0, 120)) && !r.message.includes(long.slice(0, 121)));
});

test('3.2c the MCP plan answer carries no top-level `live` (a plan writes nothing); the applied answer says live: true', async () => {
  const { restoreSiteSnapshotAnswer } = await import('./site-snapshot-mcp.ts');
  const snapshot = { id: 's1', name: 'próba2', at: '2026-11-29T20:00:00.000Z', kind: 'manual' as const, oid: 'abc1234' };
  const plan = restoreSiteSnapshotAnswer({
    ok: true,
    phase: 'plan',
    planId: 'p1',
    snapshot,
    changes: [{ key: 'pages/teli-faultetes.hu.json', kind: 'page', change: 'restore', layer: 'live' }],
    counts: { restore: 1, addBack: 0, remove: 0, goesLive: 0, goesHidden: 0, byKind: { page: 1 } },
    warning: 'w',
    message: 'm',
  });
  assert.equal('live' in plan, false);
  assert.match(String(plan.nextStep), /`layer`/);
  const applied = restoreSiteSnapshotAnswer({
    ok: true,
    phase: 'applied',
    snapshot,
    counts: { restore: 1, addBack: 0, remove: 0 },
    changes: [{ key: 'pages/teli-faultetes.hu.json', kind: 'page', change: 'restore', layer: 'live' }],
    beforeRestore: { ...snapshot, id: 's2', kind: 'before-restore' as const },
    message: 'm',
  });
  assert.equal(applied.live, true);
  // A v0.13.24 Cowork run: Claude called the published heading a draft from its memory of the conversation.
  assert.match(String(applied.nextStep), /`changes`.*`layer`/);
  assert.match(String(plan.nextStep), /most mért|measured now/);
});

// ── `selfhost-design-handover-fixes` 1.5: a failed store write reaches the person as a catalogue sentence ──

test('RD-1 a snapshot and a restore show the store sentence, and the next step never claims that nothing was written', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const { m, f, id } = await scenario();
  const created = await createSiteSnapshot({ ...f, store: failingWrites(m.store, githubInternalError()) }, { name: 'próba' });
  assert.deepEqual(created, { ok: false, error: 'iras_sikertelen', message: resolveCopy('studio.save.storeFailed', null, 'hu') });
  assert.equal(createSiteSnapshotAnswer(created).nextStep, mcpNext('siteSnapshot.list'));

  const plan = await restoreSiteSnapshot(f, { id });
  assert.ok(plan.ok && plan.phase === 'plan');
  const restored = await restoreSiteSnapshot({ ...f, store: failingWrites(m.store, new ContentStoreOutcomeUnknownError()) }, { id, planId: plan.planId });
  assert.deepEqual(restored, { ok: false, error: 'iras_sikertelen', message: resolveCopy('studio.save.storeOutcomeUnknown', null, 'hu') });
  assert.equal(restoreSiteSnapshotAnswer(restored).nextStep, mcpNext('siteSnapshot.conflict'));
});
