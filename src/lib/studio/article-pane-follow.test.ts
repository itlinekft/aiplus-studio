import { test } from 'node:test';
import assert from 'node:assert/strict';

import { articleStamp, weighArticleFollow } from './article-pane-follow.ts';
import { headWatch, HEAD_POLL_MIN_MS } from './pane-head-watch.ts';

const bytes = (s: string) => new TextEncoder().encode(s);
const LIVE = bytes('{"title":"Pruning","summary":"old"}');

test('the stamp moves when an existing draft is rewritten, not only when a draft appears or goes away', async () => {
  const none = await articleStamp(LIVE, null);
  const first = await articleStamp(LIVE, bytes('{"summary":"first fix"}'));
  const second = await articleStamp(LIVE, bytes('{"summary":"second fix"}'));
  assert.notEqual(none, first);
  assert.notEqual(first, second);
  assert.equal(first, await articleStamp(LIVE, bytes('{"summary":"first fix"}')));
});

test('the stamp moves when only the live document moves, and tells a live document from a draft', async () => {
  assert.notEqual(await articleStamp(LIVE, null), await articleStamp(bytes('{"summary":"published"}'), null));
  assert.notEqual(await articleStamp(LIVE, null), await articleStamp(null, LIVE));
});

const weigh = (o: { rendered: string; stored: string | null; alive?: () => boolean }) => {
  let refreshed = 0;
  const done = weighArticleFollow({
    alive: o.alive ?? (() => true),
    rendered: o.rendered,
    read: async () => (o.stored === null ? { ok: false } : { ok: true, stamp: o.stored }),
    refresh: () => void refreshed++,
  });
  return done.then((weighed) => ({ weighed, refreshed }));
};

test('a changed article refreshes the view; another document moving the head does not', async () => {
  assert.deepEqual(await weigh({ rendered: 'a', stored: 'b' }), { weighed: true, refreshed: 1 });
  assert.deepEqual(await weigh({ rendered: 'a', stored: 'a' }), { weighed: true, refreshed: 0 });
});

test('a failed read and a stopped watch weigh nothing, so a later tick tries again', async () => {
  assert.deepEqual(await weigh({ rendered: 'a', stored: null }), { weighed: false, refreshed: 0 });
  assert.deepEqual(await weigh({ rendered: 'a', stored: 'b', alive: () => false }), { weighed: false, refreshed: 0 });
});

test('a visible pane that gets no focus or visibility event still follows a rewritten draft', async () => {
  const rendered = await articleStamp(LIVE, bytes('{"summary":"first fix"}'));
  const stored = await articleStamp(LIVE, bytes('{"summary":"second fix"}'));
  const timers: { fn: () => void; ms: number }[] = [];
  let refreshed = 0;
  const watch = headWatch({
    readHead: async () => 'head-2',
    paneAnchor: () => 'head-1',
    follow: (alive) => weighArticleFollow({ alive, rendered, read: async () => ({ ok: true, stamp: stored }), refresh: () => void refreshed++ }),
    visible: () => true,
    timers: { set: (fn, ms) => timers.push({ fn, ms }), clear: () => {} },
  });
  assert.equal(timers[0]!.ms, HEAD_POLL_MIN_MS);
  timers[0]!.fn();
  await new Promise((r) => setImmediate(r));
  watch.stop();
  assert.equal(refreshed, 1);
});
