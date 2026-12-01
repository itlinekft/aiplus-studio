import type { Metadata } from 'next';
import { faqDokumentumbol, jsonLdScript } from '@/lib/jsonLd';
import { notFound, permanentRedirect } from 'next/navigation';
import EpulLap, { epulMetadata } from '@/components/EpulLap';
import { oldalKapu } from '@/lib/oldal/server';
import { setRequestLocale } from 'next-intl/server';

import type { Locale } from '@/i18n/routing';
import { readPublishedDocument, readPublishedPagePaths } from '@/lib/blocks/read';
import { storePageMetadata, storePath } from '@/lib/blocks/store-page';
import StorePage from '@/tenant/layout/StorePage';
import SarokkartyaHely from '@/tenant/layout/SarokkartyaHely';
import { isRouteHosted } from '@/lib/blocks/document-key';
import { redirectTarget } from '@/lib/oldal-keret/keret';
import { oldalKeret } from '@/lib/oldal-keret/server';
import { urlFor } from '@/lib/site-map';

/**
 * No published page at this path: a redirect row of the published frame sends the visitor on with a 308
 * (`page-redirects` D2), else the 404. The frame read is fail-open (`oldalKeret` answers `null`), so an unreadable store
 * gives the 404 as before. `permanentRedirect` throws Next's redirect signal: never call it inside a try.
 */
async function redirectOrNotFound(locale: Locale, rest: string[]): Promise<never> {
  const to = redirectTarget(await oldalKeret(locale), rest, (ut) => urlFor(ut, locale));
  if (to !== null) {
    console.info(`[redirect] 308 (${locale})`); // never the path: it is visitor text (principle 8)
    permanentRedirect(to);
  }
  notFound();
}

/**
 * A TÁR LAPJAI — `store-page-catch-all` D1–D4. Egy route renderel minden tárbeli lapot, a
 * dokumentum `template`-je szerint (`TEMPLATE_RENDERERS`); a kilenc kézi route-fájl helyett.
 *
 * ⚠ `dynamicParams` NINCS kikapcsolva (az alapérték igaz): a `generateStaticParams` a build-kori
 * publikált lapokat gyártja elő, a listán kívüli út — egy build UTÁN klónozott vagy publikált
 * lap — futásidőben oldódik fel, deploy nélkül. Mérve (design D3): a `[locale]/layout.tsx`
 * `dynamicParams = false`-ja a gyerekre is kiterjedt, ezért az is kikerült; a nyelv-kaput a
 * layout `hasLocale`-ja tartja.
 *
 * ⚠ A statikus route-ok (egy kódbeli megoldás-lap, `kapcsolat`, `mcp`, …) ELŐTTE állnak — a
 * `[...rest]` a legalacsonyabb elsőbbségű. Az ütközést a `check:pages` méri (2.4).
 *
 * Ismeretlen út, draft és ütemezett lap → a lokalizált 404 (`[locale]/not-found.tsx`), unless a redirect row of the
 * published frame names the path (`page-redirects` D2).
 */
export async function generateStaticParams({ params }: { params: { locale: string } }) {
  // A kód-route által renderelt dokumentumok (`landing` → `/`, `mcp` → `/mcp`) nem itt
  // renderelnek — `landing-page-blocks` 3.2, `content-pages-wave3` 3.1.
  return (await readPublishedPagePaths(params.locale))
    .filter((p) => !isRouteHosted(p))
    .map((p) => ({ rest: p.split('/') }));
}

type Props = { params: Promise<{ locale: Locale; rest: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, rest } = await params;
  if (isRouteHosted(storePath(rest))) notFound();
  if (await oldalKapu()) return epulMetadata(locale);
  const meta = await storePageMetadata(storePath(rest), locale);
  if (meta === null) return redirectOrNotFound(locale, rest);
  return meta;
}

export default async function StorePageRoute({ params }: Props) {
  const { locale, rest } = await params;
  setRequestLocale(locale);
  if (isRouteHosted(storePath(rest))) notFound();
  // first-run-in-desktop D2: every public path answers the construction page (200), the unknown ones too
  if (await oldalKapu()) return <EpulLap locale={locale} />;
  const doc = await readPublishedDocument(storePath(rest), locale);
  if (doc === null) return redirectOrNotFound(locale, rest);
  const faq = faqDokumentumbol(doc);
  return (
    <>
      <StorePage doc={doc} locale={locale} />
      {/* `kereshetoseg-skill` D5: the page's FAQ blocks as FAQPage, word for word with what it shows */}
      {faq ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(faq) }} /> : null}
      <SarokkartyaHely mezo={doc.sarokkartya} lapUt={doc.path} locale={locale} />
    </>
  );
}
