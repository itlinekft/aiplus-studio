/**
 * A MŰVELET-SÁV GOMBJAINAK MEGJELENÉSE — ikon és szöveg, csak ikon, vagy csak szöveg.
 *
 * Tulajdonosi kérés 2026-09-26: a gombok ikont kapnak, és a szerkesztő a fogaskerékkel
 * választja meg, mi látszik — főleg az agent-nézetben, ahol a panel keskeny.
 *
 * ⚠ NÉZETENKÉNT KÜLÖN beállítás (`agent` / `szerkeszto`): a keskeny panelen a csak-ikon
 * a kényelmes, a teljes nézetben a felirat. Egy közös kulcs az egyiket a másikra kényszerítené.
 *
 * ⚠ SZEMÉLYES KÉNYELEM, nem tartalom: ebben a böngészőben él (`localStorage`), nem szinkronizál.
 * Minden hozzáférés hibatűrő (privát ablak, letiltott tárolás) — ilyenkor az alapérték áll,
 * és a választás a munkamenet végéig tart. A felület ettől nem romlik el, ezért itt a csendes
 * visszaesés a helyes viselkedés (szemben a `draft.ts`-sel, ahol munka veszne).
 */
import type { DraftTarolo } from './draft.ts';

export const GOMB_MEGJELENESEK = ['ikon-szoveg', 'ikon', 'szoveg'] as const;
export type GombMegjelenes = (typeof GOMB_MEGJELENESEK)[number];
export type StudioNezet = 'agent' | 'szerkeszto';

/** ⚠ Az alap mindkét nézetben a felirattal együtt: a beállítás nélküli felület nem változik meg. */
export const ALAP_GOMB_MEGJELENES: GombMegjelenes = 'ikon-szoveg';

export const gombMegjelenesKulcs = (nezet: StudioNezet): string => `itstudio.gomb-megjelenes.${nezet}`;

const ervenyes = (v: unknown): v is GombMegjelenes =>
  typeof v === 'string' && (GOMB_MEGJELENESEK as readonly string[]).includes(v);

/** A mentett választás, vagy az alap — ha nincs, érvénytelen, vagy a tárolás dob. */
export function olvasGombMegjelenes(
  tarolo: Pick<DraftTarolo, 'getItem'> | null | undefined,
  nezet: StudioNezet,
): GombMegjelenes {
  try {
    const v = tarolo?.getItem(gombMegjelenesKulcs(nezet));
    return ervenyes(v) ? v : ALAP_GOMB_MEGJELENES;
  } catch {
    return ALAP_GOMB_MEGJELENES;
  }
}

/** A választás eltétele. `false`, ha nem sikerült (a felület ettől még átvált, csak nem emlékszik). */
export function irGombMegjelenes(
  tarolo: Pick<DraftTarolo, 'setItem'> | null | undefined,
  nezet: StudioNezet,
  ertek: GombMegjelenes,
): boolean {
  if (!tarolo || !ervenyes(ertek)) return false;
  try {
    tarolo.setItem(gombMegjelenesKulcs(nezet), ertek);
    return true;
  } catch {
    return false;
  }
}
