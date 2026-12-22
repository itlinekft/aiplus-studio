/**
 * What the Menü tab does when the stored menu may have moved under it (a save from the chat, another editor). Pure: the
 * component holds the state, this decides. Measured 2026-12-07: after `edit_menu` the tab still offered the plan as
 * unsaved, and discard brought back the menu from before the save.
 */

import type { ContentVersion } from '../content-store/contract.ts';
import type { NavDocs } from '../nav/menu-ops.ts';

export type MenuFollow =
  /** The menu is as the tab last read it: only the save anchor moves. */
  | { readonly kind: 'same' }
  /** Nothing of the person's is on screen: show the saved menu. */
  | { readonly kind: 'adopt'; readonly note: 'planSaved' | 'changedElsewhere' }
  /** Hand edits: keep them AND the old anchor, so a save conflicts instead of writing over the other change. */
  | { readonly kind: 'keep'; readonly note: 'changedKeptEdits' };

const canonical = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

/** The form holds something the stored menu does not; key order is not a change. */
export const menuUnsaved = (shown: NavDocs, stored: NavDocs): boolean => canonical(shown) !== canonical(stored);

/**
 * What the tab stands on after its own save: the menu it sent and the head the save answered. Not left to the reload:
 * until the new page arrives the old one is on screen, and it showed the saved menu as unsaved.
 */
export const savedMenu = (sent: NavDocs, version: string | undefined, previous: ContentVersion): { docs: NavDocs; verzio: ContentVersion } => ({
  docs: sent,
  verzio: version === undefined ? previous : { oid: version },
});

export function menuFollow(o: {
  /** The menu the editor shows now. */
  readonly shown: NavDocs;
  /** The stored menu the editor last read. */
  readonly base: NavDocs;
  /** Claude's plan from the link, when the tab opened with one. */
  readonly plan: NavDocs | null;
  /** The stored menu now. */
  readonly saved: NavDocs;
}): MenuFollow {
  const saved = canonical(o.saved);
  if (saved === canonical(o.base)) return { kind: 'same' };
  const shown = canonical(o.shown);
  const untouched = shown === saved || shown === canonical(o.base) || (o.plan !== null && shown === canonical(o.plan));
  if (!untouched) return { kind: 'keep', note: 'changedKeptEdits' };
  return { kind: 'adopt', note: o.plan !== null && canonical(o.plan) === saved ? 'planSaved' : 'changedElsewhere' };
}

/**
 * Which banner Claude's plan gets: a plan whose menu is the stored one changes nothing, so it is called neither unsaved
 * nor saved. `null`: no banner.
 */
export function planBanner(o: { shown: boolean; plan: NavDocs | null; stored: NavDocs }): 'prepared' | 'noChange' | null {
  if (!o.shown || o.plan === null) return null;
  return menuUnsaved(o.plan, o.stored) ? 'prepared' : 'noChange';
}

/**
 * The status line's note. A catalogue sentence is kept as its key and values (`copy`) and translated when shown, so it
 * follows the UI language switch; `text` is a sentence the server wrote, shown as it came, or `copy`'s fallback.
 * `row`: the menu row the refused operation was started from.
 */
export type StatusNote = {
  ok: boolean;
  copy?: { key: string; vars?: Readonly<Record<string, string | number>> };
  text?: string;
  row?: string;
};

/** The sentence to render now, or `null` when there is none. */
export function statusLine(
  m: StatusNote | null,
  resolve: (key: string, vars: Readonly<Record<string, string | number>>) => string | null,
): string | null {
  if (m === null) return null;
  const line = (m.copy ? resolve(m.copy.key, m.copy.vars ?? {}) : null) ?? m.text;
  return line?.trim() || null;
}

const SAVED_NOTE = 'studio.menu.savedNote';
type NoteStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * The save's own confirmation, carried over the reload that follows it: set only in the page, it was gone with that page
 * before anybody read it. A browser that refuses storage keeps the old behaviour, never a failed save.
 */
export function keepSavedNote(store: () => NoteStore, note: StatusNote): void {
  try {
    store().setItem(SAVED_NOTE, JSON.stringify(note.copy ? { copy: note.copy } : { text: note.text }));
  } catch {
    // no storage: the reload shows no sentence
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A kept value that is not a note is a finished sentence, as the previous release stored it. */
function readNote(raw: string): StatusNote {
  try {
    const v: unknown = JSON.parse(raw);
    if (isRecord(v)) {
      const { copy, text } = v;
      if (isRecord(copy) && typeof copy.key === 'string') {
        const { key, vars } = copy;
        if (vars === undefined) return { ok: true, copy: { key } };
        if (isRecord(vars) && Object.values(vars).every((x) => typeof x === 'string')) {
          return { ok: true, copy: { key, vars: vars as Record<string, string> } };
        }
      }
      if (typeof text === 'string') return { ok: true, text };
    }
  } catch {
    // not JSON: a plain sentence
  }
  return { ok: true, text: raw };
}

/** The kept confirmation, once. */
export function takeSavedNote(store: () => NoteStore): StatusNote | null {
  try {
    const kept = store();
    const raw = kept.getItem(SAVED_NOTE);
    if (raw === null) return null;
    kept.removeItem(SAVED_NOTE);
    return readNote(raw);
  } catch {
    return null;
  }
}

const DISCARDED_PLAN = 'studio.menu.discardedPlan';

/** FNV-1a (32 bit, hex): the marker holds a short key of the link's plan, not the plan itself. */
export function planParamKey(param: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < param.length; i += 1) hash = Math.imul(hash ^ param.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * The plan the person discarded, kept for the tab's session: the pane may re-open the link it remembers, and the address
 * alone would plan it again. A browser that refuses storage keeps the old behaviour.
 */
export function keepDiscardedPlan(store: () => NoteStore, param: string): void {
  try {
    store().setItem(DISCARDED_PLAN, planParamKey(param));
  } catch {
    // no storage: a re-opened link plans again
  }
}

export function isDiscardedPlan(store: () => NoteStore, param: string): boolean {
  try {
    return store().getItem(DISCARDED_PLAN) === planParamKey(param);
  } catch {
    return false;
  }
}

export function forgetDiscardedPlan(store: () => NoteStore): void {
  try {
    store().removeItem(DISCARDED_PLAN);
  } catch {
    // no storage: nothing was kept
  }
}

/**
 * The status note after a menu save: the server's success line by its catalogue key (`studio.navSave.saved*`, the same
 * choice `nav-mentes.ts` makes from the site's languages), so it follows a later UI language switch; the server's
 * sentence stays as the fallback when the key does not resolve.
 */
export function savedStatusNote(localeCount: number, serverText: string): StatusNote {
  return {
    ok: true,
    copy: { key: localeCount > 1 ? 'studio.navSave.savedMultiLang' : 'studio.navSave.savedSingleLang' },
    ...(serverText ? { text: serverText } : {}),
  };
}
