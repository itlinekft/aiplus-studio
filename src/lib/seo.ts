import type { Metadata } from 'next';
import { routing, type Locale } from '@/i18n/routing';
import type { MagNyelv } from '@/lib/blocks/types';
import { berlo } from '@/tenant';
import { siteUrlFeloldas } from './site-url.ts';
import { pathLocales } from './site-map.ts';
import { demoNoindex } from './demo-ceg.ts';
import { googleTokenek } from './kereso-konzol/tokenek.ts';

// Shared page metadata (Phase 9, tasks 9.2/9.3).
//
// The Astro site emits canonical + six og:* + four twitter:* + two hreflang on
// every rendered page. The Next tree emitted only <title> and <meta
// description>, so cutting over as-is would have dropped every social card and
// every canonical/hreflang signal the site currently has. The Phase 9 metadata
// diff is what surfaced it; this module is the fix, in one place so the next
// page cannot forget it.
//
// Next does NOT deep-merge `openGraph` between layout and page: a page that
// declares its own replaces the layout's wholesale. Every route that sets
// metadata therefore builds a complete object through this helper.

/**
 * Canonical host — the Phase 1 apex→www fix (design defect 1). A verified own domain overrides it
 * through `STUDIO_SITE_URL` (hosted-tenants D29, `site-url.ts`).
 */
export const SITE_URL = siteUrlFeloldas(process.env, berlo.azonossag.siteUrl);

// Built by scripts/og-image.mjs (1200×630). Until 2026-09-21 this path held an
// 11-byte text file, so shared links previewed without an image.
// A mag által támogatott MINDEN nyelvre (`MagNyelv`, hosted-tenants 1.6): a cikk-lap angol akkor is,
// ha a bérlő csak magyar.
const OG_IMAGE: Record<MagNyelv, string> = { hu: '/og-image.png', en: '/og-image-en.png' };
const OG_SIZE = { width: 1200, height: 630 } as const;

/** Egy nyelv megosztási képe és `og:locale`-je — a cikk-lap is ezt kéri (hosted-tenants 1.7). */
export const ogKep = (nyelv: MagNyelv): string => OG_IMAGE[nyelv];
export const ogLocale = (nyelv: MagNyelv): string => OG_LOCALE[nyelv];

/** Matches the Astro output exactly: hu_HU / en_US. */
const OG_LOCALE: Record<MagNyelv, string> = { hu: 'hu_HU', en: 'en_US' };

/**
 * Locale-prefixed, trailing-slash path. `trailingSlash: true` makes the slashed
 * form canonical (design D10), and the sitemap advertises it, so canonical and
 * hreflang must use it too.
 */
export function localePath(locale: MagNyelv, path: string): string {
  const clean = `/${path.replace(/^\/|\/$/g, '')}`;
  const withSlash = clean === '/' ? '/' : `${clean}/`;
  return locale === routing.defaultLocale ? withSlash : `/${locale}${withSlash}`;
}

export interface PageMetaInput {
  /** A lap nyelve — a bérlő nyelve, vagy (a cikkeknél) egy a mag által támogatott nyelv. */
  locale: MagNyelv;
  /** Locale-agnostic path, e.g. '/' or '/materials'. */
  path: string;
  title: string;
  description: string;
  type?: 'website' | 'article';
  /** Absolute or root-relative image; defaults to the locale's site OG image. */
  image?: string;
  /**
   * Locales this page actually exists in. Defaults to every configured locale, or Hungarian only for a `huOnly` node
   * (a `dynamic` one covers its concrete pages).
   * The kamara pages pass ['hu'] — production advertises an `en` alternate for
   * them that 404s, and repeating a broken hreflang is worse than omitting it.
   */
  availableIn?: MagNyelv[];
  /** Unlisted pages: no index, no follow. */
  noindex?: boolean;
  publishedTime?: string;
}

export function pageMetadata({
  locale,
  path,
  title,
  description,
  type = 'website',
  image,
  availableIn = pathLocales<MagNyelv>(path, routing.locales),
  noindex = false,
  publishedTime,
}: PageMetaInput): Metadata {
  const canonical = localePath(locale, path);
  const ogImage = image ?? OG_IMAGE[locale];

  const languages: Record<string, string> = {};
  for (const l of availableIn) languages[l] = localePath(l, path);
  // x-default = the Hungarian page: HU is the canonical, unprefixed locale.
  // Only for multi-locale pages — a single-locale page declares no alternates.
  if (availableIn.length > 1) languages['x-default'] = localePath(routing.defaultLocale, path);

  return {
    title,
    description,
    // Demó-cég mód (`demo-tenant-mode`): a kitalált cég egyetlen lapja sem kerül a keresőbe.
    ...(noindex || demoNoindex() ? { robots: { index: false, follow: false } } : {}),
    alternates: {
      canonical,
      // Emitted only when the page genuinely exists in more than one locale.
      ...(availableIn.length > 1 ? { languages } : {}),
    },
    openGraph: {
      type,
      title,
      description,
      url: canonical,
      locale: OG_LOCALE[locale],
      images: [image ? { url: ogImage } : { url: ogImage, ...OG_SIZE }],
      ...(publishedTime ? { publishedTime } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}

/**
 * Committed Google tokens — public by nature (they sit in every page's HTML). A bérlő
 * integrációi között állnak (`src/tenant/integraciok.ts`), a tulajdonos-fiókok indoklásával.
 */
const GOOGLE_TOKENS: readonly string[] = berlo.integraciok.siteVerification.google;

/**
 * Search-engine ownership verification (Google Search Console, Bing Webmaster
 * Tools). The committed tokens above plus any from the deployment environment,
 * so adding or rotating one can be a Vercel env change. An unset token emits
 * nothing — an empty verification tag is noise at best.
 *
 * `futasidejuGoogle` (`kereso-konzol` D6): the token in the content repo's `kereso.json`, read at request time by the
 * caller, so the person's Studio sets it without a redeploy. Deduplicated with the others.
 */

export function verificationMetadata(futasidejuGoogle?: string | null): Pick<Metadata, 'verification'> {
  const envGoogle = process.env.GOOGLE_SITE_VERIFICATION;
  const google = googleTokenek(GOOGLE_TOKENS, envGoogle, futasidejuGoogle);
  const bing = process.env.BING_SITE_VERIFICATION;
  if (!google.length && !bing) return {};
  return {
    verification: {
      ...(google.length ? { google } : {}),
      ...(bing ? { other: { 'msvalidate.01': bing } } : {}),
    },
  };
}
