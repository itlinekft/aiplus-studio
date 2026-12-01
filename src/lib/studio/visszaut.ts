/**
 * A BELÉPÉS UTÁNI VISSZAÚT — `studio-mcp-surface` 1.3.
 *
 * ## Miért létezik
 *
 * Az OAuth `authorize` kilépteti a be nem lépett látogatót a belépő lapra. Ha a belépés
 * után a `/studio/`-ra érkezne, az OAuth-folyamat ELVESZNE, és a konnektor ok nélkül
 * állna meg. A visszaút tehát nem kényelmi funkció: enélkül a lánc nem záródik.
 *
 * ## ⚠⚠ MIÉRT SZŰK A FEHÉRLISTA: egy szabad visszaút NYITOTT ÁTIRÁNYÍTÁS
 *
 * Egy tetszőleges `vissza` paraméter azt jelentené, hogy bárki küldhet egy linket a MI
 * domainünkről, ami belépés után egy idegen oldalra visz. A belépési lap pont az a hely,
 * ahol a látogató a leginkább hajlandó megbízni abban, amit lát.
 *
 * Ezért:
 * - csak RELATÍV út, egyetlen `/`-rel kezdve (a `//host` protokoll-relatív ABSZOLÚT),
 * - és csak egy KIMONDOTT prefix alól.
 *
 * ⚠ A prefix-lista itt azért biztonságos, ahol a `redirect_uri`-nál nem volt az: ez egy
 * SAJÁT, relatív út a mi hosztunkon, nem egy külső cél. A `redirect_uri`-nál a prefix azt
 * engedné meg, hogy egy IDEGEN hoszt hasonlítson a miénkre.
 */

import { routing } from '../../i18n/routing.ts';

/** Bővíteni csak KIMONDOTTAN, nem mintával. */
const ENGEDETT_PREFIXEK = [
  '/api/studio/oauth/authorize',
  /*
   * A STUDIO GYÖKERE, nyelvenként (`studio-cowork-view` D3). Mérve 2026-09-25: a
   * Cowork-panelről `?lap=…&mod=agent`-tel nyitott Studio a belépés után a CSUPASZ
   * `/studio/`-ra érkezett — lap nélkül, teljes nézetben. A cél a query-ben él, tehát
   * elég a GYÖKÉR útja; mélyebb Studio-út (`/studio/belepes`, …) továbbra sem cél.
   * ⚠ A nyelvek a `routing.locales`-ból — egy beégetett `/en` az első új nyelvnél némán kimaradna.
   */
  '/studio',
  ...routing.locales.filter((l) => l !== routing.defaultLocale).map((l) => `/${l}/studio`),
] as const;

export const VISSZAUT_COOKIE = '__Host-itstudio_vissza';

/**
 * `null`, ha az érték nem biztonságos. ⚠ A hívó ilyenkor az ALAPÉRTELMEZETT célra megy,
 * nem hibát ad: egy elrontott visszaút miatt a belépés még sikerüljön.
 */
export function biztonsagosVisszaut(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || value === '') return null;

  // ⚠ A `//evil.hu` és a `/\evil.hu` PROTOKOLL-RELATÍV abszolút URL-ek, noha `/`-rel
  // kezdődnek. A böngésző külső hosztra viszi őket.
  if (!value.startsWith('/')) return null;
  if (value.startsWith('//') || value.startsWith('/\\')) return null;
  // ⚠ Vezérlőkarakter (újsor, tab) fejléc-injektálást tenne lehetővé a `Location`-ben.
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;

  const pathname = value.split('?')[0]!.split('#')[0]!;
  return ENGEDETT_PREFIXEK.some((p) => pathname === p || pathname === `${p}/`) ? value : null;
}
