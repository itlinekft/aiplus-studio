/**
 * WHAT `studio_get_next_step` ANSWERS — `studio-computed-next-step` D4, D7. The read (`read.ts`) is passed in; this
 * reads the site's switch, picks what may be said and adds the rule for saying it.
 *
 * ⚠ What waits is not an offer: it is given with the offers off too. A step is given only with the offers on, or when
 * the person asked. A switch that cannot be read counts as off.
 *
 * ⚠ The log line holds step ids and counts only: a step's `key` and `say` can name a page.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import type { CopyLang } from '../../copy-resolver.ts';
import type { ContentStore } from '../../content-store/contract.ts';
import type { ComputedStep } from '../mcp-register/step-hint.ts';
import { mcpNext } from '../mcp-copy.ts';
import { siteLanguageSentence } from '../site-language-line.ts';
import { nextStepOffersOn } from '../skill-supplements.ts';
import type { NextStepRead, WaitingItem } from './read.ts';
import type { Step } from './steps.ts';
import { articleName, pageList, pageName, waitingSentence } from './texts.ts';

export type NextStepAnswer = {
  readonly site: 'building' | 'live';
  readonly waiting: readonly WaitingItem[] | null;
  readonly moreWaiting: number;
  readonly waitingText: string;
  readonly offers: 'on' | 'off';
  readonly step: Step | null;
  readonly then: Step | null;
  readonly notes: readonly string[];
  readonly optOut: string | null;
  readonly rule: string;
  readonly partial?: true;
};

/** How many hidden articles the asked answer names one by one; the waiting sentence lists them all. */
const HIDDEN_ARTICLE_NOTES = 3;

type Context = { readonly lang: CopyLang; readonly defaultLocale: string; readonly canPublish?: boolean };

/** The lines only an asked answer carries (`guided-next-step` D3). */
function askedNotes(read: NextStepRead, offersOn: boolean, c: Context): string[] {
  const note = (key: string, vars?: Record<string, string>): string => mcpNext(`computed.notes.${key}`, vars ?? null, c.lang);
  const notes: string[] = [];
  if (!offersOn) notes.push(note('offersOff'));
  // `site-second-language-guided` D8: the prepared language's step, in the overview line's own words.
  for (const p of read.prepared ?? []) notes.push(siteLanguageSentence({ locale: p.locale, notice: 'prepared' }, p.ownLine, c.lang));
  for (const u of read.untranslated ?? []) {
    notes.push(mcpNext('computed.notes.untranslatedPages', { language: u.locale, list: pageList(u.paths, c) }, c.lang));
  }
  if (read.site === 'live' && read.steps[0]?.id !== 'own_domain') notes.push(note('ownDomain'));
  for (const slug of read.hiddenArticles.slice(0, HIDDEN_ARTICLE_NOTES)) notes.push(note(c.canPublish === false ? 'hiddenArticleNoRight' : 'hiddenArticle', { ref: articleName(slug, c) }));
  const drafts = (read.waiting ?? []).filter((i) => i.what === 'page');
  if (drafts.length > 0) {
    notes.push(note('draftPages', { list: drafts.map((i) => pageName({ path: i.path, locale: i.locale ?? c.defaultLocale }, c)).join(', ') }));
  }
  if (read.site === 'building' && read.sampleText) notes.push(note('design'));
  // A partial read may have skipped a row, so „the list is done” is not claimed then.
  if (read.site === 'live' && read.steps.length === 0 && !read.partial) notes.push(note('liveDone'));
  return notes;
}

/**
 * The step a write's answer carries itself (D5): `null` when none applies. A read that was partial and found no step
 * throws, because „none applies” is then not known, and the answer names the tool instead.
 *
 * `tool` is the write just made: saving the Search Console code leaves its row open until Google grants access, and
 * that write's own answer must not offer it again.
 */
export function attachedStep(read: NextStepRead, lang: CopyLang, tool?: string): ComputedStep | null {
  const steps = tool === 'set_search_console_verification' ? read.steps.filter((s) => s.id !== 'search_console') : read.steps;
  const step = steps[0];
  if (step === undefined) {
    if (read.partial) throw Object.assign(new Error('partial read'), { name: 'PartialRead' });
    return null;
  }
  return { step, then: steps[1] ?? null, optOut: mcpNext('computed.optOut', null, lang) };
}

export async function nextStepAnswer({
  store,
  asked,
  read: readState,
  lang,
  defaultLocale,
  canPublish,
}: Context & { readonly store: ContentStore; readonly asked: boolean; readonly read: () => Promise<NextStepRead> }): Promise<NextStepAnswer> {
  const offersOn = await nextStepOffersOn(store);
  const read = await readState();
  const offered = offersOn || asked;
  const step = offered ? (read.steps[0] ?? null) : null;
  const then = offered ? (read.steps[1] ?? null) : null;
  const answer: NextStepAnswer = {
    site: read.site,
    waiting: read.waiting,
    moreWaiting: read.moreWaiting,
    waitingText: waitingSentence(read.waiting, read.moreWaiting, { lang, defaultLocale, canPublish, live: read.site === 'live' }),
    offers: offersOn ? 'on' : 'off',
    step,
    then,
    notes: asked ? askedNotes(read, offersOn, { lang, defaultLocale, canPublish }) : [],
    optOut: !asked && step !== null ? mcpNext('computed.optOut', null, lang) : null,
    // Without the publish right a waiting draft is not this person's button, so it holds no offer back.
    rule: [
      mcpNext(`computed.rule.${asked ? 'asked' : offersOn ? 'unasked' : 'off'}`, null, lang),
      ...(canPublish === false && !asked && offersOn ? [mcpNext('step.noRightOffer', null, lang)] : []),
    ].join(' '),
    ...(read.partial ? { partial: true as const } : {}),
  };
  const count = read.waiting === null ? 'unread' : String(read.waiting.length + read.moreWaiting);
  console.info(`[next-step] ${read.site}: step=${step?.id ?? 'none'} then=${then?.id ?? 'none'} waiting=${count} offers=${answer.offers} asked=${asked}`);
  return answer;
}
