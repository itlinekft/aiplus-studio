import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { SITE_URL } from '@/lib/seo';
import { demoNoindex } from '@/lib/demo-ceg';
import { hosztNev } from '@/lib/hoszt-csatolas';
import { noindexHoszt, noindexHosztok } from '@/lib/noindex-hosztok';
import { oldalKapu } from '@/lib/oldal/server';

// robots.txt.
//
// ⚠ MEASURED 2026-08-25: `a nyilvános hoszton/robots.txt` returns **404** in
// production. Not because this file is missing — because the live site is still
// the Astro build; the Next tree has not been cut over. Nothing here fixes the
// 404. The cutover does.
//
// THE ONE THING WORTH KNOWING HERE: a training crawler and a retrieval crawler
// are different bots with different user-agents and completely independent
// rules.
//
//   vendor     | training         | retrieval / live search
//   -----------|------------------|-------------------------------------
//   OpenAI     | GPTBot           | OAI-SearchBot, ChatGPT-User
//   Anthropic  | ClaudeBot        | Claude-SearchBot, Claude-User
//   Google     | Google-Extended  | Googlebot
//
// The widespread mistake is to block `Google-Extended` believing it removes the
// site from AI Overviews. Google's own wording: "Google-Extended does not impact
// a site's inclusion in Google Search nor is it used as a ranking signal."
// AI Overviews works from Googlebot's data. Blocking Google-Extended costs the
// training corpus and buys nothing back in visibility.
//
// ⛔ WHAT IS DELIBERATELY NOT DECIDED HERE: whether to block the TRAINING
// crawlers. Today they are allowed — that is the current state, not an
// endorsement — and turning it off would be a real decision with a real cost:
// the company's name would not enter the next model generation's parametric
// knowledge, which runs directly against the open-tool channel strategy. Nobody
// has measured what that is worth. See site-rebuild task 0.14; until it is
// answered, this file states the retrieval rules explicitly and leaves the
// training bots on the general `*` rule rather than deciding by omission.
//
// See docs/knowledge/lathatosag-strategia.md §5.

/**
 * Retrieval / live-search crawlers — the ones that can send a human back.
 * Listed explicitly rather than left to the `*` rule so that a future tightening
 * of `*` cannot silently take visibility with it.
 */
const RETRIEVAL_BOTS = [
  'Googlebot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
];

/** Never useful to any crawler: the demo surface (noindex) and the API routes. */
const NEVER_CRAWL = ['/demo/', '/api/'];

/** internal-tenant 1.5 (D9): the hosts that serve the site but are not its canonical host (`STUDIO_NOINDEX_HOSTS`). */
const NEM_KANONIKUS = noindexHosztok(process.env, SITE_URL);

/**
 * Is this request on a listed non-canonical host? Only with a non-empty list does robots.txt read the request host —
 * and so render per request; with no list (every tenant but one in transition) it stays static, exactly as before.
 * The host is read like the proxy reads it (`hosztNev`: the `Host` header, lower case, no port).
 */
async function nemKanonikusHoszt(): Promise<boolean> {
  if (!NEM_KANONIKUS.length) return false;
  return noindexHoszt(hosztNev((await headers()).get('host'), new URL(SITE_URL)), NEM_KANONIKUS);
}

export default async function robots(): Promise<MetadataRoute.Robots> {
  // first-run-in-desktop D2: while the site is being built, the same rule as the demo company: crawling stays open so
  // every page's `noindex` is seen (a Disallow would let a linked URL in without it), and no sitemap is advertised.
  // internal-tenant 1.5: a non-canonical host gets the same rule — its pages carry `X-Robots-Tag: noindex`
  // (`next.config.ts`), so crawling stays open for that header to be seen, and no sitemap is advertised there.
  const nemKanonikus = await nemKanonikusHoszt();
  const sitemapNelkul = nemKanonikus || (await oldalKapu());
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: NEVER_CRAWL },
      ...RETRIEVAL_BOTS.map((userAgent) => ({
        userAgent,
        allow: '/',
        disallow: NEVER_CRAWL,
      })),
    ],
    // Demó-cég mód: a bejárás nyitva marad, mert a kereső csak így látja a lapok `noindex`-ét
    // (egy `Disallow` mellett az URL linkekből még bekerülhetne). Sitemapot viszont nem hirdetünk.
    ...(demoNoindex() || sitemapNelkul ? {} : { sitemap: `${SITE_URL}/sitemap.xml` }),
    host: SITE_URL,
  };
}
