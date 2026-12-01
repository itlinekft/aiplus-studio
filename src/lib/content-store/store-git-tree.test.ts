import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ContentHistoryTruncatedError } from './contract.ts';
import { createGitStore, type GitTransport } from './store-git.ts';

// `r2-site-snapshot` 2.1 — `history.treeAt`: a commit's whole tree with blob ids, from the store's cached tree read.
// Offline: a scripted transport, invented data only.

type TreeEntry = { path: string; type: string; sha?: string };

function fake(trees: Record<string, { tree: TreeEntry[]; truncated?: boolean }>) {
  const restCalls: string[] = [];
  const transport: GitTransport = {
    async graphql() {
      throw new Error('treeAt must not call GraphQL');
    },
    async rest(path) {
      restCalls.push(path);
      const m = /\/git\/trees\/([0-9a-f]+)\?recursive=1$/.exec(path);
      if (!m) throw new Error(`unexpected REST call: ${path}`);
      return trees[m[1]!] ?? { tree: [] };
    },
  };
  return { transport, restCalls };
}

const OID = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';

test('2.1 treeAt returns the keys under the content root with their blob ids, and nothing outside it', async () => {
  const { transport } = fake({
    [OID]: {
      tree: [
        { path: 'content', type: 'tree', sha: 't0' },
        { path: 'content/pages/minta.hu.json', type: 'blob', sha: 'b1' },
        { path: 'content/nav.hu.json', type: 'blob', sha: 'b2' },
        { path: 'src/app/page.tsx', type: 'blob', sha: 'b3' },
      ],
    },
  });
  const store = createGitStore({ repo: 'pelda/tartalom', branch: 'main', transport, root: 'content' });
  const tree = await store.history!.treeAt(OID);
  assert.deepEqual([...tree.entries()].sort(), [
    ['nav.hu.json', 'b2'],
    ['pages/minta.hu.json', 'b1'],
  ]);
});

test('2.1 treeAt without a content root returns every blob', async () => {
  const { transport } = fake({
    [OID]: { tree: [{ path: 'ceg.json', type: 'blob', sha: 'c1' }, { path: 'pages', type: 'tree', sha: 't' }] },
  });
  const store = createGitStore({ repo: 'pelda/tartalom', branch: 'main', transport });
  assert.deepEqual([...(await store.history!.treeAt(OID))], [['ceg.json', 'c1']]);
});

test('2.1 a truncated tree throws: a partial tree is not a tree', async () => {
  const { transport } = fake({ [OID]: { tree: [{ path: 'ceg.json', type: 'blob', sha: 'c1' }], truncated: true } });
  const store = createGitStore({ repo: 'pelda/tartalom', branch: 'main', transport });
  await assert.rejects(store.history!.treeAt(OID), ContentHistoryTruncatedError);
});

test('2.1 a tree whose blobs carry no sha throws', async () => {
  const { transport } = fake({ [OID]: { tree: [{ path: 'ceg.json', type: 'blob' }] } });
  const store = createGitStore({ repo: 'pelda/tartalom', branch: 'main', transport });
  await assert.rejects(store.history!.treeAt(OID), ContentHistoryTruncatedError);
});

test('2.1 a commit id that is not hex is refused before any call', async () => {
  const { transport, restCalls } = fake({});
  const store = createGitStore({ repo: 'pelda/tartalom', branch: 'main', transport });
  await assert.rejects(store.history!.treeAt('main~1'), /not a commit id/);
  assert.equal(restCalls.length, 0);
});

test('2.1 the tree of a commit is read once and then served from the cache', async () => {
  const { transport, restCalls } = fake({ [OID]: { tree: [{ path: 'ceg.json', type: 'blob', sha: 'c1' }] } });
  const store = createGitStore({ repo: 'pelda/tartalom', branch: 'main', transport });
  await store.history!.treeAt(OID);
  await store.history!.treeAt(OID);
  assert.equal(restCalls.length, 1);
});
