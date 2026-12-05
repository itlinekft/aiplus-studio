import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createCachedStore } from './l2-cache.ts';
import { createGitStore, type GitTransport } from './store-git.ts';

// SELFTEST — `content-store-rate-limit` D2/D3: how many GitHub requests a build-like read pattern costs.
//
// Measured 2026-12-05: a production build (3 workers, 156 pages) sent about 850 GraphQL requests in 3 seconds and hit
// GitHub's secondary rate limit at ~80/156. On this fixture main sent 285 requests for 52 pages (128 tree reads: every
// page that started before the first tree answer asked again; 148 blob reads for 58 distinct documents).

const HEAD = 'a'.repeat(40);
const SHARED = ['site/frame.hu.json', 'site/menu.hu.json', 'site/company.json', 'site/brand.json', 'site/footer.hu.json', 'site/settings.json'];
const PAGES = Array.from({ length: 52 }, (_, i) => `pages/p${i}.hu.json`);
const FILES = [...SHARED, ...PAGES];

function countingTransport() {
  const counts = { head: 0, tree: 0, blob: 0 };
  const later = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 2));
  const transport: GitTransport = {
    async rest(path) {
      if (!path.includes('/git/trees/')) throw new Error(`unexpected REST ${path}`);
      counts.tree += 1;
      return later({ truncated: false, tree: FILES.map((p, i) => ({ path: p, type: 'blob', sha: `s${i}` })) });
    },
    async graphql(query) {
      if (query.includes('ref(qualifiedName')) {
        counts.head += 1;
        return later({ repository: { ref: { target: { oid: HEAD } } } });
      }
      counts.blob += 1;
      return later({ repository: { object: { isBinary: false, text: '{}' } } });
    },
  };
  return { transport, counts };
}

test('BR-01 a build-like render (52 pages, 16 at a time) reads each commit tree once and each document once', async () => {
  const { transport, counts } = countingTransport();
  // as server.ts assembles the public deploy: the source's head TTL is 0, the cache holds the head
  const { store } = createCachedStore(createGitStore({ repo: 'o/r', branch: 'main', transport, headTtlMs: 0 }), {});
  const renderPage = (p: string) => Promise.all([...SHARED.map((d) => store.read(d)), store.read(p), store.list('pages/')]);
  for (let i = 0; i < PAGES.length; i += 16) await Promise.all(PAGES.slice(i, i + 16).map(renderPage));
  assert.deepEqual(counts, { head: 1, tree: 1, blob: FILES.length });
});

test('BR-02 readAtVersion and listAtVersion read at the given head, with no head request', async () => {
  const { transport, counts } = countingTransport();
  const git = createGitStore({ repo: 'o/r', branch: 'main', transport, headTtlMs: 0 });
  const doc = await git.readAtVersion!('site/menu.hu.json', { oid: HEAD });
  assert.equal(doc?.version.oid, HEAD);
  assert.equal(await git.readAtVersion!('pages/missing.hu.json', { oid: HEAD }), null);
  assert.equal((await git.listAtVersion!('pages/', { oid: HEAD })).length, PAGES.length);
  assert.equal(counts.head, 0);
  assert.equal(counts.tree, 1);
});

test('BR-03 concurrent reads of one blob share one request, and each answer carries its own version', async () => {
  const { transport, counts } = countingTransport();
  const git = createGitStore({ repo: 'o/r', branch: 'main', transport, headTtlMs: 0 });
  const docs = await Promise.all(Array.from({ length: 10 }, () => git.readAtVersion!('site/frame.hu.json', { oid: HEAD })));
  assert.equal(counts.blob, 1);
  assert.ok(docs.every((d) => d?.version.oid === HEAD));
});

test('BR-04 a failed shared read is not kept: the next read asks again', async () => {
  let fail = true;
  let trees = 0;
  const git = createGitStore({
    repo: 'o/r',
    branch: 'main',
    headTtlMs: 0,
    transport: {
      async rest() {
        trees += 1;
        if (fail) throw new Error('boom');
        return { truncated: false, tree: [{ path: 'a.json', type: 'blob', sha: 's' }] };
      },
      async graphql() {
        return { repository: { object: { isBinary: false, text: '{}' } } };
      },
    },
  });
  await assert.rejects(Promise.all([git.readAtVersion!('a.json', { oid: HEAD }), git.readAtVersion!('a.json', { oid: HEAD })]), /boom/);
  assert.equal(trees, 1);
  fail = false;
  assert.ok(await git.readAtVersion!('a.json', { oid: HEAD }));
  assert.equal(trees, 2);
});
