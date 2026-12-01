// A public YouTube address → its 11-character video id, or `null`. Only `youtu.be/<id>` and
// `www.youtube.com/watch?v=<id>` are accepted, nothing after the id: a typo renders no link
// rather than a wrong one. Used by the video block (`solution-video` with `youtube`) and its player
// (`src/components/YouTubeLejatszo.tsx`). Ported from the reference site (the `video-embed` spec).
const YT = /^https:\/\/(?:youtu\.be\/|www\.youtube\.com\/watch\?v=)([A-Za-z0-9_-]{11})$/;

export function youtubeId(href: string | undefined): string | null {
  return href ? (YT.exec(href)?.[1] ?? null) : null;
}

export const youtubeWatchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const youtubeEmbedUrl = (id: string) => `https://www.youtube.com/embed/${id}`;

/**
 * The player's iframe address: the privacy-enhanced host (youtube-nocookie.com), autoplay because the
 * visitor's click IS the start. `start` seeks (seconds); `list` plays on inside a playlist.
 */
export function youtubeEmbedSrc(id: string, start?: number, list?: string | null): string {
  const q = new URLSearchParams({ autoplay: '1', rel: '0', modestbranding: '1' });
  if (start !== undefined && start > 0) q.set('start', String(Math.floor(start)));
  if (list) q.set('list', list);
  return `https://www.youtube-nocookie.com/embed/${id}?${q.toString()}`;
}

const YT_LIST = /^https:\/\/www\.youtube\.com\/playlist\?list=([A-Za-z0-9_-]{10,64})$/;

/** `https://www.youtube.com/playlist?list=PL…` → the list id; anything else → `null`. */
export function youtubePlaylistId(href: string | undefined): string | null {
  return href ? (YT_LIST.exec(href)?.[1] ?? null) : null;
}

export const youtubePlaylistUrl = (list: string) => `https://www.youtube.com/playlist?list=${list}`;

/** The watch page, inside the playlist when there is one (YouTube then plays the next one). */
export const youtubeWatchInList = (id: string, list?: string | null) =>
  list ? `https://www.youtube.com/watch?v=${id}&list=${list}` : youtubeWatchUrl(id);

/** ISO 8601 duration (`PT2M36S`, `PT11M`, `PT1H2M3S`) → „2:36”, „11:00”, „1:02:03”; unknown → `null`. */
export function durationLabel(iso: string | undefined): string | null {
  const m = iso ? /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso) : null;
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  const h = Number(m[1] ?? 0), min = Number(m[2] ?? 0), s = Number(m[3] ?? 0);
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(min).padStart(2, '0')}:${ss}` : `${min}:${ss}`;
}
