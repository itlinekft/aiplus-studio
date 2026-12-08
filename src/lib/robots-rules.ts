/**
 * THE CRAWL RULES of `src/app/robots.ts`, as a pure function so a test can judge them.
 *
 * A training crawler and a retrieval crawler are different bots with independent rules; the retrieval ones are listed
 * so that a later tightening of `*` cannot silently take visibility with it.
 */

/** Retrieval / live-search crawlers — the ones that can send a human back. */
const RETRIEVAL_BOTS = ['Googlebot', 'OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot'];

/** Never useful to any crawler: the demo surface (noindex) and the API routes. */
const NEVER_CRAWL = ['/demo/', '/api/'];

/**
 * The one exception under `/api/`: the site's stored pictures are served there (`GET /api/assets/<name>`, public). The
 * longer `Allow` wins over the shorter `Disallow` (RFC 9309 §2.2.2), so nothing else under `/api/` opens.
 */
const STORED_PICTURES = '/api/assets/';

export function crawlRules(): { userAgent: string; allow: string[]; disallow: string[] }[] {
  return ['*', ...RETRIEVAL_BOTS].map((userAgent) => ({ userAgent, allow: ['/', STORED_PICTURES], disallow: [...NEVER_CRAWL] }));
}
