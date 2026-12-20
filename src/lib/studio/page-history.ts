/**
 * A page's earlier versions, and the restore of one into the draft — `page-version-history` (design D1–D6).
 *
 * The versions are the content repo's own git history (`ContentStore.history`); a store without one answers
 * `nincs_elozmeny_tar` and nothing is invented. The restore writes the DRAFT only, through `mentLapot`, so every
 * draft-save invariant holds (capability, audit, actor trace, validation, image gate, write scope, language
 * alignment); the live page changes only when the person publishes the draft („Publikálás…”, principle 9).
 *
 * ⚠ The imports are RELATIVE (the studio modules are loaded by Node tests).
 */
import { routing, type Locale } from '../../i18n/routing.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { documentKey, draftDocumentKey } from '../blocks/document-key.ts';
import { validateStoredDocument } from '../blocks/read.ts';
import type { ContentStore } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { utNormal } from '../pages/ut-or.ts';
import type { ApiHibaKod } from './error-codes.ts';
import { diffPage, type DiffSor } from './lap-diff.ts';
import { actorOf, type Actor } from './actor-trace.ts';
import { can } from './authz.ts';
import { lapAllapot } from './lap-allapot.ts';
import { mentLapot, olvasSzerkesztoiForrassal, type MentesFuggosegek } from './lap-mentes.ts';
import { formatServerTime } from './page-history-view.ts';
import { uiLabelVars } from './tool-katalogus.ts';
import type { Subject } from './types.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

/** Which document of the page a version is: the draft, or the published page (design D2). */
export type PageVersionKind = 'draft' | 'published';

export type PageVersion = {
  readonly oid: string;
  readonly at: string;
  readonly kind: PageVersionKind;
  /** The commit's first line: the Studio writes the operation there. */
  readonly message: string;
};

export type PageHistoryRefusal = { readonly ok: false; readonly error: ApiHibaKod; readonly message: string };

/** Default and ceiling of versions per call (design D5, a product limit). */
export const HISTORY_DEFAULT_LIMIT = 10;
export const HISTORY_MAX_LIMIT = 30;
/** The store is asked for at most this many (GitHub's connection ceiling); `page × limit` may not exceed it. */
export const HISTORY_WINDOW = 100;
/** A diff row's old and new value is cut to this many characters. */
const VALUE_MAX = 160;

type Lang = CopyLang | undefined;
const t = (key: string, vars: Record<string, string | number>, lang: Lang) => resolveCopy(`mcp.pageHistory.${key}`, vars, lang);
const refuse = (error: ApiHibaKod, message: string): PageHistoryRefusal => ({ ok: false, error, message });

/** The shared argument checks. A refusal, or the normalised path and locale. */
function target(
  store: ContentStore,
  k: { path: string; locale?: string },
  lang: Lang,
): PageHistoryRefusal | { path: string; locale: Locale; history: NonNullable<ContentStore['history']> } {
  const locale = (k.locale ?? routing.defaultLocale) as Locale;
  if (!routing.locales.includes(locale)) {
    return refuse('ismeretlen_nyelv', t('unknownLocale', { locale: k.locale ?? '', known: routing.locales.join(', ') }, lang));
  }
  const path = utNormal(k.path);
  if (path.length === 0) return refuse('bad_request', t('noPath', {}, lang));
  if (store.history === undefined) return refuse('nincs_elozmeny_tar', t('noHistoryStore', {}, lang));
  return { path, locale, history: store.history };
}

const isOid = (oid: string) => /^[0-9a-f]{7,64}$/i.test(oid);

/**
 * The page's versions in one language, newest first (design D2). The store returns, per commit, the keys it touched
 * and the keys present; the kind is derived here: the draft present → `draft`, else the published page present →
 * `published`, neither (a discard, an archive) → dropped, there is no document to show.
 */
export async function listPageVersions(
  store: ContentStore,
  k: { path: string; locale?: string; limit?: number; page?: number },
  lang?: CopyLang,
): Promise<
  | {
      ok: true;
      path: string;
      locale: Locale;
      page: number;
      limit: number;
      versions: PageVersion[];
      more: boolean;
      /** Today's editor document: the draft, the published page, or none (the page is gone). */
      today: PageVersionKind | null;
    }
  | PageHistoryRefusal
> {
  const pageRef = target(store, k, lang);
  if ('ok' in pageRef) return pageRef;
  const limit = Math.max(1, Math.min(HISTORY_MAX_LIMIT, Math.floor(k.limit ?? HISTORY_DEFAULT_LIMIT)));
  const maxPage = Math.max(1, Math.floor(HISTORY_WINDOW / limit));
  const page = Math.floor(k.page ?? 1);
  if (page < 1 || page > maxPage) return refuse('bad_request', t('badPage', { max: maxPage, limit }, lang));

  const pub = documentKey(pageRef.path, pageRef.locale);
  const draft = draftDocumentKey(pageRef.path, pageRef.locale);
  const { entries, more } = await pageRef.history.versionsOf([pub, draft], page * limit);
  const slice = entries.slice((page - 1) * limit, page * limit);
  const versions: PageVersion[] = [];
  for (const e of slice) {
    const kind: PageVersionKind | null = e.present.includes(draft) ? 'draft' : e.present.includes(pub) ? 'published' : null;
    if (kind !== null) versions.push({ oid: e.oid, at: e.at, kind, message: e.message });
  }
  const today = await olvasSzerkesztoiForrassal(store, pageRef.path, pageRef.locale);
  return {
    ok: true,
    path: pageRef.path,
    locale: pageRef.locale,
    page,
    limit,
    versions,
    more: more || entries.length > page * limit,
    today: today?.forras ?? null,
  };
}

/**
 * Whether the subject may read a page's history. `listPageVersions` and `pageVersionDiff` check nothing themselves (the
 * MCP tool runner does), so a caller that is not that runner (a server action) asks here first.
 */
export const canReadHistory = (subject: Subject): boolean => can(subject, 'content.read');

/** The refusal of a read without the right: the tool's own shape, `nincs_jogosultsag` and a sentence. */
export type ReadRefusal = { readonly ok: false; readonly error: 'nincs_jogosultsag'; readonly message: string };

/**
 * The read-right guard of the page-history and snapshot server actions, as one pure helper: the refusal when the subject
 * lacks `content.read`, else `null`. Each kind keeps its own sentence: `history` the page-history one, `snapshot` the
 * content-read one (the snapshot reads and the page read share it).
 */
export function historyReadRefusal(subject: Subject, lang: CopyLang | undefined, kind: 'history' | 'snapshot'): ReadRefusal | null {
  if (canReadHistory(subject)) return null;
  const key = kind === 'history' ? 'studio.pageHistory.readRefused' : 'studio.actions.contentReadNeeded';
  return { ok: false, error: 'nincs_jogosultsag', message: resolveCopy(key, {}, lang) };
}

/**
 * The last editor of each listed version (`studio-ui-gaps` D3): the version's own document, read at its commit (the draft
 * or the published key, as `pageVersionDiff` picks it), and its `updatedBy`. At most one page of versions is read, in
 * parallel; a version that cannot be read or parsed answers `legacy` for its row and never fails the list. Returns the
 * actors in the order of `versions`; the names are the caller's to resolve.
 */
export async function versionAuthors(
  store: ContentStore,
  k: { path: string; locale?: string },
  versions: readonly PageVersion[],
): Promise<Actor[]> {
  return (await versionDetails(store, k, versions)).map((d) => d.author);
}

/**
 * Whether the visitor sees a published version's document: the pill's page state (`lapAllapot`) of that document. A
 * hidden page's published document exists too, so „published” alone does not say the page is visible.
 */
export type VersionVisibility = 'live' | 'hidden' | 'scheduled';

/** What the list shows of a version beyond its commit: the last editor, and a published version's visibility. */
export type VersionDetail = { readonly author: Actor; readonly visibility: VersionVisibility | null };

const NO_DETAIL: VersionDetail = { author: actorOf(undefined), visibility: null };

/**
 * One read per listed version (the same read `versionAuthors` describes): the last editor, and for a published version
 * its visibility, judged at `now` (a version scheduled for a time that has passed counts as live). A draft version, and a
 * version that cannot be read or parsed, has no visibility (`null`); the list never fails on it.
 */
export async function versionDetails(
  store: ContentStore,
  k: { path: string; locale?: string },
  versions: readonly PageVersion[],
  now: Date = new Date(),
): Promise<VersionDetail[]> {
  const pageRef = target(store, k, undefined);
  if ('ok' in pageRef) return versions.map(() => NO_DETAIL);
  const rows = versions.slice(0, HISTORY_DEFAULT_LIMIT);
  const read = await Promise.all(
    rows.map(async (v): Promise<VersionDetail> => {
      try {
        const key = v.kind === 'draft' ? draftDocumentKey(pageRef.path, pageRef.locale) : documentKey(pageRef.path, pageRef.locale);
        const bytes = await pageRef.history.readAt(key, v.oid);
        if (bytes === null) return NO_DETAIL;
        const doc = parsePageDocument(bytes);
        const state = v.kind === 'published' ? lapAllapot(doc, now) : null;
        const visibility: VersionVisibility | null = state === 'el' ? 'live' : state === 'nem-el' ? 'hidden' : state === 'utemezett' ? 'scheduled' : null;
        return { author: actorOf(doc.updatedBy), visibility };
      } catch {
        return NO_DETAIL;
      }
    }),
  );
  return [...read, ...versions.slice(rows.length).map(() => NO_DETAIL)];
}

/**
 * When a version was made: the `at` of the page's history entry with that oid, from the same listing the rows' times
 * come from (`listPageVersions`). `null` when the oid is outside the history window, or the listing cannot be read:
 * the time only names the version in a sentence, so its absence never fails the caller.
 */
async function versionTime(
  history: NonNullable<ContentStore['history']>,
  k: { path: string; locale: Locale; oid: string },
): Promise<string | null> {
  try {
    const { entries } = await history.versionsOf([documentKey(k.path, k.locale), draftDocumentKey(k.path, k.locale)], HISTORY_WINDOW);
    const oid = k.oid.toLowerCase();
    return entries.find((e) => e.oid.toLowerCase().startsWith(oid))?.at ?? null;
  } catch {
    return null;
  }
}

/**
 * The refusal for a version that cannot be shown or restored on today's site: it names the version by its Budapest
 * time (as `restored` does), or says „ez a változat" when no time is known. `at` is passed when the caller has read it
 * already (`undefined` = not read yet); the time is read here, after the failure only, so a success pays no listing.
 */
async function versionInvalidRefusal(
  history: NonNullable<ContentStore['history']>,
  k: { path: string; locale: Locale; oid: string },
  lang: Lang,
  at?: string | null,
): Promise<PageHistoryRefusal> {
  const time = at === undefined ? await versionTime(history, k) : at;
  return refuse(
    'regi_valtozat_ervenytelen',
    time === null ? t('versionInvalidNoTime', {}, lang) : t('versionInvalid', { time: formatServerTime(time) }, lang),
  );
}

/**
 * Reads and parses one version's document. A refusal names why it cannot be shown. With `withTime` the answer also
 * carries the version's `at` (`versionTime`); the difference view does not ask for it, so it pays no listing.
 */
async function readVersion(
  history: NonNullable<ContentStore['history']>,
  k: { path: string; locale: Locale; oid: string; kind: PageVersionKind },
  lang: Lang,
  opts: { withTime?: boolean } = {},
): Promise<{ ok: true; doc: PageDocument; at: string | null } | PageHistoryRefusal> {
  if (!isOid(k.oid)) return refuse('bad_request', t('badOid', {}, lang));
  const key = k.kind === 'draft' ? draftDocumentKey(k.path, k.locale) : documentKey(k.path, k.locale);
  const bytes = await history.readAt(key, k.oid);
  if (bytes === null) return refuse('not_found', t(k.kind === 'draft' ? 'noSuchVersionDraft' : 'noSuchVersionPublished', {}, lang));
  let doc: PageDocument;
  try {
    doc = parsePageDocument(bytes);
  } catch {
    return versionInvalidRefusal(history, k, lang);
  }
  return { ok: true, doc, at: opts.withTime === true ? await versionTime(history, k) : null };
}

const cut = (v: unknown): string | undefined => {
  if (v === undefined) return undefined;
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > VALUE_MAX ? `${s.slice(0, VALUE_MAX - 1)}…` : s;
};

/** One row of a version's difference: `today` is today's value, `version` the version's (design D3). */
export type VersionChange = {
  readonly kind: DiffSor['fajta'];
  readonly block?: string;
  readonly field?: string;
  readonly today?: string;
  readonly version?: string;
};

/**
 * What differs between today's editor document and one version, in blocks and fields: `diffPage(today, version)`, so
 * `blokk-uj` is a block the version has and today lacks — what a restore would bring back.
 */
export async function pageVersionDiff(
  store: ContentStore,
  k: { path: string; locale?: string; oid: string; kind: PageVersionKind },
  lang?: CopyLang,
): Promise<
  | { ok: true; path: string; locale: Locale; oid: string; kind: PageVersionKind; today: PageVersionKind | null; changes: VersionChange[] }
  | PageHistoryRefusal
> {
  const pageRef = target(store, k, lang);
  if ('ok' in pageRef) return pageRef;
  const v = await readVersion(pageRef.history, { path: pageRef.path, locale: pageRef.locale, oid: k.oid, kind: k.kind }, lang);
  if (!v.ok) return v;
  const today = await olvasSzerkesztoiForrassal(store, pageRef.path, pageRef.locale);
  let rows: DiffSor[];
  try {
    rows = diffPage(today?.lap ?? null, v.doc, pageRef.locale);
  } catch {
    return versionInvalidRefusal(pageRef.history, { path: pageRef.path, locale: pageRef.locale, oid: k.oid }, lang);
  }
  return {
    ok: true,
    path: pageRef.path,
    locale: pageRef.locale,
    oid: k.oid,
    kind: k.kind,
    today: today?.forras ?? null,
    changes: rows.map((r) => ({
      kind: r.fajta,
      ...(r.blokk !== undefined ? { block: r.blokk } : {}),
      ...(r.mezo !== undefined ? { field: r.mezo } : {}),
      ...(r.regi !== undefined ? { today: cut(r.regi) } : {}),
      ...(r.uj !== undefined ? { version: cut(r.uj) } : {}),
    })),
  };
}

/**
 * The version as the next draft: its content, today's identity and visibility. `path`, `publishAt`, `menuKivetel` and
 * `createdBy` are not content (the go-live, the menu placement and the author stay what they are today); the rest —
 * template, allow list, blocks, seo, header, corner card — is the version's. `updatedBy` is set by the save.
 */
export function versionAsDraft(version: PageDocument, today: PageDocument): PageDocument {
  const {
    path: _p,
    publishAt: _pa,
    menuKivetel: _mk,
    createdBy: _cb,
    updatedBy: _ub,
    ...content
  } = version;
  return {
    ...content,
    path: today.path,
    ...(today.publishAt !== undefined ? { publishAt: today.publishAt } : {}),
    ...(today.menuKivetel !== undefined ? { menuKivetel: today.menuKivetel } : {}),
    ...(today.createdBy !== undefined ? { createdBy: today.createdBy } : {}),
    ...(today.updatedBy !== undefined ? { updatedBy: today.updatedBy } : {}),
  } as PageDocument;
}

/** Restores one version into the page's draft (design D4). The live page is untouched. */
export async function restorePageVersion(
  f: MentesFuggosegek,
  k: { path: string; locale?: string; oid: string; kind: PageVersionKind },
): Promise<
  | { ok: true; path: string; locale: Locale; oid: string; replacedDraft: boolean; languages: string[]; message: string }
  | PageHistoryRefusal
> {
  const lang = f.lang;
  const pageRef = target(f.store, k, lang);
  if ('ok' in pageRef) return pageRef;
  // The head is read FIRST: a write that lands after the version and today's page were read is then a conflict, not
  // silently overwritten.
  const expectedVersion = await f.store.head();
  const v = await readVersion(pageRef.history, { path: pageRef.path, locale: pageRef.locale, oid: k.oid, kind: k.kind }, lang, { withTime: true });
  if (!v.ok) return v;
  const today = await olvasSzerkesztoiForrassal(f.store, pageRef.path, pageRef.locale);
  if (today === null) return refuse('nincs_lap', t('noSuchPage', { path: pageRef.path, locale: pageRef.locale }, lang));

  const next = versionAsDraft(v.doc, today.lap);
  // Checked BEFORE the save, so a version from before a block type was removed is refused by name, not as a failed
  // save; `validateStoredDocument` (not bare `validatePage`) heals a stale allow list the way the read does.
  try {
    validateStoredDocument(next, pageRef.path, pageRef.locale);
  } catch {
    return versionInvalidRefusal(pageRef.history, { path: pageRef.path, locale: pageRef.locale, oid: k.oid }, lang, v.at);
  }

  const saved = await mentLapot(f, { lap: next, locale: pageRef.locale, expectedVersion, forras: { oid: k.oid } });
  if (!saved.ok) {
    return refuse(saved.hiba === 'konfliktus' ? 'draft_conflict' : (saved.hiba as ApiHibaKod), saved.uzenet ?? '');
  }
  const replacedDraft = today.forras === 'draft';
  // The notice names the version by its time, in the house zone (the server and the MCP path have no browser zone),
  // never by its commit hash; a version outside the history window is „the chosen version”.
  const restored = v.at === null ? t('restoredNoTime', {}, lang) : t('restored', { time: formatServerTime(v.at) }, lang);
  return {
    ok: true,
    path: pageRef.path,
    locale: pageRef.locale,
    oid: k.oid,
    replacedDraft,
    languages: saved.nyelvek ?? [pageRef.locale],
    message:
      restored + (replacedDraft ? ` ${t('replacedDraft', {}, lang)}` : '') + ` ${t('liveUntouched', uiLabelVars(lang ?? 'hu'), lang)}` + (saved.scheduleNotice === undefined ? '' : ` ${saved.scheduleNotice}`),
  };
}
