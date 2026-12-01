import { SITE_URL } from '@/lib/seo';
import { LEGAL_NAME, AREA_SERVED } from '@/lib/ceg';
import type { CegNezet } from '@/lib/oldal/ceg-nezet';
import { szervezetJsonLd } from './jsonld-tiszta.ts';

// The pure builders live in `jsonld-tiszta.ts` (node-testable); re-exported so the call sites stay as they are.
export { faqDokumentumbol, faqJsonLd, jsonLdScript, websiteJsonLd } from './jsonld-tiszta.ts';

// Organization JSON-LD.
//
// ⚠ CALIBRATION, so nobody expects more from this than it gives: structured data
// does NOT move AI citation — that is measured and settled
// (lathatosag-strategia.md §3.2). It exists for rich results and for entity
// disambiguation, which is a real but modest benefit. It is task #6 on the
// priority list, not #1, and it is here because it is cheap and correct, not
// because it is decisive.
//
// The rule it must obey: no fact appears here that the page does not also state
// in visible HTML. See src/tenant/org.ts.

// The company values come from `await cegAdatok()` (design D4a): the same values the footer and the contact block
// render, so the schema still restates the page once `ceg.json` overrides the descriptor.
export function organizationJsonLd(c: CegNezet) {
  // `kereshetoseg-mag` D1: the builder is pure (`jsonld-tiszta.ts`, node-tested); it becomes a LocalBusiness with a seat.
  return szervezetJsonLd(c, SITE_URL);
}

/** The publisher node, reused by Article and Service. */
function publisher() {
  return { '@type': 'Organization', name: LEGAL_NAME, url: SITE_URL };
}

/**
 * Article schema for the standalone English articles. Headline, date and author
 * are exactly what the masthead and the colophon byline show.
 */
export function articleJsonLd(a: {
  title: string;
  description: string;
  date: string;
  url: string;
  image?: string;
  /** A szerző — a bérlő cikk-keretéből (`kolofon.szerzo`), ugyanaz, amit a kolofón mutat. */
  author: { nev: string; url: string };
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title,
    description: a.description,
    datePublished: a.date,
    inLanguage: 'en',
    mainEntityOfPage: a.url,
    ...(a.image ? { image: new URL(a.image, a.url).toString() } : {}),
    author: { '@type': 'Person', name: a.author.nev, url: a.author.url },
    publisher: publisher(),
  };
}

/**
 * Service schema for a solution page. `name` is the page's category phrase and
 * `description` its visible definition block — word for word, never a
 * machine-only elaboration.
 */
export function serviceJsonLd(s: {
  name: string;
  description: string;
  url: string;
  locale: string;
  /** `(await cegAdatok()).AREA_SERVED`; a theme that has not switched yet passes nothing and gets the build-time list. */
  areaServed?: CegNezet['AREA_SERVED'];
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: s.name,
    description: s.description,
    url: s.url,
    inLanguage: s.locale,
    // Was Country-only until 2026-09-23. The cities were added once the pages
    // themselves name them (the hub's definition block and its geo FAQ).
    areaServed: s.areaServed ?? AREA_SERVED,
    provider: publisher(),
  };
}

