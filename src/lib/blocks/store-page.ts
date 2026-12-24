/**
 * A TÁRBELI LAP METAADATA — `store-page-catch-all` D4, 5.3.
 *
 * Egy hely a kilenc kézi route `generateMetadata`-ja helyett. A `<head>` a PUBLIKÁLT dokumentum
 * `seo`-jából jön (hiányzó `seo` → dob, a mai hangos-hiba szabállyal); az indexelésről a
 * `siteMap` csomópontja dönt, ha van (a mai viselkedés), különben a lap indexelhető (új lap).
 *
 * ⚠ A hreflang csak azt a nyelvet hirdeti, amelyiken PUBLIKÁLT dokumentum van: egy nem létező
 * változatra mutató alternatíva a keresőnek 404-et ígér.
 */
import type { Metadata } from 'next';

import { routing, type Locale } from '../../i18n/routing.ts';
import { nodeFor } from '../site-map.ts';
import { pageMetadata } from '../seo.ts';
import { seoRendereleshez } from './block-model.ts';
import { readPublishedDocument } from './read.ts';

/** A catch-all `rest` szegmenseiből a tár-út (`oktatas/kepzesek`). */
export const storePath = (rest: readonly string[]): string => rest.map((s) => decodeURIComponent(s)).join('/');

export async function storePageMetadata(path: string, locale: Locale): Promise<Metadata | null> {
  const doc = await readPublishedDocument(path, locale);
  if (doc === null) return null;
  // ⚠ A FELTÉTEL a `block-model.ts`-ben lakik, mert a láthatóvá tétel UGYANEZT kérdezi. Amíg
  // itt állt egy saját sor, a Studio ki tudott tenni olyan lapot, amit ez a route nem tudott
  // renderelni (MÉRVE 2026-09-26: `megoldasok/becsles` → HTTP 500).
  const seo = seoRendereleshez(doc);
  if (seo === null) {
    throw new Error(
      `[store-page] a(z) /${path} (${locale}) dokumentumából hiányzik a seo.title vagy a seo.description.`,
    );
  }
  const { title, description } = seo;
  const elerheto = (
    await Promise.all(routing.locales.map(async (l) => ((await readPublishedDocument(path, l)) ? l : null)))
  ).filter((l): l is Locale => l !== null);
  const csomopont = nodeFor(`/${path}`);
  return pageMetadata({
    locale,
    path: `/${path}`,
    title,
    description,
    availableIn: elerheto,
    // the document's own `seo.noindex` counts too: a page outside the site map has no node to say it
    noindex: doc.seo?.noindex === true || (csomopont === undefined ? false : !csomopont.index),
  });
}
