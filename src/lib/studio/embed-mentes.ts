/**
 * THE SAVE'S EMBED JUDGMENT (`map-embed` D2). Pure: every string under a key named `embed`, at any depth of any
 * block's props, goes through the provider list (`mapEmbed`). An empty value stays empty (an unset map); a valid one is
 * replaced by its canonical address; the first invalid one refuses the save. The caller (`mentLapot`) writes the
 * returned document and logs only codes, never the value (D6).
 */
import type { PageDocument } from '../blocks/block-model.ts';
import { mapEmbed, type MapEmbedReason } from '../embed/map-embed.ts';

export const EMBED_MEZO = 'embed';

export type EmbedHiba = { blockId: string; mezo: string; reason: MapEmbedReason };

export type EmbedItelet = {
  lap: PageDocument;
  /** The fields whose value was reduced to the canonical address (`blockId/path`). */
  normalizalva: string[];
  hibak: EmbedHiba[];
};

const objektum = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);

export function embedItelet(lap: PageDocument): EmbedItelet {
  const normalizalva: string[] = [];
  const hibak: EmbedHiba[] = [];
  const jar = (ertek: unknown, ut: string[], blockId: string): unknown => {
    if (Array.isArray(ertek)) return ertek.map((e, i) => jar(e, [...ut, String(i)], blockId));
    if (!objektum(ertek)) return ertek;
    const ki: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(ertek)) {
      if (k === EMBED_MEZO && typeof v === 'string') {
        const mezo = [...ut, k].join('/');
        if (v.trim() === '') {
          ki[k] = v === '' ? v : '';
          if (v !== '') normalizalva.push(`${blockId}/${mezo}`);
          continue;
        }
        const r = mapEmbed(v);
        if (!r.ok) {
          hibak.push({ blockId, mezo, reason: r.reason });
          ki[k] = v;
          continue;
        }
        if (r.src !== v) normalizalva.push(`${blockId}/${mezo}`);
        ki[k] = r.src;
        continue;
      }
      ki[k] = jar(v, [...ut, k], blockId);
    }
    return ki;
  };
  if (!lap.blocks.some((b) => JSON.stringify(b.props).includes(`"${EMBED_MEZO}"`))) return { lap, normalizalva, hibak };
  const blocks = lap.blocks.map((b) => ({ ...b, props: jar(b.props, [], b.id) as typeof b.props }));
  return { lap: normalizalva.length === 0 ? lap : { ...lap, blocks }, normalizalva, hibak };
}
