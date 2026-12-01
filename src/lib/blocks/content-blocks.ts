// A TARTALMI LAP BLOKK-PROPJAI — `content-page-blocks` 1.1.
//
// Tézis: `openspec/changes/content-page-blocks/design.md` D2–D4.
// Mérés:  a hét lap (`oktatas` ×4, `open-source` ×3) `page.tsx`-e, 2026-09-25, `dev` `97a6fc5`.
//
// ─────────────────────────────────────────────────────────────────────────────
// ÁLTALÁNOS BLOKKOK, NEM LAP-BLOKKOK
// ─────────────────────────────────────────────────────────────────────────────
// A megoldás-család blokkjai egy család SLOTJAIT nevezik meg (`solution-situation`,
// `solution-cases`). Ez a négy típus ALAKOT nevez meg: próza-folyam, link-kártyák,
// megnevezett tételek, táblázat. Mérve a hét lapon minden szakasz e négy alak egyike —
// és a `laptipusok-2026-09-23.md` mérése szerint a `111000` család másik lapjai is
// ezekből állnak, tehát a 2. hullám erre épülhet.
//
// ⚠ A DOKUMENTUM EGYNYELVŰ, a propok sima `string`-ek (l. `solution-blocks.ts` fejléce —
// ugyanaz a tulajdonosi döntés, nyelvenkénti fájl).
//
// ⚠ MINDEN OBJEKTUM-TÖMB ELEME `key`-t VISEL (`item-key.ts`). A nyelvi igazítás ezen
// párosít; a `check:lap-szerkezet` `H2`/`H3` méri.
import type { TartalomKep } from './kep.ts';

/**
 * Egy bekezdés SZERKESZTŐI szerepe. NEM CSS-osztály: a renderelő képezi osztályra.
 *
 * Mérve hat alak a hét lapon, mindegyik szándékos (a lapok kommentje indokolja):
 *   `lead`       — a szakasz nyitó állítása, nagyobb betűvel           (`text-lg`)
 *   `body`       — folyószöveg, halványabb színnel                      (`text-text-secondary`)
 *   `muted-lead` — nagyobb betű, halványabb szín                        (`text-lg text-text-secondary`)
 *   `claim`      — kiemelő sávos állítás                                (`border-l-2 border-accent pl-4`)
 *   `claim-lead` — kiemelő sáv, nagyobb betűvel
 *   `aside`      — félre-megjegyzés, kis betűvel                        (`text-sm text-text-secondary`)
 *   `plain`      — tinta-színű törzs, a mért szám mondata               (`leading-relaxed`)
 *   `note`       — a szakasz záró megjegyzése kiemelő sávval; a `claim`-mel azonos
 *                  alak, de TÁVOLABB ül az előző bekezdéstől (`mt-6`, nem `mt-4`) —
 *                  `content-pages-wave2`, mérve a `hogyan-dolgozunk` hat szakaszán
 */
export type ContentTone = 'lead' | 'body' | 'muted-lead' | 'claim' | 'claim-lead' | 'aside' | 'plain' | 'note';

/**
 * MÉRT MARGÓ-KIVÉTEL egy törzs-elemre (`content-pages-wave2`). A margót a renderelő számolja
 * (`bodyMargins`); ez felülírja, ahol a kézzel írt lap eltért a szabálytól. Ugyanaz az adósság,
 * mint a `layout.leadGap`: CSAK a migráció írja, a Studio nem kínálja fel.
 */
type Gap = { gap?: string };

/** Egy számozott sor. Cím nélkül a sor egyetlen nagyobb bekezdés (kérdés-lista). */
export type NumberedItem = { key: string; title?: string; body: string; output?: string };

/** A törzs-folyam egy eleme. A `kind` ZÁRT: ismeretlen értékre a renderelő DOB. */
export type ContentBodyItem = Gap &
  (
    /** `emphasisStyle: 'ink'` — a `**kiemelés**` tinta-színű, félkövér (`folytonossag`). */
    | { key: string; kind: 'p'; tone: ContentTone; text: string; emphasisStyle?: 'ink' }
    /** Összeálló lánc (`ol`, a lépések közt nyíl). Mérve: a képzés-lap metodológiája. */
    | { key: string; kind: 'chain'; steps: string[] }
    /** Felhívás a főoldal kapcsolat-szekciójára (`/#kapcsolat`). A cél RÖGZÍTETT, nem mező. */
    | { key: string; kind: 'cta'; label: string }
    /**
     * Kereszthivatkozás egy másik lapra. A `href` nyelv nélküli útvonal (`urlFor` képzi).
     *
     * `inbound: true` — a felirat a CÉL lapé (`inboundLinkText`), nem ezé: ugyanaz a mondat
     * minden lapon, ami oda mutat, és a cél szerkesztője írja át (`inbound-link.ts`).
     */
    | { key: string; kind: 'link'; href: string; label: string; inbound?: undefined }
    | { key: string; kind: 'link'; href: string; inbound: true; label?: undefined }
    /** Számozott sor — a SORREND a tartalom. `meta: 'muted'` a szám és a felirat halványabb színe. */
    | { key: string; kind: 'numbered'; items: NumberedItem[]; outputLabel?: string; meta?: 'muted' }
    /** Megnevezett tételek (cím + bekezdés), a `content-items` alakjával, egy szakaszon belül. */
    | { key: string; kind: 'items'; items: { key: string; name: string; body: string }[] }
    /**
     * Kódból rajzolt ábra. A `figure` a rajzolót választja; a `labels` az ábra összes felirata.
     * ⚠ A szerkezet (hány sáv, hány elem) a rajzolóé — a Studio a feliratokat írhatja át.
     */
    | { key: string; kind: 'figure'; figure: 'phase-exits' | 'handover-boundary'; labels: Record<string, unknown> }
    /** Tagadás + alternatíva párok (`kinek-nem-valo`): cím, törzs, és a kiemelt „helyette". */
    | { key: string; kind: 'entries'; items: { key: string; heading: string; body: string; instead: string }[] }
  );

export type ContentBodyKind = ContentBodyItem['kind'];

/** A zárt `kind`-készlet futásidőben — a renderelő és a selftest ezt méri. */
export const CONTENT_BODY_KINDS: readonly ContentBodyKind[] = [
  'p',
  'chain',
  'cta',
  'link',
  'numbered',
  'items',
  'figure',
  'entries',
];

/**
 * A `Difference` szakasz (`hogyan-dolgozunk` vége, ember-felületen) — `content-pages-wave2`.
 * Saját keretben renderel (varrat + `surface-human` + varrat), nem `PageSection`-ben, és a
 * háttér-váltakozásba nem számít bele. A két oszlop RÖGZÍTETT: a múlt és a mi módszerünk.
 */
export type ContentDifferenceProps = {
  heading: string;
  lede: string;
  lede2: string;
  columns: {
    key: string;
    side: 'past' | 'ours';
    title: string;
    description: string;
    bullets: string[];
    modelLabel: string;
  }[];
  /** A két oszlop dimenziói: ugyanaz a sor, a múlt és a mi válaszával. */
  dimensions: { key: string; label: string; old: string; new: string }[];
  ladder: {
    heading: string;
    humanLabel: string;
    /** A „mi itt vagyunk" jelvény a saját fokon. */
    sajatJelveny?: string;
    aheadBadge: string;
    levels: { key: string; ai: string; human: string; tooltip: string; current?: boolean; ahead?: boolean }[];
    closing: string;
  };
};

/** `content-section` — címmel bevezetett próza-folyam. */
export type ContentSectionProps = {
  title?: string;
  body: ContentBodyItem[];
  /** `studio-images` D1 — deklarált kép-slot (`TartalomKep`), a törzs után. */
  kep?: TartalomKep;
};

/** `content-cards` — link-kártyák egy rácsban (a két index-lap „Három irány"-a). */
export type ContentCardsProps = {
  title?: string;
  /**
   * A kártya kiemelő színe hoverre. ⚠ MÉRT, nem ízlés: az `open-source` ág kártyái
   * `campaign` színt és `eoi-card-hover`-t visznek, az `oktatas` ágé `accent`-et
   * (design D4). Alapérték: `accent`.
   */
  accent?: 'accent' | 'campaign';
  cards: { key: string; href: string; title: string; summary: string }[];
};

/** `content-items` — megnevezett tételek, sorszám nélkül (a képzés-lap öt közönsége). */
export type ContentItemsProps = {
  title?: string;
  items: { key: string; name: string; body: string }[];
};

/**
 * `content-table` — az eszköz-táblázat.
 *
 * ⚠ AZ URL NEM MEZŐ. A GitHub- és az npm-cím a `slug`-ból és az `npmPackage`-ből épül
 * a renderelőben — így egy sor nem hivatkozhat rossz repóra (a törölt
 * `src/data/openSource.ts` `repoUrl()`/`npmUrl()` szabálya, átvéve).
 */
export type ContentTableProps = {
  /** A táblázat csoport-címkéje (`aria-label`). */
  label: string;
  /** Az oszlop-fejlécek, sorrendben: eszköz, mit csinál, hol nézhető meg. */
  columns: string[];
  /** A repók közös gyökere (`https://github.com/<gazda>`); a sor URL-je `<repoBase>/<slug>`. */
  repoBase: string;
  rows: { key: string; name: string; what: string; slug: string; npmPackage?: string }[];
};

/**
 * A tartalmi lap fejléc-mezői — a hero. NEM blokk (l. `PageDocument.header`).
 */
export type ContentHeader = {
  /** A kulcsszavas H1 (`KeywordH1`) — ha van, a nagy sor `p`, különben a nagy sor a `h1`. */
  keywordTitle?: string;
  /** A nagy nyitó sor (`LineMark`). */
  title: string;
  /** A hero háttere (`HeroBackdrop variant`). Mérve: `oktatas` → `streams`, `open-source` → `lattice`. */
  backdrop: 'network' | 'streams' | 'circuit' | 'dashboard' | 'lattice' | 'stations';
  /** A háttér igazítása (`preserveAspectRatio`). Mérve: az `open-source` ág `xMaxYMin`. */
  backdropAlign?: string;
  /**
   * A nagy sor tördelhet-e (`LineMark wrap`). Alapérték `true`.
   * ⚠ MÉRT SODRÓDÁS (design D4): a `kutatas-fejlesztes` `wrap` nélkül hívja.
   */
  titleWrap?: boolean;
  /** A hero kiemelt állítása a cím alatt. Mérve: csak az `eszkozok` lapon. */
  callout?: string;
  /** A kiemelt állítás dátumozott megjegyzése („Ellenőrizve …"). */
  calloutNote?: string;
  /** Második cím a hero-ban, a bevezető fölött (`h2`). Mérve: `folytonossag`. */
  subheading?: string;
  /**
   * A hero bevezető bekezdései a cím alatt (`content-pages-wave2`). Margó: az első `mt-8`, a
   * többi `mt-4`; `subheading` mellett mind `mt-6`.
   */
  intro?: { key: string; tone: ContentTone; text: string; emphasisStyle?: 'ink' }[];
  /**
   * A mondat, amivel MÁS lapok erre a lapra mutatnak (`link` `inbound: true`). A megoldás-lapok
   * fejléce ugyanezt a mezőt viszi.
   */
  inboundLinkText?: string;
};
