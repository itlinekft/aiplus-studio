/**
 * The own line's first MCP call on a fresh GIT store, end to end through the real stores.
 *
 * The VPS proof (research `2026-12-01-vps-mode.md` §7, "Found on the way" 1) met `lists: null` on a fresh own-line
 * Studio. The route runs, in order: the first-connection stamp, the rules seed, then the tool. This test runs that
 * chain over `createCachedStore(createGitStore(…))` with a stateful fake GitHub (a tree per commit, blobs by sha, a
 * compare-and-swap commit mutation), so the head caches of both layers are the real ones.
 *
 * ⚠ Imports are RELATIVE with extensions.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import { createCachedStore } from '../content-store/l2-cache.ts';
import { createGitStore, type GitTransport } from '../content-store/store-git.ts';
import { elsoKapcsolatRogzit } from '../oldal/elso-kapcsolat.ts';
import { readRuleLists } from './rule-lists.ts';
import { seedRuleDocuments } from './rules-seed.ts';
import { readTenantKit } from './tenant-kit.ts';

/** A tiny GitHub: commits are snapshots of path → text; the mutation checks `expectedHeadOid` like GitHub does. */
function fakeGitHub(initial: Record<string, string>) {
  const commits = new Map<string, Map<string, string>>();
  let n = 0;
  let head = 'c0';
  commits.set(head, new Map(Object.entries(initial)));
  const sha = (text: string) => createHash('sha1').update(text).digest('hex');
  const transport: GitTransport = {
    async graphql(query, variables) {
      const v = variables as Record<string, unknown>;
      if (query.includes('createCommitOnBranch')) {
        const input = v.input as {
          expectedHeadOid: string;
          fileChanges: { additions: { path: string; contents: string }[]; deletions: { path: string }[] };
        };
        if (input.expectedHeadOid !== head) throw new Error(`Expected branch head oid ${input.expectedHeadOid} but got ${head}`);
        const files = new Map(commits.get(head));
        for (const a of input.fileChanges.additions) files.set(a.path, Buffer.from(a.contents, 'base64').toString('utf8'));
        for (const d of input.fileChanges.deletions) files.delete(d.path);
        head = `c${++n}`;
        commits.set(head, files);
        return { createCommitOnBranch: { commit: { oid: head } } };
      }
      if (query.includes('ref(qualifiedName')) return { repository: { ref: { target: { oid: head } } } };
      const [oid, path] = String(v.expr).split(':');
      const text = commits.get(oid!)?.get(path!);
      return { repository: { object: text === undefined ? null : { isBinary: false, text, oid: sha(text) } } };
    },
    async rest(path) {
      const oid = /\/git\/trees\/([^?]+)/.exec(path)?.[1] ?? '';
      const files = commits.get(oid) ?? new Map<string, string>();
      return { tree: [...files].map(([p, t]) => ({ path: p, type: 'blob', sha: sha(t) })), truncated: false };
    },
  };
  return { transport, files: () => commits.get(head)! };
}

const OLDAL = `${JSON.stringify({ v: 1, allapot: 'epul' })}\n`;

test('SEED-GIT-1 a fresh own-line git store: stamp, seed, then the kit reads three empty lists and the shared path', async () => {
  const gh = fakeGitHub({ 'content/oldal.json': OLDAL, 'content/pages/landing.hu.json': '{}' });
  const store = createCachedStore(createGitStore({ repo: 'minta-ceg/minta-tartalom', branch: 'main', transport: gh.transport, root: 'content' })).store;

  // The kit read before the seed: what the tool answered when the seed had not run.
  assert.equal((await readRuleLists(store)).lists, null);

  assert.equal(await elsoKapcsolatRogzit(store), 'irva');
  assert.equal(await seedRuleDocuments(store), 'written');
  const kit = await readTenantKit(store, true);
  assert.deepEqual(kit.lists, { nevesitettUgyfelek: [], jovahagyottReferenciak: [], tiltottFordulatok: [] });
  assert.equal(kit.path, 'shared');
  assert.ok(gh.files().has('content/szabalyok/irany.json'));
  assert.equal(await seedRuleDocuments(store), 'present');
});
