/**
 * A LAP KÁRTYÁJÁNAK FELOLDÁSA — `sarokkartya` 1.3 (design D4/D5).
 *
 *   a lap `sarokkartya` mezője   → forrás     → kártya
 *   hiányzik (undefined)          → 'alap'     → az oldal-alapértelmezés (vagy nincs)
 *   null                          → 'kikapcsolva' → nincs
 *   '<kulcs>'                     → 'lap'      → az a kártya (vagy nincs, ha nem létezik)
 *
 * És két kizárás, a forrástól függetlenül (spec: „A kártya célja létező tár-lap"):
 *   · a cél NEM PUBLIKÁLT az adott nyelven → nincs kártya (404-re nem mutatunk);
 *   · a lap MAGA a cél → nincs kártya.
 *
 * Tiszta függvény: a tár-hozzáférés függőségként jön, így minden ág unit-tesztből mérhető.
 */
import { ROUTE_HOSTED } from '../blocks/document-key.ts';

import type { Sarokkartya } from './kartya.ts';

export type SarokkartyaForras = 'lap' | 'alap' | 'kikapcsolva';

/** Miért NINCS kártya — a Studio-állapot ezt mondja ki, nem csak a hiányt. */
export type NincsOk = 'kikapcsolva' | 'nincs-alap' | 'ismeretlen-kulcs' | 'rejtett-cel' | 'sajat-cel';

export type Feloldas =
  | { kartya: Sarokkartya; forras: SarokkartyaForras; kulcs: string }
  | { kartya: null; forras: SarokkartyaForras; kulcs: string | null; ok: NincsOk };

export type FeloldasFuggosegek = {
  alap: () => Promise<string | null>;
  kartya: (kulcs: string) => Promise<Sarokkartya | null>;
  /** Publikált-e a TÁR-út az adott nyelven. */
  publikalt: (tarUt: string) => Promise<boolean>;
};

/** Nyilvános útból tár-út: `/excel-helyett` → `excel-helyett`, `/` → `landing` (a `ROUTE_HOSTED` inverze). */
export function tarUtNyilvanosbol(nyilvanos: string): string {
  const tiszta = nyilvanos.replace(/\/+$/, '') || '/';
  for (const [tar, ut] of Object.entries(ROUTE_HOSTED)) if (ut === tiszta) return tar;
  return tiszta.replace(/^\//, '');
}

/**
 * @param mezo   a lap-dokumentum `sarokkartya` mezője (a dokumentum nélküli route: `undefined`)
 * @param lapUt  a lap TÁR-útja (`megoldasok/adps`, `landing`) — a saját-cél kizáráshoz
 */
export async function resolveSarokkartya(
  mezo: string | null | undefined,
  lapUt: string,
  f: FeloldasFuggosegek,
): Promise<Feloldas> {
  if (mezo === null) return { kartya: null, forras: 'kikapcsolva', kulcs: null, ok: 'kikapcsolva' };

  const forras: SarokkartyaForras = mezo === undefined ? 'alap' : 'lap';
  const kulcs = mezo === undefined ? await f.alap() : mezo;
  if (kulcs === null) return { kartya: null, forras, kulcs: null, ok: 'nincs-alap' };

  const kartya = await f.kartya(kulcs);
  if (kartya === null) return { kartya: null, forras, kulcs, ok: 'ismeretlen-kulcs' };

  const cel = tarUtNyilvanosbol(kartya.cel);
  if (cel === lapUt) return { kartya: null, forras, kulcs, ok: 'sajat-cel' };
  if (!(await f.publikalt(cel))) return { kartya: null, forras, kulcs, ok: 'rejtett-cel' };

  return { kartya, forras, kulcs };
}

/**
 * A böngészőben ismert kártya-készlet (`sarokkartya` 4.2): a Studio szervere tölti (`kartyaLista`), a
 * szerkesztő-tár ebből old fel SZINKRON — az `allapot()` nem várhat hálózatra.
 */
export type KartyaKeszlet = {
  alap: string | null;
  kartyak: readonly { kulcs: string; felirat: string; cel: string; celPublikalt: boolean }[];
};

/**
 * Ugyanaz a szabály, mint a `resolveSarokkartya`-é, egy ELŐRE betöltött készletből. A két út ugyanazokat
 * az okokat adja, ugyanabban a sorrendben (kikapcsolva → nincs-alap → ismeretlen-kulcs → sajat-cel → rejtett-cel).
 */
export function feloldKeszletbol(
  mezo: string | null | undefined,
  lapUt: string,
  k: KartyaKeszlet,
): { forras: SarokkartyaForras; kulcs: string | null; ok?: NincsOk } {
  if (mezo === null) return { forras: 'kikapcsolva', kulcs: null, ok: 'kikapcsolva' };
  const forras: SarokkartyaForras = mezo === undefined ? 'alap' : 'lap';
  const kulcs = mezo === undefined ? k.alap : mezo;
  if (kulcs === null) return { forras, kulcs: null, ok: 'nincs-alap' };
  const kartya = k.kartyak.find((x) => x.kulcs === kulcs);
  if (kartya === undefined) return { forras, kulcs, ok: 'ismeretlen-kulcs' };
  if (tarUtNyilvanosbol(kartya.cel) === lapUt) return { forras, kulcs, ok: 'sajat-cel' };
  if (!kartya.celPublikalt) return { forras, kulcs, ok: 'rejtett-cel' };
  return { forras, kulcs };
}
