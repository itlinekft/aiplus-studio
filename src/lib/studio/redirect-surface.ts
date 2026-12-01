/**
 * WHERE A REDIRECT ROW CAN FIRE — `page-redirects` D1/D3.
 *
 * A row's `from` is served only by the catch-all `[locale]/[...rest]`, and only when no published page answers the path.
 * So a row is refused at the save when it could never fire: its `from` is a published page of the locale now, a code
 * route (`statikus-utak.generated.json`), a reserved first segment, a first segment the proxy hands to no locale route,
 * or a locale code; and a `to` must not carry a locale prefix (the page adds it). A row whose `from` became a published
 * page AFTER it was saved is "shadowed": the page wins, the row is dead, and the frame read reports it.
 *
 * PURE MODULE: the published paths, the code routes and the locale codes are parameters, so the tests measure invented
 * lists. The caller reads the store (`keret-mentes.ts`).
 *
 * ⚠ Imports are RELATIVE (Node tests load the studio modules).
 */
import { redirectPath, type Redirect } from '../oldal-keret/keret.ts';
import { FENNTARTOTT_ELSO_SZEGMENSEK } from '../pages/ut-or.ts';

/**
 * The prefixes `src/proxy.ts` keeps away from next-intl (its `INTL_UT` negative look-ahead). The look-ahead has no
 * segment boundary, so `/apiary` is skipped like `/api`: a first segment that STARTS with one of these never reaches a
 * locale route. `redirect-surface.test.ts` reads `proxy.ts` and fails when a prefix there is missing here.
 */
export const PROXY_SKIPPED_PREFIXES: readonly string[] = [
  'api',
  '_next',
  '_vercel',
  'articles',
  'newsletter',
  'presentations',
  'thumbnails',
  'article-images',
  'newsletter-images',
];

/** Why a row cannot be saved. A closed set; the caller maps each to a catalogue sentence. */
export type RedirectSurfaceReason = 'live_page' | 'code_route' | 'reserved' | 'locale_prefix' | 'to_locale_prefix';

export type RedirectSurfaceFault = { readonly row: number; readonly field: 'from' | 'to'; readonly reason: RedirectSurfaceReason };

export type RedirectSurface = {
  /** Public paths (`/arak`, `/` for the landing page) of the pages published in this locale now. */
  readonly publishedPaths: ReadonlySet<string>;
  /** Code routes with a leading `/` (`/kereses`). */
  readonly codeRoutes: readonly string[];
  /** Parents under which a dynamic code segment takes every path (`/studio/elonezet`). */
  readonly dynamicPrefixes: readonly string[];
  /** Every locale code of the site, the default one included. */
  readonly localeCodes: readonly string[];
};

const firstSegment = (path: string): string => path.slice(1).split('/')[0] ?? '';

/** The site path of a `to` without its `#block`, lower-cased like a `from`; `null` when it is not a `/…` path. */
function targetPath(to: string): string | null {
  if (!to.startsWith('/')) return null;
  const i = to.indexOf('#');
  return redirectPath(i < 0 ? to : to.slice(0, i));
}

/** The faults of a list whose shape `redirectListFaults` already accepted. Empty: every row can fire. */
export function redirectSurfaceFaults(list: readonly Redirect[], s: RedirectSurface): RedirectSurfaceFault[] {
  const out: RedirectSurfaceFault[] = [];
  const reserved = new Set(FENNTARTOTT_ELSO_SZEGMENSEK);
  list.forEach((r, row) => {
    const first = firstSegment(r.from);
    let reason: RedirectSurfaceReason | null = null;
    if (s.localeCodes.includes(first)) reason = 'locale_prefix';
    else if (reserved.has(first) || PROXY_SKIPPED_PREFIXES.some((p) => first.startsWith(p))) reason = 'reserved';
    else if (s.codeRoutes.includes(r.from) || s.dynamicPrefixes.some((p) => r.from === p || r.from.startsWith(`${p}/`))) reason = 'code_route';
    else if (s.publishedPaths.has(r.from)) reason = 'live_page';
    if (reason !== null) out.push({ row, field: 'from', reason });
    const target = targetPath(r.to);
    if (target !== null && s.localeCodes.includes(firstSegment(target))) out.push({ row, field: 'to', reason: 'to_locale_prefix' });
  });
  return out;
}

/** The rows whose `from` is a published page now (`page-redirects` D3): the page wins, the row never fires. */
export function redirectsShadowed(list: readonly Redirect[] | undefined, publishedPaths: ReadonlySet<string>): Redirect[] {
  return (list ?? []).filter((r) => publishedPaths.has(r.from));
}
