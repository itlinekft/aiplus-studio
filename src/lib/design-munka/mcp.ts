/**
 * THE DESIGN JOB TOOLS' MCP SIDE — `design-onallo` D5. A module apart from the route (the `social-mcp.ts` precedent):
 * the route depends on Next; the schemas and answer shapes here are testable.
 *
 * Every answer carries one Hungarian `nextStep`. No answer claims the live site changed: the job only reaches the
 * preview, and the go-live is the person's click in the Studio (D7).
 */
import { z } from 'zod';

import { ALLAPOT_SZOVEG, ETA, MUNKA_HIBAK, VARAKOZAS_JELZES_PERC, type DesignMunka } from './munka.ts';
import { elesitesTerv, elvetesTerv, kinezetStudioUrl, type MunkaHiba } from './tar.ts';
import type { PackWaiting } from './pack.ts';

export { ALLAPOT_SZOVEG };

export const StartDesignJobSchema = {
  version: z.number().int().positive().optional().describe('A design-verzió száma, amiből a kinézet készül. Nélküle a legújabb tárolt verzió.'),
};

export const GetDesignPackSchema = {
  id: z.string().min(1).max(40).optional().describe('A design-munka azonosítója. Nélküle a legújabb munka.'),
  batch: z.number().int().positive().optional().describe('A bemeneti fájlok hányadik kötege (1-től), ha a `batches` szerint több van. Az áttekintés az 1. köteget már hozza.'),
  file: z.string().min(1).max(300).optional().describe('Egy bemeneti fájl neve, ahogy az `inputs` lista adja. Nélküle a lépés áttekintése jön, a fájlokkal együtt.'),
  part: z.number().int().positive().optional().describe('A fájl hányadik része, ha az `inputs` szerint több részből áll (1-től).'),
};

export const SubmitDesignPackSchema = {
  id: z.string().min(1).max(40).optional().describe('A design-munka azonosítója. Nélküle a legújabb munka.'),
  pack: z.string().min(1).max(200).describe('A lépés azonosítója, ahogy a get_design_pack adta (`pack`).'),
  files: z
    .array(
      z.object({
        file: z.string().min(1).max(300).describe('A kimeneti fájl útja, pontosan úgy, ahogy az `outputs` lista adja.'),
        content: z.string().max(200_000).describe('A kimeneti fájl teljes tartalma.'),
      }),
    )
    .min(1)
    .max(20)
    .optional()
    .describe('Az összes kimeneti fájl egy hívásban. Amelyiken nem változtatsz, azt hagyd ki.'),
  file: z.string().min(1).max(300).optional().describe('Egyetlen kimeneti fájl útja, ha fájlonként küldöd (a `files` helyett).'),
  content: z.string().max(200_000).optional().describe('Az egyetlen kimeneti fájl teljes tartalma (a `file` mellé).'),
  done: z.boolean().optional().describe('true: minden fájl beküldve, a lépés lezárul, a munkás folytatja. Mehet ugyanabban a hívásban, mint a `files`.'),
};

export const GetDesignJobSchema = {
  id: z.string().min(1).max(40).optional().describe('A munka azonosítója, ahogy a start_design_job adta. Nélküle a legújabb munka.'),
};

const perc = (ms: number) => Math.max(0, Math.round(ms / 60_000));

/** The minutes left of the measured range, from the step the job is in. `null` when nothing is left to wait for. */
export function hatraPerc(m: DesignMunka, most: Date): { readonly min: number; readonly max: number } | null {
  if (m.allapot === 'varakozik') return { min: ETA.minPerc, max: ETA.maxPerc };
  if (m.allapot !== 'fut' && m.allapot !== 'javit') return null;
  const kezd = m.lepesek.find((l) => l.allapot === 'fut')?.ido ?? m.frissitve;
  const eltelt = perc(most.getTime() - Date.parse(kezd));
  return { min: Math.max(0, ETA.minPerc - eltelt), max: Math.max(5, ETA.maxPerc - eltelt) };
}

function kovetkezo(m: DesignMunka, most: Date, studioUrl: string, pack: PackWaiting | null): string {
  if (pack)
    return (
      'A kinézet egyik lépése rád vár: a modell-munkát a te Claude-od végzi. Hívd a get_design_pack-ot paraméter nélkül: a ' +
      'válasza a fájlokat is hozza. Végezd el, amit kér, és a kimeneti fájlokat egy submit_design_pack hívással küldd be. Az élő oldal nem változik.'
    );
  switch (m.allapot) {
    case 'varakozik': {
      const vart = perc(most.getTime() - Date.parse(m.kerve));
      return vart >= VARAKOZAS_JELZES_PERC
        ? `A munka ${vart} perce vár, a Studio csapatának munkása még nem vette fel. Szólj annak, aki meghívott a Studióba. Az élő oldal változatlan.`
        : `A munka sorban áll. Ha a munkás felveszi, ${ETA.minPerc}–${ETA.maxPerc} perc alatt kerül az előnézetre. Nézz vissza 5 perc múlva a get_design_job hívással.`;
    }
    case 'fut':
    case 'javit':
      return 'Készül a kinézet. Az élő oldal és a publikált tartalom nem változik. Nézz vissza 5 perc múlva a get_design_job hívással.';
    case 'elonezeten':
      return (
        (m.hiba?.kod === 'elvetes_bukott' ? `${MUNKA_HIBAK.elvetes_bukott.message} ${MUNKA_HIBAK.elvetes_bukott.nextStep} ` : '') +
        `Az előnézet kész: ${m.elonezet ?? ''}. Mutasd meg a szerkesztőnek. ` +
        ((m.atvetel?.nemAtvitt.length ?? 0) > 0 ? 'A nemAtvitt listát is mutasd meg neki: ezek a mostani oldal szövegei, amik nem kerültek át. ' : '') +
        `Ha jó, ő élesíti a Studióban, az Indulás fülön az „Élesítem az új kinézetet” gombbal: ${studioUrl}. ` +
        (m.atvetel !== null
          ? 'Ha nem kéri, ugyanott az „Elvetem az új kinézetet” gombbal elveti: az elvetesTerv mondja meg, mi kerül le és mi marad. ' +
            'MCP-n át sem az élesítés, sem az elvetés nem indítható.'
          : 'MCP-n át az élesítés nem indítható.')
      );
    case 'elesites-kerve':
      return 'A szerkesztő kérte az élesítést, a munkás néhány percen belül elvégzi. Nézz vissza 5 perc múlva.';
    case 'elesitve':
      return 'Az új kinézet él. A lapok piszkozatait a szerkesztő publikálja a Studióban, addig az élő oldal a mostani szövegeket mutatja az új kinézetben.';
    case 'elvetes-kerve':
      return 'A szerkesztő kérte az elvetést, a munkás néhány percen belül leveszi az előnézetről. Az élő oldal nem változik. Nézz vissza 5 perc múlva.';
    case 'elvetve':
      return 'Az új kinézetet a szerkesztő elvetette, az előnézet újra az élő oldal kinézetét mutatja. Ha mégis új kinézet kell, a start_design_job új munkát indít.';
    case 'hiba':
      return m.hiba ? MUNKA_HIBAK[m.hiba.kod].nextStep : 'Szólj annak, aki meghívott a Studióba.';
    case 'lecserelve':
      return 'Ezt az előnézetet egy újabb munka váltotta fel. A get_design_job azonosító nélkül a legújabbat adja.';
  }
}

export function munkaValaszKi(m: DesignMunka, eredet: string, most: Date, pack: PackWaiting | null = null): Record<string, unknown> {
  const studioUrl = kinezetStudioUrl(eredet);
  const hatra = hatraPerc(m, most);
  return {
    ok: true,
    id: m.id,
    verzio: m.verzio,
    allapot: m.allapot,
    allapotSzoveg: ALLAPOT_SZOVEG[m.allapot],
    kerve: m.kerve,
    frissitve: m.frissitve,
    ...(m.allapot === 'varakozik' ? { varakozikPerce: perc(most.getTime() - Date.parse(m.kerve)) } : {}),
    ...(hatra ? { eta: { hatraMinPerc: hatra.min, hatraMaxPerc: hatra.max, alap: ETA.alap } } : {}),
    elonezet: m.elonezet,
    atvetel: m.atvetel,
    ...(m.hiba ? { hiba: { kod: m.hiba.kod, ...(m.hiba.leletek !== undefined ? { leletek: m.hiba.leletek } : {}), ...MUNKA_HIBAK[m.hiba.kod] } } : {}),
    // the discard only on a live site (a site being built has no carry-over: `designElvetesKeres`)
    ...(m.allapot === 'elonezeten' ? { elesitesTerv: elesitesTerv(m), ...(m.atvetel !== null ? { elvetesTerv: elvetesTerv(m) } : {}) } : {}),
    ...(m.elesitve ? { elesitve: m.elesitve } : {}),
    ...(pack ? { pack: { waiting: true, id: pack.pack, outputs: pack.outputs, received: pack.received } } : {}),
    studioUrl,
    nextStep: kovetkezo(m, most, studioUrl, pack),
  };
}

export function inditasValaszKi(m: DesignMunka, eredet: string): Record<string, unknown> {
  return {
    ok: true,
    id: m.id,
    verzio: m.verzio,
    allapot: m.allapot,
    eta: { minPerc: ETA.minPerc, maxPerc: ETA.maxPerc, alap: ETA.alap },
    studioUrl: kinezetStudioUrl(eredet),
    nextStep:
      `A munka sorba állt (${m.id}). Az élő oldal és a publikált tartalom nem változik. A Studio csapatának munkása veszi fel, ` +
      `onnan ${ETA.minPerc}–${ETA.maxPerc} perc alatt kerül az előnézetre. Az állapotát a get_design_job adja.`,
  };
}

export function hibaValaszKi(h: MunkaHiba): Record<string, unknown> {
  return { ...h };
}
