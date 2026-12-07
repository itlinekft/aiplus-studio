/**
 * THE PURE JSON-LD BUILDERS — no path aliases, so `node --test` loads them (`kereshetoseg-skill` D5).
 * `src/lib/jsonLd.ts` re-exports them next to the builders that read the tenant (Organization, Article, Service).
 *
 * Rule for every object here: it restates what the page shows. Nothing reaches a machine that a visitor does not read.
 */
import { NAPOK, type Nap, type Nyitvatartas } from './oldal/ceg.ts';
import type { CegNezet } from './oldal/ceg-nezet.ts';
import { mintaErtek } from './valodi-ertek.ts';

/**
 * The site itself: its display name and canonical home URL. No `SearchAction` (the sites have no search box) and
 * nothing else. A template sample as the name is no fact, so there is no object (`null`) and the caller renders none.
 */
export function websiteJsonLd(nev: string, siteUrl: string): Record<string, unknown> | null {
  if (nev.trim() === '' || mintaErtek(nev)) return null;
  return { '@context': 'https://schema.org', '@type': 'WebSite', name: nev, url: `${siteUrl.replace(/\/+$/, '')}/` };
}

/**
 * FAQPage from the question–answer pairs a FAQ block RENDERS, word for word (one primitive: the visible FAQ and its
 * schema cannot differ). FAQ rich results are gone; this is here for machine parsing, and only because it costs
 * nothing to keep it truthful. An empty list is no object.
 */
export function faqJsonLd(items: readonly { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };
}

/**
 * The `<script type="application/ld+json">` payload. Serialised with the `<` escaped, so a stray `</script>` inside
 * any string can never close the tag early — the standard injection route for JSON-LD blocks.
 */
export function jsonLdScript(data: object): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/**
 * The core FAQ block whose FAQPage the core emits: `landing-faq`. Every theme renders it (`BLOCK_COMPONENTS` is typed
 * over every core type), so a published one is visible text on the page.
 *
 * ⚠ Not `solution-faq`: every theme in use emits that one itself, from its `solutions/Faq.tsx` (measured 2026-11-01 on
 * all six tenants and both themes in `temak/`). Emitting it here too would put two FAQPage objects on the page.
 */
const FAQ_TIPUSOK: ReadonlySet<string> = new Set(['landing-faq']);

// The rich-text link mark, the same pattern the theme renders (`src/tenant/layout/components/solutions/richText.tsx`,
// and `src/lib/studio/elonezet-reteg.ts`): a machine gets the link's visible text, as a reader sees it.
const LINK = /\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)/g;
export const szovegGepnek = (s: string): string => s.replace(LINK, '$1');

/**
 * The FAQPage of a published page document: every question and answer of its core FAQ blocks, in order, the answer
 * with its links reduced to their visible text. `null` when the page has none — then the page carries no FAQPage.
 */
export function faqDokumentumbol(doc: { readonly blocks?: readonly { readonly type: string; readonly props?: unknown }[] } | null) {
  const tetelek: { q: string; a: string }[] = [];
  for (const b of doc?.blocks ?? []) {
    if (!FAQ_TIPUSOK.has(b.type)) continue;
    const items = (b.props as { items?: readonly { q?: unknown; a?: unknown }[] } | undefined)?.items ?? [];
    for (const i of items) {
      if (typeof i.q === 'string' && typeof i.a === 'string' && i.q.trim() !== '' && i.a.trim() !== '') tetelek.push({ q: i.q, a: szovegGepnek(i.a) });
    }
  }
  return tetelek.length ? faqJsonLd(tetelek) : null;
}

/** schema.org's day names, in `NAPOK` order. */
const NAP_SCHEMA: Readonly<Record<Nap, string>> = {
  hetfo: 'Monday',
  kedd: 'Tuesday',
  szerda: 'Wednesday',
  csutortok: 'Thursday',
  pentek: 'Friday',
  szombat: 'Saturday',
  vasarnap: 'Sunday',
};

/**
 * `openingHoursSpecification` from the company's opening hours: one entry per `nyitvatartas` entry, its days in week
 * order. A `24:00` close is written `23:59`, the form schema.org's examples use for "until midnight".
 */
export function nyitvatartasJsonLd(ny: readonly Nyitvatartas[]) {
  return ny.map((e) => ({
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: NAPOK.filter((n) => e.napok.includes(n)).map((n) => `https://schema.org/${NAP_SCHEMA[n]}`),
    opens: e.nyit,
    closes: e.zar === '24:00' ? '23:59' : e.zar,
  }));
}

/** What the company node reads from the published company view (`await cegAdatok()`). */
export type SzervezetAdat = Pick<CegNezet, 'LEGAL_NAME' | 'REGISTERED_DETAILS' | 'FOUNDING_YEAR' | 'SAME_AS' | 'AREA_SERVED' | 'NYITVATARTAS'>;

/**
 * THE COMPANY NODE — `kereshetoseg-mag` D1. One node per site: `Organization`, and also `LocalBusiness` when the
 * published view holds a seat address (a LocalBusiness without an address is invalid, and the seat is footer text).
 * No subtype (`Dentist`, `Store`, …): no field states one. The opening hours belong to a place, so they are emitted
 * only on the LocalBusiness. Every optional field is left out when empty — never `""`, never `[]`.
 *
 * ⚠ CALIBRATION (see `jsonLd.ts`): structured data does not move AI citation. It is here for rich results and entity
 * disambiguation, because it is cheap and correct.
 */
export function szervezetJsonLd(c: SzervezetAdat, siteUrl: string): Record<string, unknown> {
  const { LEGAL_NAME, REGISTERED_DETAILS: r, FOUNDING_YEAR, SAME_AS, AREA_SERVED, NYITVATARTAS } = c;
  const url = siteUrl.replace(/\/+$/, '');
  const helyi = r.seat !== null;
  return {
    '@context': 'https://schema.org',
    '@type': helyi ? ['Organization', 'LocalBusiness'] : 'Organization',
    name: LEGAL_NAME,
    url,
    // Every field below is ALSO visible text: legal name, tax number, e-mail and phone in the footer, the founding
    // year in the „Rólunk" text, the seat in the footer's seat line.
    legalName: r.name,
    // `kereshetoseg-skill` D3: a value the public view left empty (a template sample) is omitted, never `""`.
    ...(r.taxNumber ? { taxID: r.taxNumber } : {}),
    ...(r.email ? { email: r.email } : {}),
    ...(r.phone ? { telephone: r.phone } : {}),
    // hosted-tenants D28: an unstated year is no claim — the field is left out, not `null` and not invented.
    ...(FOUNDING_YEAR !== null ? { foundingDate: String(FOUNDING_YEAR) } : {}),
    // Where the company works: the same names the area line and the contact section show.
    ...(AREA_SERVED.length ? { areaServed: AREA_SERVED } : {}),
    // No address is claimed until a seat is set: the tax number's county suffix is an inference, not a seat.
    ...(r.seat
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: r.seat.street,
            postalCode: r.seat.postalCode,
            addressLocality: r.seat.locality,
            addressCountry: 'HU',
          },
        }
      : {}),
    // The wordmark every page shows in its header, built by scripts/og-image.mjs.
    logo: `${url}/logo-512.png`,
    // The descriptor's links and the company's own profiles (`ceg.json` `profilok`); an empty list is noise.
    ...(SAME_AS.length ? { sameAs: [...SAME_AS] } : {}),
    ...(helyi && NYITVATARTAS.length ? { openingHoursSpecification: nyitvatartasJsonLd(NYITVATARTAS) } : {}),
  };
}

export type ArticleSchemaInput = {
  title: string;
  description: string;
  date: string;
  url: string;
  image?: string;
  /** The article's own `lang`; `articleJsonLd` (`jsonLd.ts`) fills the tenant's article language when it has none. */
  lang?: string;
  /** A szerző — a bérlő cikk-keretéből (`kolofon.szerzo`), ugyanaz, amit a kolofón mutat. */
  author: { nev: string; url: string };
};

/** The Article node. Headline, date and author are exactly what the masthead and the colophon byline show. */
export function articleJsonLdNode(a: ArticleSchemaInput & { lang: string }, publisher: Record<string, unknown>): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title,
    description: a.description,
    datePublished: a.date,
    inLanguage: a.lang,
    mainEntityOfPage: a.url,
    ...(a.image ? { image: new URL(a.image, a.url).toString() } : {}),
    author: { '@type': 'Person', name: a.author.nev, url: a.author.url },
    publisher,
  };
}
