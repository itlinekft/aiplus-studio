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

const SAVED_NOTE = 'studio.menu.savedNote';
type NoteStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * The save's own confirmation, carried over the reload that follows it: set only in the page, it was gone with that page
 * before anybody read it. A browser that refuses storage keeps the old behaviour, never a failed save.
 */
export function keepSavedNote(store: () => NoteStore, text: string): void {
  try {
    store().setItem(SAVED_NOTE, text);
  } catch {
    // no storage: the reload shows no sentence
  }
}

/** The kept confirmation, once. */
export function takeSavedNote(store: () => NoteStore): string | null {
  try {
    const kept = store();
    const text = kept.getItem(SAVED_NOTE);
    if (text !== null) kept.removeItem(SAVED_NOTE);
    return text;
  } catch {
    return null;
  }
}
