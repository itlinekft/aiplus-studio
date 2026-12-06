/**
 * THE HELD CALL — the design job's pack relay with no wait in the client's Claude.
 *
 * A lean run sends one pack after another, and the worker publishes the next one seconds after an answer. Before this
 * module the client's Claude slept between two looks (`pollAfterSeconds`), and every look was a turn of its own. Here
 * the tool call itself waits on the server: `submit_design_pack` (after it closed an answer) and `get_design_job`
 * re-read the job and its pack until a pack waits, the job leaves the worker's running states, or the hold time ends.
 * The answer then carries the next pack (`next`, the overview `get_design_pack` gives), or the job's state.
 *
 * - **The hold time is a server setting**, `STUDIO_DESIGN_HOLD_SECONDS` (`.env.example`): 50 by default, under the
 *   lowest tool timeout a Claude client can be set to (60 s); 0 switches the hold off and the answers are exactly the
 *   ones before this module. It is the time budget of the whole tool call, counted from the handler's start; the last
 *   check starts `HOLD_RESERVE_MS` before it ends, which leaves room for that check, the answer and the audit row.
 * - **Held:** a job the worker runs (`fut`), unless it showed no sign of life for `HOLD_STALE_SECONDS`. **Never
 *   held:** the queue, a repair pass (`javit`: no pack comes in it), a requested go-live or discard, a finished job,
 *   a partial submit. Those keep their answer and their `pollAfterSeconds`.
 * - **"Call again now" only while a pack can be near** (`packNear`): within `packFlowWindow` of the last closed
 *   answer, or within `firstPackWindow` of the run's start. A held call that ends at its bound then says 0.
 *   In the long last wait (the gates, the install, the preview build) a look is still held, but at its bound the
 *   answer is the long round it was before: a model turn every minute over a conversation that holds the packs would
 *   cost more than it saves, and with a dead worker it would never end.
 * - **Additive** (principle 12): no field an older client reads is removed or changes type; `next` and `job` are new.
 * - **Fails open** (principle 2): a store error on a later check ends the hold and the call gives the answer it gave
 *   before this module, with its suggested wait, never "call again now": a failing or rate-limited store must not be
 *   asked again at once. The answer that `submit_design_pack` committed stands whatever the hold does.
 * - **One check is one head read:** the git store caches the branch head for 2 s (`store-git.ts`), under the 3 s
 *   between checks, so every check asks the source; the tree and the blobs are read again only when the head moved.
 * - **Logs** carry the job id, seconds and counts, never a pack's or an answer's text (principle 8).
 *
 * ⚠ Imports are RELATIVE (Node tests load this module).
 */
import type { ContentStore } from '../content-store/contract.ts';
import { HELD_AGAIN_STEP, munkaValaszKi } from './mcp.ts';
import { POLL_AFTER_SECONDS, type DesignMunka } from './munka.ts';
import { nextPackStep, packOverview, packState, type DesignPack, type PackAnswer, type PackWaiting } from './pack.ts';
import { designMunkaOlvas } from './tar.ts';

const TAG = '[design-hold]';

/** The hold time when the setting is absent. */
export const HOLD_DEFAULT_SECONDS = 50;
/** The shortest hold worth making: the reserve plus one pause between checks. A smaller value is refused. */
export const HOLD_MIN_SECONDS = 15;
/** The longest hold the setting may ask for: under the MCP route's `maxDuration` (120 s) with room for the call's own work. */
export const HOLD_MAX_SECONDS = 100;
/** The pause between two checks. Longer than the git store's head cache (2 s), so each check reads a fresh head. */
export const HOLD_CHECK_MS = 3_000;
/** Kept free at the end of the call's time budget: the last check, the answer's assembly, the audit row, the network. */
export const HOLD_RESERVE_MS = 10_000;
/** A running job with no state change and no closed answer for this long is not held: its worker may be gone. */
export const HOLD_STALE_SECONDS = 30 * 60;

/**
 * The hold time in seconds from `STUDIO_DESIGN_HOLD_SECONDS`. Absent: the default. `0`: off. A value that is not 0
 * or a whole number of `HOLD_MIN_SECONDS`–`HOLD_MAX_SECONDS` switches the hold off (the behaviour before this
 * module) with a warning that names the fix.
 */
const warnedBadSettings = new Set<string>();
export function holdSeconds(env: Record<string, string | undefined>): number {
  const raw = env.STUDIO_DESIGN_HOLD_SECONDS?.trim();
  if (raw === undefined || raw === '') return HOLD_DEFAULT_SECONDS;
  const n = /^\d{1,3}$/.test(raw) ? Number(raw) : Number.NaN;
  if (n === 0 || (n >= HOLD_MIN_SECONDS && n <= HOLD_MAX_SECONDS)) return n;
  if (warnedBadSettings.has(raw)) return 0;
  warnedBadSettings.add(raw);
  console.warn(
    `${TAG} WARNING STUDIO_DESIGN_HOLD_SECONDS is not 0 or a whole number of ${HOLD_MIN_SECONDS}–${HOLD_MAX_SECONDS}: the hold is off. ` +
      `Set it to a number in that range, or remove it for the default (${HOLD_DEFAULT_SECONDS}).`,
  );
  return 0;
}

/** True while the worker's theme run is alive: the only state a pack comes in, and the only one a call is held in. */
export const heldState = (m: DesignMunka): boolean => m.allapot === 'fut';

const secondsSince = (nowMs: number, iso: string): number => (nowMs - Date.parse(iso)) / 1000;

/**
 * True while the worker's next pack can be near: the last answer was closed within `packFlowWindow`, or no answer
 * was closed yet and the run started within `firstPackWindow`. Only then does a held call that ran out
 * say "call again now".
 */
export function packNear(m: DesignMunka, nowMs: number, answeredAt: string | null): boolean {
  if (!heldState(m)) return false;
  const since = secondsSince(nowMs, answeredAt ?? m.lepesek.find((l) => l.allapot === 'fut')?.ido ?? m.frissitve);
  return since >= 0 && since < (answeredAt === null ? POLL_AFTER_SECONDS.firstPackWindow : POLL_AFTER_SECONDS.packFlowWindow);
}

/** True when the running job gave no sign of life (a state change, a closed answer) for `HOLD_STALE_SECONDS`. */
function stale(m: DesignMunka, nowMs: number, answeredAt: string | null): boolean {
  const last = Math.max(Date.parse(m.frissitve), answeredAt === null ? 0 : Date.parse(answeredAt));
  return !(nowMs - last < HOLD_STALE_SECONDS * 1000);
}

export type HoldDeps = {
  readonly store: ContentStore;
  /** Milliseconds since the epoch; tests pass a fake clock. */
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly everyMs?: number;
  /** What the tool adds to a job answer after it is built (a red end's findings); the hold does not know its fields. */
  readonly decorate?: (answer: Record<string, unknown>, munka: DesignMunka) => Promise<Record<string, unknown>>;
};

export type HoldEnd = 'pack' | 'state' | 'bound' | 'off' | 'stale' | 'error';

export type HoldResult = {
  /** Why the hold ended: a pack waits, the job is not in the held state, the time ran out, the hold is off, the job is stale, a read failed. */
  readonly end: HoldEnd;
  readonly munka: DesignMunka;
  readonly pack: DesignPack | null;
  readonly answer: PackAnswer | null;
  /** When the last pack's answer was closed, if no pack waits (`packFlow`'s `answeredAt`). */
  readonly answeredAt: string | null;
  readonly checks: number;
  readonly heldMs: number;
};

const realSleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/**
 * Re-reads the job and its pack until a pack waits, the job is not in the held state, or the next check would start
 * after `deadlineMs`. `deadlineMs: null` is the hold switched off: one read, the answer before this module.
 *
 * The first check's read error is thrown, as before this module. A later check's error ends the hold (`error`) with
 * the last state read.
 */
export async function awaitPack(d: HoldDeps, munka: DesignMunka, deadlineMs: number | null): Promise<HoldResult> {
  const now = d.now ?? (() => Date.now());
  const sleep = d.sleep ?? realSleep;
  const everyMs = d.everyMs ?? HOLD_CHECK_MS;
  const t0 = now();
  let m = munka;
  let answeredAt: string | null = null;
  let checks = 0;
  const out = (end: HoldEnd, pack: DesignPack | null = null, answer: PackAnswer | null = null): HoldResult => ({ end, munka: m, pack, answer, answeredAt, checks, heldMs: now() - t0 });
  for (;;) {
    checks += 1;
    try {
      if (checks > 1) {
        const r = await designMunkaOlvas({ store: d.store }, { id: m.id });
        if (!r.ok) {
          console.warn(`${TAG} ${m.id}: the job was not readable on check ${checks} (${r.error}) — the hold ends`);
          return out('error');
        }
        m = r.munka;
      }
      // packs exist only while the theme run is alive (`fut`); same rule as `packFlow`
      const s = m.allapot === 'fut' ? await packState(d.store, m.id) : { pack: null, answer: null };
      if (s.pack && !s.answer?.done) return out('pack', s.pack, s.answer);
      answeredAt = s.pack && s.answer?.done ? s.answer.updated : null;
    } catch (err) {
      if (checks === 1) throw err;
      console.warn(`${TAG} ${m.id}: check ${checks} failed (${(err as Error).name}) — the hold ends`);
      return out('error');
    }
    if (!heldState(m)) return out('state');
    if (deadlineMs === null) return out('off');
    if (stale(m, now(), answeredAt)) return out('stale');
    if (now() + everyMs > deadlineMs) return out('bound');
    await sleep(everyMs);
  }
}

const waiting = (r: HoldResult): PackWaiting | null =>
  r.pack ? { pack: r.pack.pack, outputs: r.pack.outputs.length, received: Object.keys(r.answer?.files ?? {}).length } : null;

/** `next`: the waiting pack as `get_design_pack` gives it without parameters, minus the call's own `nextStep`. */
function nextOf(r: HoldResult): (Record<string, unknown> & { readonly batches: number }) | undefined {
  if (!r.pack) return undefined;
  const next: Record<string, unknown> & { readonly batches: number } = { ...packOverview(r.pack, r.answer) };
  delete next.nextStep;
  return next;
}

export type HoldCall = {
  /** `Date.now()` at the start of the tool call: the hold time is counted from here. */
  readonly started: number;
  /** `holdSeconds(process.env)`; 0 is off. */
  readonly seconds: number;
  /** The Studio origin the caller reached (`keresEredet`). */
  readonly eredet: string;
};

/** The last moment a check may start: the call's time budget minus the reserve. `null`: the hold is off. */
const deadline = (c: HoldCall): number | null => (c.seconds > 0 ? c.started + c.seconds * 1000 - HOLD_RESERVE_MS : null);

function logHeld(tool: string, r: HoldResult): void {
  if (r.checks > 1 || r.end === 'error') console.info(`${TAG} ${r.munka.id} ${tool}: held ${Math.round(r.heldMs / 1000)} s, ${r.checks} check(s), end=${r.end}`);
}

/** The job's answer after a hold: `munkaValaszKi`, with the waiting pack as `next`, and "call again now" only at a bound with a pack near. */
async function jobAnswer(d: HoldDeps, r: HoldResult, c: HoldCall): Promise<Record<string, unknown>> {
  const nowMs = (d.now ?? (() => Date.now()))();
  const most = new Date(nowMs);
  const decorate = d.decorate ?? (async (a: Record<string, unknown>) => a);
  // the hold switched off, or a failed check: the answer before this module, with no `next` and the suggested waits
  if (c.seconds <= 0 || r.end === 'error') return decorate(munkaValaszKi(r.munka, c.eredet, most, waiting(r), r.answeredAt), r.munka);
  const next = nextOf(r);
  const held = r.end === 'bound' && packNear(r.munka, nowMs, r.answeredAt);
  return decorate(munkaValaszKi(r.munka, c.eredet, most, waiting(r), r.answeredAt, { held, ...(next ? { next } : {}) }), r.munka);
}

/**
 * `get_design_job`: the job's answer; while the worker runs the job and no pack waits, the call is held first. With
 * the hold off this is the answer before this module, field for field.
 */
export async function designJobHeld(d: HoldDeps, munka: DesignMunka, c: HoldCall): Promise<Record<string, unknown>> {
  const r = await awaitPack(d, munka, deadline(c));
  logHeld('get_design_job', r);
  return jobAnswer(d, r, c);
}

/**
 * `submit_design_pack`: what `designPackSubmit` returned, and after a closed answer (`done: true`) the hold. The
 * answer keeps every field it had and gains `next` (the next pack) or `job` (the job's state when it left the
 * worker's theme run); at the bound it says to call `get_design_job` at once. A refusal, a partial submit and a
 * switched-off hold pass through unchanged, and so does the answer when the hold fails: the write is done, so
 * nothing here may turn the call into an error.
 */
export async function designSubmitHeld(d: HoldDeps, submitted: Record<string, unknown>, c: HoldCall): Promise<Record<string, unknown>> {
  if (submitted.ok !== true || submitted.done !== true || c.seconds <= 0 || typeof submitted.id !== 'string') return submitted;
  try {
    const read = await designMunkaOlvas({ store: d.store }, { id: submitted.id });
    if (!read.ok) return submitted;
    const r = await awaitPack(d, read.munka, deadline(c));
    logHeld('submit_design_pack', r);
    if (r.end === 'pack') {
      const next = nextOf(r)!;
      return { ...submitted, pollAfterSeconds: POLL_AFTER_SECONDS.packWaiting, next, nextStep: `A válaszod megérkezett. ${nextPackStep(next.batches)}` };
    }
    if (r.end === 'state') {
      const job = await jobAnswer(d, r, c);
      return { ...submitted, pollAfterSeconds: job.pollAfterSeconds, job, nextStep: `A válaszod megérkezett. ${String(job.nextStep)}` };
    }
    // the answer was closed seconds ago, so the next pack is near: the next call follows at once and is held too. The
    // loop's end is the next call's `packNear` (120 s after the last closed answer), not a check made here.
    if (r.end === 'bound') return { ...submitted, pollAfterSeconds: POLL_AFTER_SECONDS.heldAgain, nextStep: `A válaszod megérkezett. ${HELD_AGAIN_STEP}` };
    return submitted;
  } catch (err) {
    console.warn(`${TAG} ${submitted.id} submit_design_pack: the hold failed (${(err as Error).name}) — answered without it`);
    return submitted;
  }
}
