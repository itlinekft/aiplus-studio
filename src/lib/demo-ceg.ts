/**
 * Demó-cég mód (`demo-tenant-mode`): a bérlő `demoCeg` mezőjének olvasója.
 *
 * Egy kitalált bemutató-cég oldala ne kerüljön a keresőbe valódi vállalkozásként, és a látogató
 * minden lapon lássa, hogy kitalált. A sáv szövege a bérlőé; a mag csak megjeleníti.
 */
import type { BerloAdat, DemoCeg } from './tenant-szerzodes.ts';
import { berlo } from '../tenant/index.ts';

// A szerződés típusán át olvasva: a `berlo` a `satisfies` miatt szűkített literál-típus, és egy
// mező nélküli bérlőnél a mező nincs rajta (ugyanaz, mint a szövegmotor `SPEC`-je).
const ADAT: DemoCeg | null = (berlo as BerloAdat).demoCeg ?? null;

/** Igaz, ha a bérlő demó-cég: a sáv, a közösségi „bemutató" jelölés és a minta-értékek kezelése ezt követi. */
export function demoCegAktiv(adat: DemoCeg | null = ADAT): boolean {
  return adat !== null;
}

/**
 * Igaz, ha a demó-cég lapjai NEM kerülhetnek a keresőbe: `noindex` (meta + `X-Robots-Tag`), nincs sitemap a
 * `robots.txt`-ben, nincs IndexNow. Alapból minden demó-cég ilyen; az `indexelheto: true` kapcsolja ki.
 */
export function demoNoindex(adat: DemoCeg | null = ADAT): boolean {
  return adat !== null && adat.indexelheto !== true;
}

/** A sáv tartalma a kért nyelven, vagy `null`, ha a bérlő rendes cég. */
export function demoSav(
  locale: string,
  adat: DemoCeg | null = ADAT,
): { szoveg: string; link: { href: string; cimke: string } | null } | null {
  if (!adat) return null;
  const valaszt = (l: Record<string, string>) => l[locale] ?? Object.values(l)[0] ?? '';
  return {
    szoveg: valaszt(adat.szoveg),
    link: adat.link ? { href: adat.link.href, cimke: valaszt(adat.link.cimke) } : null,
  };
}
