/**
 * EGY ÚT FRISSÍTÉSE — a webhook és a Studio-akciók közös hívása (`store-page-catch-all` 4.1).
 *
 * ⚠ MÉRVE 2026-09-25 (prod build, `.next/server/app/sitemap.xml.meta`): a `trailingSlash: true`
 * miatt a route-handlerek implicit címkéje `_N_T_/sitemap.xml/` — perjellel. A
 * `revalidatePath('/sitemap.xml')` viszont LEVÁGJA a perjelet (`_N_T_/sitemap.xml`), így NEM
 * talál: a push után a sitemap `x-nextjs-cache: HIT` maradt, a régi URL-listával. A címke-listán
 * a `_N_T_/sitemap.xml/layout` is szerepel — ezt a `'layout'` típus állítja elő. A lapoknál
 * (`_N_T_/hu/oktatas`, `_N_T_/articles/<slug>.html`) a sima alak talál.
 */
import { revalidatePath } from 'next/cache';

/** The route handlers whose cache tag only the `'layout'` form reaches; the webhook's refresh-everything branch names them too. */
export const ROUTE_HANDLEREK: ReadonlySet<string> = new Set(['/sitemap.xml', '/llms.txt']);

export function frissitUt(ut: string): void {
  if (ROUTE_HANDLEREK.has(ut)) revalidatePath(ut, 'layout');
  else revalidatePath(ut);
}
