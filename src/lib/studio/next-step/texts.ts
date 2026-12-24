/**
 * THE SENTENCES AND LINKS of the next step — `studio-computed-next-step` D3, D4. `steps.ts` decides which step; this
 * turns its closed `SaySpec` and the waiting list into catalogue text (`mcp.next.computed.*`) and Studio addresses.
 *
 * ⚠ Nothing from the site enters a sentence except a path or slug `steps.ts`/`read.ts` already passed through
 * `safePath` (`aiplus-foreign-text.md` rule 6): no title, no content value.
 *
 * ⚠ The four forms are the editor guide's own (`guided-next-step` D4); the phrases the person writes stay Hungarian in
 * the English text.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { goLiveFindingKey } from '../../oldal/golive-copy.ts';
import { resolveCopy, type CopyLang, type CopyVars } from '../../copy-resolver.ts';
import { LANDING_PATH } from '../../blocks/document-key.ts';
import { mcpNext } from '../mcp-copy.ts';
import { articleViewUrl, pageViewUrl, studioHomeUrl, studioTabUrl } from '../studio-url.ts';
import type { WaitingItem } from './read.ts';
import type { PageRef, SaySpec, StepTexts, StudioPlace } from './steps.ts';

/** How many names one sentence lists before it counts the rest. */
const LIST_MAX = 5;

export type SentenceContext = { readonly lang: CopyLang; readonly defaultLocale: string; readonly canPublish?: boolean; readonly live?: boolean };

const say = (lang: CopyLang, key: string, vars?: CopyVars): string => mcpNext(`computed.${key}`, vars ?? null, lang);

/** Hungarian takes `az` before a vowel (`az /arak`), so such a path has its own key; English words both alike. */
const named = (key: 'page' | 'article', path: string, lang: CopyLang): string => say(lang, `ref.${key}${/^[aeiou]/.test(path) ? 'Vowel' : ''}`, { path });

export function pageName(p: PageRef, c: SentenceContext): string {
  const name =
    p.path === null ? say(c.lang, 'ref.unnamed') : p.path === LANDING_PATH ? say(c.lang, 'ref.landing') : named('page', p.path, c.lang);
  return p.locale === c.defaultLocale ? name : `${name} (${p.locale})`;
}

export function articleName(slug: string | null, c: SentenceContext): string {
  return slug === null ? say(c.lang, 'ref.unnamedArticle') : named('article', slug, c.lang);
}

function nameList(names: readonly string[], c: SentenceContext): string {
  const shown = names.slice(0, LIST_MAX);
  if (names.length > shown.length) shown.push(say(c.lang, 'ref.more', { count: String(names.length - shown.length) }));
  return shown.join(', ');
}

/** Pages by name, the first few of them and the count of the rest; no language suffix, the sentence names it. */
export function pageList(paths: readonly (string | null)[], c: SentenceContext): string {
  return nameList(paths.map((path) => pageName({ path, locale: c.defaultLocale }, c)), c);
}

/** What a button step would publish, or `null` for a step that is no button. */
function buttonTarget(spec: SaySpec, c: SentenceContext): string | null {
  switch (spec.id) {
    case 'publish_page':
      return pageName(spec, c);
    case 'publish_article':
      return articleName(spec.slug, c);
    case 'publish_frame':
      return say(c.lang, 'waiting.frame');
    case 'go_live':
      return say(c.lang, 'noRight.goLive');
    case 'privacy_notice':
      if (spec.variant === 'fill' || spec.variant === 'create') return null;
      return spec.variant === 'frame' ? say(c.lang, 'waiting.frame') : pageName(spec, c);
    default:
      return null;
  }
}

// Without the publish right a check sentence that names a publishing act is never repeated. These are somebody else's
// step as a whole; the ones below keep what this editor can still do, in `noRight.text.<code>`. `no-right.test.ts` walks
// every code, so a new one that names such an act fails there until it is listed.
const NO_RIGHT_FINDINGS: readonly string[] = ['draft_waiting', 'nincs_fooldal', 'no_imprint', 'no_privacy_notice', 'placeholder_on_page', 'halott_link', 'legal_page_not_in_footer'];
const NO_RIGHT_REWORDED: readonly string[] = ['minta_lapon', 'form_without_mail'];

/** The go-live check's finding as an editor without the publish right reads it; `null`: the check's own sentence is fine. */
export function noRightFinding(code: string, vars: CopyVars | undefined, lang: CopyLang): string | null {
  if (NO_RIGHT_FINDINGS.includes(code)) return say(lang, 'form.noRight', { what: say(lang, `noRight.finding.${code}`) });
  return NO_RIGHT_REWORDED.includes(code) ? say(lang, `noRight.text.${code}`, vars) : null;
}

function sentence(spec: SaySpec, c: SentenceContext): string {
  const t = (key: string, vars?: CopyVars): string => say(c.lang, key, vars);
  const formed = (form: 'work' | 'button', step: string, why: string): string => t(`form.${form}`, { step, why });
  /** A step whose two halves are `step.<name>.step` and `.why`; `ref` is the thing they name. */
  const plain = (form: 'work' | 'button', name: string, ref = ''): string => formed(form, t(`step.${name}.step`, { ref }), t(`step.${name}.why`));

  const theirs = c.canPublish === false ? buttonTarget(spec, c) : null;
  if (theirs !== null) return t('form.noRight', { what: theirs });

  switch (spec.id) {
    case 'company_details':
      return plain('work', 'companyDetails');
    case 'publish_page':
      return plain('button', spec.button === 'publish' ? 'publishPage' : 'showPage', pageName(spec, c));
    case 'finish_page':
      return spec.mode === 'create' ? plain('work', 'createHome') : plain('work', 'fillPage', pageName(spec, c));
    case 'menu':
      return plain('work', 'menu');
    case 'legal_page':
      return plain('work', spec.kind === 'imprint' ? 'imprint' : 'privacy');
    case 'finding': {
      // The check's sentence tells its reader to publish; without the right it is replaced, never repeated.
      if (c.canPublish === false && NO_RIGHT_FINDINGS.includes(spec.code)) {
        const what = t(`noRight.finding.${spec.code}`);
        const named = nameList(spec.pages.map((p) => pageName(p, c)), c);
        return t('form.noRight', { what: named === '' ? what : t('operator.at', { what, pages: named }) });
      }
      // The check's own sentence, so the finding reads the same here and on the „Indulás” tab.
      const finding =
        c.canPublish === false && NO_RIGHT_REWORDED.includes(spec.code) ? t(`noRight.text.${spec.code}`, spec.vars) : resolveCopy(goLiveFindingKey(spec.code), spec.vars, c.lang);
      const pages = nameList(spec.pages.map((p) => pageName(p, c)), c);
      if (spec.operator) {
        const what = t(`operator.${spec.code}`);
        return t('form.operator', { finding, what: pages === '' ? what : t('operator.at', { what, pages }) });
      }
      const why = pages === '' ? finding : `${finding} ${t('step.finding.named', { pages })}`;
      return formed('work', t('step.finding.step'), why);
    }
    case 'publish_frame':
      return plain('button', 'frame');
    case 'go_live': {
      const why = [t('step.goLive.why')];
      if (spec.waiting.length > 0) why.push(t('step.goLive.waiting', { pages: nameList(spec.waiting.map((p) => pageName(p, c)), c) }));
      if (spec.noRedirects) why.push(t('step.goLive.redirects'));
      return formed('button', t('step.goLive.step'), why.join(' '));
    }
    case 'own_domain':
      return t('step.ownDomain');
    case 'publish_article':
      return plain('button', 'article', articleName(spec.slug, c));
    case 'privacy_notice': {
      const name = { frame: 'privacyFrame', publish: 'privacyPublish', visible: 'privacyShow', fill: 'privacyFill', create: 'privacyCreate' }[spec.variant];
      return plain(spec.variant === 'fill' || spec.variant === 'create' ? 'work' : 'button', name);
    }
    case 'measurement':
      return plain('work', 'measurement');
    case 'search_console':
      return plain('work', 'searchConsole');
    case 'first_article':
      return plain('work', 'firstArticle');
  }
}

function url(origin: string, defaultLocale: string, place: StudioPlace): string {
  switch (place.to) {
    case 'page':
      // The Studio picks the page's document by the route's language; the default one has no prefix.
      return pageViewUrl(place.locale === defaultLocale ? origin : `${origin.replace(/\/+$/, '')}/${place.locale}`, place.path);
    case 'article':
      return articleViewUrl(origin, place.slug);
    case 'frame':
      return studioTabUrl(origin, 'keret');
    case 'goLive':
      return studioTabUrl(origin, 'indulas');
    case 'studio':
      return studioHomeUrl(origin);
  }
}

/** `origin` is the Studio's own host, as the request saw it. */
export function stepTexts({ lang, defaultLocale, origin, canPublish }: SentenceContext & { readonly origin: string }): StepTexts {
  return {
    canPublish,
    say: (spec) => sentence(spec, { lang, defaultLocale, canPublish }),
    url: (place) => url(origin, defaultLocale, place),
  };
}

function waitingName(item: WaitingItem, c: SentenceContext): string {
  switch (item.what) {
    case 'frame':
      return say(c.lang, 'waiting.frame');
    case 'company':
      return say(c.lang, 'waiting.company');
    case 'page':
      return say(c.lang, 'waiting.page', { ref: pageName({ path: item.path, locale: item.locale ?? c.defaultLocale }, c) });
    case 'article':
      return say(c.lang, 'waiting.article', { ref: articleName(item.path, c) });
    case 'hiddenPage':
      return pageName({ path: item.path, locale: item.locale ?? c.defaultLocale }, c);
    case 'hiddenArticle':
      return articleName(item.path, c);
  }
}

/** What waits, in one or two sentences. `null` (not read) is never worded as „nothing waits”. */
export function waitingSentence(waiting: readonly WaitingItem[] | null, moreWaiting: number, c: SentenceContext): string {
  if (waiting === null) return say(c.lang, 'waiting.unread');
  if (waiting.length === 0) return say(c.lang, 'waiting.none');
  const hidden = (item: WaitingItem): boolean => item.what === 'hiddenPage' || item.what === 'hiddenArticle';
  const list = (items: readonly WaitingItem[]): string => items.map((i) => waitingName(i, c)).join(', ');
  const buttons = waiting.filter((i) => !hidden(i));
  const rest = waiting.filter(hidden);
  const parts: string[] = [];
  // Without the right: a page, an article and the frame are somebody else's; so is the company proposal on a live site.
  const theirs = c.canPublish === false ? buttons.filter((i) => i.what !== 'company' || c.live === true) : [];
  const own = buttons.filter((i) => !theirs.includes(i));
  if (own.length > 0) parts.push(say(c.lang, 'waiting.buttons', { list: list(own) }));
  if (theirs.length > 0) parts.push(say(c.lang, 'waiting.noRight', { list: list(theirs) }));
  if (rest.length > 0) parts.push(say(c.lang, 'waiting.hidden', { list: list(rest) }));
  if (moreWaiting > 0) parts.push(say(c.lang, 'waiting.more', { count: String(moreWaiting) }));
  return parts.join(' ');
}
