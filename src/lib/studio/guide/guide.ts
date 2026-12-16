/**
 * THE GUIDE'S ANSWER — `studio-ai-guide` D2.
 *
 * `studio_get_guide` without a topic: the index (each function's id, title and first ask line). With a topic: that
 * function's title, ask, steps and live text, its live mode, the tools that carry it and the skills that teach it. An
 * unknown topic is refused in the block's shape with the existing code `unknown_part` and the valid topics; the refusal
 * does not echo the request (principle 6).
 *
 * The text is catalogue copy (`mcp.guide.<id>.*`) in the result language; a `{label}` in it is the Studio pane's own
 * button or section name (`UI_LABEL_KEYS`). It reads no store, so it answers in every licence state.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { resolveCopy, type CopyLang } from '../../copy-resolver.ts';
import { uiLabelVars } from '../tool-katalogus.ts';
import { GUIDE_FUNCTIONS, guideFunction, guideTextKey, type GuideLiveMode } from './functions.ts';

export type GuideAnswerOptions = {
  /** Whether the site runs on the self-hosted own line (no operator design worker). */
  readonly ownLine?: boolean;
  /** The site's configured locales (when length <= 1, language variants cannot be added in the Studio). */
  readonly locales?: readonly string[];
};

export type GuideIndexAnswer = {
  readonly ok: true;
  readonly functions: readonly { readonly id: string; readonly title: string; readonly ask: string }[];
  readonly nextStep: string;
};

export type GuideTopicAnswer = {
  readonly ok: true;
  readonly id: string;
  readonly title: string;
  readonly ask: string;
  readonly steps: string;
  readonly live: string;
  readonly liveMode: GuideLiveMode;
  readonly tools: readonly string[];
  readonly skills: readonly string[];
  readonly nextStep: string;
};

export type GuideRefusal = {
  readonly ok: false;
  readonly error: 'unknown_part';
  readonly message: string;
  readonly nextStep: string;
  readonly validTopics: readonly string[];
};

export type GuideAnswer = GuideIndexAnswer | GuideTopicAnswer | GuideRefusal;

/** The guide's answer in `lang`: the index without a topic, one function with one, a refusal for an unknown one. */
export function guideAnswer(topic: string | undefined, lang: CopyLang, opts?: GuideAnswerOptions): GuideAnswer {
  const labels = uiLabelVars(lang);
  const text = (id: string, part: 'title' | 'ask' | 'steps' | 'live') => resolveCopy(guideTextKey(id, part), labels, lang);

  if (topic === undefined || topic.trim() === '') {
    return {
      ok: true,
      functions: GUIDE_FUNCTIONS.map((fn) => ({ id: fn.id, title: text(fn.id, 'title'), ask: text(fn.id, 'ask') })),
      nextStep: resolveCopy('mcp.next.guide.index', labels, lang),
    };
  }

  const fn = guideFunction(topic.trim());
  if (fn === undefined) {
    return {
      ok: false,
      error: 'unknown_part',
      message: resolveCopy('mcp.next.guide.unknownTopicMessage', null, lang),
      nextStep: resolveCopy('mcp.next.guide.unknownTopic', null, lang),
      validTopics: GUIDE_FUNCTIONS.map((x) => x.id),
    };
  }

  // `W2-1`: on a self-hosted site, guide the person straight to Claude Code (`studio-design`) instead of hosted worker skills.
  if (fn.id === 'design' && opts?.ownLine) {
    return {
      ok: true,
      id: fn.id,
      title: text(fn.id, 'title'),
      ask: text(fn.id, 'ask'),
      steps: resolveCopy('sajatVonal.designGuideSteps', labels, lang),
      live: resolveCopy('sajatVonal.designGuideLive', labels, lang),
      liveMode: fn.live,
      tools: [],
      skills: ['studio-design'],
      nextStep: resolveCopy('mcp.next.guide.topic', labels, lang),
    };
  }

  // `W2-5`: on a single-locale site, state clearly that only one language is configured instead of promising `create_language_variant`.
  if (fn.id === 'language-version' && opts?.locales && opts.locales.length <= 1) {
    const base = opts.locales[0] ?? 'hu';
    return {
      ok: true,
      id: fn.id,
      title: text(fn.id, 'title'),
      ask: text(fn.id, 'ask'),
      steps: resolveCopy(
        opts.ownLine ? 'sajatVonal.singleLocaleOwn' : 'mcp.next.languageVersion.singleLocaleOperator',
        { base },
        lang,
      ),
      live: text(fn.id, 'live'),
      liveMode: fn.live,
      tools: [],
      skills: [],
      nextStep: resolveCopy('mcp.next.guide.topic', labels, lang),
    };
  }

  return {
    ok: true,
    id: fn.id,
    title: text(fn.id, 'title'),
    ask: text(fn.id, 'ask'),
    steps: text(fn.id, 'steps'),
    live: text(fn.id, 'live'),
    liveMode: fn.live,
    tools: fn.tools,
    skills: fn.skills,
    nextStep: resolveCopy('mcp.next.guide.topic', labels, lang),
  };
}
