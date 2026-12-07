/**
 * What the Menü tab does when the stored menu may have moved under it (a save from the chat, another editor). Pure: the
 * component holds the state, this decides. Measured 2026-12-07: after `edit_menu` the tab still offered the plan as
 * unsaved, and discard brought back the menu from before the save.
 */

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
