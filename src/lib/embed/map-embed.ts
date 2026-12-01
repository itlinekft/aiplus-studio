/**
 * MAP EMBEDS FROM A CLOSED PROVIDER LIST (`map-embed` D1).
 *
 * A pasted `<iframe …>` snippet or a bare address → the provider's canonical embed address, or a refusal with a
 * reason code. Only the hosts and paths below are accepted, and only their known query params are kept, so a stored
 * value can never point a frame anywhere else. Pure: the page save (`lap-mentes.ts`), the loader
 * (`src/components/TerkepBetolto.tsx`) and the CSP (`next.config.ts`) all call this one module.
 *
 * A new provider widens every site's CSP: it is a reviewed row here, never a setting.
 */

export type MapProvider = 'openstreetmap' | 'google-maps';

export type MapEmbedReason = 'ures' | 'tul_hosszu' | 'nem_cim' | 'nem_engedett_szolgaltato' | 'hianyzo_parameter';

export type MapEmbedResult =
  | { ok: true; provider: MapProvider; src: string }
  | { ok: false; reason: MapEmbedReason };

/** The longest input taken: a Google Maps snippet with its width, height and style attributes fits. */
export const MAP_EMBED_MAX_INPUT = 4000;

/** The frame origins the CSP allows for the providers below. */
export const MAP_EMBED_ORIGINS: readonly string[] = ['https://www.openstreetmap.org', 'https://www.google.com'];

const NUM = '-?\\d{1,3}(?:\\.\\d{1,10})?';
const BBOX = new RegExp(`^${NUM},${NUM},${NUM},${NUM}$`);
const MARKER = new RegExp(`^${NUM},${NUM}$`);
const OSM_LAYERS = new Set(['mapnik', 'cyclemap', 'transportmap', 'hot']);
// Google's opaque `pb`: measured snippets carry `!`, digits, letters, `.`, `-` and percent-escapes (a place name, `%3A`);
// `+ : , * ~` are allowed too, and the length is generous. The CSP confines the frame to www.google.com either way.
const PB = /^[A-Za-z0-9!._%+:,*~-]{1,3500}$/;

/** The first `src` attribute of an iframe snippet, entity-decoded; or the input itself when it is not a snippet. */
function addressOf(input: string): string | null {
  if (!/^<iframe\b/i.test(input)) return input;
  const m = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(input);
  if (m === null) return null;
  return (m[1] ?? m[2] ?? '').replace(/&amp;/g, '&').trim();
}

export function mapEmbed(input: string | undefined | null): MapEmbedResult {
  const raw = (input ?? '').trim();
  if (raw === '') return { ok: false, reason: 'ures' };
  if (raw.length > MAP_EMBED_MAX_INPUT) return { ok: false, reason: 'tul_hosszu' };
  const cim = addressOf(raw);
  if (cim === null || cim === '') return { ok: false, reason: 'nem_cim' };
  let u: URL;
  try {
    u = new URL(cim);
  } catch {
    return { ok: false, reason: 'nem_cim' };
  }
  if (u.protocol !== 'https:' || u.username !== '' || u.password !== '' || u.port !== '' || u.hash !== '') {
    return { ok: false, reason: 'nem_engedett_szolgaltato' };
  }
  const p = u.searchParams;
  if (u.hostname === 'www.openstreetmap.org' && u.pathname === '/export/embed.html') {
    const bbox = p.get('bbox');
    if (bbox === null || !BBOX.test(bbox)) return { ok: false, reason: 'hianyzo_parameter' };
    const q = new URLSearchParams({ bbox });
    const layer = p.get('layer');
    if (layer !== null && OSM_LAYERS.has(layer)) q.set('layer', layer);
    const marker = p.get('marker');
    if (marker !== null && MARKER.test(marker)) q.set('marker', marker);
    return { ok: true, provider: 'openstreetmap', src: `https://www.openstreetmap.org/export/embed.html?${q.toString()}` };
  }
  if (u.hostname === 'www.google.com' && u.pathname === '/maps/embed') {
    // The raw `pb` text, not `searchParams.get` (which would decode `%21` and re-encode differently).
    const pb = /(?:^|&)pb=([^&]*)/.exec(u.search.slice(1))?.[1];
    if (pb === undefined || !PB.test(pb)) return { ok: false, reason: 'hianyzo_parameter' };
    return { ok: true, provider: 'google-maps', src: `https://www.google.com/maps/embed?pb=${pb}` };
  }
  return { ok: false, reason: 'nem_engedett_szolgaltato' };
}
