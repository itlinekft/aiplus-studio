/**
 * FILLING THE NEXT STEP'S STATE — `studio-computed-next-step` D1, D4. Every source is the store or a function the
 * caller passes (`server.ts` wires the real ones), and a source is read only when a row needs it.
 *
 * ⚠ Nothing here throws to the caller (principle 2). A source that fails skips its rows and marks the answer
 * `partial`; the site state or the go-live check failing gives no step. The waiting list is `null` when any part of it
 * could not be read: an empty list only ever comes from a read that succeeded. A log line carries a source name and an
 * error's name, never content.
 *
 * ⚠ Waiting is read per document and language, not from the page list, which calls a page published when any language
 * of it is.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { isPublished } from '../../blocks/block-model.ts';
import { PAGES_DRAFT_PREFIX, PAGES_PREFIX, LANDING_PATH } from '../../blocks/document-key.ts';
import { parsePageDocument } from '../../blocks/parse-page.ts';
import { isArticlePublished, type ArticleDocument } from '../../cms/article-document.ts';
import type { ContentStore } from '../../content-store/contract.ts';
import { keretKulcs, type KeretReteg, type OldalKeret } from '../../oldal-keret/keret.ts';
import { CEG_KULCS, MINTA_RE } from '../../oldal/ceg.ts';
import type { ElesitesKodok } from '../../oldal/elesites.ts';
import type { OldalOlvasas } from '../../oldal/read.ts';
import { SUPPORTED_SITE_LOCALES, siteLanguageNotices, type SiteLocale } from '../../site-language/readiness.ts';
import { readCegJavaslatStrict } from '../ceg-javaslat.ts';
import { FILL_IN_RE } from '../placeholder-gate.ts';
import { computeSteps, safePath, type ArticleState, type FrameState, type PageState, type SiteState, type Step, type StepTexts } from './steps.ts';

export type NextStepSources = {
  readonly store: ContentStore;
  readonly now: Date;
  readonly defaultLocale: string;
  readonly locales: readonly string[];
  readonly ownLine: boolean;
  readonly siteState: () => Promise<OldalOlvasas>;
  /** The same check `request_go_live` runs; read on a building site only. */
  readonly goLive: () => Promise<ElesitesKodok>;
  /** Absent: the module is off. `null`: the settings are unreadable. */
  readonly measurement?: () => Promise<'on' | 'off' | null>;
  /** Absent: the module is off. It can call Google, so it is read last and has a limit of its own. */
  readonly searchConsole?: () => Promise<string | null>;
  readonly searchConsoleTimeoutMs?: number;
};

export type WaitingKind = 'page' | 'article' | 'frame' | 'company' | 'hiddenPage' | 'hiddenArticle';
export type WaitingItem = { readonly what: WaitingKind; readonly path: string | null; readonly locale: string | null };

export type NextStepRead = {
  readonly site: 'building' | 'live';
  readonly steps: readonly Step[];
  /** The first `WAITING_MAX` items, drafts first and hidden ones last; `null` when a part could not be read. */
  readonly waiting: readonly WaitingItem[] | null;
  readonly moreWaiting: number;
  /** The slugs of the hidden articles, for the asked answer's notes. */
  readonly hiddenArticles: readonly (string | null)[];
  /** A language that is off and whose content is prepared (`site-second-language-guided` D8). */
  readonly prepared?: readonly { readonly locale: SiteLocale; readonly ownLine: boolean }[];
  /** Per further language of the site: the pages out in the default language that have no variant in it (D7, G3). */
  readonly untranslated?: readonly { readonly locale: string; readonly paths: readonly (string | null)[] }[];
  /** A building site whose published pages still hold sample text. */
  readonly sampleText: boolean;
  readonly partial: boolean;
};

export const WAITING_MAX = 10;
export const SEARCH_CONSOLE_TIMEOUT_MS = 4000;

const decoder = new TextDecoder('utf-8', { fatal: true });
const PAGE_KEY = /^pages(?:-draft)?\/(.+)\.([a-z]{2})\.json$/;
const ARTICLE_KEY = /^articles(?:-draft)?\/([^/]+)\.json$/;

const readText = async (store: ContentStore, key: string): Promise<string | null> => {
  const found = await store.read(key);
  return found === null ? null : decoder.decode(found.bytes);
};

const finished = (text: string): boolean => !MINTA_RE.test(text) && !FILL_IN_RE.test(text);

async function readPages(store: ContentStore, now: Date): Promise<PageState[]> {
  const found = new Map<string, { path: string; locale: string; doc: string | null; draft: string | null }>();
  for (const prefix of [PAGES_PREFIX, PAGES_DRAFT_PREFIX]) {
    for (const key of await store.list(prefix)) {
      const m = PAGE_KEY.exec(key);
      const text = m === null ? null : await readText(store, key);
      if (m === null || text === null) continue;
      const path = m[1]!.replaceAll('__', '/');
      const id = `${path} ${m[2]}`;
      const entry = found.get(id) ?? { path, locale: m[2]!, doc: null, draft: null };
      if (prefix === PAGES_PREFIX) entry.doc = text;
      else entry.draft = text;
      found.set(id, entry);
    }
  }
  return [...found.values()]
    .sort((a, b) => `${a.path} ${a.locale}`.localeCompare(`${b.path} ${b.locale}`))
    .map(({ path, locale, doc, draft }) => {
      // A document that cannot be parsed throws: whether it is hidden is then unknown.
      const parsed = doc === null ? null : parsePageDocument(doc);
      const visibility = parsed === null || parsed.publishAt === null ? 'hidden' : isPublished(parsed, now) ? 'published' : 'scheduled';
      return { path, locale, visibility, draft: draft !== null, finished: finished(draft ?? doc ?? '') };
    });
}

type Article = ArticleState & { readonly hidden: boolean };

async function readArticles(store: ContentStore, now: Date): Promise<Article[]> {
  const drafts = new Set<string>();
  for (const key of await store.list('articles-draft/')) {
    const slug = ARTICLE_KEY.exec(key)?.[1];
    if (slug !== undefined) drafts.add(slug);
  }
  const hidden = new Set<string>();
  const slugs = new Set(drafts);
  for (const key of await store.list('articles/')) {
    const slug = ARTICLE_KEY.exec(key)?.[1];
    const text = slug === undefined ? null : await readText(store, key);
    if (slug === undefined || text === null) continue;
    slugs.add(slug);
    const doc = JSON.parse(text) as ArticleDocument;
    // No publication time at all is hidden too: it is not on the site and nothing will put it there.
    if (typeof doc.publishAt !== 'string' && !isArticlePublished(doc, now)) hidden.add(slug);
  }
  return [...slugs].sort().map((slug) => ({ slug, draft: drafts.has(slug), hidden: hidden.has(slug) }));
}

type Frames = FrameState & { readonly draftLocales: readonly string[] };

async function readFrames(s: NextStepSources): Promise<Frames> {
  const read = async (locale: string, layer: KeretReteg): Promise<{ exists: boolean; frame: Partial<OldalKeret> }> => {
    const text = await readText(s.store, keretKulcs(locale, layer));
    return { exists: text !== null, frame: text === null ? {} : ((JSON.parse(text) ?? {}) as Partial<OldalKeret>) };
  };
  const links = (f: Partial<OldalKeret>): string[] =>
    (f.lablec?.linkek ?? []).flatMap((x) => (typeof x.href === 'string' && x.href.startsWith('/') ? [x.href.split('#')[0]!.replace(/(.)\/+$/, '$1')] : []));
  const draftLocales: string[] = [];
  let redirectRows = 0;
  let draftLinks: string[] = [];
  let publishedLinks: string[] = [];
  for (const locale of s.locales) {
    const draft = await read(locale, 'draft');
    const published = await read(locale, 'publikalt');
    if (draft.exists) draftLocales.push(locale);
    redirectRows += (draft.frame.redirects?.list?.length ?? 0) + (published.frame.redirects?.list?.length ?? 0);
    if (locale === s.defaultLocale) {
      draftLinks = links(draft.frame);
      publishedLinks = links(published.frame);
    }
  }
  return { draft: draftLocales.includes(s.defaultLocale), redirectRows, draftLinks, publishedLinks, draftLocales };
}

function waitingItems(pages: readonly PageState[], articles: readonly Article[], frames: Frames, proposal: boolean): WaitingItem[] {
  const page = (what: WaitingKind, p: PageState): WaitingItem => ({ what, path: safePath(p.path), locale: p.locale });
  const article = (what: WaitingKind, a: Article): WaitingItem => ({ what, path: safePath(a.slug), locale: null });
  return [
    ...pages.filter((p) => p.draft).map((p) => page('page', p)),
    ...articles.filter((a) => a.draft).map((a) => article('article', a)),
    ...frames.draftLocales.map((locale): WaitingItem => ({ what: 'frame', path: null, locale })),
    ...(proposal ? [{ what: 'company', path: null, locale: null } as const] : []),
    ...pages.filter((p) => p.visibility === 'hidden').map((p) => page('hiddenPage', p)),
    ...articles.filter((a) => a.hidden).map((a) => article('hiddenArticle', a)),
  ];
}

/** Hidden base pages are left out: they are not on the site in any language. */
function withoutVariant(pages: readonly PageState[], s: NextStepSources): NonNullable<NextStepRead['untranslated']> {
  return s.locales
    .filter((locale) => locale !== s.defaultLocale)
    .map((locale) => {
      const there = new Set(pages.filter((p) => p.locale === locale).map((p) => p.path));
      const missing = pages.filter((p) => p.locale === s.defaultLocale && p.visibility !== 'hidden' && !there.has(p.path));
      return { locale, paths: missing.map((p) => safePath(p.path)) };
    })
    .filter((x) => x.paths.length > 0);
}

function withLimit<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

export async function readNextStep(s: NextStepSources, texts: StepTexts): Promise<NextStepRead> {
  let partial = false;
  const source = async <T>(name: string, read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch (e) {
      partial = true;
      console.warn(`[next-step] the ${name} source failed (${e instanceof Error ? e.name : 'unknown'})`);
      return null;
    }
  };

  const oldal = await source('site state', s.siteState);
  // A missing `oldal.json` is a building site; an unreadable or invalid one is a state that could not be read.
  const known = oldal !== null && (oldal.hiba === null || oldal.hiba === 'hianyzik');
  if (!known) partial = true;
  const site = oldal?.allapot === 'elo' ? 'live' : 'building';

  const pages = await source('pages', () => readPages(s.store, s.now));
  const articles = await source('articles', () => readArticles(s.store, s.now));
  const frames = await source('frame', () => readFrames(s));
  // `null` is also this source's failure, so the proposal is kept as a yes or no beside it.
  const proposal = await source('company proposal', async () => ({ waits: (await readCegJavaslatStrict(s.store)) !== null }));
  const all = pages && articles && frames && proposal ? waitingItems(pages, articles, frames, proposal.waits) : null;

  // Read only where it can say „prepared”: a language that is off and already has a landing page here. Every write's
  // answer computes the next step, so a site without one pays no read for this.
  const started = pages?.some((p) => p.path === LANDING_PATH && !s.locales.includes(p.locale) && (SUPPORTED_SITE_LOCALES as readonly string[]).includes(p.locale)) ?? false;
  const languages = started
    ? await siteLanguageNotices(async (key) => (await s.store.read(key))?.bytes ?? null, s.locales, s.defaultLocale)
    : [];
  if (languages.some((l) => l.notice === 'unreadable')) partial = true;

  const goLive =
    known && site === 'building'
      ? await source('go-live check', async () => {
          // The check's own company read takes a failure for „no company details”, so it is tried here first.
          await s.store.read(CEG_KULCS);
          return s.goLive();
        })
      : null;
  const measurement = known && site === 'live' && s.measurement ? await source('measurement', s.measurement) : null;

  let steps: Step[] = [];
  if (known) {
    const state: SiteState = {
      site,
      wentLiveAt: oldal.elesitve ?? null,
      now: s.now,
      defaultLocale: s.defaultLocale,
      landing: LANDING_PATH,
      ownLine: s.ownLine,
      goLive,
      pages,
      articles,
      frame: frames,
      measurement,
      searchConsole: undefined,
    };
    const compute = (searchConsole: string | null | undefined): Step[] => computeSteps({ ...state, searchConsole }, texts);
    try {
      steps = compute(undefined);
      const searchConsole = s.searchConsole;
      // Only when it can change `step` or `then`: the first article is the one row after it.
      if (site === 'live' && searchConsole && steps.filter((x) => x.id !== 'first_article').length < 2) {
        steps = compute(await source('Search Console', () => withLimit(searchConsole(), s.searchConsoleTimeoutMs ?? SEARCH_CONSOLE_TIMEOUT_MS)));
      }
    } catch (e) {
      partial = true;
      steps = [];
      console.warn(`[next-step] the steps could not be computed (${e instanceof Error ? e.name : 'unknown'})`);
    }
  }

  return {
    site,
    steps,
    waiting: all === null ? null : all.slice(0, WAITING_MAX),
    moreWaiting: all === null ? 0 : Math.max(0, all.length - WAITING_MAX),
    hiddenArticles: (articles ?? []).filter((a) => a.hidden).map((a) => safePath(a.slug)),
    prepared: languages.filter((l) => l.notice === 'prepared').map((l) => ({ locale: l.locale, ownLine: s.ownLine })),
    untranslated: pages === null ? [] : withoutVariant(pages, s),
    sampleText: goLive?.blokkolo.some((b) => b.kod === 'minta_lapon') ?? false,
    partial,
  };
}
