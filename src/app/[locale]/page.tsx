import type { Metadata } from 'next';
import { faqDokumentumbol, jsonLdScript } from '@/lib/jsonLd';
import EpulLap, { epulMetadata } from '@/components/EpulLap';
import { oldalKapu } from '@/lib/oldal/server';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { routing, type Locale } from '@/i18n/routing';

import LandingPage from '@/tenant/layout/LandingPage';
import SarokkartyaHely from '@/tenant/layout/SarokkartyaHely';
import { LANDING_PATH } from '@/lib/blocks/document-key';
import { readPublishedDocument } from '@/lib/blocks/read';
import { pageMetadata } from '@/lib/seo';

// A főoldal. 2026-09-26 óta DOKUMENTUMBÓL renderel (`landing-page-blocks`):
// a tár `content/pages/landing.<nyelv>.json`-ja, `l1-landing` sablon, szakaszonként
// egy blokk. A SORREND és a SZÖVEG a dokumentumé, a Studio szerkeszti; a FELÜLET (sötét
// gép / világos ember) és a varrat a renderelőé (`src/lib/blocks/landing-plan.ts`); a
// markup a tíz szakasz-komponensben maradt (`src/tenant/layout/components/Hero.tsx` … `Contact.tsx`).
//
// ⚠ A dokumentum útja `landing`, a lapé `/` — a kettőt egyetlen hely képzi egymásra
// (`publicPathOf`, `document-key.ts`). A catch-all ezért a `landing`-et NEM rendereli.
//
// ⚠ A TÁR ELŐBB, A KÓD UTÁNA. A lap build közben olvassa a tárat; dokumentum nélkül a
// főoldal 404 lenne, ezért itt nem tartalék van, hanem hangos build-hiba.
//
// A 2026-08-19 és 2026-08-27 közötti átírások indoklása (a sorrend mint adat, három
// szekció eggyé, az `Evidence`, a `DemoCta` kivétele, a gerinc) változatlanul érvényes —
// a teljes szöveg e fájl git-történetében; a gerinc-geometria jegyzete lent marad.
//
// 5. A GERINC. A lap egyetlen folytonos vonala a szövegoszlop bal margóján,
//    a görgetés állását követve (brief §3: „a vonal a szakaszok között
//    folytatódik, és mindig azt jelöli, hol tart az olvasó").
//    A `.spine-host` szerződése szerint CSUPASZ relatív buroknak kell lennie a
//    padded konténeren BELÜL — ha maga a padded konténer, a gerinc 32 px-et
//    csúszik (ezt a primitív mérése találta meg, nem elmélet). Ezért fedő-
//    rétegként ül a `main` fölött, ugyanazzal a `max-w-6xl` + padding
//    geometriával, mint a szekciók saját konténerei.
//    ⚠ A szakaszjelölő (`.spine-tick`) 2026-08-29 óta MINDEN szekción ott van
//    (`SpineTick`), a főoldalon is. Ez addig nem volt lehetséges, amíg a
//    főoldal 14 szekció-komponense `max-w-6xl mx-auto px-4 sm:px-6 lg:px-8`-at
//    használt — padding a mértéken BELÜL —, a `Spine` és a `PageSection` pedig
//    `px-…` + `max-w-6xl mx-auto`-t, padding a mértéken KÍVÜL. A `mx-auto` a
//    padding ELŐTT centrál, ezért 1280 px fölött a két sorrend 32 px-cel más
//    helyre tette a szövegoszlop bal élét: a főoldalé 96, az aloldalaké 64.
//    A gerinc így a főoldalon 58 px-re futott a címektől a 26 helyett, és a
//    főoldalnak MÁS bal éle volt, mint az aloldalainak.
//    ⚠ A MOTION-SPINE-001 ezt nem foghatta el: a `legkülső tartalomdoboz` bal
//    élét méri, ami a `max-w-6xl` doboz éle a SAJÁT paddingja ELŐTT — ott a rés
//    tényleg 26 volt. A gate premisszája volt hibás, nem a mérése; a
//    MOTION-SPINE-006 ezért a tick és a sín TÉNYLEGESEN FESTETT x-ét hasonlítja.
//    Mérve az átállás után (320–1920 px): a logó, a lábléc és minden szakaszcím
//    EGY bal élen áll, a sín pontosan `--spine-inset`-nyire tőle, mind a kilenc
//    tick 0 px eltéréssel, vízszintes túlcsordulás nélkül.

export const dynamic = 'force-static';

async function readLanding(locale: Locale) {
  const doc = await readPublishedDocument(LANDING_PATH, locale);
  if (doc === null) {
    throw new Error(
      `[home] nincs publikált főoldal-dokumentum (${LANDING_PATH}, ${locale}) a tárban. ` +
        'A tár előbb, a kód utána (content:sync).',
    );
  }
  if (doc.template !== 'l1-landing') {
    throw new Error(`[home] a(z) ${LANDING_PATH} (${locale}) dokumentuma "${doc.template}" sablonú, "l1-landing" kellene.`);
  }
  return doc;
}

/**
 * A főoldal `<head>`-je a dokumentum `seo` mezőjéből. Ugyanaz a hívás, amit a layout
 * a `meta` katalógus-kulcsokkal tesz (`path: '/'`) — a lap csak a címet és a leírást
 * írja felül, tehát a szerkesztő a főoldal keresési megjelenését a Studióban látja.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  if (await oldalKapu()) return epulMetadata(locale);
  const doc = await readLanding(locale);
  const title = doc.seo?.title;
  const description = doc.seo?.description;
  if (typeof title !== 'string' || typeof description !== 'string') {
    throw new Error(`[home] a(z) ${LANDING_PATH} (${locale}) dokumentumából hiányzik a seo.title vagy a seo.description.`);
  }
  return pageMetadata({ locale, path: '/', title, description });
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  // The layout's guard is not enough on its own: layout and page render
  // concurrently, and a dotted root path (/llms.txt) skips the proxy and lands
  // here with locale = "llms.txt". Without this line the document read would
  // throw, and the response would be a 500 instead of a 404.
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // first-run-in-desktop D2: the public host shows the construction page until the person's go-live
  if (await oldalKapu()) return <EpulLap locale={locale} />;

  const doc = await readLanding(locale);
  const faq = faqDokumentumbol(doc);
  return (
    <>
      <LandingPage doc={doc} locale={locale} />
      {/* `kereshetoseg-skill` D5: the page's FAQ blocks as FAQPage, word for word with what it shows */}
      {faq ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(faq) }} /> : null}
      <SarokkartyaHely mezo={doc.sarokkartya} lapUt={doc.path} locale={locale} />
    </>
  );
}
