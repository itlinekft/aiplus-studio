/**
 * The pure helpers of the page-history dialog — `studio-ui-gaps` D2, D4, D12.
 *
 * ⚠ CLIENT-SAFE: this module imports only TYPES from `page-history.ts` and `lap-mentes.ts`. Both of those import
 * `copy-resolver.ts` (the server-only catalogue), and `copy-resolver.test.ts` fails when a `'use client'` file reaches it.
 * So nothing here may become a value import. The one constant the server owns (`HISTORY_WINDOW`) is repeated below and
 * pinned to the server's by `page-history-view.test.ts`.
 */
import type { MentesValasz } from './lap-mentes.ts';
import type { PageVersion, PageVersionKind, VersionChange } from './page-history.ts';

/** The store's history window; the same value as `page-history.ts` `HISTORY_WINDOW` (a test pins them together). */
export const VIEW_HISTORY_WINDOW = 100;

/** A listed version with its last editor's display name (`null` = not recorded), as `pageHistoryAction` sends it. */
export type PageVersionRow = PageVersion & { readonly authorName: string | null };

/** The refusal shape of the history actions: the tool's own (`{ ok: false, error, message }`). */
export type HistoryRefusal = { readonly ok: false; readonly error: string; readonly message: string };

/** `pageHistoryAction`'s answer: one page of rows and what the confirm needs; never an e-mail, an id list or a role. */
export type PageHistoryAnswer =
  | {
      readonly ok: true;
      readonly path: string;
      readonly locale: string;
      readonly page: number;
      readonly limit: number;
      readonly versions: readonly PageVersionRow[];
      readonly more: boolean;
      readonly today: PageVersionKind | null;
    }
  | HistoryRefusal;

/** `pageVersionDiffAction`'s answer. */
export type PageVersionDiffAnswer =
  | { readonly ok: true; readonly today: PageVersionKind | null; readonly changes: readonly VersionChange[] }
  | HistoryRefusal;

/** One row of the dialog: everything it prints, resolved. */
export type VersionRow = {
  readonly oid: string;
  readonly kind: PageVersionKind;
  /** `yyyy. MM. dd. HH:mm`, in the zone the caller gave. */
  readonly time: string;
  /** The last editor's display name, or `null` ("not recorded"). */
  readonly authorName: string | null;
  /** The operation line the Studio wrote into the commit. */
  readonly message: string;
};

const pad = (n: string) => n.padStart(2, '0');

/**
 * The Hungarian local time `yyyy. MM. dd. HH:mm`. The zone is INJECTED (the browser's own, or a fixed one in a test),
 * never the machine's by default: the same instant reads differently in Budapest and in UTC.
 */
export function formatLocalTime(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}. ${pad(get('month'))}. ${pad(get('day'))}. ${pad(get('hour'))}:${pad(get('minute'))}`;
}

export function formatVersionRow(version: PageVersion, authorName: string | null | undefined, timeZone: string): VersionRow {
  return {
    oid: version.oid,
    kind: version.kind,
    time: formatLocalTime(version.at, timeZone),
    authorName: authorName ?? null,
    message: version.message,
  };
}

/**
 * Whether an older page can still be asked for: the store answers at most `HISTORY_WINDOW` versions, so page `p` of
 * `limit` rows is the last one when `(p + 1) × limit` is past the window (`listPageVersions` refuses a page beyond it).
 * The dialog shows „Régebbiek” only when this AND the server's `more` are true.
 */
export function hasOlder(page: number, limit: number): boolean {
  const maxPage = Math.max(1, Math.floor(VIEW_HISTORY_WINDOW / Math.max(1, limit)));
  return page < maxPage;
}

/** What the restore action answers: the tool's success, or its refusal (`{ ok: false, error, message }`). */
export type RestoreAnswer =
  | { readonly ok: true; readonly message: string }
  | { readonly ok: false; readonly error: string; readonly message: string };

/**
 * The restore answer as the editor's save answer (`MentesValasz`), so the editor's open-page path
 * (`resolveOpenPage`) takes it like a publish or a discard. A refusal keeps its sentence; a conflict keeps its name, so the
 * action bar offers the reload it offers after any other conflict.
 */
export function restoreAnswerToSaveAnswer(answer: RestoreAnswer): MentesValasz {
  if (answer.ok) return { ok: true, uzenet: answer.message };
  const hiba = answer.error === 'draft_conflict' ? 'konfliktus' : answer.error === 'nincs_jogosultsag' ? 'nincs_jogosultsag' : 'mentes_sikertelen';
  return { ok: false, hiba, uzenet: answer.message };
}

/** The parts of the restore confirm (design D2). The base sentence is always shown. */
export type ConfirmParts = {
  readonly base: true;
  /** Today's editor document is a draft: it is replaced, and stays in the history. */
  readonly replacesDraft: boolean;
  /** The restored version may also write the page's other languages. */
  readonly otherLanguages: boolean;
};

/**
 * Which parts the confirm shows. `today` comes from the list answer (read before the call): a draft is replaced only
 * when today's document IS a draft; a published page or a gone page has no draft to replace. `languageCount` is how many
 * languages the restore can write (the site's, when the restored language is the default one; otherwise 1).
 */
export function restoreConfirmParts(today: PageVersionKind | null, languageCount: number): ConfirmParts {
  return { base: true, replacesDraft: today === 'draft', otherLanguages: languageCount > 1 };
}

/** The catalogue key (under `studio.pageHistory`) that names a difference row's kind. */
export function diffKindKey(kind: VersionChange['kind']): string {
  switch (kind) {
    case 'uj-lap':
      return 'diffKindNewPage';
    case 'blokk-uj':
      return 'diffKindBlockAdded';
    case 'blokk-torolt':
      return 'diffKindBlockRemoved';
    case 'sorrend':
      return 'diffKindOrder';
    case 'elem-uj':
      return 'diffKindItemAdded';
    case 'elem-torolt':
      return 'diffKindItemRemoved';
    case 'mezo':
      return 'diffKindField';
  }
}
