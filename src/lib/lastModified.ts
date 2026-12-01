import manifest from '@/data/lastmod.generated.json';

// `lastmod` for the sitemap — read from a committed, git-derived manifest.
//
// THE ORIGINAL RULE STILL STANDS, and it is the whole point of this module:
// a build-time `lastmod` says every page changed today, on every deploy. That is
// not a small inaccuracy — it is the one field in the sitemap whose entire job is
// to say what is NEW, and filling it with `Date.now()` makes the whole file
// uninformative. Better to omit it than to fake it.
//
// WHAT CHANGED ON 2026-09-23, and why the shape had to change with it. The dates
// used to be read from git AT BUILD TIME. On a developer machine that works; on
// Vercel it does not, because Vercel builds from a SHALLOW clone (`--depth=1`),
// where `git log -1 -- <file>` returns the clone date for every path. The module
// detected that and correctly emitted nothing — so production shipped a sitemap
// with `lastmod` on 6 of 100 URLs, measured on the live site, while the same
// build locally emitted them all. A correct principle, silently defeated by the
// build environment.
//
// The dates are therefore computed where git IS complete (a developer machine,
// `npm run lastmod`) and committed as `src/data/lastmod.generated.json`. The
// build only reads that file. Local and production sitemaps are now identical by
// construction: there is ONE source, not two that can drift.
//
// ⚠ THE COST, stated rather than hidden: a committed manifest can go stale.
// `npm run check:lastmod` (part of `npm run check`) fails on a clean working tree
// when it does. Without that gate this file would quietly start lying, which is
// worse than the gap it replaces.
//
// See scripts/lastmod-manifest.mjs for how a route's files are chosen, and in
// particular for what the "site shell" exclusion deliberately gives up.

interface LastmodManifest {
  head: string;
  generated: string;
  shellExcluded: string[];
  routesWithoutOwnFiles: string[];
  routes: Record<string, string>;
  files: Record<string, string>;
  kamara?: string;
}

const data = manifest as LastmodManifest;

/**
 * The newest commit date across the files that make up a route, or `undefined`
 * when the manifest has no honest answer for it (a route whose only files are
 * the shared site shell). `undefined` means "emit no `lastmod`" — never a
 * substitute date.
 *
 * @param nodePath the locale-agnostic registry path, e.g. '/' or '/megoldasok'
 */
export function lastModifiedFor(nodePath: string): Date | undefined {
  const iso = data.routes[nodePath];
  return iso ? new Date(iso) : undefined;
}

/**
 * The date of a static file that is its own sitemap entry — a newsletter HTML,
 * a presentation deck. Keyed by the repo-relative path, e.g.
 * 'public/newsletter/2026-05.html'.
 *
 * Until 2026-09-23 these 48 URLs carried no `lastmod` at all, although each one
 * is a real file with a real commit behind it.
 */
export function lastModifiedForFile(repoPath: string): Date | undefined {
  const iso = data.files[repoPath];
  return iso ? new Date(iso) : undefined;
}

/**
 * The kamara campaign pages' shared date. They are generated from one data
 * module and one `[slug]` route, so they have no per-slug file of their own —
 * one date for all of them is the structure, not a rounding.
 */
export function kamaraLastModified(): Date | undefined {
  return data.kamara ? new Date(data.kamara) : undefined;
}

/** The commit the manifest was generated from — used by the freshness gate. */
export const LASTMOD_MANIFEST_HEAD = data.head;
