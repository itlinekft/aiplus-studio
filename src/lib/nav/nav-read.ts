/**
 * A NAV-DOKUMENTUM OLVASÁSA A TÁR-SZERZŐDÉSEN — `content-store-activation` 3.3.
 *
 * A `nav-document.ts` `loadNavDocument()`-jének párja: UGYANAZ a validáció
 * (`validateNavDocument`), más forrás. Amíg a kettő együtt él, a régi a lemezt
 * olvassa, ez a tárat.
 *
 * ⚠ A KULCS a tartalom-gyökér ALATT, KÖNYVTÁR NÉLKÜL: `nav.<locale>.json`. A
 * lap-dokumentumok `pages/` alatt élnek, a nav a gyökéren — pontosan úgy, ahogy a
 * referencia tára (`content/nav.hu.json`, `content/lapok/…`).
 *
 * ⚠ **A HIÁNYZÓ NAV-DOKUMENTUM DOB, nem `null`.** Ez nem szigor: nav nélkül nincs
 * menü, tehát a lap fejléce ÜRESEN renderelne — és semmi nem bukna el. A
 * lap-dokumentumnál a `null` legitim (nincs ilyen lap); itt nem az.
 */
import { contentStore } from '../content-store/server.ts';

import { validateNavDocument, type NavDocument } from './nav-document.ts';

/** A nav-dokumentum kulcsa a TARTALOM-GYÖKÉRHEZ képest. */
export const navDocumentKey = (locale: string): string => `nav.${locale}.json`;

export async function readNavDocument(locale: string): Promise<NavDocument> {
  const { store } = contentStore();
  const key = navDocumentKey(locale);

  const found = await store.read(key);
  if (found === null) {
    throw new Error(
      `[nav] a nav-dokumentum nem olvasható a tárból: ${key}. Nav nélkül a fejléc ÜRESEN ` +
        'renderelne, ezért ez dobás, nem üres menü.',
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(found.bytes));
  } catch (err) {
    throw new Error(`[nav] a nav-dokumentum nem értelmezhető JSON — ${key}: ${(err as Error).message}`);
  }
  return validateNavDocument(parsed, key, { tolerant: true });
}
