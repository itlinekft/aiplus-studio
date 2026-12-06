/**
 * A FŐOLDAL SZAKASZ-TERVE — `landing-page-blocks` 2.1.
 *
 * Két dolgot számol a dokumentum blokk-sorrendjéből, és mindkettő a renderelőé, nem a
 * dokumentumé:
 *
 *   1. A FELÜLETET (sötét gép / világos ember). A besorolás a blokk-TÍPUSÉ — ugyanaz a
 *      szabály, ami 2026-08-28 óta a `homeSurface`-ben állt (`00-dontesek.md` §10):
 *
 *          SÖTÉT   = amit a RENDSZER csinál  (hero, mért adat, leszállított bizonyíték)
 *          VILÁGOS = amit az EMBER lát és eldönt (a saját helyzete, a döntése)
 *
 *      Ahol a felület VÁLT, oda varrat kerül. A hero mindig gép-felület, ezért az első
 *      szakasz utáni összevetés alapja `machine`.
 *
 *   2. A HERO HELYÉT. A hero az első blokk, és egyszer áll a lapon: a H1-en a
 *      `timing="load"` + `lcp` páros ül, tehát nem kerülhet görgetéstől függő helyre.
 *      A dokumentum sorrendje szabad — ez az EGY kötés nem az, és itt HANGOSAN bukik,
 *      nem némán rendeződik át.
 *
 *      A page with NO hero block at all (a contact block alone) is not a wrong order: its first block leads,
 *      in document order. Throwing there made the draft preview answer 500. The lead is returned as `hero`, because a
 *      tenant's own `LandingPage` renders `plan.hero` first and the rest from `sections`.
 *
 * ⚠ A FELÜLET NEM DOKUMENTUM-MEZŐ, és ez szándékos: a felület jelent valamit, és egy
 * szerkesztő, aki a „kinek nem való" szakaszt sötétre állítja, a jelentést írná át, nem a
 * színt. Ha egy típus egyszer más felületre kerül, az itt, egy sorban történik.
 */
import type { BlockInstance } from './block-model.ts';

export const LANDING_HERO_TYPE = 'landing-hero';

export type LandingSurface = 'machine' | 'human';

/** A típus → felület térkép. Minden `l1-landing` típusnak itt kell állnia (selftest méri). */
export const LANDING_SURFACE: Readonly<Record<string, LandingSurface>> = {
  'landing-hero': 'machine',
  'landing-metrics': 'machine', //    mért adat — a rendszer produkciója
  'landing-evidence': 'machine', //   három futó rendszer
  'landing-workflow': 'machine', //   a MI módszerünk
  'landing-persona': 'human', //      ← a fordulópont: a lap a látogató felé fordul
  'landing-solutions': 'human', //    az öt helyzet, amivel a látogató érkezik
  'landing-not-for-you': 'human', //  az ő döntése
  'landing-faq': 'human', //          az ő kérdései
  'landing-about': 'machine', //      a lap visszafordul ránk
  'landing-contact': 'machine',
};

export type LandingSectionPlan = {
  block: BlockInstance;
  surface: LandingSurface;
  /** Varrat a szakasz ELŐTT — a felület itt vált. */
  seamBefore: boolean;
};

const LABEL = '[blocks.landing-plan]';

/** The hero (or, without one, the first block) and the sections. Throws on a hero that is not first or stands twice, and on no block. */
export function planLanding(
  blocks: readonly BlockInstance[],
  path = 'landing',
): { hero: BlockInstance; sections: LandingSectionPlan[] } {
  const [hero, ...rest] = blocks;
  if (hero === undefined || (hero.type !== LANDING_HERO_TYPE && rest.some((b) => b.type === LANDING_HERO_TYPE))) {
    throw new Error(
      `${LABEL} a(z) /${path} első blokkja "${LANDING_HERO_TYPE}" kell legyen, ` +
        `ez "${hero?.type ?? '(nincs blokk)'}" — a hero az LCP-elem, nem kerülhet görgetés mögé.`,
    );
  }
  const second = rest.find((b) => b.type === LANDING_HERO_TYPE);
  if (second) {
    throw new Error(`${LABEL} a(z) /${path} második "${LANDING_HERO_TYPE}" blokkja: "${second.id}". Egy lapon egy hero áll.`);
  }

  let previous: LandingSurface = 'machine';
  const sections = rest.map((block) => {
    const surface = LANDING_SURFACE[block.type];
    if (surface === undefined) {
      throw new Error(`${LABEL} a(z) "${block.type}" típusnak nincs felülete — blokk: "${block.id}", lap: /${path}`);
    }
    const seamBefore = surface !== previous;
    previous = surface;
    return { block, surface, seamBefore };
  });
  return { hero, sections };
}
