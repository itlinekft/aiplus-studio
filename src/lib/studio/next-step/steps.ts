/**
 * THE ORDER OF THE GUIDE'S STEPS — `studio-computed-next-step` D2, D3. The only copy: `studio_get_next_step` and the
 * offer field on a write's answer read it, and the editor plugin holds no list of its own.
 *
 * `computeSteps(state)` returns every applicable step in row order, one per target. It reads nothing: the caller fills
 * the state (`read.ts`). A source it could not read is `null`, and the rows that need it are skipped.
 *
 * ⚠ A step is a closed shape. The only site data that reaches one is a page path or an article slug that passes
 * `safePath`; no title and no content value (`aiplus-foreign-text.md` rule 6). The sentences come from the caller.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { LEGAL_PAGE_PATH, LEGAL_PAGE_PATHS, type LegalPageKind } from '../../legal-pages/paths.ts';
import type { ElesitesKodok, EllenorzesKod } from '../../oldal/elesites.ts';
import { DRAFT_WAITING_FINDING } from '../../oldal/waiting-drafts.ts';

export const STEP_IDS = [
  'company_details',
  'publish_page',
  'finish_page',
  'menu',
  'legal_page',
  'finding',
  'publish_frame',
  'go_live',
  'own_domain',
  'publish_article',
  'privacy_notice',
  'measurement',
  'search_console',
  'first_article',
] as const;

export type StepId = (typeof STEP_IDS)[number];
export type StepKind = 'work' | 'button' | 'domain' | 'operator';
export type StepButton = 'publish' | 'visible' | 'frame' | 'goLive';
export type StepVia = { readonly tool: string } | { readonly button: StepButton; readonly url: string } | null;

export type Step = {
  readonly id: StepId;
  /** The id, then the target (`path (locale)`, slug or finding code) and the button, when there is one. */
  readonly key: string;
  readonly kind: StepKind;
  readonly say: string;
  readonly via: StepVia;
};

/** One page document of one language. */
export type PageState = {
  /** The store path (`landing`, `szolgaltatasok/kert`). */
  readonly path: string;
  readonly locale: string;
  readonly visibility: 'published' | 'hidden' | 'scheduled';
  /** A saved draft waits. */
  readonly draft: boolean;
  /** The draft, else the stored document, holds no sample text and no `[KITÖLTENDŐ` line. */
  readonly finished: boolean;
};

export type ArticleState = { readonly slug: string; readonly draft: boolean };

export type FrameState = {
  /** The default locale's frame draft waits. */
  readonly draft: boolean;
  /** Redirect rows, draft or published. */
  readonly redirectRows: number;
  /** The internal paths the footer links, per layer. */
  readonly draftLinks: readonly string[];
  readonly publishedLinks: readonly string[];
};

export type SiteState = {
  readonly site: 'building' | 'live';
  /** `oldal.json`'s `elesitve`. */
  readonly wentLiveAt: string | null;
  readonly now: Date;
  readonly defaultLocale: string;
  readonly landing: string;
  /** The own line (`sajatVonalon()`): whether a mail or article-frame finding is the person's or the operator's. */
  readonly ownLine: boolean;
  /** The go-live check; `null` on a live site. */
  readonly goLive: ElesitesKodok | null;
  readonly pages: readonly PageState[] | null;
  readonly articles: readonly ArticleState[] | null;
  readonly frame: FrameState | null;
  /** `off`: no GA and no Vercel Web Analytics. `null`: unreadable, or the module is off. */
  readonly measurement: 'on' | 'off' | null;
  /** The Search Console status code. `undefined`: not read yet; `null`: unreadable or the module is off. */
  readonly searchConsole: string | null | undefined;
};

export type PageRef = { readonly path: string | null; readonly locale: string };

/** What a sentence is built from. Closed: every site value in it has passed `safePath`. */
export type SaySpec =
  | { readonly id: 'company_details' | 'menu' | 'publish_frame' | 'own_domain' | 'measurement' | 'search_console' | 'first_article' }
  | ({ readonly id: 'publish_page'; readonly button: 'publish' | 'visible' } & PageRef)
  | ({ readonly id: 'finish_page'; readonly mode: 'fill' | 'create' } & PageRef)
  | { readonly id: 'legal_page'; readonly kind: LegalPageKind }
  /** Of a finding's places only the pages it names, filtered: the rest can carry a link target someone typed. */
  | { readonly id: 'finding'; readonly code: string; readonly vars?: EllenorzesKod['vars']; readonly pages: readonly PageRef[]; readonly operator: boolean }
  | { readonly id: 'go_live'; readonly waiting: readonly PageRef[]; readonly noRedirects: boolean }
  | { readonly id: 'publish_article'; readonly slug: string | null }
  | ({ readonly id: 'privacy_notice'; readonly variant: 'frame' | 'publish' | 'visible' | 'fill' | 'create' } & PageRef);

export type StudioPlace =
  | { readonly to: 'page'; readonly path: string; readonly locale: string }
  | { readonly to: 'article'; readonly slug: string }
  | { readonly to: 'frame' }
  | { readonly to: 'goLive' }
  /** The Studio itself, for a target whose path is not shown. */
  | { readonly to: 'studio' };

export type StepTexts = {
  readonly say: (spec: SaySpec) => string;
  readonly url: (place: StudioPlace) => string;
  /** `false`: the caller lacks `content.publish`, so no step hands them a publishing button. */
  readonly canPublish?: boolean;
};

/** The store's page path form (`pages/ut-or.ts`), at any depth; an article slug is one segment of it. */
const PATH_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
const PATH_MAX = 120;

export function safePath(path: string): string | null {
  return path.length <= PATH_MAX && PATH_RE.test(path) ? path : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const COMPANY_CODES = ['nincs_elerhetoseg', 'minta_cegadatban'];
const NAMED_PAGE_CODES = ['minta_lapon', 'placeholder_on_page'];
const LEGAL_CODES: Readonly<Record<string, LegalPageKind>> = { no_imprint: 'imprint', no_privacy_notice: 'privacy' };
export const OPERATOR_CODES: readonly string[] = ['form_without_mail', 'minta_cikk_keretben'];
const SEARCH_CONSOLE_OPEN = ['nincs-ellenorzo-kod', 'nincs-hozzaferes'];

const idOf = (p: { readonly path: string; readonly locale: string }): string => `${p.path} (${p.locale})`;

/** A finding names a page as `path (locale)`; `minta_lapon` appends ` › ` and its sample fields. */
function namedPage(entry: string): { path: string; locale: string } | null {
  const m = /^(.+) \(([a-z]{2})\)$/.exec(entry.split(' › ')[0]!);
  return m ? { path: m[1]!, locale: m[2]! } : null;
}

const waits = (p: PageState): boolean => p.visibility !== 'scheduled' && (p.draft || p.visibility === 'hidden');

type Out = {
  /** Adds a step; its key is the id, the target and the pressed button. */
  readonly emit: (id: StepId, target: string | null, kind: StepKind, spec: SaySpec, via: StepVia) => void;
  readonly press: (button: StepButton, place: StudioPlace) => StepVia;
  /** A target as the key shows it: its path when it is safe, else a number of its own. */
  readonly shown: (path: string, rest: string) => string;
};

/** Without the publish right, the publishing steps come after the ones the caller can take (the order within each stays). */
/** Findings whose only way out is a publish: without the right such a step is somebody else's, like a button. */
const PUBLISH_ONLY_FINDINGS: readonly string[] = [DRAFT_WAITING_FINDING, 'nincs_fooldal', 'no_imprint', 'no_privacy_notice'];

function theirsLast(steps: Step[], texts: StepTexts): Step[] {
  if (texts.canPublish !== false) return steps;
  const theirs = (s: Step) => s.kind === 'operator' && s.via === null && (/:(publish|visible|frame|goLive)$/.test(s.key) || PUBLISH_ONLY_FINDINGS.some((c) => s.key === `finding:${c}`));
  return [...steps.filter((s) => !theirs(s)), ...steps.filter(theirs)];
}

export function computeSteps(state: SiteState, texts: StepTexts): Step[] {
  const steps: Step[] = [];
  const unnamed = new Map<string, number>();
  const out: Out = {
    emit: (id, target, kind, spec, via) => {
      const button = via !== null && 'button' in via ? via.button : null;
      const key = [id, target, button].filter((x) => x !== null).join(':');
      // Every computed button publishes, so without the right the step is somebody else's: no button, no link.
      const publishes = kind === 'button' || (spec.id === 'finding' && PUBLISH_ONLY_FINDINGS.includes(spec.code));
      const theirs = publishes && texts.canPublish === false;
      steps.push({ id, key, kind: theirs ? 'operator' : kind, say: texts.say(spec), via: theirs ? null : via });
    },
    press: (button, place) => ({ button, url: texts.url(place) }),
    shown: (path, rest) => {
      const safe = safePath(path);
      if (safe !== null) return `${safe}${rest}`;
      const full = `${path}${rest}`;
      if (!unnamed.has(full)) unnamed.set(full, unnamed.size + 1);
      return `#${unnamed.get(full)}${rest}`;
    },
  };
  if (state.site === 'building') buildingSteps(state, out);
  else liveSteps(state, out);
  return theirsLast(steps, texts);
}

const pagePlace = (p: { readonly path: string; readonly locale: string }): StudioPlace =>
  safePath(p.path) === null ? { to: 'studio' } : { to: 'page', path: p.path, locale: p.locale };

const ref = (p: { readonly path: string; readonly locale: string }): PageRef => ({ path: safePath(p.path), locale: p.locale });

function buildingSteps(state: SiteState, { emit, press, shown }: Out): void {
  const check = state.goLive;
  if (check === null) return;
  const blockers = new Map(check.blokkolo.map((b) => [b.kod, b]));
  const pages = new Map((state.pages ?? []).map((p) => [idOf(p), p]));
  const target = (p: { readonly path: string; readonly locale: string }): string => shown(p.path, ` (${p.locale})`);

  if (COMPANY_CODES.some((c) => blockers.has(c))) {
    emit('company_details', null, 'work', { id: 'company_details' }, { tool: 'set_company_details' });
  }

  // The pages the two page rows look at, in D2's order. Both lists keep the first mention of a page only.
  const home = { path: state.landing, locale: state.defaultLocale };
  const writable: { path: string; locale: string }[] = [
    ...(blockers.has('nincs_fooldal') ? [home] : []),
    ...NAMED_PAGE_CODES.flatMap((c) => (blockers.get(c)?.hol ?? []).flatMap((h) => namedPage(h) ?? [])),
    ...Object.entries(LEGAL_CODES).flatMap(([code, kind]) =>
      blockers.has(code) ? LEGAL_PAGE_PATHS[kind].map((path) => ({ path, locale: state.defaultLocale })) : [],
    ),
  ];
  const drafted = (blockers.get(DRAFT_WAITING_FINDING)?.hol ?? []).flatMap((h) => namedPage(h) ?? []);

  const publishable = new Set<string>();
  const handled = new Set<string>();
  if (state.pages !== null) {
    for (const t of [...writable, ...drafted]) {
      const p = pages.get(idOf(t));
      if (p === undefined || publishable.has(idOf(t)) || !waits(p) || !p.finished) continue;
      publishable.add(idOf(t));
      handled.add(idOf(t));
      const button = p.draft ? 'publish' : 'visible';
      emit('publish_page', target(p), 'button', { id: 'publish_page', button, ...ref(p) }, press(button, pagePlace(p)));
    }
    for (const t of writable) {
      const p = pages.get(idOf(t));
      const create = p === undefined && idOf(t) === idOf(home) && blockers.has('nincs_fooldal');
      if (handled.has(idOf(t)) || (!create && (p === undefined || p.visibility === 'scheduled' || p.finished))) continue;
      handled.add(idOf(t));
      emit('finish_page', target(t), 'work', { id: 'finish_page', mode: create ? 'create' : 'fill', ...ref(t) }, { tool: create ? 'create_page' : 'studio_set_page_fields' });
    }
  }

  if (blockers.has('minta_menuben')) emit('menu', null, 'work', { id: 'menu' }, { tool: 'edit_menu' });

  const created = new Set<string>();
  if (state.pages !== null) {
    for (const [code, kind] of Object.entries(LEGAL_CODES)) {
      if (!blockers.has(code) || state.pages.some((p) => LEGAL_PAGE_PATHS[kind].includes(p.path))) continue;
      created.add(code);
      const t = { path: LEGAL_PAGE_PATH[kind], locale: state.defaultLocale };
      emit('legal_page', target(t), 'work', { id: 'legal_page', kind }, { tool: 'create_legal_page' });
    }
  }

  // Every blocker that no earlier row turned into a step for all it names keeps its own sentence.
  const allHandled = (entries: readonly string[] | undefined, set: ReadonlySet<string>): boolean =>
    !!entries?.length && entries.every((h) => {
      const p = namedPage(h);
      return p !== null && set.has(idOf(p));
    });
  const consumed = (b: EllenorzesKod): boolean => {
    if (COMPANY_CODES.includes(b.kod) || b.kod === 'minta_menuben') return true;
    if (b.kod === 'nincs_fooldal') return handled.has(idOf(home));
    if (NAMED_PAGE_CODES.includes(b.kod)) return allHandled(b.hol, handled);
    if (b.kod === DRAFT_WAITING_FINDING) return allHandled(b.hol, publishable);
    const kind = LEGAL_CODES[b.kod];
    if (kind !== undefined) return created.has(b.kod) || LEGAL_PAGE_PATHS[kind].some((path) => handled.has(idOf({ path, locale: state.defaultLocale })));
    return false;
  };
  for (const b of check.blokkolo) {
    if (consumed(b)) continue;
    const operator = !state.ownLine && OPERATOR_CODES.includes(b.kod);
    const named = (b.hol ?? []).flatMap((h) => namedPage(h) ?? []).map(ref);
    emit('finding', b.kod, operator ? 'operator' : 'work', { id: 'finding', code: b.kod, ...(b.vars ? { vars: b.vars } : {}), pages: named, operator }, null);
  }

  if (check.tanacs.some((t) => t.kod === 'legal_page_not_in_footer') && state.frame?.draft) {
    emit('publish_frame', null, 'button', { id: 'publish_frame' }, press('frame', { to: 'frame' }));
  }

  if (check.mehet) {
    const waiting = (state.pages ?? []).filter(waits).map(ref);
    emit('go_live', null, 'button', { id: 'go_live', waiting, noRedirects: state.frame?.redirectRows === 0 }, press('goLive', { to: 'goLive' }));
  }
}

function liveSteps(state: SiteState, out: Out): void {
  const { emit, press, shown } = out;
  const since = state.wentLiveAt === null ? Number.NaN : state.now.getTime() - Date.parse(state.wentLiveAt);
  if (since < DAY_MS) emit('own_domain', null, 'domain', { id: 'own_domain' }, null);

  for (const a of state.articles ?? []) {
    if (!a.draft) continue;
    const slug = safePath(a.slug);
    emit('publish_article', shown(a.slug, ''), 'button', { id: 'publish_article', slug }, press('publish', slug === null ? { to: 'studio' } : { to: 'article', slug }));
  }

  if (state.measurement === 'off' && state.pages !== null) privacyOrMeasurement(state, state.pages, out);

  if (typeof state.searchConsole === 'string' && SEARCH_CONSOLE_OPEN.includes(state.searchConsole)) {
    emit('search_console', null, 'work', { id: 'search_console' }, { tool: 'set_search_console_verification' });
  }
  if (state.articles !== null && state.articles.length === 0) {
    emit('first_article', null, 'work', { id: 'first_article' }, { tool: 'cikk_letrehoz' });
  }
}

/** Measurement needs a published privacy notice first (`set_integration` refuses without it). */
function privacyOrMeasurement(state: SiteState, pages: readonly PageState[], { emit, press, shown }: Out): void {
  const notices = pages.filter((p) => LEGAL_PAGE_PATHS.privacy.includes(p.path));
  const here = notices.filter((p) => p.locale === state.defaultLocale);
  if (here.some((p) => p.visibility === 'published')) {
    emit('measurement', null, 'work', { id: 'measurement' }, { tool: 'set_integration' });
    return;
  }
  const target = (p: { readonly path: string; readonly locale: string }): string => shown(p.path, ` (${p.locale})`);
  if (notices.length === 0) {
    const t = { path: LEGAL_PAGE_PATH.privacy, locale: state.defaultLocale };
    emit('privacy_notice', target(t), 'work', { id: 'privacy_notice', variant: 'create', ...ref(t) }, { tool: 'create_legal_page' });
    return;
  }
  // Scheduled: the step is passed over. A notice in another language only: nothing to create beside it.
  const open = here.filter((x) => x.visibility !== 'scheduled');
  const p = open.find((x) => x.finished) ?? open[0];
  if (p === undefined) return;
  if (!p.finished) {
    emit('privacy_notice', target(p), 'work', { id: 'privacy_notice', variant: 'fill', ...ref(p) }, { tool: 'studio_set_page_fields' });
    return;
  }
  const link = `/${p.path}`;
  if (state.frame?.draft && state.frame.draftLinks.includes(link) && !state.frame.publishedLinks.includes(link)) {
    emit('privacy_notice', target(p), 'button', { id: 'privacy_notice', variant: 'frame', ...ref(p) }, press('frame', { to: 'frame' }));
  }
  const button = p.draft ? 'publish' : 'visible';
  emit('privacy_notice', target(p), 'button', { id: 'privacy_notice', variant: button, ...ref(p) }, press(button, pagePlace(p)));
}
