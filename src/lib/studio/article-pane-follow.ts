/**
 * The article view follows a write from the chat. Measured in Cowork (2026-12-07): the side pane
 * stays visible while Claude writes, so no focus or visibility event fires, and a draft that is rewritten is still "a
 * draft". The view showed the old summary once, and „Publikálás…” stayed off once, until a reload.
 *
 * The content head is watched (`pane-head-watch.ts`); on a moved head the article's own stamp is compared with the one
 * the view was rendered from. The view holds no unsaved work (the body is written through the connector only), so a
 * refresh throws nothing away.
 */

/** A fingerprint of the two documents the view is rendered from: the live article and its draft. */
export async function articleStamp(live: Uint8Array | null, draft: Uint8Array | null): Promise<string> {
  const one = async (bytes: Uint8Array | null): Promise<string> =>
    bytes === null ? '-' : Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${await one(live)}.${await one(draft)}`;
}

/**
 * The view's follower for `headWatch`: `false` (weigh again later) while the watch is stopped or the read failed,
 * `true` once the article was found equal (another document moved the head) or the view was refreshed.
 */
export async function weighArticleFollow(o: {
  alive: () => boolean;
  /** The stamp the view was rendered from. */
  rendered: string;
  read: () => Promise<{ ok: true; stamp: string } | { ok: false }>;
  refresh: () => void;
}): Promise<boolean> {
  if (!o.alive()) return false;
  const v = await o.read();
  if (!v.ok || !o.alive()) return false;
  if (v.stamp !== o.rendered) o.refresh();
  return true;
}
