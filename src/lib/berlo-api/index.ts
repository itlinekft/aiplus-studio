/**
 * THE TENANT API — the core's STABLE surface for tenant code (`tenant-extension-points`, task 3.4, D3).
 *
 * Tenant code (`src/tenant/**`, `src/app/[locale]/(berlo)/**`, `src/app/(berlo)/**`, `src/app/api/berlo/**`,
 * `scripts/berlo/kapuk/**`) imports the core ONLY from here — `check:mag` M15 reports every other core import
 * (with the file and the import). What is listed here is a promise: a breaking change (a name disappears, a
 * signature narrows) ships as a studio-core MAJOR version, or with a migration note in the release notes;
 * `BERLO_API_VERZIO` and `felulet.json` (the list of names) move together, and `check:bovitmenyek` BV8 checks them.
 *
 * Four entry points, because Next's four worlds do not mix:
 *   - `@/lib/berlo-api`              (this one) — SERVER: store reads, SEO metadata, JSON-LD, the form and consent
 *                                     contracts. ⚠ FORBIDDEN in a `'use client'` file (BV7): the store readers would
 *                                     pull server modules into the client bundle.
 *   - `@/lib/berlo-api/kozos`        — client-safe pure helpers and types (navigation, `cn`, YouTube).
 *   - `@/lib/berlo-api/komponens/X`  — one core React component per file (measured 2026-10-04: a shared barrel
 *                                     tied every client reference to every segment, +12 kB client JS).
 *   - `src/lib/berlo-api/kapu.ts`    — the part loadable from Node, for tenant gates (`--experimental-strip-types`).
 *
 * The tenant entry points (`berloBelepok`) may import the contract types (`tenant-szerzodes.ts` and the other
 * modules in `tulajdon.json` `berloApi.szerzodes`) directly: they load from Node, by relative path with extension.
 */

/** The surface's version (semver). MAJOR: a breaking change; MINOR: a new name; PATCH: a behaviour fix. */
export const BERLO_API_VERZIO = '1.0.0';

// ── the tenant contract (what the entry points `satisfies`) ─────────────────────────────────────────────
export type {
  Azonossag,
  BerloAdat,
  BerloApp,
  BerloBlokkTipus,
  BerloBovitmenyek,
  BerloCikkKeret,
  BerloKapu,
  BerloLap,
  BerloLlms,
  BerloSablon,
  BerloSeged,
  BerloSitemap,
  BerloSkill,
  BerloVegpont,
  GeoAdat,
  Integraciok,
  KatalogusAdat,
  LlmsLap,
  MeresKore,
  OrgAdat,
  TemaAdat,
} from '../tenant-szerzodes.ts';

// ── the block contract: the page document and the text types ───────────────────────────────────
export type { FaqEntry, Localized, MagSzoveg } from '../blocks/types.ts';
export { szukit } from '../blocks/types.ts';
export type { BlockInstance, PageDocument, PageSeo } from '../blocks/block-model.ts';
export { isPublished, seoRendereleshez } from '../blocks/block-model.ts';
export { allowForBerlo, berloBlokkTipusok, berloSablonok, osszesBlokkTipus, osszesSablonKulcs } from '../blocks/berlo-tipusok.ts';
export { bovitmenyekOlvas } from '../bovitmenyek.ts';

// ── store reads (published content; tenant code never writes) ─────────────────────────────
export { readPublishedDocument, readPublishedDocumentSlugs, readPublishedPagePaths } from '../blocks/read.ts';
export { readPublishedArticle, readPublishedArticles } from '../cms/article-read.ts';
export { readNavDocument } from '../nav/nav-read.ts';
export { cegAdatok } from '../ceg-adatok.ts';
export type { CegNezet } from '../ceg-adatok.ts';
export { oldalKeret } from '../oldal-keret/server.ts';

// ── SEO: metadata, canonical URL, JSON-LD, the site map, lastmod ──────────────────────────────
export { SITE_URL, localePath, pageMetadata, verificationMetadata } from '../seo.ts';
export type { PageMetaInput } from '../seo.ts';
export { articleJsonLd, faqJsonLd, jsonLdScript, organizationJsonLd, serviceJsonLd } from '../jsonLd.ts';
export { nodeFor, siteMap, urlFor } from '../site-map.ts';
export type { NodeRole, SiteNode } from '../site-map.ts';
export { lastModifiedFor, lastModifiedForFile } from '../lastModified.ts';

// ── the form contract (the core form: `POST /api/urlap/`) ──────────────────────────────────
export { ALAP_MEZOK, MEZO_FAJTAK, urlapHibak, urlapMezoi } from '../urlap/mezok.ts';
export type { MezoFajta, Urlap, UrlapMezo } from '../urlap/mezok.ts';
export { URLAP_KODOK } from '../urlap/fogad.ts';
export type { UrlapKod, UrlapValasz } from '../urlap/fogad.ts';

// ── consent and measurement (`consent-analytics`) ─────────────────────────────────────────────
export { HOZZAJARULAS_SUTI, meresBetoltheto, meresKore, olvasValasz, sutiSavKell } from '../suti-hozzajarulas.ts';

// ── locales ─────────────────────────────────────────────────────────────────────────────────
export { routing } from '../../i18n/routing.ts';
export type { Locale } from '../../i18n/routing.ts';
