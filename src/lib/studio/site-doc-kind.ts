/**
 * The kinds of document a site snapshot covers, and the rule that tells the kind from a store key — `r2-site-snapshot`
 * D2, moved out of `site-snapshot.ts` by `studio-pane-leftovers` 3.3 so a client file can name a document by its key.
 *
 * ⚠ CLIENT-SAFE and PURE: imports none. `site-snapshot.ts` is server-only (store, authz), so it cannot be imported by a
 * `'use client'` file; this module is the part of it that can. `site-snapshot.ts` keeps `siteDocKind` (the store guards
 * first, then `classifyDocKey`) and re-exports `SiteDocKind` and `SITE_SNAPSHOT_SCOPE`.
 */

/** The kinds of document a snapshot covers (D2). */
export type SiteDocKind = 'page' | 'article' | 'menu' | 'company' | 'frame' | 'cornerCard' | 'image';

export const PREFIX_KINDS: readonly (readonly [string, SiteDocKind])[] = [
  ['pages/', 'page'],
  ['pages-draft/', 'page'],
  ['pages-archive/', 'page'],
  ['articles/', 'article'],
  ['articles-draft/', 'article'],
  ['articles-archive/', 'article'],
  ['sarokkartyak/', 'cornerCard'],
  ['media/', 'image'],
];
export const EXACT_KINDS: readonly (readonly [RegExp, SiteDocKind])[] = [
  [/^nav\.[a-z]{2}\.json$/, 'menu'],
  [/^ceg\.json$/, 'company'],
  [/^oldal-keret(?:-draft)?\.[a-z]{2}\.json$/, 'frame'],
  [/^sarokkartya\.json$/, 'cornerCard'],
];

/** The kind a key's shape says, or `null` when no table matches. The store guards are `siteDocKind`'s, not this one's. */
export function classifyDocKey(key: string): SiteDocKind | null {
  for (const [prefix, kind] of PREFIX_KINDS) {
    // One level only for the media records and the cards; pages and articles are flat too (`pages/a__b.hu.json`).
    if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) return kind;
  }
  for (const [re, kind] of EXACT_KINDS) if (re.test(key)) return kind;
  return null;
}
