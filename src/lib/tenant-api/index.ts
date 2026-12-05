/**
 * THE TENANT API — the core's STABLE surface for tenant code (`tenant-extension-points`, D3).
 *
 * Tenant code (`src/tenant/**`, `src/app/[locale]/(tenant)/**`, `src/app/(tenant)/**`, `src/app/api/tenant/**`,
 * `scripts/tenant-gates/**`) imports the core ONLY from here — `check:mag` M15 reports every other core import
 * (with the file and the import). What is listed here is a promise: a breaking change (a name disappears, a
 * signature narrows) ships as a studio-core MAJOR version, or with a migration note in the release notes;
 * `TENANT_API_VERSION` and `surface.json` (the list of names) move together, and `check:extensions` BV8 checks them.
 *
 * This API is a renaming facade (english-public-names, D3): it re-exports the core's internal modules under English
 * names, and the internal modules keep their own names.
 *
 * Four entry points, because Next's four worlds do not mix:
 *   - `@/lib/tenant-api`                (this one) — SERVER: store reads, SEO metadata, JSON-LD, the form and consent
 *                                       contracts. ⚠ FORBIDDEN in a `'use client'` file (BV7): the store readers would
 *                                       pull server modules into the client bundle.
 *   - `@/lib/tenant-api/shared`         — client-safe pure helpers and types (navigation, `cn`, YouTube).
 *   - `@/lib/tenant-api/components/X`   — one core React component per file (measured 2026-10-04: a shared barrel
 *                                       tied every client reference to every segment, +12 kB client JS).
 *   - `src/lib/tenant-api/gate.ts`      — the part loadable from Node, for tenant gates (`--experimental-strip-types`).
 *
 * The tenant entry points (`tenantEntryPoints`) may import the contract types (`tenant-szerzodes.ts` and the other
 * modules in `ownership.json` `tenantApi.contract`) directly: they load from Node, by relative path with extension.
 */

/** The surface's version (semver). MAJOR: a breaking change; MINOR: a new name; PATCH: a behaviour fix. */
export const TENANT_API_VERSION = '2.2.0';

// ── the tenant contract (what the entry points `satisfies`) ─────────────────────────────────────────────
export type {
  Azonossag as Identity,
  BerloAdat as TenantData,
  BerloApp as TenantApp,
  BerloCikkKeret as TenantArticleFrame,
  BerloLlms as TenantLlms,
  BerloSitemap as TenantSitemap,
  GeoAdat as GeoData,
  Integraciok as Integrations,
  KatalogusAdat as CatalogueData,
  LlmsLap as LlmsPage,
  MeresKore as MeasurementScope,
  OrgAdat as OrgData,
  TemaAdat as ThemeData,
  TenantBlockType,
  TenantEndpoint,
  TenantExtensions,
  TenantGate,
  TenantHelper,
  TenantPage,
  TenantRedirect,
  TenantRewrite,
  TenantSkill,
  TenantTemplate,
} from '../tenant-szerzodes.ts';

// ── the block contract: the page document and the text types ───────────────────────────────────
export type { FaqEntry, Localized, MagSzoveg as CoreText } from '../blocks/types.ts';
export { szukit as toLocalized } from '../blocks/types.ts';
export type { BlockInstance, PageDocument, PageSeo } from '../blocks/block-model.ts';
export { isPublished, seoRendereleshez as seoForRender } from '../blocks/block-model.ts';
export {
  allowForBerlo as allowForTenant,
  berloBlokkTipusok as tenantBlockTypes,
  berloSablonok as tenantTemplates,
  osszesBlokkTipus as allBlockTypes,
  osszesSablonKulcs as allTemplateKeys,
} from '../blocks/berlo-tipusok.ts';
export { readTenantExtensions } from '../tenant-extensions.ts';

// ── store reads (published content; tenant code never writes) ─────────────────────────────
export { readPublishedDocument, readPublishedDocumentSlugs, readPublishedPagePaths } from '../blocks/read.ts';
export { readPublishedArticle, readPublishedArticles } from '../cms/article-read.ts';
export { readNavDocument } from '../nav/nav-read.ts';
export { cegAdatok as companyDetails } from '../ceg-adatok.ts';
export type { CegNezet as CompanyView } from '../ceg-adatok.ts';
export { oldalKeret as siteFrame } from '../oldal-keret/server.ts';

// ── SEO: metadata, canonical URL, JSON-LD, the site map, lastmod ──────────────────────────────
export { SITE_URL, localePath, pageMetadata, verificationMetadata } from '../seo.ts';
export type { PageMetaInput } from '../seo.ts';
export { articleJsonLd, faqJsonLd, jsonLdScript, organizationJsonLd, serviceJsonLd } from '../jsonLd.ts';
export { nodeFor, siteMap, urlFor } from '../site-map.ts';
export type { NodeRole, SiteNode } from '../site-map.ts';
export { lastModifiedFor, lastModifiedForFile } from '../lastModified.ts';

// ── the form contract (the core form: `POST /api/urlap/`) ──────────────────────────────────
export {
  ALAP_MEZOK as DEFAULT_FORM_FIELDS,
  MEZO_FAJTAK as FIELD_KINDS,
  urlapHibak as formErrors,
  urlapMezoi as formFields,
} from '../urlap/mezok.ts';
export type { MezoFajta as FieldKind, Urlap as Form, UrlapMezo as FormField } from '../urlap/mezok.ts';
export { URLAP_KODOK as FORM_CODES } from '../urlap/fogad.ts';
export type { UrlapKod as FormCode, UrlapValasz as FormResponse } from '../urlap/fogad.ts';

// ── consent and measurement (`consent-analytics`) ─────────────────────────────────────────────
export {
  HOZZAJARULAS_SUTI as CONSENT_COOKIE,
  meresBetoltheto as measurementMayLoad,
  meresKore as measurementScope,
  olvasValasz as readConsentChoice,
  sutiSavKell as consentBarNeeded,
} from '../suti-hozzajarulas.ts';

// ── locales ─────────────────────────────────────────────────────────────────────────────────
export { routing } from '../../i18n/routing.ts';
export type { Locale } from '../../i18n/routing.ts';
