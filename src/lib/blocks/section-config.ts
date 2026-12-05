import type { BlockInstance } from './block-model.ts';
import { OWNS_SECTION_TYPES } from './owns-section.ts';

// SZEKCIÓ-SZÁMOLÁS — háttér, felület, seam, pad, span. `solution-page-blocks` 4.3.
//
// Tézis: design D5 — „a motion- és seam-szerződés a renderelő dolga, nem a
// dokumentumé". Ez a modul AZ a renderelő-oldali számolás.
//
// ─────────────────────────────────────────────────────────────────────────────
// ⚠⚠ KÉT KÜLÖN TENGELY VAN, ÉS 2026-09-23-ig ÖSSZEKEVERTEM ŐKET
// ─────────────────────────────────────────────────────────────────────────────
// A `PageSection` két, egymástól FÜGGETLEN dolgot ismer:
//
//   `alt`     — HÁTTÉR. `bg-bg-secondary` vagy semmi. VÁLTAKOZIK a lapon, hogy a
//               szekciók elkülönüljenek. Tisztán ritmus.
//   `surface` — FELÜLET: `machine` vagy `human`. Ez a márka állítása arról, hogy
//               amit látsz, gép csinálta vagy ember. Nem dekoráció.
//
// És a SEAM a MÁSODIKHOZ tartozik, nem az elsőhöz: a `surface-seam` a gép- és az
// ember-felület KÖZTI heg. Mérve 2026-09-23 — ez igazolja:
//
//   a négy ág-lapon NULLA seam van, pedig a hátterük végig váltakozik;
//   a `megoldasok` index-lapon KETTŐ, és pontosan ott, ahol `surface="human"`
//   kezdődik és véget ér (`page.tsx` 122 és 172).
//
// Ha a seam a háttér-váltakozáshoz tartozna, az ág-lapokon 5–6 seam volna. Nincs
// egy sem. Ez egyezik a 0.5 méréssel is („a négy tiszta lap egyike sem használ
// seamet"), és EZÉRT kellett a D7 döntés: az index-lap azért került az első
// falatba, mert nélküle a seam-számolás éles lapon bizonyítatlan marad.

/** A gép/ember felület — a márka állítása, nem stílus. A seam ennek a határa. */
export type Surface = 'machine' | 'human';

/** Egy szekció kiszámolt paraméterei. */
export type SectionPlan = {
  block: BlockInstance;
  /** HÁTTÉR-váltakozás. A `PageSection` `alt` propja. */
  alt: boolean;
  /** FELÜLET. A `PageSection` `surface` propja. */
  surface: Surface;
  /** Kell-e SEAM a szekció ELŐTT — felület-VÁLTÁSNÁL, nem háttér-váltásnál. */
  seamBefore: boolean;
  /** A `PageSection` `pad` propja, vagy `undefined` = a komponens alapértéke. */
  pad?: string;
  span: boolean;
  /** A blokk SAJÁT szakaszt visz → a renderelő nem csomagolja `PageSection`-be. */
  ownsSection: boolean;
  /** A blokk a MEGELŐZŐ szakasz belsejébe renderelődik. */
  inline: boolean;
};

/** TÍPUS-szintű `pad`/`span` alapértelmezések. Mérve a négy konzisztens lapról. */
const DEFAULTS: Record<string, { pad?: string; span?: boolean }> = {
  'solution-figure': { pad: 'pb-14 md:pb-16', span: true },
  'solution-cta': { pad: 'py-14 md:py-20', span: true },
  'solution-branch-cards': { span: true },
};

/**
 * Az EMBER-felületen álló típusok. Ma egy: az index-lap kártyarácsa.
 *
 * ⚠ Mérve 2026-09-23 (`megoldasok/page.tsx` 122): `<PageSection alt span
 * surface="human" seam>`. A négy ág-lapon egyetlen `surface="human"` sincs.
 */
const HUMAN_TYPES: ReadonlySet<string> = new Set(['solution-branch-cards']);

/**
 * A SAJÁT szakaszt vivő blokkok FIX háttere. Mérve: a `Proof`-ot minden lap
 * `alt` NÉLKÜL hívja (tehát sima), a `Faq`-ot MINDEN lap `alt`-tal.
 *
 * ⚠ ÉS EZEK NEM LÉPTETNEK a háttér-váltakozásban. Mérve mind az öt lapon: a
 * `Proof`/`Faq` után következő szekció háttere ott folytatódik, ahol a
 * `Proof`/`Faq` ELŐTTI abbahagyta. Ha léptetnének, mind az öt lap alja elmozdulna.
 */
const FIXED_ALT: Record<string, boolean> = {
  'solution-proof': false,
  'solution-faq': true,
};

/**
 * A lap szekció-terve.
 *
 * @param blocks a dokumentum blokkjai, SORRENDBEN
 * @param opts   `surfaceStart` — az első léptető szakasz háttere (mért lap-tulajdonság)
 *               `figureContinues` — az ábra ismétli-e az előző hátteret (mért)
 *               `humanTypes` — block types a template puts on the human surface in addition to the core's own
 *               (`tenant-extension-gaps` D4: a tenant's family pages put FAQ, "not included" and CTA there)
 */
export function planSections(
  blocks: readonly BlockInstance[],
  opts: { surfaceStart?: 'alt' | 'plain'; figureContinues?: boolean; humanTypes?: readonly string[] } = {},
): SectionPlan[] {
  const startAlt = (opts.surfaceStart ?? 'alt') === 'alt';
  const figureContinues = opts.figureContinues ?? true;
  const extraHuman: ReadonlySet<string> = new Set(opts.humanTypes ?? []);

  const plans: SectionPlan[] = [];
  // ⚠ ÁLLAPOT, nem index-paritás: az inline és a saját-szakaszos blokkok nem
  // léptetnek, tehát a háttér az indexből nem számolható ki.
  let nextAlt = startAlt;
  let previousAlt: boolean | undefined;
  // ⚠ A HERO GÉP-FELÜLET, ÉS NINCS A FOLYAMBAN — ezért innen indul a lánc, nem
  // `undefined`-ból. Mérve 2026-09-23 a dev-hoszton: az index-lapon PONTOSAN
  // 2 `<div class="surface-seam">` van (a kártyarács ELŐTT és UTÁN), az ág-lapokon 0.
  // `undefined`-dal indulva a kártyarács elé NEM kerülne heg, mert nem látnánk, hogy
  // előtte gép-felület volt — a lap tetején a felület jel nélkül fordulna emberre.
  let previousSurface: Surface | undefined = 'machine';

  for (const block of blocks) {
    const ownsSection = OWNS_SECTION_TYPES.has(block.type);
    const inline = block.layout?.inline ?? false;
    const surface: Surface = HUMAN_TYPES.has(block.type) || extraHuman.has(block.type) ? 'human' : 'machine';
    const defaults = DEFAULTS[block.type] ?? {};

    // A SEAM a FELÜLET váltásából jön. Az első szakasz elé soha nem kerül.
    const seamBefore = previousSurface !== undefined && previousSurface !== surface;

    let alt: boolean;
    if (inline) {
      // Nincs saját szakasza: a megelőzőben áll. Nem léptet, nem visz seamet.
      alt = previousAlt ?? startAlt;
      plans.push({ block, alt, surface, seamBefore: false, span: false, ownsSection: false, inline: true });
      continue;
    }

    if (block.type in FIXED_ALT) {
      // Fix háttér, és NEM léptet — l. `FIXED_ALT`.
      alt = FIXED_ALT[block.type];
    } else if (block.type === 'solution-figure' && figureContinues && previousAlt !== undefined) {
      // Az ábra az előző szakasz FOLYTATÁSA: ugyanaz a háttér, és nem léptet.
      alt = previousAlt;
    } else {
      alt = nextAlt;
      nextAlt = !nextAlt;
      previousAlt = alt;
    }

    plans.push({
      block,
      alt,
      surface,
      seamBefore,
      pad: block.layout?.pad ?? defaults.pad,
      span: block.layout?.span ?? defaults.span ?? false,
      ownsSection,
      inline: false,
    });
    previousSurface = surface;
  }

  return plans;
}

/**
 * Hány seam kerül a lapra. A 4.5 selftest és a kapuk ezt mérik.
 *
 * ⚠ A záró seam is beleszámol: ha a lap EMBER-felületen végződő szakasz után még
 * visz szakaszt, ott is van heg. Ezt a `seamBefore` már tartalmazza, mert a
 * VISSZATÉRÉST is felület-váltásnak látja.
 */
export const seamCount = (plans: readonly SectionPlan[]): number =>
  plans.filter((p) => p.seamBefore).length;
