/**
 * THE NEXT-STEP HINT ON A TOOL RESULT — `next-step-server-hint` D2.
 *
 * The guide's two rules reached Claude only through skill text, and a change request can run with no Studio skill
 * loaded. Claude reads the Studio's own tool answers in every case, so two catalogue sentences travel on them:
 *
 * - `buttonHandoff`: a reply that sends the person to a Studio button ends on „Ha megnyomtad, írd: kész.”, and the
 *   change is read back after „kész”. It never depends on the offers switch: it is not an offer.
 * - `nextStepOffer`: offer one next step, the Studio's own. Only while the site's switch `guide.next_step_offers` is
 *   on, and only on an answer that finished something. It is an object (`studio-computed-next-step` D5): the rule when
 *   to offer, with the computed step on the writes that leave no button (`COMPUTED_STEP_WRITES`), and with the tool to
 *   call everywhere else — a draft's step would be stale by the time the button is pressed.
 *
 * Both go into the result CONTENT, never into a tool description. The sentences are our own catalogue text; a step
 * adds only a page path or an article slug (`next-step/steps.ts`), and nothing from the guide's document is echoed
 * (`aiplus-foreign-text.md` rule 6).
 *
 * ⚠ ONE place, not one per handler: `registerStudioTools` wraps the server, so every handler's answer passes here. A
 * write tool is the catalogue's `readOnlyHint: false`, so a new write tool is covered without remembering it.
 *
 * ⚠ The hint never breaks an answer: anything that is no JSON object comes back unchanged, and so does every answer
 * when something here fails (principle 2).
 *
 * Pure: the tool's name and class, the switch reader, the sentences and the step reader are parameters. No import at
 * all, so Node
 * `--experimental-strip-types` loads it.
 */

/** The result field that tells how a reply naming a Studio button ends. */
export const BUTTON_HANDOFF_FIELD = 'buttonHandoff';
/** The result field that tells Claude to offer one next step. */
export const NEXT_STEP_OFFER_FIELD = 'nextStepOffer';

/** The catalogue keys under `mcp.next.step`. */
export type StepHintTextKey = 'handoff' | 'offerAfterChange' | 'offerAfterDone' | 'handoffNoPublish' | 'noRightOffer';

/**
 * The sentences for this caller. Without `content.publish` the publishing buttons are disabled, so
 * the hand-off says who can publish, and each offer rule says a draft waiting for somebody else holds no offer back.
 */
export function hintTextFor(canPublish: boolean, text: (key: StepHintTextKey) => string): (key: StepHintTextKey) => string {
  if (canPublish) return text;
  return (key) => {
    if (key === 'handoff') return text('handoffNoPublish');
    const rule = text(key);
    return rule ? `${rule} ${text('noRightOffer')}` : rule;
  };
}

/** Read tools whose answer hands the person a Studio button: they carry `buttonHandoff` like a write tool. */
export const HANDOFF_READS: readonly string[] = [
  'request_go_live',
  'get_brand_kit',
  'get_design_job',
  'get_social_post',
  'studio_list_editors',
];

/**
 * Write tools that finish nothing the person asked for: an upload ticket, a render, a design job's start and pack, a
 * site snapshot, the supplement writer. They carry `buttonHandoff` and never `nextStepOffer`.
 */
export const NO_OFFER_WRITES: readonly string[] = [
  'create_image_upload',
  'create_design_upload',
  'create_brand_upload',
  'render_social_post_image',
  'submit_design_pack',
  'start_design_job',
  'studio_create_site_snapshot',
  'studio_set_skill_supplement',
];

/**
 * The reads Claude makes to see what a pressed button changed. They carry `nextStepOffer` with the "after kész" text,
 * which limits itself to a „kész” just said or a go-live check that got stuck.
 *
 * Deliberately absent: `studio_get_guide` (a walk-through has its own step rhythm) and
 * `studio_get_newsletter_status` (it reports state; the hand-off follows the write `studio_set_newsletter_signup`).
 */
export const OFFER_AFTER_DONE_READS: readonly string[] = [
  'get_page_layout',
  'get_site_structure',
  'get_company_details',
  'get_site_frame',
  'get_social_post',
  'get_brand_kit',
  'request_go_live',
  'studio_get_page_history',
];

/** The writes that finish with no Studio button, so their applied answer carries the computed step itself. */
export const COMPUTED_STEP_WRITES: readonly string[] = ['edit_menu', 'set_integration', 'set_search_console_verification'];

/** How long computing a step may hold an answer back. */
export const STEP_TIMEOUT_MS = 5000;

/** What the computation hands over: `next-step/answer.ts` builds it. */
export type ComputedStep = { readonly step: unknown; readonly then: unknown; readonly optOut: string };

/** Reads the site's state. `null`: no step applies. It throws when that cannot be told. `tool` is the write just made. */
export type StepReader = (tool?: string) => Promise<ComputedStep | null>;

export type NextStepOffer = ({ readonly rule: string } & ComputedStep) | { readonly rule: string; readonly call: 'studio_get_next_step' };

/**
 * The field's value. Without a reader it names the tool to call. With one it carries the computed step, or `null` when
 * none applies; a computation that fails or takes too long falls back to the call, so a write's answer is never lost
 * or held back for it (principle 2).
 */
export async function nextStepField(rule: string, reader?: StepReader, timeoutMs: number = STEP_TIMEOUT_MS): Promise<NextStepOffer | null> {
  const call = { rule, call: 'studio_get_next_step' } as const;
  if (reader === undefined) return call;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), timeoutMs);
    });
    const computed = await Promise.race([reader(), late]);
    return computed === null ? null : { rule, ...computed };
  } catch (e) {
    console.warn(`[step-hint] the next step could not be computed (${errorName(e)}): the answer names the tool instead`);
    return call;
  } finally {
    clearTimeout(timer);
  }
}

/** The tool as the registration knows it: its name and the catalogue's `readOnlyHint`. */
export type StepHintTool = { readonly name: string; readonly readOnlyHint: boolean | undefined };

export type StepHintRule = {
  /** Whether the answer carries `buttonHandoff`. */
  readonly handoff: boolean;
  /** Which offer text the answer may carry while the switch is on, or `null` for none. */
  readonly offer: 'offerAfterChange' | 'offerAfterDone' | null;
};

/**
 * The closed table of design D2, by tool name and class. A tool is a write tool only when its `readOnlyHint` is
 * exactly `false`: a registration without the annotation gets nothing, the reading that adds no text.
 */
export function stepHintRule(tool: StepHintTool): StepHintRule {
  if (tool.readOnlyHint === false) {
    return { handoff: true, offer: NO_OFFER_WRITES.includes(tool.name) ? null : 'offerAfterChange' };
  }
  return {
    handoff: HANDOFF_READS.includes(tool.name),
    offer: OFFER_AFTER_DONE_READS.includes(tool.name) ? 'offerAfterDone' : null,
  };
}

/**
 * Whether a write tool's answer changed something. Each line is a shape a real answer has when nothing was written:
 *
 * - `ok: false`: a refusal. ⚠ One exception: `szemely_teszi_elesre` WITH a `javaslat` object (`ceg-beallitas.ts`) wrote
 *   the live site's company change as a proposal and left the person's button waiting, so it counts as a change. The
 *   same code with no `javaslat` wrote nothing;
 * - `fazis` `terv` | `elavult`: a plan, or a stale plan answered with a new one (`terv.ts` `ketFazisu`);
 * - `phase` `plan` | `unchanged`: the English-keyed plans (`site-snapshot.ts`, `newsletter/tools.ts`) and a snapshot
 *   restore with no difference;
 * - `irva: false`: the same value again (`ceg-beallitas.ts`, `keret-mentes.ts`, the Search Console code, an
 *   integration);
 * - `changed: false`: the same tags, article fields or auto-connect setting again (`cikk-mentes.ts`,
 *   `auto-connect.ts`);
 * - `found: false`: an address the newsletter provider did not know (`newsletter/tools.ts`);
 * - `marRogzitve: true` without `linkPotolva`: a send that was already recorded (`social-poszt-tar.ts`);
 * - `savedTo: 'nothing'`: page fields that already held the text (`page-fields-mcp.ts`);
 * - `ellenorzes: true`: a brand kit checked and not saved (`marka/mcp.ts`);
 * - `fazis` `alkalmazva` with `verzio: null`: a menu plan applied with no difference (`menu-muvelet.ts`).
 *
 * Only the answer's own top-level keys are read. A plan nested under another key (the menu proposal of
 * `create_page`) is left to the sentence itself, which says to wait while a question or an approval is open.
 */
export function changedSomething(answer: Readonly<Record<string, unknown>>): boolean {
  if (answer.hiba === 'szemely_teszi_elesre' && typeof answer.javaslat === 'object' && answer.javaslat !== null) return true;
  if (answer.ok === false) return false;
  if (answer.fazis === 'terv' || answer.fazis === 'elavult') return false;
  if (answer.phase === 'plan' || answer.phase === 'unchanged') return false;
  if (answer.irva === false) return false;
  if (answer.changed === false) return false;
  if (answer.found === false) return false;
  if (answer.marRogzitve === true && answer.linkPotolva !== true) return false;
  if (answer.savedTo === 'nothing') return false;
  if (answer.ellenorzes === true) return false;
  if (answer.fazis === 'alkalmazva' && answer.verzio === null) return false;
  return true;
}

type Part = { readonly type?: unknown; readonly text?: unknown };

/** The JSON object a text part holds, or `null` for any other part. */
function jsonObject(part: Part | null | undefined): Record<string, unknown> | null {
  if (part === null || part === undefined || part.type !== 'text' || typeof part.text !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(part.text);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const errorName = (e: unknown): string => (e instanceof Error ? e.name : 'unknown');

/**
 * The result with `buttonHandoff` and, while the offers are on, `nextStepOffer` added to each JSON-object text part
 * (design D2). `offersOn` is the server's read of the switch: it is called after the handler, once at most, and only
 * when a part could carry `nextStepOffer`. A switch read that throws counts as off. `readStep` is called only with the
 * offers on and only for a write of `COMPUTED_STEP_WRITES`, once for the answer.
 *
 * Unchanged, the same object: a tool outside the table, a result that is no JSON object (plain text, an array, an
 * image), a part that already carries a field keeps that field, and any failure in here.
 */
export async function withStepHint<R>(
  result: R,
  tool: StepHintTool,
  offersOn: () => boolean | Promise<boolean>,
  text: (key: StepHintTextKey) => string,
  readStep?: StepReader,
  timeoutMs?: number,
): Promise<R> {
  try {
    const rule = stepHintRule(tool);
    if (!rule.handoff && rule.offer === null) return result;
    if (result === null || typeof result !== 'object') return result;
    const content = (result as { content?: unknown }).content;
    if (!Array.isArray(content)) return result;
    const parts = content as readonly Part[];
    const answers = parts.map(jsonObject);
    if (answers.every((a) => a === null)) return result;

    // A tool error finished nothing, whatever its body says.
    const failed = (result as { isError?: unknown }).isError === true;
    const offerKey = rule.offer;
    const couldOffer = (a: Record<string, unknown>): boolean =>
      offerKey !== null && !failed && !(NEXT_STEP_OFFER_FIELD in a) && (offerKey === 'offerAfterDone' || changedSomething(a));

    let offer: NextStepOffer | null = null;
    if (offerKey !== null && answers.some((a) => a !== null && couldOffer(a))) {
      let on = false;
      try {
        on = (await offersOn()) === true;
      } catch (e) {
        console.warn(`[step-hint] the offers switch could not be read (${errorName(e)}): no ${NEXT_STEP_OFFER_FIELD} on this answer`);
      }
      const rule = on ? text(offerKey) : '';
      if (rule) offer = await nextStepField(rule, COMPUTED_STEP_WRITES.includes(tool.name) && readStep ? () => readStep(tool.name) : undefined, timeoutMs);
    }
    const handoffText = rule.handoff ? text('handoff') : '';

    let changed = false;
    const next = parts.map((part, i) => {
      const answer = answers[i];
      if (answer === null || answer === undefined) return part;
      const added: Record<string, unknown> = {};
      if (handoffText && !(BUTTON_HANDOFF_FIELD in answer)) added[BUTTON_HANDOFF_FIELD] = handoffText;
      if (offer && couldOffer(answer)) added[NEXT_STEP_OFFER_FIELD] = offer;
      if (Object.keys(added).length === 0) return part;
      changed = true;
      return { ...part, text: JSON.stringify({ ...answer, ...added }, null, 2) };
    });
    return changed ? ({ ...result, content: next } as R) : result;
  } catch (e) {
    console.warn(`[step-hint] the hint failed (${errorName(e)}): the answer goes out unchanged`);
    return result;
  }
}
