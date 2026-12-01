import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createCachedStore } from './l2-cache.ts';
import { createFileStore } from './store-file.ts';
import { createGitStore, HISTORY_MAX_FIRST, type GitTransport } from './store-git.ts';

// `page-version-history` 2.1 — the git store's optional, read-only history. Offline: a scripted transport, invented
// data only (no tenant content).

type Node = { oid: string; committedDate: string; messageHeadline: string };

type Spec = {
  /** repo path → its history nodes, newest first, and whether older ones exist. */
  histories: Record<string, { nodes: Node[]; hasNextPage?: boolean }>;
  /** `<oid>:<repo path>` expressions that exist. */
  exists: Set<string>;
  /** `<oid>:<repo path>` → blob text for `readAt`. */
  blobs?: Record<string, string>;
};

function fake(spec: Spec) {
  const calls: { query: string; variables: Record<string, unknown> }[] = [];
  const transport: GitTransport = {
    async graphql(query, variables) {
      calls.push({ query, variables });
      if (query.includes('history(')) {
        const target: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(variables)) {
          const m = /^p(\d+)$/.exec(k);
          if (!m) continue;
          const h = spec.histories[v as string] ?? { nodes: [] };
          const first = variables.first as number;
          target[`h${m[1]}`] = {
            pageInfo: { hasNextPage: h.hasNextPage === true || h.nodes.length > first },
            nodes: h.nodes.slice(0, first),
          };
        }
        return { repository: { ref: { target } } };
      }
      if (query.includes('... on Blob')) {
        const text = spec.blobs?.[variables.expr as string];
        return { repository: { object: text === undefined ? null : { isBinary: false, text } } };
      }
      const repository: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(variables)) {
        const m = /^x(\d+)$/.exec(k);
        if (m) repository[`e${m[1]}`] = spec.exists.has(v as string) ? { oid: 'blob' } : null;
      }
      return { repository };
    },
    async rest() {
      throw new Error('history must not call REST');
    },
  };
  return { transport, calls };
}

const PUB = 'pages/szolgaltatasok.hu.json';
const DRAFT = 'pages-draft/szolgaltatasok.hu.json';
const n = (oid: string, at: string, msg: string): Node => ({ oid, committedDate: at, messageHeadline: msg });

const git = (spec: Spec, root?: string) => {
  const f = fake(spec);
  return { s: createGitStore({ repo: 'minta-ceg/minta-tartalom', branch: 'main', transport: f.transport, root }), calls: f.calls };
};

test('2.1 a publish commit that touches both keys is ONE entry, newest first, with what exists at it', async () => {
  const { s, calls } = git({
    histories: {
      [PUB]: { nodes: [n('c3', '2026-11-03T10:00:00Z', 'studio: draft KÖZZÉTÉVE — szolgaltatasok (hu)')] },
      [DRAFT]: {
        nodes: [
          n('c3', '2026-11-03T10:00:00Z', 'studio: draft KÖZZÉTÉVE — szolgaltatasok (hu)'),
          n('c2', '2026-11-02T10:00:00Z', 'studio: szolgaltatasok (hu) mentve a draftba'),
        ],
      },
    },
    exists: new Set([`c3:${PUB}`, `c2:${DRAFT}`]),
  });
  const r = await s.history!.versionsOf([PUB, DRAFT], 10);
  assert.deepEqual(
    r.entries.map((e) => [e.oid, e.touched, e.present]),
    [
      ['c3', [PUB, DRAFT], [PUB]],
      ['c2', [DRAFT], [DRAFT]],
    ],
  );
  assert.equal(r.more, false);
  assert.equal(calls.length, 2, 'one history query + one existence query');
});

test('2.1 a discard (the draft deleted) is listed with nothing present, so the caller can drop it', async () => {
  const { s } = git({
    histories: { [PUB]: { nodes: [] }, [DRAFT]: { nodes: [n('d1', '2026-11-04T09:00:00Z', 'studio: draft ELVETVE — x (hu)')] } },
    exists: new Set(),
  });
  const r = await s.history!.versionsOf([PUB, DRAFT], 10);
  assert.deepEqual(r.entries[0].present, []);
  assert.deepEqual(r.entries[0].touched, [DRAFT]);
});

test('2.1 `first` caps the merged list and `more` says older ones exist', async () => {
  const nodes = (p: string) =>
    Array.from({ length: 5 }, (_, i) => n(`${p}${i}`, `2026-11-0${9 - i}T${p === 'a' ? '10' : '11'}:00:00Z`, 'm'));
  const { s } = git({
    histories: { [PUB]: { nodes: nodes('a') }, [DRAFT]: { nodes: nodes('b') } },
    exists: new Set(),
  });
  const r = await s.history!.versionsOf([PUB, DRAFT], 3);
  assert.equal(r.entries.length, 3);
  assert.deepEqual(
    r.entries.map((e) => e.oid),
    ['b0', 'a0', 'b1'],
  );
  assert.equal(r.more, true);
});

test('2.1 the content root prefixes the repo paths, and the answer speaks keys', async () => {
  const { s, calls } = git(
    {
      histories: { [`content/${PUB}`]: { nodes: [n('c1', '2026-11-01T10:00:00Z', 'm')] } },
      exists: new Set([`c1:content/${PUB}`]),
    },
    'content',
  );
  const r = await s.history!.versionsOf([PUB], 10);
  assert.equal(calls[0].variables.p0, `content/${PUB}`);
  assert.equal(calls[1].variables.x0, `c1:content/${PUB}`);
  assert.deepEqual(r.entries[0].present, [PUB]);
});

test('2.1 `first` is clamped to GitHub’s ceiling, and the key count is bounded', async () => {
  const { s, calls } = git({ histories: {}, exists: new Set() });
  await s.history!.versionsOf([PUB], 10_000);
  assert.equal(calls[0].variables.first, HISTORY_MAX_FIRST);
  await assert.rejects(() => s.history!.versionsOf([], 10));
  await assert.rejects(() => s.history!.versionsOf(['a', 'b', 'c', 'd', 'e'], 10));
});

test('2.1 readAt reads the blob at the commit; a missing path is null; a non-oid is refused', async () => {
  const { s, calls } = git({
    histories: {},
    exists: new Set(),
    blobs: { [`abc1234:${PUB}`]: '{"blocks":[]}' },
  });
  assert.equal(new TextDecoder().decode((await s.history!.readAt(PUB, 'abc1234'))!), '{"blocks":[]}');
  assert.equal(await s.history!.readAt(DRAFT, 'abc1234'), null);
  await assert.rejects(() => s.history!.readAt(PUB, 'main:../x'));
  assert.equal(calls.length, 2, 'the refused oid made no call');
});

test('2.1 the file store keeps no history; the L2 wrap forwards a git store’s history', async () => {
  assert.equal(createFileStore('/nonexistent-studio-test-dir').history, undefined);
  const { s } = git({ histories: {}, exists: new Set() });
  assert.equal(createCachedStore(s).store.history, s.history);
  assert.equal(createCachedStore(createFileStore('/nonexistent-studio-test-dir')).store.history, undefined);
});
