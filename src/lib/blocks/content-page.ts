/**
 * A TARTALMI LAP BETÖLTÉSE ÉS METAADATA — `content-page-blocks` 4.1 · design D1.
 *
 * A hét `page.tsx` vékony betöltő: ez a modul az egyetlen közös pontjuk, hogy a hét fájl
 * ne hétszer írja le ugyanazt a hibakezelést.
 *
 * ⚠ HANGOS HIBÁK, nem tartalékok:
 *   · hiányzó dokumentum → `null` (a hívó 404-et ad) — de CSAK a nem-létezés
 *   · más sablonú dokumentum → DOB (egy megoldás-dokumentum ezen a renderelőn félig
 *     jelenne meg, 200-zal)
 *   · hiányzó `seo.title`/`seo.description` → DOB a buildben; egy tartalék cím némán rontaná
 *     a keresési megjelenést (ugyanaz a döntés, mint a `megoldasok/[slug]`-on)
 */
import type { Metadata } from 'next';

import type { Locale } from '@/i18n/routing';
import { nodeFor } from '@/lib/site-map';
import { pageMetadata } from '@/lib/seo';
import type { PageDocument } from './block-model';
import type { ContentHeader } from './content-blocks';
import { notFound } from 'next/navigation';

import { isUnpublishedDocument, readPublishedDocument } from './read';

export const CONTENT_TEMPLATE = 'l4-content';

export type ContentDocument = PageDocument & { header?: ContentHeader };

/**
 * A lap dokumentuma, vagy `null`, ha NINCS vagy NEM PUBLIKÁLT (a hívó 404-et ad). Minden más
 * hiba dob.
 */
export async function readContentDocument(path: string, locale: Locale): Promise<ContentDocument | null> {
  const doc = await readPublishedDocument(path, locale);
  if (!doc) return null;
  if (doc.template !== CONTENT_TEMPLATE) {
    throw new Error(
      `[content-page] a(z) /${path} (${locale}) dokumentuma "${doc.template}" sablonú, ` +
        `a tartalmi renderelő "${CONTENT_TEMPLATE}"-et vár.`,
    );
  }
  return doc as ContentDocument;
}

/** A lap `<head>`-je a dokumentum `seo` mezőjéből; az indexelésről a `siteMap` dönt. */
export async function contentPageMetadata(path: string, locale: Locale): Promise<Metadata> {
  const doc = await readContentDocument(path, locale);
  // ⚠ A nem publikált lap 404 — nem build-hiba. A HIÁNYZÓ dokumentum viszont marad hangos.
  if (!doc && (await isUnpublishedDocument(path, locale))) notFound();
  const title = doc?.seo?.title;
  const description = doc?.seo?.description;
  if (typeof title !== 'string' || typeof description !== 'string') {
    throw new Error(
      `[content-page] a(z) /${path} (${locale}) dokumentumából hiányzik a seo.title vagy a ` +
        `seo.description${doc ? '' : ' — maga a dokumentum sincs meg a tárban'}. ` +
        'A tár előbb, a kód utána (content:sync).',
    );
  }
  return pageMetadata({
    locale,
    path: `/${path}`,
    title,
    description,
    noindex: !nodeFor(`/${path}`)?.index,
  });
}
