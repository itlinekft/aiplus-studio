/**
 * READING THE SITE FRAME from the content store — `design-import-complete` 2.5, design D3.
 *
 * The store is a parameter, so unit tests measure on a throwaway file store and the Studio and the site share one reader.
 *
 * A missing file reads as `null`. An unreadable or invalid one reads as `null` too, with a WARNING naming the file and
 * the fix: the frame only ADDS text to the page, so a bad file costs that text, never the page (principle 2).
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import type { ContentStore } from '../content-store/contract.ts';

import { keretHibai, keretKulcs, type KeretReteg, type OldalKeret } from './keret.ts';

const TAG = '[oldal-keret]';

export async function keretOlvas(store: ContentStore, locale: string, reteg: KeretReteg): Promise<OldalKeret | null> {
  const kulcs = keretKulcs(locale, reteg);
  const talalt = await store.read(kulcs);
  if (talalt === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(talalt.bytes));
  } catch {
    console.warn(`${TAG} WARNING ${kulcs} nem értelmezhető JSON — kihagyva. Javítás: mentsd újra a keretet a Studióban.`);
    return null;
  }
  const h = keretHibai(raw);
  if (h.length > 0) {
    console.warn(`${TAG} WARNING ${kulcs} érvénytelen (${h.map((x) => x.mezo).join(', ')}) — kihagyva. Javítás: mentsd újra a keretet a Studióban.`);
    return null;
  }
  return raw as OldalKeret;
}
