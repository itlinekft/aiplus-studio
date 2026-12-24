import type { MetadataRoute } from 'next';
// Next's own serialiser for `MetadataRoute.Sitemap`: the bytes stay what `sitemap.ts` produced.
import { resolveSitemap } from 'next/dist/build/webpack/loaders/metadata/resolve-route-data';
import { readPublishedArticles } from '@/lib/cms/article-read';
import { articleLastModified } from '@/lib/cms/article-document';
import { urlFor } from '@/lib/site-map';
import { nyilvanosLapok } from '@/lib/page-membership';
import { readPublishedDocument } from '@/lib/blocks/read';
import { dokumentumUt } from '@/lib/urlap/mezok';
import { lastModifiedFor } from '@/lib/lastModified';
import { SITE_URL } from '@/lib/seo';
import { sitemap as berloSitemap } from '@/tenant/sitemap';
import { oldalKapu } from '@/lib/oldal/server';

// The sitemap. Every indexable URL, both locales, with an honest `lastmod`.
//
// This file used to BE the route list — a literal array, maintained by hand next
// to the equally hand-maintained nav. That is exactly how three of the five menu
// destinations came to appear in no sitemap for four months: the header grew,
// this array did not, and nothing connected the two. The routes now come from
// `src/tenant/site-map.ts`; what stays here is what genuinely belongs to a sitemap —
// the dynamic collections (articles, newsletters, decks, campaign landings) that
// have no `page.tsx` of their own to enumerate.
//
// Base host comes from `lib/seo` — the same constant the canonical tags and
// robots.txt use, so the three cannot disagree about which host is real. See
// openspec/changes/site-rebuild/specs/site-architecture/spec.md (D1).
const BASE = SITE_URL;

// ⚠ WHY A ROUTE HANDLER, not the `sitemap.ts` metadata route (measured 2026-10-28 on a test tenant):
// as `sitemap.ts`, Vercel served the build's sitemap from the edge as a static file (`etag`,
// `last-modified`, no function region in `x-vercel-id`) — 8.5 hours after a publish, with every webhook
// answering 200 and `revalidate = 600` set. Neither the webhook nor the interval regenerated it (first
// seen 2026-09-28 on dev). `llms.txt`, a route handler built the same way, went STALE → function → fresh
// on the same deployment. Locally (`next start`) both regenerate, so only Vercel shows the difference.
// Public reports of the same symptom, no fix from Vercel: vercel/next.js discussion #50419, Vercel
// community thread 48397.
// ⚠ NOT ISR, measured 2026-11-19: as a `force-static` route handler with `revalidate` (600, then 10) the
// Vercel edge kept answering `x-vercel-cache: HIT` with an age of over an hour — on the own-line demo and on two hosted
// tenants alike — while `/llms.txt`, built the same way, went STALE and refreshed. A publish's webhook
// (`revalidatePath('/sitemap.xml', 'layout')`) did not purge it either. So the sitemap is rendered per request and the
// CDN caches it for 10 s, the store head's TTL (`l2-cache.ts`): measured on the demo, age 0 → 10 STALE → 9 HIT, the
// article published a minute before listed. The store reads stay cheap through the L2 cache.
export const dynamic = 'force-dynamic';
/** The CDN cache: at most 10 s old, then served stale for up to a minute while one request regenerates it. */
export const SITEMAP_CACHE_CONTROL = 'public, s-maxage=10, stale-while-revalidate=60';

// ⚠ `tenant-seams` 6.3: a lapokat és a cikkeket a MAG számolja; a sorrendet és a lap-táblán
// kívüli gyűjteményeket (pl. kampány-lapok, hírlevelek, prezentációk) a bérlő állítja össze
// (`src/tenant/sitemap.ts`).
async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // first-run-in-desktop D2: nothing is advertised before the person's go-live
  if (await oldalKapu()) {
    console.info('[sitemap] újragenerálva: az oldal épül — üres sitemap');
    return [];
  }
  // a page whose own document says noindex is not advertised (a campaign preview), whatever the site map says
  const tagok = [];
  for (const lap of await nyilvanosLapok('hu')) {
    if (lap.tarbeli && (await readPublishedDocument(dokumentumUt(lap.path), lap.locales[0]!))?.seo?.noindex === true) continue;
    tagok.push(lap);
  }
  const lapok: MetadataRoute.Sitemap = tagok.flatMap((lap) => {
    const lastModified = lastModifiedFor(lap.path);
    return lap.locales.map((locale) => ({
      url: `${BASE}${urlFor(lap.path, locale)}`,
      ...(lap.node?.priority !== undefined ? { priority: lap.node.priority } : {}),
      ...(lastModified ? { lastModified } : {}),
    }));
  });

  const cikkek: MetadataRoute.Sitemap = (await readPublishedArticles()).map((a) => {
    const lastModified = articleLastModified(a);
    return {
      url: `${BASE}/articles/${a.slug}.html`,
      ...(lastModified ? { lastModified } : {}),
    };
  });

  // A napló-vadászat horgonya: melyik újragenerálás mit olvasott a tárból. Egy újragenerálás,
  // ami a friss lapot nem látja, itt kevesebb tárbeli lapot mond, mint a tár valóban tart.
  const tarbeli = tagok.filter((l) => l.tarbeli).length;
  console.info(`[sitemap] újragenerálva: ${tagok.length} lap (${tarbeli} tárbeli), ${lapok.length} lap-URL, ${cikkek.length} cikk`);

  return berloSitemap.osszeallit({ lapok, cikkek });
}

export async function GET() {
  return new Response(resolveSitemap(await sitemap()), {
    headers: { 'Content-Type': 'application/xml', 'Cache-Control': SITEMAP_CACHE_CONTROL },
  });
}
