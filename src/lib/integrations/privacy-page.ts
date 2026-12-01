/**
 * THE SITE'S PRIVACY-NOTICE PAGE. One rule for the measurement gate (`set_integration`, the Studio panel),
 * the consent bar's privacy link and the gate's refusal: the first PUBLISHED page of a closed list of known paths.
 *
 * - The list holds what the Studio itself ships: the provisioner's notice page `adatkezeles` (its notice template), the
 *   core's legal page `jogi` (`scripts/operator/jogi-lap.ts`), and the two other names a Hungarian site uses for
 *   the same page. `adatkezeles` comes first, as in the operator scripts (`privacy-section.ts`, `web-analytics.mjs`:
 *   "adatkezeles, else jogi"), so the bar links the page that carries the visit-statistics section.
 * - `jogi` keeps its `#adatkezeles` anchor: the privacy notice is a section of the legal page there.
 * - A closed list, not a guess from the page's text: a page named otherwise is not taken for a privacy notice
 *   (principle 2, the protected reading).
 *
 * ⚠ Imports RELATIVE with extensions when it gets any: Node tests load it.
 */

/** The candidate paths (no leading slash), in the order they are preferred. */
export const PRIVACY_NOTICE_PAGES = ['adatkezeles', 'adatkezelesi-tajekoztato', 'adatvedelem', 'jogi'] as const;

export type PrivacyNoticePage = (typeof PRIVACY_NOTICE_PAGES)[number];

/** The first candidate among the published page paths, or `null` when the site has none of them published. */
export function privacyNoticePage(publishedPaths: readonly string[]): PrivacyNoticePage | null {
  const published = new Set(publishedPaths);
  return PRIVACY_NOTICE_PAGES.find((p) => published.has(p)) ?? null;
}

/** The locale-free link to the page: `/jogi#adatkezeles` for the legal page, `/<page>` otherwise. */
export function privacyNoticePath(page: PrivacyNoticePage): string {
  return page === 'jogi' ? '/jogi#adatkezeles' : `/${page}`;
}

/** The candidates as the refusal names them: `/adatkezeles, /adatkezelesi-tajekoztato, /adatvedelem vagy /jogi`. */
export function privacyNoticeCandidatesText(): string {
  const paths = PRIVACY_NOTICE_PAGES.map((p) => `/${p}`);
  return `${paths.slice(0, -1).join(', ')} vagy ${paths[paths.length - 1]}`;
}
