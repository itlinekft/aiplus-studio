import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  PREVIEW_HYDRATED_EVENT,
  PREVIEW_HYDRATED_FLAG,
  afterIframeHydrated,
  type PreviewHydrationWindow,
} from './preview-hydration.ts';

function fakeWindow(hydrated = false) {
  const listeners = new Map<string, Set<() => void>>();
  let nextTimer = 1;
  const timers = new Map<number, () => void>();
  const win: PreviewHydrationWindow & {
    [PREVIEW_HYDRATED_FLAG]?: boolean;
    emit(type: string): void;
    flushTimers(): void;
    pendingListeners(): number;
    pendingTimers(): number;
  } = {
    [PREVIEW_HYDRATED_FLAG]: hydrated,
    addEventListener(type, fn) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    setTimeout(fn) {
      const id = nextTimer++;
      timers.set(id, fn);
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeout(id) {
      timers.delete(id as unknown as number);
    },
    emit(type) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn();
    },
    flushTimers() {
      for (const [id, fn] of [...timers.entries()]) {
        timers.delete(id);
        fn();
      }
    },
    pendingListeners() {
      return listeners.get(PREVIEW_HYDRATED_EVENT)?.size ?? 0;
    },
    pendingTimers() {
      return timers.size;
    },
  };
  return win;
}

test('BH-16: afterIframeHydrated runs immediately when the iframe already hydrated', () => {
  const win = fakeWindow(true);
  let calls = 0;
  const cancel = afterIframeHydrated(win, () => {
    calls += 1;
  });
  assert.equal(calls, 1);
  assert.equal(win.pendingListeners(), 0);
  assert.equal(win.pendingTimers(), 0);
  cancel();
});

test('BH-16: afterIframeHydrated waits for the hydration event and fires once, cancelling the fallback timer', () => {
  const win = fakeWindow(false);
  let calls = 0;
  afterIframeHydrated(win, () => {
    calls += 1;
  });
  assert.equal(calls, 0);
  assert.equal(win.pendingListeners(), 1);
  assert.equal(win.pendingTimers(), 1);

  win.emit(PREVIEW_HYDRATED_EVENT);
  assert.equal(calls, 1);
  assert.equal(win.pendingListeners(), 0);
  assert.equal(win.pendingTimers(), 0);

  win.flushTimers();
  assert.equal(calls, 1);
});

test('BH-16: afterIframeHydrated falls back when a page does not emit the beacon, and cancel stops both', () => {
  const win = fakeWindow(false);
  let calls = 0;
  afterIframeHydrated(win, () => {
    calls += 1;
  });
  win.flushTimers();
  assert.equal(calls, 1);
  assert.equal(win.pendingListeners(), 0);

  const win2 = fakeWindow(false);
  let calls2 = 0;
  const cancel = afterIframeHydrated(win2, () => {
    calls2 += 1;
  });
  cancel();
  win2.emit(PREVIEW_HYDRATED_EVENT);
  win2.flushTimers();
  assert.equal(calls2, 0);
});
