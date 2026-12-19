/**
 * The pure helpers of the site-snapshot card — `studio-ui-gaps` D5, D12.
 *
 * ⚠ CLIENT-SAFE: only TYPES come from `site-snapshot.ts` (it imports `copy-resolver.ts`, the server-only catalogue; a
 * `'use client'` file may not reach it, `copy-resolver.test.ts`). The sentences here are the SERVER's, carried verbatim:
 * the warning and the message are never rewritten, so the pane and the agent show the same words (`ajto-terv.ts` D3).
 */
import type { RestoreAnswer, RestorePlanAnswer, SiteChange } from './site-snapshot.ts';

/** The name field's limit; the same value as `site-snapshot.ts` `SNAPSHOT_NAME_MAX` (a test pins them together). */
export const VIEW_SNAPSHOT_NAME_MAX = 80;

/** How many changes the card lists; the rest is a count. A product limit of the view, not of the server's plan. */
export const PLAN_SHOWN = 20;

export type PlanView = {
  /** The first `shown` changes, in the server's order. */
  readonly shown: readonly SiteChange[];
  /** How many more the plan has („és még {n}”). */
  readonly rest: number;
  readonly counts: RestorePlanAnswer['counts'];
  /** ⚠ The server's sentences, verbatim. */
  readonly warning: string;
  readonly message: string;
  readonly snapshotName: string;
};

/** The plan as the card shows it: the first 20 changes and the rest as a count; the warning is always whole. */
export function planView(plan: RestorePlanAnswer, shown: number = PLAN_SHOWN): PlanView {
  const take = Math.max(0, Math.floor(shown));
  return {
    shown: plan.changes.slice(0, take),
    rest: Math.max(0, plan.changes.length - take),
    counts: plan.counts,
    warning: plan.warning,
    message: plan.message,
    snapshotName: plan.snapshot.name,
  };
}

/** What an applied restore tells: its counts, and the before-restore snapshot that undoes it. */
export type AppliedView = {
  readonly restore: number;
  readonly addBack: number;
  readonly remove: number;
  /** The name of the automatic before-restore snapshot: restoring that one undoes this. */
  readonly beforeName: string;
  readonly message: string;
};

/** The card's restore state for one snapshot row. */
export type RestoreState = {
  /** The plan being shown, or `null`. */
  readonly plan: RestorePlanAnswer | null;
  /** The plan id the next „Visszaállítom” sends: the plan's own, replaced by a fresh one on a stale answer. */
  readonly planId: string | null;
  /** The server's „stale plan” sentence while the fresh plan is shown; `null` otherwise. */
  readonly stale: string | null;
  /** The server's sentence of the last refusal (the plan, if any, stays); `null` otherwise. */
  readonly refusal: string | null;
  /** The server's „nothing to restore” sentence. */
  readonly unchanged: string | null;
  readonly applied: AppliedView | null;
};

export const EMPTY_RESTORE_STATE: RestoreState = { plan: null, planId: null, stale: null, refusal: null, unchanged: null, applied: null };

/**
 * The next state after the server's answer:
 * - a plan: shown, its id stored;
 * - a stale answer (`elavult-terv`) with a fresh plan: the stale sentence and the FRESH plan id replace the stored
 *   ones, so the next confirm cannot send the old id again (`site-snapshot.ts` `restoreSiteSnapshot`);
 * - an applied restore: the plan is gone, the before-restore snapshot is named;
 * - any other refusal: the state stays and carries the server's sentence.
 */
export function nextPlanState(state: RestoreState, answer: RestoreAnswer): RestoreState {
  if (!answer.ok) {
    if (answer.error === 'elavult-terv' && answer.plan !== undefined) {
      return { ...EMPTY_RESTORE_STATE, plan: answer.plan, planId: answer.plan.planId, stale: answer.message };
    }
    return { ...state, stale: null, refusal: answer.message };
  }
  switch (answer.phase) {
    case 'plan':
      return { ...EMPTY_RESTORE_STATE, plan: answer, planId: answer.planId };
    case 'unchanged':
      return { ...EMPTY_RESTORE_STATE, unchanged: answer.message };
    case 'applied':
      return {
        ...EMPTY_RESTORE_STATE,
        applied: {
          restore: answer.counts.restore,
          addBack: answer.counts.addBack,
          remove: answer.counts.remove,
          beforeName: answer.beforeRestore.name,
          message: answer.message,
        },
      };
  }
}
