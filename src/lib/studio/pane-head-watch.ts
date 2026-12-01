/**
 * The pane learns about a write from the chat while it stays visible and unclicked (`pane-restore-refresh`).
 *
 * Measured in Cowork (2026-11-29 and 11-30, the site-restore proofs): Claude restored the site from the chat, the live
 * page changed, and the Cowork side pane kept showing the page from before the restore until a reload. The pane
 * re-read only on window focus or a visibility change, and in Cowork the person reads the pane without clicking into it.
 *
 * This watch reads only the content head while the pane is visible, and hands a head the pane has not weighed yet to
 * the component's follower (re-read, `paneFollows`, rebuild, preview reload). It never builds a store itself, so the
 * `pane-snapshot.ts` invariant is untouched: the follower rebuilds only with no unsaved work, from one re-read answer.
 *
 * Cost: one head read per tick, starting at `HEAD_POLL_MIN_MS` and doubling to `HEAD_POLL_MAX_MS` while nothing moves.
 * A kick (focus, blur, becoming visible) starts again from the minimum. Nothing runs while the pane is hidden.
 */

import { paneFollows } from './reload-anchor.ts';

export const HEAD_POLL_MIN_MS = 4000;
export const HEAD_POLL_MAX_MS = 32000;

type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (handle: unknown) => void };

const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export type HeadWatch = {
  /** Tick now and restart the back-off (focus, blur, the pane turning visible). */
  kick: () => void;
  stop: () => void;
};

export function headWatch(o: {
  /** The content head's oid; `null` or a throw when it cannot be read (the tick then backs off). */
  readHead: () => Promise<string | null>;
  /** The committed store's own CAS anchor. */
  paneAnchor: () => string;
  /**
   * Weighs the moved head: re-read, and reload the pane when that is safe and worth it. `true` once weighed (reloaded or
   * not); `false` when it could not weigh now (unsaved work, a failed re-read), so a later tick tries again. `alive()`
   * turns false once the watch is stopped (the store was replaced, another page opened): a follow still in flight then
   * acts on nothing after its next await.
   */
  follow: (alive: () => boolean) => Promise<boolean>;
  visible: () => boolean;
  timers?: Timers;
}): HeadWatch {
  const timers = o.timers ?? realTimers;
  let delay = HEAD_POLL_MIN_MS;
  let timer: unknown = null;
  let running = false;
  let again = false;
  let stopped = false;
  /** The last head handed to `follow` and weighed; a head moved by another page is not re-read on every tick. */
  let weighedHead: string | null = null;

  const disarm = () => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };
  const visible = () => {
    try {
      return o.visible();
    } catch {
      return false;
    }
  };
  const arm = () => {
    disarm();
    if (stopped || !visible()) return;
    timer = timers.set(() => {
      timer = null;
      void tick();
    }, delay);
  };
  const alive = () => !stopped;

  const tick = async (): Promise<void> => {
    if (stopped) return;
    if (running) {
      again = true;
      return;
    }
    if (!visible()) return;
    running = true;
    let weighed = false;
    try {
      const head = await o.readHead().catch(() => null);
      if (!stopped && head !== null && head !== o.paneAnchor() && head !== weighedHead) {
        weighed = await o.follow(alive).catch(() => false);
        if (weighed) weighedHead = head;
      }
    } catch {
      // a throwing callback must not end the watch: this tick weighed nothing, the next one tries again
      weighed = false;
    } finally {
      running = false;
    }
    // a weighed change keeps the pace (Claude often writes in a burst); otherwise back off
    delay = weighed ? HEAD_POLL_MIN_MS : Math.min(delay * 2, HEAD_POLL_MAX_MS);
    if (again && !stopped) {
      again = false;
      delay = HEAD_POLL_MIN_MS;
      return tick();
    }
    arm();
  };

  arm();
  return {
    kick: () => {
      if (stopped) return;
      disarm();
      delay = HEAD_POLL_MIN_MS;
      void tick();
    },
    stop: () => {
      stopped = true;
      disarm();
    },
  };
}

/**
 * The component's follower, kept here so a test holds it: weighs a moved head for the open page. `false` (weigh again
 * later) while the watch is stopped, a publish / discard / revert re-read is resolving, or there is unsaved work, checked
 * before AND after the re-read's round trip; `true` once the page is found equal (another page moved the head) or the
 * reload answered ok. The reload itself (`ujraolvas`) checks the unsaved work a third time after its own round trip.
 */
export async function weighFollow(o: {
  alive: () => boolean;
  /** A publish, discard, withdraw, visibility change or revert re-read is running (`PaneState.resolving`). */
  resolving: () => boolean;
  /** Unsaved work in the editor, a local-storage draft or its pending offer. */
  unsaved: () => boolean;
  reread: () => Promise<{ ok: true; oid: string; page: unknown } | { ok: false }>;
  paneAnchor: () => string;
  panePage: () => unknown;
  /**
   * Re-reads and rebuilds (`ujraolvas`). `still()` is the same guard, for the reload to check after its own round trip:
   * false means drop the answer and touch nothing.
   */
  reload: (still: () => boolean) => Promise<boolean>;
}): Promise<boolean> {
  const blocked = () => !o.alive() || o.resolving() || o.unsaved();
  if (blocked()) return false;
  const v = await o.reread();
  if (!v.ok || blocked()) return false;
  const differs = paneFollows({
    unsavedWork: false,
    paneOid: o.paneAnchor(),
    serverOid: v.oid,
    panePage: o.panePage(),
    serverPage: v.page,
  });
  if (!differs) return true;
  return o.reload(() => !blocked());
}
