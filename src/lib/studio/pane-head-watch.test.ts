import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { HEAD_POLL_MAX_MS, HEAD_POLL_MIN_MS, headWatch, weighFollow } from './pane-head-watch.ts';
import { paneFollows } from './reload-anchor.ts';

/** Manual timers: `due()` runs the pending timer, `ms()` says what it was armed with. */
function fakeTimers() {
  let pending: { fn: () => void; ms: number } | null = null;
  return {
    timers: {
      set: (fn: () => void, ms: number) => {
        pending = { fn, ms };
        return pending;
      },
      clear: (h: unknown) => {
        if (pending === h) pending = null;
      },
    },
    ms: () => pending?.ms ?? null,
    due: async () => {
      const p = pending;
      pending = null;
      p?.fn();
      // let the tick's awaits settle
      for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
    },
  };
}

const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};

test('PHW-01 a chat restore of the open page is followed with the pane visible and never focused', async () => {
  // the Cowork site-restore proofs, 2026-11-29 and 11-30: the person published in the pane (head h-pub), then Claude restored the site from the
  // chat (one commit, h-restore, the live page only). Nobody clicked the pane, so no focus or visibility event came.
  const pane = { anchor: 'h-pub', page: { hero: 'Téli faültetés: most még ültethetsz' } };
  const server = { head: 'h-pub', page: pane.page };
  const followed: string[] = [];
  const t = fakeTimers();
  headWatch({
    readHead: async () => server.head,
    paneAnchor: () => pane.anchor,
    visible: () => true,
    follow: async () => {
      // the component's follower: re-read the page and reload when `paneFollows` says so
      if (paneFollows({ unsavedWork: false, paneOid: pane.anchor, serverOid: server.head, panePage: pane.page, serverPage: server.page })) {
        followed.push(server.head);
        pane.anchor = server.head;
        pane.page = server.page;
      }
      return true;
    },
    timers: t.timers,
  });
  await t.due();
  assert.deepEqual(followed, [], 'nothing moved yet');

  server.head = 'h-restore';
  server.page = { hero: 'Téli faültetés: gyümölcsfa és díszfa a kertedbe' };
  assert.ok((t.ms() ?? Infinity) <= HEAD_POLL_MAX_MS, 'a tick is armed although no event came');
  await t.due();
  assert.deepEqual(followed, ['h-restore'], 'the pane re-read and rebuilt from the restored page');
  assert.equal(pane.page.hero, 'Téli faültetés: gyümölcsfa és díszfa a kertedbe');
});

test('PHW-02 an unmoved head reads nothing more and the interval backs off to its cap', async () => {
  let reads = 0;
  let follows = 0;
  const t = fakeTimers();
  headWatch({
    readHead: async () => (reads++, 'h1'),
    paneAnchor: () => 'h1',
    visible: () => true,
    follow: async () => (follows++, true),
    timers: t.timers,
  });
  assert.equal(t.ms(), HEAD_POLL_MIN_MS, 'the first tick is armed at the minimum, no read at mount');
  assert.equal(reads, 0);
  const seen: number[] = [];
  for (let i = 0; i < 8; i++) {
    await t.due();
    seen.push(t.ms() ?? -1);
  }
  assert.equal(follows, 0);
  assert.equal(reads, 8);
  assert.equal(seen.at(-1), HEAD_POLL_MAX_MS);
  assert.ok(seen.every((ms, i) => i === 0 || ms >= (seen[i - 1] ?? 0)), 'never faster while nothing moves');
});

test('PHW-03 a head moved by another page is weighed once, not re-read on every tick', async () => {
  let follows = 0;
  const t = fakeTimers();
  headWatch({
    readHead: async () => 'h2',
    paneAnchor: () => 'h1',
    visible: () => true,
    follow: async () => (follows++, true), // weighed: the page did not differ, nothing rebuilt
    timers: t.timers,
  });
  await t.due();
  await t.due();
  await t.due();
  assert.equal(follows, 1);
});

test('PHW-04 a follow declined for unsaved work is weighed again on a later tick, and backs off meanwhile', async () => {
  let unsaved = true;
  let follows = 0;
  const t = fakeTimers();
  headWatch({
    readHead: async () => 'h2',
    paneAnchor: () => 'h1',
    visible: () => true,
    follow: async () => (follows++, !unsaved),
    timers: t.timers,
  });
  await t.due();
  assert.equal(follows, 1);
  assert.ok((t.ms() ?? 0) > HEAD_POLL_MIN_MS, 'a declined follow does not keep the fast pace');
  unsaved = false;
  await t.due();
  assert.equal(follows, 2, 'tried again once the work is gone');
  await t.due();
  assert.equal(follows, 2, 'then weighed');
});

test('PHW-05 a hidden pane reads nothing and arms nothing; a kick on becoming visible ticks at once', async () => {
  let visible = false;
  let reads = 0;
  const t = fakeTimers();
  const w = headWatch({
    readHead: async () => (reads++, 'h1'),
    paneAnchor: () => 'h1',
    visible: () => visible,
    follow: async () => true,
    timers: t.timers,
  });
  assert.equal(t.ms(), null, 'nothing armed while hidden');
  w.kick();
  await settle();
  assert.equal(reads, 0);
  visible = true;
  w.kick();
  await settle();
  assert.equal(reads, 1);
  assert.equal(t.ms(), HEAD_POLL_MIN_MS * 2, 'polling resumed');
});

test('PHW-06 a kick resets the pace; one during a tick runs after it, never two reads at once', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  let release = () => {};
  let reads = 0;
  const t = fakeTimers();
  const w = headWatch({
    readHead: () =>
      new Promise<string>((r) => {
        reads++;
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        release = () => {
          inFlight--;
          r('h1');
        };
      }),
    paneAnchor: () => 'h1',
    visible: () => true,
    follow: async () => true,
    timers: t.timers,
  });
  w.kick();
  w.kick();
  await settle();
  assert.equal(reads, 1);
  release();
  await settle();
  assert.equal(reads, 2, 'the kick that came during the tick ran after it');
  release();
  await settle();
  assert.equal(maxInFlight, 1);
  assert.equal(t.ms(), HEAD_POLL_MIN_MS * 2);
  w.kick();
  await settle();
  release();
  await settle();
  assert.equal(t.ms(), HEAD_POLL_MIN_MS * 2, 'a kick starts the back-off again from the minimum');
});

test('PHW-07 a failed head read or follow backs off and follows nothing; stop arms nothing more', async () => {
  let fail = true;
  let follows = 0;
  const t = fakeTimers();
  const w = headWatch({
    readHead: async () => {
      if (fail) throw new Error('offline');
      return 'h2';
    },
    paneAnchor: () => 'h1',
    visible: () => true,
    follow: async () => {
      follows++;
      throw new Error('re-read failed');
    },
    timers: t.timers,
  });
  await t.due();
  assert.equal(follows, 0);
  assert.equal(t.ms(), HEAD_POLL_MIN_MS * 2);
  fail = false;
  await t.due();
  assert.equal(follows, 1, 'a thrown follow is not weighed');
  await t.due();
  assert.equal(follows, 2);
  w.stop();
  assert.equal(t.ms(), null);
  w.kick();
  await settle();
  assert.equal(follows, 2);
});

test('PHW-08 stop while a follow is in flight: the follow sees alive() false and acts on nothing', async () => {
  let release = () => {};
  let aliveAfter: boolean | null = null;
  const t = fakeTimers();
  const w = headWatch({
    readHead: async () => 'h2',
    paneAnchor: () => 'h1',
    visible: () => true,
    follow: (alive) =>
      new Promise<boolean>((r) => {
        release = () => {
          aliveAfter = alive();
          r(true);
        };
      }),
    timers: t.timers,
  });
  void t.due();
  await settle();
  w.stop();
  release();
  await settle();
  assert.equal(aliveAfter, false);
  assert.equal(t.ms(), null, 'nothing re-armed after stop');
});

test('PHW-09 a throwing visible() or paneAnchor() does not end the watch', async () => {
  let throwAnchor = true;
  let follows = 0;
  const t = fakeTimers();
  headWatch({
    readHead: async () => 'h2',
    paneAnchor: () => {
      if (throwAnchor) throw new Error('boom');
      return 'h1';
    },
    visible: () => true,
    follow: async () => (follows++, true),
    timers: t.timers,
  });
  await t.due();
  assert.equal(follows, 0);
  assert.equal(t.ms(), HEAD_POLL_MIN_MS * 2, 're-armed after the throw');
  throwAnchor = false;
  await t.due();
  assert.equal(follows, 1);
});

/** A `weighFollow` harness: the pane shows `panePage` at `anchor`; the server holds `server`. */
function follower(o: { unsaved?: () => boolean; resolving?: () => boolean; alive?: () => boolean; onReread?: () => void }) {
  const calls = { reread: 0, reload: 0 };
  const server = { oid: 'h-restore', page: { hero: 'restored' } as unknown };
  const run = () =>
    weighFollow({
      alive: o.alive ?? (() => true),
      resolving: o.resolving ?? (() => false),
      unsaved: o.unsaved ?? (() => false),
      reread: async () => {
        calls.reread++;
        o.onReread?.();
        return { ok: true, oid: server.oid, page: server.page };
      },
      paneAnchor: () => 'h-pub',
      panePage: () => ({ hero: 'published' }),
      reload: async () => (calls.reload++, true),
    });
  return { calls, server, run };
}

test('WF-01 the restored page differs: the follower reloads the pane', async () => {
  const f = follower({});
  assert.equal(await f.run(), true);
  assert.deepEqual(f.calls, { reread: 1, reload: 1 });
});

test('WF-02 unsaved work typed during the re-read: not weighed, so a later tick follows the same head', async () => {
  let unsaved = false;
  const f = follower({ unsaved: () => unsaved, onReread: () => (unsaved = true) });
  assert.equal(await f.run(), false, 'review r1 finding 1: was counted as weighed and never followed again');
  assert.equal(f.calls.reload, 0);
});

test('WF-03 the watch stopped during the re-read (store replaced, page switched): no reload', async () => {
  let alive = true;
  const f = follower({ alive: () => alive, onReread: () => (alive = false) });
  assert.equal(await f.run(), false);
  assert.equal(f.calls.reload, 0, 'review r1 finding 2: an old follow rebuilt the new store');
});

test('WF-04 a publish / discard re-read is resolving: nothing read, nothing reloaded', async () => {
  const f = follower({ resolving: () => true });
  assert.equal(await f.run(), false);
  assert.deepEqual(f.calls, { reread: 0, reload: 0 });
  let resolving = false;
  const g = follower({ resolving: () => resolving, onReread: () => (resolving = true) });
  assert.equal(await g.run(), false, 'a resolve that started during the round trip wins too');
  assert.equal(g.calls.reload, 0);
});

test('WF-05 the page is equal (another page moved the head): weighed, no reload', async () => {
  const f = follower({});
  f.server.page = { hero: 'published' };
  assert.equal(await f.run(), true);
  assert.equal(f.calls.reload, 0);
});

test('WF-06 unsaved work before the re-read: nothing read', async () => {
  const f = follower({ unsaved: () => true });
  assert.equal(await f.run(), false);
  assert.deepEqual(f.calls, { reread: 0, reload: 0 });
});

test('WF-07 the reload gets the guard: a resolve, a stop or unsaved work during its own round trip turns it false', async () => {
  // review r2 finding 1: `ujraolvas` makes a second read; the guard must reach past it
  let resolving = false;
  let stillAfter: boolean | null = null;
  const g = weighFollow({
    alive: () => true,
    resolving: () => resolving,
    unsaved: () => false,
    reread: async () => ({ ok: true, oid: 'h2', page: { hero: 'restored' } }),
    paneAnchor: () => 'h1',
    panePage: () => ({ hero: 'published' }),
    reload: async (still) => {
      const before = still();
      resolving = true; // a publish answered while the reload's own read was in flight
      stillAfter = still();
      return before && stillAfter;
    },
  });
  assert.equal(await g, false);
  assert.equal(stillAfter, false);
});

// `studio-article-notice-exit` 1.4 (box 40): the follow sends the preview refresh event once its reload succeeded.
test('box 40 the follow dispatches ELONEZET_FRISSITES after an ok reload (source match)', () => {
  const src = readFileSync(
    fileURLToPath(new URL('../../components/studio/lap-szerkeszto.tsx', import.meta.url)),
    'utf8',
  );
  const from = src.indexOf('weighFollow({');
  assert.ok(from > 0, 'weighFollow({ not found');
  const reloadAt = src.indexOf('reload:', from);
  assert.ok(reloadAt > from, 'reload: not found in the weighFollow call');
  const reload = src.slice(reloadAt, src.indexOf('});', reloadAt));
  const call = reload.indexOf('kovetoUjraolvas.current(');
  const dispatch = reload.indexOf('ELONEZET_FRISSITES');
  assert.ok(call > 0, 'the follow reload no longer calls kovetoUjraolvas');
  assert.ok(dispatch > call, 'the dispatch does not stand after the reload call');
  assert.match(reload.slice(call, dispatch), /if \((\w+)\.ok\)/, 'the dispatch is not guarded by the result ok');
});
