import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { hosztFejlecSzabalyok, hosztMinta } from './src/lib/hoszt-csatolas';
import { noindexFejlecSzabalyok, noindexHosztok } from './src/lib/noindex-hosztok';
import { siteUrlFeloldas } from './src/lib/site-url';
import { siteMap } from './src/lib/site-map';
import { assertTenantRouting, coreRedirectSources, livePageSources, movedRouteRows, tenantRedirectRows, tenantRewriteRows } from './src/lib/tenant-routing';
import { extensions } from './src/tenant/extensions';
import { locales } from './src/tenant/nyelvek';
import { composeCsp } from './src/lib/integrations/registry';
import { MAP_EMBED_ORIGINS } from './src/lib/embed/map-embed';
import { foHosztNyersElotagok, hosztok } from './src/tenant/hosztok';
import { berlo } from './src/tenant/index';
import type { BerloAdat } from './src/lib/tenant-szerzodes';

const { csp: tenantCsp } = berlo.integraciok;
// `port-integrations` D5: the CSP is one static header, so the integration registry's origins (GA4) are allowed for
// every tenant; a GA id set in content then works without a deploy. Trade-off: a tenant without GA also allows
// Google's GA hosts. Deduplicated against the tenant's own list.
const csp = composeCsp(tenantCsp);
/** Egy direktíva: a mag alapjai, UTÁNA a bérlő külső szolgáltatói (`src/tenant/integraciok.ts`). */
const direktiva = (nev: string, alap: string[], tobblet: readonly string[]) =>
  `${[nev, ...alap, ...tobblet].join(' ')}; `;

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Security headers ported verbatim from vercel.json (2.14 / design D11). The
// vercel.json `headers` block is DELETED in the same change: two sources emit
// two CSP headers and browsers apply their intersection — a silent break.
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // ⚠ SAMEORIGIN, nem DENY (2026-09-25, tulajdonosi döntés): a DENY a SAJÁT hosztról való
  // keretezést is tiltotta, és a Studio előnézete — ami a nyilvános lapot keretezi — így
  // SOHA nem jelent meg (mérve élőn). Más oldal továbbra sem keretezhet.
  // ⚠ MÉRVE (Chrome, REQ-STUDIO-010): ha a CSP-ben `frame-ancestors` áll, az FELÜLÍRJA ezt a
  // fejlécet — egy visszaírt DENY mellett is zöld maradt a keret. A mai böngészőknek tehát a
  // `frame-ancestors 'self'` a döntő; ez a sor a régebbieknek szól, és a kettő egyezzen.
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Content-Security-Policy',
    value:
      "default-src 'self'; " +
      direktiva('script-src', ["'self'", "'unsafe-inline'"], csp.script) +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src 'self' https://fonts.gstatic.com; " +
      "img-src 'self' data: https:; " +
      // A bérlő connect-hosztjai (GA4 regionális gyűjtői, űrlap-szolgáltató) az identity-ben.
      direktiva('connect-src', ["'self'"], csp.connect) +
      // ⚠ `'self'` (2026-09-25): a Studio előnézete a SAJÁT lapot keretezi. A `frame-src` a
      // keretező oldal oldaláról enged — enélkül a SAMEORIGIN hiába engedte volna a keretezést.
      // `map-embed` D4: the allow-listed map providers' frames, for every tenant (the loader requests nothing before the
      // visitor's click). Deduplicated against the tenant's own list.
      direktiva('frame-src', ["'self'", ...MAP_EMBED_ORIGINS.filter((o) => !csp.frame.includes(o))], csp.frame) +
      "object-src 'none'; base-uri 'self'; " +
      direktiva('form-action', ["'self'"], csp.formAction) +
      "frame-ancestors 'self'",
  },
];

// A 2026-08-27-i menü-átterv route-mozgásai, 308 permanent (00-dontesek.md §1,
// §3, §4). A LISTA NEM ITT ÁLL: a `siteMap.ts` node-ja mondja meg, hogy egy régi
// útvonal hova megy és MIÉRT, ez a blokk csak legenerálja belőle a redirectet.
// Két külön helyen tartva pontosan az a hiba ismétlődne, amiért a siteMap
// egyáltalán létezik — a nyilvántartás és a valóság némán szétcsúszik.
//
// Amit a lista kezel, és a naiv változat nem:
//   · `trailingSlash: true` mellett a `/set` kérésből előbb `/set/` lesz, tehát
//     a slash NÉLKÜLI source önmagában nem elég. Mindkét alak szerepel.
//   · a locale prefix. Az `/en/set/` ugyanúgy élő URL, mint a `/set/`, és a
//     next-intl middleware nem redirectel helyette — az EN alak kimaradása az a
//     fajta hiány, amit senki nem vesz észre, mert magyarul mindenki a magyar
//     URL-t próbálja.
// A destination mindig slashes alak, különben a `trailingSlash` normalizálás egy
// második redirectet fűzne a lánc végére.
//
// ⚠ licensing-portal 1.3: since `skipTrailingSlashRedirect`, the slash is added by the proxy,
// which runs AFTER these redirects. A bare `/set` source would now fire first and skip the
// `/set` → `/set/` hop the live site has always answered with — so only the slashed source
// stays, and the chain is exactly the old one (measured with scripts/licensing-host-probe.mjs).
// The extra hosts (`src/tenant/hosztok.ts`) get none of the marketing redirects.
const csakFoHoszt = hosztok
  .flatMap((c) => c.hosztok)
  .map((h) => ({ type: 'host' as const, value: hosztMinta(h) }));
// The site-map rows (`redirectHuOnly` sends the `/en` form to the Hungarian target) — built in `src/lib/tenant-routing.ts`.
const movedRoutes = movedRouteRows(siteMap);

// `tenant-extension-gaps` D1–D2: the tenant's own redirects and rewrites from its manifest, AFTER the
// core's rows (Next takes the first match, so a tenant row never takes over a core one), main host only. An invalid list
// stops the build here with the reason; `check:extensions` BV10 names every problem before that.
assertTenantRouting(extensions, locales, coreRedirectSources(siteMap), livePageSources(siteMap, extensions.pages ?? []), foHosztNyersElotagok);
const tenantRedirects = tenantRedirectRows(extensions);
const tenantRewrites = tenantRewriteRows(extensions);
const foHosztra = <R extends object>(r: R) => (csakFoHoszt.length ? { ...r, missing: csakFoHoszt } : r);

// An article lives outside the page tree and kept its own dark look under an installed design. The
// design install writes `tema.css`; where it is there, the article route is built with the site's frame and tokens.
const articleFrame = existsSync(join(process.cwd(), 'src/tenant/layout/styles/tema.css')) ? 'designed' : 'plain';

const nextConfig: NextConfig = {
  turbopack: { resolveAlias: { 'studio-article-frame': `./src/components/oldal-keret/article-frame/${articleFrame}.tsx` } },
  // Astro served directory-format URLs and the sitemap advertises only slashed
  // forms — preserve them so no indexed URL 308-redirects (design D10).
  trailingSlash: true,
  // Owner decision (2026-10-20), family C13 layer 2: the browser bundle ships no source map. Next's
  // default is already false; it is written out so that turning it on is a visible edit, and
  // `scripts/check-no-sourcemaps.mjs` (run by `npm run build`) fails the build if a map ships.
  productionBrowserSourceMaps: false,
  // licensing-portal 1.3 (design D2): Next would 308 `POST /v1/refresh` to `/v1/refresh/`, and
  // the licence client follows no redirect. The proxy re-applies Next's exact rule on the
  // marketing host only (`perjelCel` in src/lib/hoszt-csatolas.ts).
  skipTrailingSlashRedirect: true,
  // ⚠ A `voice/` szólistái ADATOK, amiket a Studio MCP route FUTÁSIDŐBEN olvas a
  // munkamappából (`lib/studio/voice-lista.ts`, studio-native-articles 4.2). A fordító
  // ezt az olvasást nem látja — dinamikus út —, tehát a könyvtár e sor nélkül nem kerülne
  // be a függvény-csomagba: a `cikk_audit` lokálisan zöld lenne, ÉLESBEN dobna. Pontosan
  // az a fajta hiba, ami a tárba írt cikkeknél már egyszer 25 percnyi 404-et okozott.
  // A sor és az olvasó összetartozását a `voice.test.ts` méri.
  outputFileTracingIncludes: {
    '/api/studio/[transport]': ['./voice/**'],
    // ⚠ `kozossegi-kep` D2: the social image renderer reads the site's token CSS (`src/tenant/**.css`) at RUNTIME, from
    // the working directory (`lib/studio/social-kep-szerver.ts`), on the MCP route and on `/api/studio/social-kep`. The
    // compiler does not see that read either: without this line the image would fall back to the core's default colours
    // in production while every local render looked right. `social-kep-tokenek.test.ts` measures the pairing.
    '/api/studio/**': ['./src/tenant/**/*.css'],
  },
  async headers() {
    // The marketing host's set is unchanged; each extra host gets its own (licensing-portal 1.4).
    // Demó-cég mód (`demo-tenant-mode`): minden válasz `noindex` — a lap, a cikk, a sitemap és az
    // `llms.txt` is. A fejléc a meta-címkét nem olvasó válaszokra (XML, szöveg) is hat.
    // Owner decision: a demó-cég `indexelheto: true`-val indexelhető marad (a sáv megmarad); alapból `noindex`.
    const demoAdat = (berlo as BerloAdat).demoCeg ?? null;
    const demo = demoAdat !== null && demoAdat.indexelheto !== true;
    const fejlecek = demo ? [...securityHeaders, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : securityHeaders;
    // internal-tenant 1.5 (D9): a `STUDIO_NOINDEX_HOSTS` hosztjain minden válasz `noindex` — a lapok statikusak,
    // ezért fejléc, nem meta-címke (`src/lib/noindex-hosztok.ts`). Hibás lista vagy a kanonikus hoszt ⇒ a build DOB.
    const nemKanonikus = noindexHosztok(process.env, siteUrlFeloldas(process.env, berlo.azonossag.siteUrl));
    if (nemKanonikus.length) console.info(`[noindex-hosztok] X-Robots-Tag: noindex, nofollow on ${nemKanonikus.join(', ')} (STUDIO_NOINDEX_HOSTS); robots.txt there advertises no sitemap`);
    return [...hosztFejlecSzabalyok(hosztok, fejlecek), ...noindexFejlecSzabalyok(nemKanonikus)];
  },
  // The old @astrojs/sitemap paths are registered in Search Console; 308 them to
  // the new Next sitemap so they don't 404 (design D4 / task 6.15).
  async redirects() {
    return [
      { source: '/sitemap-index.xml', destination: '/sitemap.xml', permanent: true },
      { source: '/sitemap-0.xml', destination: '/sitemap.xml', permanent: true },
      // The site header's language link on an article builds `/<locale>/articles/…`, and an article has one address.
      // Only with the site frame: a plain article page has no such link.
      ...(articleFrame === 'designed' ? [{ source: `/:locale(${locales.join('|')})/articles/:slug`, destination: '/articles/:slug', permanent: false }] : []),
      ...movedRoutes,
      ...tenantRedirects,
    ].map(foHosztra);
  },
  // `kereshetoseg-mag` D4: the IndexNow key file `/<32 hex>.txt` is a route (the key is derived per tenant, never a
  // file in `public/`); an App Router segment cannot be `[kulcs].txt`, so the name is rewritten. Main host only.
  async rewrites() {
    const kulcsFajl = { source: '/:kulcs([0-9a-f]{32}).txt', destination: '/api/indexnow/:kulcs' };
    // The v0.14 compatibility rewrite of the OLD tenant API home (`english-public-names` D5, task 3.3): an outside
    // caller of `/api/berlo/<path>` (a webhook) keeps working against the renamed `src/app/api/tenant/<path>`. NO
    // main-host condition (`missing`): an endpoint host is not the main host, and the proxy (`src/proxy.ts`) passes
    // `/api/*` through untouched. Removed in v0.15 together with the other compatibility paths.
    const regiTenantApi = { source: '/api/berlo/:path*', destination: '/api/tenant/:path*' };
    // The object form (`tenant-extension-gaps` D1): the core's rows stay in `afterFiles`, which is what the array form
    // meant; the tenant's rows follow them in their own phase.
    return {
      beforeFiles: tenantRewrites.beforeFiles.map(foHosztra),
      afterFiles: [regiTenantApi, csakFoHoszt.length ? { ...kulcsFajl, missing: csakFoHoszt } : kulcsFajl, ...tenantRewrites.afterFiles.map(foHosztra)],
      fallback: tenantRewrites.fallback.map(foHosztra),
    };
  },
};

export default withNextIntl(nextConfig);
