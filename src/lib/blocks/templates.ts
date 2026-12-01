import type { Localized, MagSzoveg } from '@/lib/blocks/types';
import type { PageOf } from './block-model.ts';
import type { BlockPropsByType } from './registry.ts';
import { TEMPLATE_KEY_PATTERN, isTemplateKey } from './template-key.ts';

// A SABLONOK — `solution-page-blocks` 1.0, 1.1, 1.3.
//
// Tézis: `block-model-foundation/design.md` D2 (a két tengely) és D6 (a kulcs alakja).
// Mérés:  `docs/knowledge/meresek/megoldas-csalad-2026-09-23.md`
//
// ─────────────────────────────────────────────────────────────────────────────
// MI EZ, ÉS MI NEM
// ─────────────────────────────────────────────────────────────────────────────
// A REGISZTER azt mondja meg, „mi LÉTEZIK" — globális, nyitott, egy sor per típus.
// A SABLON azt, „mi MEGENGEDETT ITT" — szűkít, és a sablon gazdájáé. A kettő
// szándékosan két fájl: a regisztert a fejlesztő mozgatja (új komponens született),
// az `allow`-t a sablon gazdája (mit szabad ezen a laptípuson). Egybeolvasztva
// minden új blokk-típus azonnal MINDEN lapon megjelenne.
//
// ⚠ AZ `allow` ITT ÁLL, A DOKUMENTUMBAN MÉGIS MEZŐ. A `PageDocument.allow` nem
// azért létezik, hogy a szerkesztő írja — hanem hogy a dokumentum ÖNMAGÁBAN
// validálható legyen, sablon-feloldás nélkül (block-model D2). A migrációs script
// az itteni listát ÍRJA BE a dokumentumba; ha a kettő elválik, a
// `check-block-model` kapu azt látja meg, nem a szerkesztő.

/**
 * A megoldás-lapok fejléc-mezői (1.3). Ezek NEM blokkok — l. a
 * `PageDocument.header` fejlécében, hogy miért.
 */
export type SolutionHeader = {
  /**
   * A lap NAGY nyitó sora. Forrás: a sodródott cím-konvenció — `heading` VAGY `h1`,
   * laponként más néven (l. 3.2 képzési riport).
   */
  title?: string;
  /**
   * A KULCSSZAVAS H1 — kicsi, mono, a nagy sor FÖLÖTT (`KeywordH1`).
   *
   * ⚠ MIÉRT KÜLÖN MEZŐ, ÉS MIÉRT NEM OLVAD A `title`-be. Mérve 2026-09-23: az
   * `agent-vezerelt-feluletek` MINDKETTŐT viszi, és KÉT KÜLÖN dolog:
   *   `h1`      → `<KeywordH1>` — ez a lap valódi `<h1>`-e, a vevő szava
   *   `heading` → sima `<p className="text-3xl…">` — a nagy nyitó mondat
   * A 3.2 taszk „egy cím-propra" képzése tehát itt VESZTENE: a kettő közül az
   * egyik eltűnne. És nem mindegy melyik — a kulcsszavas H1 a D2 döntés tárgya
   * (`solution-shell-realign` D2, `docs/knowledge/kereshetoseg.md` §3.7): az a sor
   * MARAD a lap `<h1>`-e mind az öt hívási helyen. Egybeolvasztva a D2-t vonnánk
   * vissza némán.
   */
  keywordTitle?: string;
  /** Fölcímke a H1 fölött. Forrás: `export const eyebrow`. */
  eyebrow?: string;
  /** Az ág neve, a morzsához. Forrás: `export const branchName`. */
  branchName?: string;
  /** Vissza-hivatkozás az index-lapra. Forrás: `export const backToIndex`. */
  backToIndex?: string;
  /**
   * A hero hátterének változata (`HeroBackdrop variant`). Mérve 2026-09-23: négy
   * ág-lap és az index `circuit`, az `agent-vezerelt-feluletek` `dashboard` („az
   * irányítópult-absztrakció a jobb üres hasábba ül").
   */
  backdrop?: 'circuit' | 'dashboard';
  /**
   * A termék NAGY jele a hero tetején (`src/tenant/termek-jelek.ts`, `TERMEK_JELEK`).
   * Zárt értékkészlet; ismeretlen érték esetén nincs jel.
   */
  mark?: string;
  /**
   * A NAGY nyitó sor `LineMark`-kal rajzol-e, vagy sima `<p>`.
   *
   * ⚠ MÉRVE, ÉS SODRÓDÁS: két lap visz `keywordTitle`-t, és MÁSKÉNT rendereli a nagy
   * sort. Az index-lap `LineMark as="p"`-vel (a vonal rajzol), az
   * `agent-vezerelt-feluletek` sima `<p className="… leading-[1.1]">`-vel (nincs vonal).
   * Szabályt nem lehet belőle csinálni — a két lap ugyanabban a helyzetben mást tesz —,
   * ezért mért mező. Alapértelmezés: `true`, mert az öt lapból négy rajzol.
   */
  titleAnimated?: boolean;
  /**
   * A hero LEDE-bekezdése, a `Definition` UTÁN. Mérve: csak az index-lap visz ilyet
   * (`solutionsIndexCopy.lede`).
   */
  lede?: string;
  /**
   * A hero FELHÍVÁSA — egy link a `Definition` (és a `lede`) alatt, ugyanarra a célra, mint a
   * lap alji `solution-cta` (`/#kapcsolat`). Elhagyható: nélküle a hero változatlan.
   *
   * ⚠ MIÉRT A FEJLÉCBEN, ÉS NEM EGY MÁSODIK `solution-cta` BLOKKBAN. A blokkok a hero UTÁN
   * állnak; a hero-ba csak a fejléc-mezők jutnak (a `Definition` az egyetlen kivétel, azt a
   * `Hero` emeli ki). A szöveg-benchmark (a marketing-tár
   * 2026-09-28-i mérése, J3) szerint a piac 4–11-szer, a termékek 3–8-szor kérnek; nálunk a lap alján egyszer.
   */
  cta?: string;
  /**
   * HOL INDUL A FELÜLET-VÁLTAKOZÁS ezen a lapon. `'alt'` (a többség) vagy `'plain'`.
   *
   * ⚠ MIÉRT DOKUMENTUM-MEZŐ, ÉS MIÉRT NEM A RENDERELŐ DÖNTI EL. A D5 azt mondja, a
   * felületet a renderelő számolja a blokk-típusból. MÉRVE 2026-09-23 ez NEM
   * teljesíthető: ugyanaz a típus laponként MÁS felületen áll.
   *
   *   slot           4 lapon      `ugyviteli-rend`
   *   situation      alt          plain
   *   cases          alt          plain
   *   notIncluded    plain        alt
   *   cta            alt          plain
   *
   * Az `ugyviteli-rend` FÁZISBAN INVERTÁLT az egész lapon — ez ugyanaz a sodródás,
   * amit a cím-konvenciónál is mértünk, csak a layout-héjon (a `megoldas-csalad`
   * mérés szerint az a lap „rossz héjon" van: `eoi/shared` `Section`).
   *
   * Szabály 2026-09-23: **a mai képet MEGTARTJUK.** Tehát a renderelő
   * determinisztikusan VÁLTAKOZTAT, a KEZDŐFÁZIS pedig lap-tulajdonság. Ezzel a 48
   * golden érvényben marad, és a 6.1 „pixelre azonos, frissített snapshot nélkül"
   * feltétele értelmezhető. Az ár: a D5 ennyiben enged — a fázis a dokumentumban áll.
   *
   * ⚠ KILÉPÉSI FELTÉTEL: ha a lapok felület-rendje egyszer egységesül (az öt lap egy
   * héjra kerül), ez a mező FELESLEGES lesz, és törölni kell. Addig NEM dísz: nélküle
   * öt lap képe elmozdul.
   */
  surfaceStart?: 'alt' | 'plain';
  /**
   * AZ ÁBRA-SZEKCIÓ LÉPTET-E a váltakozásban.
   *
   * ⚠ MÉRVE 2026-09-23, és négy lapon MÁSKÉNT, mint az ötödiken: négy lapon az ábra
   * MEGISMÉTLI az előző szekció felületét (vagyis vizuálisan annak folytatása), az
   * `agent-vezerelt-feluletek`-en viszont normálisan léptet. Az a lap az EGYETLEN,
   * amelyik tökéletes szigorú váltakozásban áll (A P A P A P A P A).
   *
   * Ez a mező tehát nem preferencia, hanem MÉRÉS. A két érték a két mért viselkedés.
   */
  figureContinues?: boolean;
  /**
   * A LAPRA MUTATÓ hivatkozás szövege, amit MÁS lapok használnak.
   * Forrás: `export const inboundLinkText` (1 lapon mérve).
   *
   * ⚠ Azért fejléc-mező és nem blokk: nem ezen a lapon RENDERELŐDIK. A lap
   * önmagáról mondja meg, hogyan hivatkozzanak rá — ez metaadat, mint a `seo`.
   */
  inboundLinkText?: string;
};

/**
 * Egy megoldás-lap dokumentuma: a LIVE regiszterhez kötött blokkok, plusz a
 * megoldás-család fejléc-mezői.
 */
export type SolutionPage = Omit<PageOf<BlockPropsByType>, 'header'> & {
  header?: SolutionHeader;
};

/**
 * `l2-solution` — az öt ág-lap sablonja (1.1).
 *
 * ⚠ A `solution-branch-cards` SZÁNDÉKOSAN NINCS BENNE: az az index-lap rácsa.
 * Ha itt engedve lenne, egy ág-lap kártyarácsot tehetne magára, és a rács a saját
 * szülőjére hivatkozna vissza — körkörös navigáció, amit semmi nem tilt.
 */
export const L2_SOLUTION_ALLOW = [
  'solution-definition',
  'solution-situation',
  'solution-why-separate',
  'solution-build',
  'solution-modules',
  'solution-prose',
  // 2026-10-03: termék-videó az ág-lapon (`termekek/adps`) — l. `SolutionVideoProps`.
  'solution-video',
  'solution-cases',
  'solution-not-included',
  'solution-figure',
  'solution-proof',
  'solution-faq',
  'solution-cta',
] as const;

/**
 * `l3-index` — a `megoldasok` index-lap sablonja (1.0).
 *
 * ⚠ MIÉRT VAN EGYÁLTALÁN INDEX-SABLON AZ ELSŐ FALATBAN. A D7 döntés: a négy tiszta
 * ág-lap egyike sem visz `seam`-et vagy `surface="human"`-t (mérve 2026-09-23),
 * tehát a D5 „a renderelő SZÁMOLJA a seamet" invariánsa éles lapon
 * BIZONYÍTATLAN maradna. Az index-lap mindkettőt viszi — ezért került be.
 *
 * ⚠ AZ `allow` ITT SZŰKEBB, ÉS EZ MÉRÉS, NEM ÍZLÉS. A `megoldasok/page.tsx` ma
 * négy tipizált tartalmi komponenst renderel: `Definition`, a `RuleCard`-rács,
 * `Proof`, `Faq`. Az ág-lapok szekcióit (`situation`, `build`, `cases`, …) az
 * index-lap nem használja, tehát nem is engedjük — különben a sablon azt állítaná,
 * hogy oda való, és az első szerkesztő be is tenné.
 *
 * ⚠ 2026-10-03: a `solution-video` bekerült — a `termekek` index-lap a termék-
 * videókat a kártyarács alatt mutatja. Ez sem ág-szekció, tehát a fenti érv áll.
 */
export const L3_INDEX_ALLOW = [
  'solution-definition',
  'solution-branch-cards',
  'solution-video',
  'solution-proof',
  'solution-faq',
] as const;

/**
 * `l4-content` — a „sima tartalmi lap" sablonja (`content-page-blocks` 1.2).
 *
 * ⚠ A KULCS MÉRÉSBŐL JÖN, nem most született: a `block-model-foundation` 0.1
 * (`docs/knowledge/meresek/laptipusok-2026-09-23.md`) tíz lapot talált ugyanazzal az
 * ujjlenyomattal, és ezt a nevet javasolta rájuk. Az első hét lap az oktatás- és az
 * open-source-ág.
 *
 * ⚠ AZ INDEX-LAPOK IS IDE TARTOZNAK. A két ág-index (`oktatas`, `open-source`) ugyanaz a
 * héj, egy kártya-szakasszal — külön index-sablon itt csak egy `allow`-t szűkítene,
 * amit semmi nem használ ki.
 */
export const L4_CONTENT_ALLOW = [
  'content-section',
  'content-cards',
  'content-items',
  'content-table',
  // `content-pages-wave2`: a `hogyan-dolgozunk` záró szakasza, saját keretben.
  'content-difference',
] as const;

/**
 * `l1-landing` — a FŐOLDAL sablonja (`landing-page-blocks` 1.2).
 *
 * ⚠ A KULCS A REFERENCIÁÉ: a referencia-tár `content/lapok/hu/landing.hu.json` fájlja ugyanígy
 * `sablon: "l1-landing"`, és a nyitólapot közönséges lap-dokumentumként, `landing` úttal
 * tartja. Az `l1` a hierarchia teteje — egy lap van belőle.
 *
 * A sorrend itt a SZERKESZTŐI engedély, nem a lap sorrendje: az a dokumentumé. A hero az
 * egyetlen kötött hely (első, és egyszer) — azt a renderelő méri (`planLanding`).
 */
export const L1_LANDING_ALLOW = [
  'landing-hero',
  'landing-metrics',
  'landing-evidence',
  'landing-workflow',
  'landing-persona',
  'landing-solutions',
  'landing-not-for-you',
  'landing-faq',
  'landing-about',
  'landing-contact',
] as const;

/**
 * `l5-explainer` — a magyarázó lapok héja (`content-pages-wave3` 1.2): hero a fejlécből,
 * váltakozó magyarázó szakaszok, GYIK (a megoldás-család `solution-faq`-ja), felhívás; plusz a
 * csatlakozó-lap és a kapcsolat-szakasz, amik ugyanezen a héjon állnak.
 */
export const L5_EXPLAINER_ALLOW = [
  'explainer-section',
  'solution-faq',
  'explainer-cta',
  'mcp-connector',
  'contact-section',
] as const;

/** `l5-materials` — a tudástár: egyetlen, kliens-oldalon szűrhető rács, saját lap-héjjal. */
export const L5_MATERIALS_ALLOW = ['materials-grid'] as const;

/** Egy sablon leírása. */
export type TemplateDefinition = {
  /** A kulcs — `l<1-9>-<név>`, l. `template-key.ts`. */
  key: string;
  /** Ember-olvasható címke. A hibaüzenetek és a Studio ezt nevezik meg. A mag szövege (`MagSzoveg`). */
  label: MagSzoveg;
  /** Az ENGEDÉLYLISTA. Ez kerül a dokumentum `allow` mezőjébe. */
  allow: readonly string[];
};

/**
 * A SABLONOK. ⚠ Ma kettő — mindkettő MÖGÖTT VALÓDI LAP VAN. A
 * `block-model-foundation` D6 szándékosan hagyta üresen a névtáblát: „aki ide
 * nevet ír anélkül, hogy egy lap tényleg használná, olyan taxonómiát fagyaszt be,
 * amit semmi nem cáfolhat." Ez a change az első hely, ahol ez megdől — az öt
 * ág-lap és az index-lap valódi kulcsot kap.
 */
export const TEMPLATES = {
  'l1-landing': {
    key: 'l1-landing',
    label: { hu: 'Főoldal', en: 'Home page' },
    allow: L1_LANDING_ALLOW,
  },
  'l2-solution': {
    key: 'l2-solution',
    label: { hu: 'Megoldás-ág', en: 'Solution branch' },
    allow: L2_SOLUTION_ALLOW,
  },
  'l3-index': {
    key: 'l3-index',
    label: { hu: 'Megoldás-index', en: 'Solution index' },
    allow: L3_INDEX_ALLOW,
  },
  'l4-content': {
    key: 'l4-content',
    label: { hu: 'Tartalmi lap', en: 'Content page' },
    allow: L4_CONTENT_ALLOW,
  },
  'l5-explainer': {
    key: 'l5-explainer',
    label: { hu: 'Magyarázó lap', en: 'Explainer page' },
    allow: L5_EXPLAINER_ALLOW,
  },
  'l5-materials': {
    key: 'l5-materials',
    label: { hu: 'Tudástár', en: 'Knowledge base' },
    allow: L5_MATERIALS_ALLOW,
  },
} as const satisfies Readonly<Record<string, TemplateDefinition>>;

/** A LÉTEZŐ sablon-kulcsok uniója. */
export type KnownTemplateKey = keyof typeof TEMPLATES;

/** A sablon-kulcsok futásidőben — a hibaüzenetek ezt sorolják fel. */
export const KNOWN_TEMPLATES: readonly string[] = Object.keys(TEMPLATES);

const LABEL = '[blocks.templates]';

/**
 * Egy sablon `allow`-listáját adja. ISMERETLEN kulcsra DOB.
 *
 * ⚠ MIÉRT DOB, és nem ad üres listát (D3: hangos hiba). Üres `allow` mellett a
 * `validatePage` MINDEN blokkot elutasítana — a hibaüzenet „ez a típus itt nem
 * engedélyezett" volna, tizenkétszer, és az igazi ok (elgépelt sablon-kulcs) meg
 * sem jelenne benne. A néma ág itt a rosszabb hibajelentés, nem a rosszabb
 * viselkedés.
 */
export function allowFor(key: string): readonly string[] {
  // A kulcs ALAKJÁT előbb mérjük: így az `l2solution` a kulcs-hibát kapja, nem
  // az „ismeretlen sablon"-t. Kettő közül a pontosabb hibát adjuk.
  if (!isTemplateKey(key)) {
    throw new Error(
      `${LABEL} érvénytelen sablon-kulcs: ${JSON.stringify(key)}. ` +
        `A várt alak: ${TEMPLATE_KEY_PATTERN} — például \`l2-solution\`.`,
    );
  }
  const template = (TEMPLATES as Readonly<Record<string, TemplateDefinition>>)[key];
  if (!template) {
    throw new Error(
      `${LABEL} ismeretlen sablon-kulcs: ${JSON.stringify(key)}. ` +
        `Ismert sablonok: ${KNOWN_TEMPLATES.join(', ')}.`,
    );
  }
  return template.allow;
}
