/**
 * `door-reload-after-conflict` — the editor re-read rules a unit test can hold, kept out of the component.
 *
 * 1. `RETIRED_STORE_REFUSAL`: what a replaced store's save answers with (`pane-snapshot.ts` owns the store's anchor,
 *    its save queue and when a store is replaced).
 * 2. `paneFollows`: the pane follows a draft written from the chat. Claude's MCP save lands on the server while the
 *    pane still shows the older page, and „Publikálás…” stayed off until a manual reload. When the content head moves
 *    while the pane is visible (`pane-head-watch.ts`), it re-reads the page and reloads only when that is safe and
 *    worth it.
 */
import { canonicalJson } from '../canonical-json.ts';

/** The refusal a retired store's save answers with; nothing is sent to the server. */
export const RETIRED_STORE_REFUSAL = {
  ok: false as const,
  hiba: 'konfliktus' as const,
  uzenet: 'A szerkesztő a lapot közben újraolvasta a szerverről; ez a régi mentés nem ment el.',
};

/** What `paneFollows` weighs, read when the person comes back to the pane. */
export type PaneFollowInput = {
  /** Unsaved work in the editor, a local-storage draft or its pending offer: a reload would throw it away. */
  readonly unsavedWork: boolean;
  /** The pane's save anchor and the server's head after the re-read. */
  readonly paneOid: string;
  readonly serverOid: string;
  /** The page the pane shows, and the page the server holds now (the draft, else the published one). */
  readonly panePage: unknown;
  readonly serverPage: unknown;
};

/**
 * Reload only with no unsaved work, a moved head, and a page that really differs from the pane's. A commit to
 * another page moves the head too; that one must not rebuild the editor under the person's hands.
 */
export function paneFollows(i: PaneFollowInput): boolean {
  if (i.unsavedWork || i.serverOid === i.paneOid) return false;
  return canonicalJson(i.serverPage) !== canonicalJson(i.panePage);
}
