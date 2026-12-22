/**
 * The language switch's markers over a page load: read once, fresh only, and never an error.
 *
 * `node --experimental-strip-types --test src/lib/studio/ui-lang-pending.test.ts`
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  PENDING_SWITCH_KEY,
  WRITE_IN_FLIGHT_KEY,
  clearPendingSwitch,
  keepPendingSwitch,
  markWriteEnded,
  markWriteStarted,
  resendDelay,
  takePendingSwitch,
} from './ui-lang-pending.ts';

const NOW = 1_800_000_000_000;

function tab() {
  const kept = new Map<string, string>();
  const storage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
  return { kept, store: () => storage };
}

test('a kept press is taken once, and both records are removed', () => {
  const t = tab();
  keepPendingSwitch(t.store, 'en', NOW);
  assert.deepEqual(takePendingSwitch(t.store, NOW + 9000), { lang: 'en', inFlight: null });
  assert.equal(t.kept.size, 0);
  assert.equal(takePendingSwitch(t.store, NOW + 9000), null);
});

test('a press older than a minute, or from the future, is nothing and is removed', () => {
  const t = tab();
  keepPendingSwitch(t.store, 'en', NOW - 60_001);
  assert.equal(takePendingSwitch(t.store, NOW), null);
  assert.equal(t.kept.size, 0);

  keepPendingSwitch(t.store, 'en', NOW + 1);
  assert.equal(takePendingSwitch(t.store, NOW), null);
  assert.equal(t.kept.size, 0);

  keepPendingSwitch(t.store, 'en', NOW - 60_000);
  assert.deepEqual(takePendingSwitch(t.store, NOW), { lang: 'en', inFlight: null });
});

test('bad JSON, a bad language, a missing time and a missing key are nothing', () => {
  const t = tab();
  assert.equal(takePendingSwitch(t.store, NOW), null);
  for (const raw of ['{', 'null', '"en"', JSON.stringify({ lang: 'de', at: NOW }), JSON.stringify({ lang: 'en' }), JSON.stringify({ lang: 'en', at: String(NOW) })]) {
    t.kept.set(PENDING_SWITCH_KEY, raw);
    assert.equal(takePendingSwitch(t.store, NOW), null, raw);
    assert.equal(t.kept.size, 0, raw);
  }
});

test('the last pick wins, and a cleared press is gone', () => {
  const t = tab();
  keepPendingSwitch(t.store, 'en', NOW);
  keepPendingSwitch(t.store, 'hu', NOW + 10);
  assert.equal(takePendingSwitch(t.store, NOW + 20)?.lang, 'hu');

  keepPendingSwitch(t.store, 'en', NOW);
  clearPendingSwitch(t.store);
  assert.equal(takePendingSwitch(t.store, NOW), null);
});

test('a write in flight comes with the press; an ended or a stale one does not', () => {
  const t = tab();
  keepPendingSwitch(t.store, 'hu', NOW);
  markWriteStarted(t.store, 'en', NOW - 500);
  assert.deepEqual(takePendingSwitch(t.store, NOW), { lang: 'hu', inFlight: { lang: 'en', at: NOW - 500 } });
  assert.equal(t.kept.has(WRITE_IN_FLIGHT_KEY), false);

  keepPendingSwitch(t.store, 'hu', NOW);
  markWriteStarted(t.store, 'en', NOW);
  markWriteEnded(t.store);
  assert.deepEqual(takePendingSwitch(t.store, NOW), { lang: 'hu', inFlight: null });

  keepPendingSwitch(t.store, 'hu', NOW);
  markWriteStarted(t.store, 'en', NOW - 60_001);
  assert.deepEqual(takePendingSwitch(t.store, NOW), { lang: 'hu', inFlight: null });
});

test('an unanswered write keeps the record: a later start does not replace it until an answer or the minute', () => {
  const t = tab();
  keepPendingSwitch(t.store, 'hu', NOW);
  markWriteStarted(t.store, 'en', NOW - 500);
  // The old page's request was cut off by the load; its queue starts the wanted language at once.
  markWriteStarted(t.store, 'hu', NOW - 400);
  assert.deepEqual(takePendingSwitch(t.store, NOW), { lang: 'hu', inFlight: { lang: 'en', at: NOW - 500 } });

  markWriteStarted(t.store, 'en', NOW - 500);
  markWriteEnded(t.store);
  markWriteStarted(t.store, 'hu', NOW - 400);
  keepPendingSwitch(t.store, 'hu', NOW);
  assert.deepEqual(takePendingSwitch(t.store, NOW), { lang: 'hu', inFlight: { lang: 'hu', at: NOW - 400 } });

  // A record past the write window (a real network failure 20 s ago) does not hold the new write back.
  t.kept.set(WRITE_IN_FLIGHT_KEY, JSON.stringify({ lang: 'en', at: NOW - 20_000 }));
  markWriteStarted(t.store, 'hu', NOW);
  keepPendingSwitch(t.store, 'hu', NOW);
  assert.deepEqual(takePendingSwitch(t.store, NOW), { lang: 'hu', inFlight: { lang: 'hu', at: NOW } });

  // Inside the window it does.
  t.kept.set(WRITE_IN_FLIGHT_KEY, JSON.stringify({ lang: 'en', at: NOW - 7_000 }));
  markWriteStarted(t.store, 'hu', NOW);
  keepPendingSwitch(t.store, 'hu', NOW);
  assert.deepEqual(takePendingSwitch(t.store, NOW), { lang: 'hu', inFlight: { lang: 'en', at: NOW - 7_000 } });
});

test('the re-send waits only behind a write of another language, up to 8 s from its start', () => {
  assert.equal(resendDelay({ lang: 'hu', inFlight: null }, NOW), 0);
  assert.equal(resendDelay({ lang: 'hu', inFlight: { lang: 'hu', at: NOW - 2000 } }, NOW), 0);
  assert.equal(resendDelay({ lang: 'hu', inFlight: { lang: 'en', at: NOW - 2000 } }, NOW), 6000);
  assert.equal(resendDelay({ lang: 'hu', inFlight: { lang: 'en', at: NOW - 9000 } }, NOW), 0);
});

test('a store that refuses everything: no throw, no marker', () => {
  const refuse = () => {
    throw new Error('SecurityError');
  };
  for (const store of [() => ({ getItem: refuse, setItem: refuse, removeItem: refuse }), refuse]) {
    keepPendingSwitch(store, 'en', NOW);
    markWriteStarted(store, 'en', NOW);
    markWriteEnded(store);
    clearPendingSwitch(store);
    assert.equal(takePendingSwitch(store, NOW), null);
  }
});
