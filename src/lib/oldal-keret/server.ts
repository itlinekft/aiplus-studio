/**
 * The site's read of its PUBLISHED frame, once per request per locale — `design-import-complete` 2.5, design D3.
 *
 * Through the content store's caches, which the push webhook drops (an `oldal-keret.*` file is not a page, so the webhook
 * revalidates everything), so a publish shows on the next request. An unreachable store reads as no frame: the layout
 * then renders from the catalogue, as a tenant without a frame does.
 */
import { cache } from 'react';

import { contentStore } from '../content-store/server.ts';

import { keretErtek, type KeretErtek, type KeretUt, type OldalKeret } from './keret.ts';
import { keretOlvas } from './read.ts';

export const oldalKeret = cache(async (locale: string): Promise<OldalKeret | null> => {
  try {
    return await keretOlvas(contentStore().store, locale, 'publikalt');
  } catch (err) {
    console.warn(`[oldal-keret] WARNING a tartalom-tár nem érhető el (${(err as Error).name}) — keret nélkül renderelünk`);
    return null;
  }
});

/**
 * One field of the published frame, or `null`. The caller falls back to its catalogue value through `valodiErtek`
 * (spec: the layout prefers the published site frame), so a tenant without a frame renders as before.
 */
export async function keretMezo<U extends KeretUt>(locale: string, ut: U): Promise<KeretErtek[U] | null> {
  return keretErtek(await oldalKeret(locale), ut);
}
