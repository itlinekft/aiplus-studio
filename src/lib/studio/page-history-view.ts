/**
 * The pure helpers of the page-history dialog — `studio-ui-gaps` D2, D4, D12.
 *
 * ⚠ CLIENT-SAFE: this module imports only TYPES from `page-history.ts` and `lap-mentes.ts`. Both of those import
 * `copy-resolver.ts` (the server-only catalogue), and `copy-resolver.test.ts` fails when a `'use client'` file reaches it.
 * So nothing here may become a value import. The one constant the server owns (`HISTORY_WINDOW`) is repeated below and
 * pinned to the server's by `page-history-view.test.ts`.
 */
import type { MentesValasz } from './lap-mentes.ts';
import type { PageVersion, PageVersionKind, VersionChange, VersionVisibility } from './page-history.ts';

/** The store's history window; the same value as `page-history.ts` `HISTORY_WINDOW` (a test pins them together). */
export const VIEW_HISTORY_WINDOW = 100;

/**
 * A listed version with its last editor's display name (`null` = not recorded), as `pageHistoryAction` sends it.
 * `visibility`: whether the visitor sees a published version's document (`null` or absent = a draft, or not read).
 */
export type PageVersionRow = PageVersion & { readonly authorName: string | null; readonly visibility?: VersionVisibility | null };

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
  /** The person-worded action, as a catalogue key under `studio.pageHistory`; the commit message is never printed. */
  readonly action: VersionActionKey;
  /** The „Állapot” badge's text, as a catalogue key under `studio.pageHistory`. */
  readonly state: VersionStateKey;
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

/**
 * The zone of every person-facing time built on the server or on the MCP path: there is no browser zone there, so the
 * house zone is used (the precedent: `pages/schedule-time-format.ts`, `site-structure.ts`). The dialog's own rows keep
 * the browser's zone.
 */
export const SERVER_TIME_ZONE = 'Europe/Budapest';

/** A server-side time as the person reads it: the full date and time in the house zone, `2026. 12. 19. 20:12`. */
export const formatServerTime = (iso: string): string => formatLocalTime(iso, SERVER_TIME_ZONE);

/** The catalogue keys (under `studio.pageHistory`) of the „Művelet” column's sentences. */
export type VersionActionKey =
  | 'actionSaved'
  | 'actionRestored'
  | 'actionPublished'
  | 'actionPublishedLive'
  | 'actionDiscarded'
  | 'actionBatch'
  | 'actionMenuException'
  | 'actionMenuExceptionUndone'
  | 'actionPageCreated'
  | 'actionArchived'
  | 'actionRestoredFromArchive'
  | 'actionVariantCreated'
  | 'actionOther';

/**
 * The fixed prefixes of the page commit messages `lap-mentes.ts` writes (the closed list `commit-messages.test.ts`
 * pins), in match order: a longer prefix stands before the shorter one it starts with. They are patterns of a log
 * line, never shown: the person reads the catalogue sentence of the key.
 *
 * The last four are the page lifecycle's own messages (`pages/lifecycle.ts`: archive, restore from the archive, a new
 * page cloned from another, a language variant; `nyelvi-valtozat.ts` writes the variant line for several pages too).
 */
const ACTION_PREFIXES: readonly (readonly [RegExp, VersionActionKey])[] = [
  [/^studio: draft KÖZZÉTÉVE és ÉLESÍTVE/, 'actionPublishedLive'],
  [/^studio: draft KÖZZÉTÉVE/, 'actionPublished'],
  [/^studio: draft ELVETVE/, 'actionDiscarded'],
  [/^studio: KÖTEGES /, 'actionBatch'],
  [/^studio: menü-kivétel VISSZAVONVA/, 'actionMenuExceptionUndone'],
  [/^studio: menü-kivétel /, 'actionMenuException'],
  [/^studio: lap ARCHIVÁLVA /, 'actionArchived'],
  [/^studio: lap VISSZAÁLLÍTVA /, 'actionRestoredFromArchive'],
  [/^studio: új lap /, 'actionPageCreated'],
  [/^studio: nyelvi változat /, 'actionVariantCreated'],
];
/** The save and the restore start with the page's path, so their fixed part is the end of the line. */
const SAVED = /^studio: .+ \([a-z]{2}\) mentve a draftba$/;
const RESTORED = /^studio: .+ \([a-z]{2}\) korábbi változat [0-9a-f]{7} a draftba$/;
/** A save or a restore that also healed the structure carries this part on the same line. */
const STRUCTURE_SUFFIX = /; szerkezet igazítva: .*$/;

/**
 * The person-worded action of a version row, as a catalogue key under `studio.pageHistory`: the commit message is
 * matched by its fixed part only and is never shown. A message outside the closed list is `actionOther` („Módosítás”);
 * the MCP read (`studio_get_page_history`) carries the same action word, not the message.
 */
export function versionActionLabel(message: string): VersionActionKey {
  for (const [prefix, key] of ACTION_PREFIXES) if (prefix.test(message)) return key;
  const line = message.replace(STRUCTURE_SUFFIX, '');
  if (RESTORED.test(line)) return 'actionRestored';
  if (SAVED.test(line)) return 'actionSaved';
  return 'actionOther';
}

/** The catalogue keys (under `studio.pageHistory`) of the „Állapot” badge. */
export type VersionStateKey = 'badgeDraft' | 'badgePublished' | 'badgePublishedHidden' | 'badgePublishedScheduled';

/**
 * The „Állapot” badge of a version row. „publikált” alone would read as „the visitor sees it”, so a published version
 * whose document is hidden or waits for its time says so; a version whose visibility was not read stays „publikált”.
 */
export function versionStateKey(kind: PageVersionKind, visibility: VersionVisibility | null | undefined): VersionStateKey {
  if (kind === 'draft') return 'badgeDraft';
  if (visibility === 'hidden') return 'badgePublishedHidden';
  if (visibility === 'scheduled') return 'badgePublishedScheduled';
  return 'badgePublished';
}

export function formatVersionRow(
  version: PageVersion,
  authorName: string | null | undefined,
  timeZone: string,
  visibility?: VersionVisibility | null,
): VersionRow {
  return {
    oid: version.oid,
    kind: version.kind,
    time: formatLocalTime(version.at, timeZone),
    authorName: authorName ?? null,
    action: versionActionLabel(version.message),
    state: versionStateKey(version.kind, visibility),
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

/**
 * Whether the restore button is held: the restore reloads the page, so it waits while the editor has work a reload would
 * drop (the same three conditions as the editor's reload guard). `storedDraft` is the editor's state of the local
 * draft, never a storage read made during render.
 */
export function restoreBlocked(k: { readonly unsaved: boolean; readonly offerPending: boolean; readonly storedDraft: boolean }): boolean {
  return k.unsaved || k.offerPending || k.storedDraft;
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
