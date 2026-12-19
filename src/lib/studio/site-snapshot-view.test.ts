import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RESTORE_MAX_CHANGES, SNAPSHOT_NAME_MAX, type RestoreAnswer, type RestorePlanAnswer, type SiteChange } from './site-snapshot.ts';
import { EMPTY_RESTORE_STATE, PLAN_SHOWN, VIEW_SNAPSHOT_NAME_MAX, nextPlanState, planView } from './site-snapshot-view.ts';

// `studio-ui-gaps` 1.3 — the card's plan view and its state machine, on invented plans.

const change = (n: number): SiteChange => ({ key: `pages/oldal-${String(n).padStart(3, '0')}.hu.json`, kind: 'page', change: 'restore', layer: 'live' });

const SNAP = { id: '20261201-100000-abc1234', name: 'karácsony előtt', at: '2026-12-01T10:00:00.000Z', kind: 'manual' as const, oid: 'abc1234' };

function plan(planId: string, total: number, warning = 'Figyelem: a visszaállítás azonnal megváltoztatja az élő oldalt.'): RestorePlanAnswer {
  return {
    ok: true,
    phase: 'plan',
    planId,
    snapshot: SNAP,
    changes: Array.from({ length: total }, (_, i) => change(i + 1)),
    counts: { restore: total, addBack: 0, remove: 0, goesLive: 0, goesHidden: 0, byKind: { page: total } },
    warning,
    message: `Ez a terv: ${total} dokumentum változna. Még semmi nem íródott.`,
  };
}

test('a plan of 100 changes shows the first 20 and counts the other 80; the warning is whole', () => {
  const p = plan('plan-1', 100);
  const v = planView(p);
  assert.equal(PLAN_SHOWN, 20);
  assert.equal(v.shown.length, 20);
  assert.equal(v.rest, 80);
  assert.equal(v.shown[0]!.key, 'pages/oldal-001.hu.json');
  assert.equal(v.shown[19]!.key, 'pages/oldal-020.hu.json');
  assert.equal(v.warning, p.warning, 'the server’s sentence, verbatim');
  assert.equal(v.message, p.message);
  assert.equal(v.snapshotName, 'karácsony előtt');
});

test('a short plan lists everything and has no rest; the limit is a parameter', () => {
  assert.deepEqual([planView(plan('p', 3)).shown.length, planView(plan('p', 3)).rest], [3, 0]);
  const five = planView(plan('p', 12), 5);
  assert.deepEqual([five.shown.length, five.rest], [5, 7]);
});

test('a plan answer is stored with its plan id', () => {
  const next = nextPlanState(EMPTY_RESTORE_STATE, plan('plan-1', 3));
  assert.equal(next.planId, 'plan-1');
  assert.equal(next.plan?.planId, 'plan-1');
  assert.equal(next.stale, null);
});

test('a stale answer replaces the stored plan id with the fresh one and carries the stale sentence', () => {
  const first = nextPlanState(EMPTY_RESTORE_STATE, plan('plan-old', 3));
  const stale: RestoreAnswer = {
    ok: false,
    error: 'elavult-terv',
    message: 'A terv elavult, mert az oldal közben változott. Semmi nem íródott, itt az új terv.',
    plan: plan('plan-fresh', 4),
  };
  const next = nextPlanState(first, stale);
  assert.equal(next.planId, 'plan-fresh', 'the next confirm sends the fresh id');
  assert.equal(next.plan?.changes.length, 4);
  assert.equal(next.stale, stale.message);
  assert.equal(next.refusal, null);
  assert.equal(next.applied, null);
});

test('an applied answer names the before-restore snapshot and clears the plan', () => {
  const first = nextPlanState(EMPTY_RESTORE_STATE, plan('plan-1', 3));
  const applied: RestoreAnswer = {
    ok: true,
    phase: 'applied',
    snapshot: SNAP,
    counts: { restore: 2, addBack: 1, remove: 0 },
    changes: [],
    beforeRestore: { id: '20261201-110000-def5678', name: 'Visszaállítás előtt: karácsony előtt', at: '2026-12-01T11:00:00.000Z', kind: 'before-restore', oid: 'def5678' },
    message: 'Az oldal visszaállt.',
  };
  const next = nextPlanState(first, applied);
  assert.equal(next.plan, null);
  assert.equal(next.planId, null);
  assert.deepEqual(next.applied, { restore: 2, addBack: 1, remove: 0, beforeName: 'Visszaállítás előtt: karácsony előtt', message: 'Az oldal visszaállt.' });
});

test('a refusal keeps the plan and its id, and carries the server’s sentence', () => {
  const first = nextPlanState(EMPTY_RESTORE_STATE, plan('plan-1', 3));
  const refused: RestoreAnswer = { ok: false, error: 'snapshot_too_large', message: 'Ekkora visszaállítást az üzemeltető végez el.' };
  const next = nextPlanState(first, refused);
  assert.equal(next.planId, 'plan-1');
  assert.equal(next.plan, first.plan);
  assert.equal(next.refusal, 'Ekkora visszaállítást az üzemeltető végez el.');
  // a stale refusal WITHOUT a fresh plan is just a refusal: the old id stays and nothing is invented
  const noPlan = nextPlanState(first, { ok: false, error: 'elavult-terv', message: 'Elavult.' });
  assert.equal(noPlan.planId, 'plan-1');
  assert.equal(noPlan.refusal, 'Elavult.');
});

test('an unchanged answer carries the server’s sentence and no plan', () => {
  const next = nextPlanState(EMPTY_RESTORE_STATE, { ok: true, phase: 'unchanged', snapshot: SNAP, message: 'Az oldal most is olyan.' });
  assert.equal(next.unchanged, 'Az oldal most is olyan.');
  assert.equal(next.plan, null);
});

test('the view repeats the name limit of the server, and shows fewer changes than the server allows in one plan', () => {
  assert.equal(VIEW_SNAPSHOT_NAME_MAX, SNAPSHOT_NAME_MAX);
  assert.ok(PLAN_SHOWN < RESTORE_MAX_CHANGES);
});
