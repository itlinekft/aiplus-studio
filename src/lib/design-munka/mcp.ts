/**
 * THE DESIGN JOB TOOLS' MCP SIDE — `design-onallo` D5. A module apart from the route (the `social-mcp.ts` precedent):
 * the route depends on Next; the schemas and answer shapes here are testable.
 *
 * Every answer carries one Hungarian `nextStep`. No answer claims the live site changed: the job only reaches the
 * preview, and the go-live is the person's click in the Studio (D7).
 */
import { z } from 'zod';

import { ALLAPOT_SZOVEG, ETA, MUNKA_HIBAK, POLL_AFTER_SECONDS, VARAKOZAS_JELZES_PERC, discardBlocked, jobErrorText, keptPagesShown, type DesignMunka } from './munka.ts';
import { elesitesTerv, elvetesTerv, kinezetStudioUrl, type MunkaHiba } from './tar.ts';
import { nextPackStep, type PackWaiting } from './pack.ts';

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
    .describe('Az összes kimeneti fájl egy hívásban, fájlonként a teljes tartalommal. Kihagyni csak azt szabad, amit az `instruction` kifejezetten megenged.'),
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

/** True while the last closed answer is recent enough that the worker's next pack is close. */
function packFlowing(most: Date, answeredAt: string | null): boolean {
  if (answeredAt === null) return false;
  const since = (most.getTime() - Date.parse(answeredAt)) / 1000;
  return since >= 0 && since < POLL_AFTER_SECONDS.packFlowWindow;
}

/**
 * True while the job's first pack is still due: the job was queued moments ago, or the worker claimed it moments ago
 * and no pack has been answered yet. After the window the long rounds apply (a worker that is not taking jobs, or a
 * run whose model step is not on the client).
 */
function firstPackDue(m: DesignMunka, most: Date, answeredAt: string | null): boolean {
  if (answeredAt !== null) return false;
  const from = m.allapot === 'varakozik' ? m.kerve : m.allapot === 'fut' ? (m.lepesek.find((l) => l.allapot === 'fut')?.ido ?? m.frissitve) : null;
  if (from === null) return false;
  const since = (most.getTime() - Date.parse(from)) / 1000;
  return since >= 0 && since < POLL_AFTER_SECONDS.firstPackWindow;
}

/**
 * Seconds to wait before the next `get_design_job`, or `null` when nothing more comes without the person (the preview
 * is ready, the job ended or failed). A waiting pack says 0: take it now. `held`: the answer comes from a held call
 * (`hold.ts`), so while the worker runs the next call is made at once and is held again.
 */
export function pollAfterSeconds(m: DesignMunka, most: Date, pack: PackWaiting | null, answeredAt: string | null = null, held = false): number | null {
  if (pack) return POLL_AFTER_SECONDS.packWaiting;
  switch (m.allapot) {
    case 'varakozik':
      return firstPackDue(m, most, answeredAt) ? POLL_AFTER_SECONDS.firstPack : POLL_AFTER_SECONDS.queued;
    case 'elesites-kerve':
    case 'elvetes-kerve':
      return POLL_AFTER_SECONDS.queued;
    case 'fut':
    case 'javit':
      if (held) return POLL_AFTER_SECONDS.heldAgain;
      return packFlowing(most, answeredAt) ? POLL_AFTER_SECONDS.packFlow : firstPackDue(m, most, answeredAt) ? POLL_AFTER_SECONDS.firstPack : POLL_AFTER_SECONDS.working;
    default:
      return null;
  }
}

/** The sentence of a held call that ended at its bound while the worker still runs: the next call follows at once. */
export const HELD_AGAIN_STEP =
  'Készül a kinézet, a munkás dolgozik. Az élő oldal és a publikált tartalom nem változik. Hívd újra a get_design_job-ot most: ' +
  'a hívás megvárja a következő lépést vagy az előnézetet. Közben ne várakozz, és ne futtass sleep parancsot.';

/** What a held call adds to `munkaValaszKi`: the answer came from a held call, and the waiting pack's overview. */
export type HeldAnswer = { readonly held?: boolean; readonly next?: Record<string, unknown> & { readonly batches: number } };

// a job costs a full run, so a red one is never retried unasked
const ASK_BEFORE_NEW_JOB = 'Új munkát csak a szerkesztő igenje után indíts: az egy teljes újabb futás.';

/** `design-job-names-kept-pages`: which pages the install left on the person's older draft, why, and the way back. */
function keptStep(m: DesignMunka): string {
  const kept = keptPagesShown(m);
  if (!kept.length) return '';
  const pages = kept.map((p) => `${p.path} (${p.lang})`).join(', ');
  const redo = 'a lapot megnyitva az „Elvetés…” gombbal dobja el a piszkozatot (a benne lévő módosítások elvesznek), aztán indíts új munkát ugyanezzel a design-verzióval. ';
  if (m.allapot === 'elesitve')
    return `A telepítéskor ezeken a lapokon a korábbi piszkozat maradt meg: ${pages}. Ezeknek a lapoknak volt olyan piszkozata, amit nem a telepítés írt így, ezért a telepítés nem írta felül. A szerkesztő publikálás előtt nézze meg őket. Ha még a régi piszkozat áll ott, és az új változat kell, ${redo}`;
  return (
    `Mondd meg a szerkesztőnek, hogy ezeken a lapokon nem az új kinézet piszkozata van: ${pages}. ` +
    'Ezeknek a lapoknak volt olyan piszkozata, amit nem a telepítés írt így, ezért a telepítés nem írta felül, és az előnézet a régit mutatja. ' +
    `Ha az új változat kell, ${redo}`
  );
}

function kovetkezo(m: DesignMunka, most: Date, studioUrl: string, pack: PackWaiting | null, answeredAt: string | null, o: HeldAnswer = {}): string {
  if (pack && o.next) return `A kinézet egyik lépése rád vár: a modell-munkát a te Claude-od végzi. ${nextPackStep(o.next.batches)}`;
  if (pack)
    return (
      'A kinézet egyik lépése rád vár: a modell-munkát a te Claude-od végzi. Hívd a get_design_pack-ot paraméter nélkül: a ' +
      'válasza a fájlokat is hozza. Végezd el, amit kér, és a kimeneti fájlokat egy submit_design_pack hívással küldd be. Az élő oldal nem változik.'
    );
  switch (m.allapot) {
    case 'varakozik': {
      const vart = perc(most.getTime() - Date.parse(m.kerve));
      return vart >= VARAKOZAS_JELZES_PERC
        ? `A munka ${vart} perce sorban áll, a kinézetet készítő munkás még nem vette fel. Az élő oldal változatlan, és a munka nem vész el: elindul, amint a munkás újra dolgozik. Nézz vissza később a get_design_job hívással.`
        : firstPackDue(m, most, answeredAt)
          ? `A munka sorban áll, a munkás hamarosan felveszi, és az első lépés utána rögtön rád vár. Nézz vissza ${POLL_AFTER_SECONDS.firstPack} másodperc múlva a get_design_job hívással.`
          : `A munka sorban áll. Ha a munkás felveszi, ${ETA.minPerc}–${ETA.maxPerc} perc alatt kerül az előnézetre. Nézz vissza 5 perc múlva a get_design_job hívással.`;
    }
    case 'fut':
    case 'javit':
      if (o.held) return HELD_AGAIN_STEP;
      return packFlowing(most, answeredAt)
        ? `A munkás feldolgozta a válaszodat, a következő lépés fél percen belül jöhet. Az élő oldal nem változik. Nézz vissza ${POLL_AFTER_SECONDS.packFlow} másodperc múlva a get_design_job hívással.`
        : firstPackDue(m, most, answeredAt)
          ? `Készül a kinézet, az első lépés hamarosan rád vár. Az élő oldal és a publikált tartalom nem változik. Nézz vissza ${POLL_AFTER_SECONDS.firstPack} másodperc múlva a get_design_job hívással.`
          : `Készül a kinézet. Az élő oldal és a publikált tartalom nem változik. Nézz vissza ${POLL_AFTER_SECONDS.working / 60} perc múlva a get_design_job hívással.`;
    case 'elonezeten':
      return (
        (m.hiba?.kod === 'elvetes_bukott' ? `${jobErrorText({ hiba: m.hiba }).message} ${jobErrorText({ hiba: m.hiba }).nextStep} ` : '') +
        `Az előnézet kész: ${m.elonezet ?? ''}. Mutasd meg a szerkesztőnek. ` +
        keptStep(m) +
        ((m.atvetel?.nemAtvitt.length ?? 0) > 0 ? 'A nemAtvitt listát is mutasd meg neki: ezek a mostani oldal szövegei, amik nem kerültek át. ' : '') +
        `Ha jó, ő élesíti a Studióban, az Indulás fülön az „Élesítem az új kinézetet” gombbal: ${studioUrl}. ` +
        (m.atvetel !== null && !discardBlocked(m)
          ? 'Ha nem kéri, ugyanott az „Elvetem az új kinézetet” gombbal elveti: az elvetesTerv mondja meg, mi kerül le és mi marad. ' +
            'MCP-n át sem az élesítés, sem az elvetés nem indítható.'
          : 'MCP-n át az élesítés nem indítható.')
      );
    case 'elesites-kerve':
      return `${keptStep(m)}A szerkesztő kérte az élesítést, a munkás néhány percen belül elvégzi. Nézz vissza 5 perc múlva.`;
    case 'elesitve':
      return `${keptStep(m)}Az új kinézet él. A lapok piszkozatait a szerkesztő publikálja a Studióban, addig az élő oldal a mostani szövegeket mutatja az új kinézetben.`;
    case 'elvetes-kerve':
      return 'A szerkesztő kérte az elvetést, a munkás néhány percen belül leveszi az előnézetről. Az élő oldal nem változik. Nézz vissza 5 perc múlva.';
    case 'elvetve':
      return 'Az új kinézetet a szerkesztő elvetette, az előnézet újra az élő oldal kinézetét mutatja. Ha mégis új kinézet kell, a start_design_job új munkát indít.';
    case 'hiba':
      return `${m.hiba ? MUNKA_HIBAK[m.hiba.kod].nextStep : 'Az élő oldal változatlan. Új munkát a start_design_job indít.'} ${ASK_BEFORE_NEW_JOB}`;
    case 'lecserelve':
      return 'Ezt az előnézetet egy újabb munka váltotta fel. A get_design_job azonosító nélkül a legújabbat adja.';
  }
}

export function munkaValaszKi(
  m: DesignMunka,
  eredet: string,
  most: Date,
  pack: PackWaiting | null = null,
  answeredAt: string | null = null,
  o: HeldAnswer = {},
): Record<string, unknown> {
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
    ...(keptPagesShown(m).length ? { keptPages: keptPagesShown(m) } : {}),
    ...(m.hiba ? { hiba: { kod: m.hiba.kod, ...(m.hiba.leletek !== undefined ? { leletek: m.hiba.leletek } : {}), ...jobErrorText({ hiba: m.hiba }), ...(m.allapot === 'hiba' ? { nextStep: `${jobErrorText({ hiba: m.hiba }).nextStep} ${ASK_BEFORE_NEW_JOB}` } : {}) } } : {}),
    // the discard only on a live site (a site being built has no carry-over: `designElvetesKeres`)
    ...(m.allapot === 'elonezeten' ? { elesitesTerv: elesitesTerv(m), ...(m.atvetel !== null && !discardBlocked(m) ? { elvetesTerv: elvetesTerv(m) } : {}) } : {}),
    ...(m.elesitve ? { elesitve: m.elesitve } : {}),
    ...(pack ? { pack: { waiting: true, id: pack.pack, outputs: pack.outputs, received: pack.received } } : {}),
    // the waiting pack itself, with its first input batch: the client's Claude needs no get_design_pack call for it
    ...(pack && o.next ? { next: o.next } : {}),
    studioUrl,
    pollAfterSeconds: pollAfterSeconds(m, most, pack, answeredAt, o.held === true),
    nextStep: kovetkezo(m, most, studioUrl, pack, answeredAt, o),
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
    // the first pack is due soon after the worker's next round: the first status call does not sit out a long round
    pollAfterSeconds: POLL_AFTER_SECONDS.firstPack,
    nextStep:
      `A munka sorba állt (${m.id}). Az élő oldal és a publikált tartalom nem változik. A kinézetet készítő munkás veszi fel, ` +
      `onnan ${ETA.minPerc}–${ETA.maxPerc} perc alatt kerül az előnézetre. Az állapotát a get_design_job adja: ` +
      `nézz rá ${POLL_AFTER_SECONDS.firstPack} másodperc múlva, az első lépés hamar rád vár.`,
  };
}

export function hibaValaszKi(h: MunkaHiba): Record<string, unknown> {
  return { ...h };
}
