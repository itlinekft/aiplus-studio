import { defineRouting } from 'next-intl/routing';

// ⚠ Relatív, kiterjesztéses import: a routingot Node-ból futó modulok is töltik. És CSAK az
// azonosságot: a routing minden kliens-komponensbe bekerül.
import { defaultLocale, locales } from '../tenant/nyelvek.ts';

// next-intl routing — design D12, the single most important config in the
// migration. `localeDetection: false` and `localeCookie: false` are MANDATORY:
// with next-intl's defaults, `/` would 307-redirect to `/en` based on a crawler's
// Accept-Language (Googlebot sends `en` or nothing), removing the Hungarian
// homepage from the index at the URL it occupies today — while every other gate
// stays green. `localeCookie: false` also avoids Set-Cookie/Vary on `/`, which
// would degrade CDN caching.
export const routing = defineRouting({
  locales,
  defaultLocale,
  // HU (default) served at `/`, EN at `/en` — preserves the existing scheme.
  localePrefix: 'as-needed',
  localeDetection: false,
  localeCookie: false,
  // No `Link` header: the middleware knows no page, so it named an `en` alternate on Hungarian-only ones, which 404s.
  // The pages' own `hreflang` tags (`pageMetadata`) are the single source.
  alternateLinks: false,
});

export type Locale = (typeof routing.locales)[number];
