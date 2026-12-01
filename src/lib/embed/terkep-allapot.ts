/**
 * What a block's `embed` value renders as (`map-embed` D3, D5) — pure, so the decision is tested without a renderer:
 * `nincs` (no map: the block draws its picture), `terkep` (the click-to-load map, with the checked address) or
 * `hibas` (a non-empty value that is not an allowed address: nothing is framed, fail closed).
 */
import { mapEmbed, type MapEmbedReason, type MapProvider } from './map-embed.ts';

export type TerkepAllapot =
  | { fajta: 'nincs' }
  | { fajta: 'terkep'; provider: MapProvider; src: string }
  | { fajta: 'hibas'; reason: MapEmbedReason };

export function terkepAllapot(embed: unknown): TerkepAllapot {
  if (typeof embed !== 'string' || embed.trim() === '') return { fajta: 'nincs' };
  const r = mapEmbed(embed);
  return r.ok ? { fajta: 'terkep', provider: r.provider, src: r.src } : { fajta: 'hibas', reason: r.reason };
}
