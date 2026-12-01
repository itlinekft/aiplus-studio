/**
 * The live menu's filter — `design-import-complete` 3.2, design D4. A store page shows when it is published (as before);
 * a section target (`/<path>#<block>`) shows only when its page is published AND the published document still has the
 * block; a public code route (the search page) always shows. One reader for the header and the footer of every layout.
 */
import { storePathOf } from '../blocks/document-key.ts';
import { readPublishedDocument } from '../blocks/read.ts';

import { horgonyBontas, type NavDocument } from './nav-model.ts';
import { PUBLIC_CODE_ROUTES } from './public-code-routes.ts';

export async function menuEloSzuro(locale: string, doc: NavDocument, eloUtak: ReadonlySet<string>): Promise<(href: string) => boolean> {
  const blokkok = new Map<string, ReadonlySet<string>>();
  for (const e of doc.entries) {
    if (e.href === undefined || !e.href.includes('#')) continue;
    const { ut } = horgonyBontas(e.href);
    if (blokkok.has(ut)) continue;
    const d = await readPublishedDocument(storePathOf(ut), locale);
    blokkok.set(ut, new Set(d?.blocks.map((b) => b.id) ?? []));
  }
  return (href) => {
    const { ut, blokk } = horgonyBontas(href);
    // `site-search` 6.3: a public code route (the search page) is always live; it has no store document to publish.
    if (blokk === null) return eloUtak.has(href) || PUBLIC_CODE_ROUTES.has(ut);
    return blokkok.get(ut)?.has(blokk) ?? false;
  };
}
