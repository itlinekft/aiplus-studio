import type { Localized, BranchFigure } from '@/lib/blocks/types';
import type { FaqEntry, ProofBlock, SolutionDefinition } from '@/lib/blocks/types';
import type { TartalomKep } from './kep.ts';

// A MEGOLDÁS-CSALÁD BLOKK-PROPJAI — `solution-page-blocks` 1.1–1.2.
//
// Tézis: `openspec/changes/solution-page-blocks/design.md`, proposal „What Changes".
// Mérés:  `docs/knowledge/meresek/megoldas-csalad-2026-09-23.md` (slot-térkép)
//
// ─────────────────────────────────────────────────────────────────────────────
// ⚠⚠ A DOKUMENTUM EGYNYELVŰ — A PROPOK SIMA `string`-ek, NEM `Localized`
// ─────────────────────────────────────────────────────────────────────────────
// Tulajdonosi döntés 2026-09-23. A design „Open Questions" első pontja addig
// ELDÖNTETLEN volt („mérni kell"); a döntés: NYELVENKÉNT KÜLÖN FÁJL, a
// referencia-tár konvenciója szerint.
//
//   content/pages/megoldasok__<slug>.hu.json
//   content/pages/megoldasok__<slug>.en.json
//
// ⚠ A NYELV A FÁJLNÉVBEN ÁLL, a dokumentumban NINCS `locale` mező. Ez is a
// referencia-tárból jön (`content/lapok/*.{hu,en,de}.json`: egyik sem visz
// nyelv-mezőt), és nem esztétika: két helyen tárolva a nyelv elcsúszhat — egy
// `hu` fájl `"locale": "en"`-nel némán ROSSZ NYELVEN renderelne, és a hiba a
// tartalomban jelenne meg, nem a kapuban. Egy forrás van, a fájlnév.
//
// ⚠ AMIT ÁTVESZÜNK A REFERENCIA-TÁRBÓL, ÉS AMIT NEM. Átveszjük a FÁJL-
// konvenciót (nyelvenkénti fájl, `<szülő>__<slug>.<nyelv>.json`, nyelv-mező
// nélkül) és a blokk-alakot (`id`, `type`, `name`, `props`). NEM veszük át a
// magyar mezőneveket (`ut`, `sablon`): a `PageDocument` mezőnevei egy MÁR LEZÁRT
// change-ből (`block-model-foundation`) jönnek, átnevezni őket ennek a change-nek
// a hatókörén kívül esik.
//
// ⚠ AMIT EZ A DÖNTÉS MAGÁVAL HOZ: a két fájl SZERKEZETE elcsúszhat (egy blokk
// megvan `hu`-ban és hiányzik `en`-ből), amit a bilingvis alak szerkezetileg
// kizárt volna. Ezért kell hozzá PARITÁS-KAPU — l. `scripts/check-block-model.mjs`
// „nyelvi paritás" lépése. Enélkül a döntés néma tartalomvesztést engedne.
//
// ─────────────────────────────────────────────────────────────────────────────
// A PROPOK A MÉRT ADATALAKBÓL JÖNNEK, NEM ÚJRA VANNAK TALÁLVA
// ─────────────────────────────────────────────────────────────────────────────
// Minden prop-típus alatt ott a forrás-export (`src/data/megoldasok/*.ts`). A
// migrációs script (3.1) ezekbe képez; ha a prop-alak eltérne a forrás-alaktól, a
// képzés némán veszítene mezőt.
//
// ⚠ A NÉGY BILINGVIS PRIMITÍV (`Definition`, `Faq`, `Proof`, `BranchFigure`)
// `Localized`-ot vár, a dokumentum viszont sima stringet ad. A 2.1 taszk
// kimondja: „ezeket NE írd újra, csomagold." Ezért a lapos alakot RENDERELÉSKOR
// EMELJÜK a primitív alakjára — l. `lift.ts`. A primitívek API-ja nem változik,
// tehát minden MÁS hívási helyük érintetlen marad.
//
// ⚠ A CÍM MINDEN BLOKKON PROP, nem modul-szintű konvenció. Ez a change egyik oka:
// a családban a cím HÁROMFELÉ sodródott (`heading` 3×, `h1` 3×, `headings` 1×), és
// ezen felül öt szekciónkénti cím-slot élt. Egy `title?` propként ez egyetlen,
// kereshető hely.
//
// ⚠ A `meta` NEM BLOKK. A mérés kilenc közös slotot talált, de a `meta` a lap
// SEO-ja: a `PageDocument.seo` mezőjébe megy (4.4 taszk), nem a blokk-tömbbe.
// Blokként a lap címe a szekciók KÖZÉ kerülhetne, ahol a `generateMetadata` nem
// látja. Ezért a kilenc mért slotból NYOLC lesz blokk-típus.

/**
 * A `Localized` mezők LAPOS tükre: minden nyelvi levél `string` lesz.
 *
 * ⚠ TÍPUSSZINTŰ tükör, nem futásidejű átalakítás. Azért van, hogy a lapos alak ne
 * külön, kézzel karbantartott típus legyen: ha a `BranchFigure` új mezőt kap, a
 * lapos alak MAGÁTÓL követi, és nem csúszik szét tőle.
 */
export type Flat<T> = T extends Localized
  ? string
  : T extends readonly (infer U)[]
    ? readonly Flat<U>[]
    : T extends object
      ? { readonly [K in keyof T]: Flat<T[K]> }
      : T;

/** Minden megoldás-blokk közös, elhagyható címe. L. a fájl fejlécét. */
export type BlockTitle = {
  /** A szekció címe. Elhagyható: van szekció, aminek nincs kiírt címe. */
  title?: string;
};

/** `definition` — a lap nyitó meghatározása. Forrás: `export const definition`. */
export type SolutionDefinitionProps = BlockTitle & {
  def: Flat<SolutionDefinition>;
  /** Az index-lapon `true` — a geo-állítást is kiírja. Forrás: a `withGeo` JSX-prop. */
  withGeo?: boolean;
};

/**
 * KIEMELT ZÁRÓ MONDAT egy próza-szekció alatt, `border-l-2` sávval.
 *
 * ⚠ MÉRÉS EMELTE BE, 2026-09-23, tartalomvesztés UTÁN. A `BranchSection` harmadik
 * mezője (`emphasis`) csak EGY helyen áll — `gyartoszoftver.build` —, ezért az első
 * migráció `{heading, paragraphs}`-ként olvasta a szekciót, és a 181 karakteres
 * záró mondat NÉMÁN eltűnt. Nem a `tsc` és nem a golden találta meg (a goldeneket
 * újrafényképeztem, tehát elfogadták a hiányt), hanem az i18n-baseline
 * érték-szintű összevetése.
 *
 * Ezért NEM csak a `build` viszi: aki próza-szekció, az viheti. Így ha a következő
 * lap a `situation` alá ír kiemelést, az nem esik ki.
 */
type ProseEmphasis = {
  emphasis?: string;
};

/** `situation` — „A helyzet" bekezdései. Forrás: `situation: Localized[]`. */
export type SolutionSituationProps = BlockTitle &
  ProseEmphasis & {
    paragraphs: readonly string[];
  };

/** `build` — „Amit építünk". Forrás: `build: Localized[]`. */
export type SolutionBuildProps = BlockTitle &
  ProseEmphasis & {
    items: readonly string[];
  };

/** `modules` — „Amit ide szoktunk beépíteni". Forrás: `modules: Localized[]`. */
export type SolutionModulesProps = BlockTitle & {
  items: readonly string[];
};

/**
 * `notIncluded` — „Ami nincs benne". A lap legerősebb szakasza.
 *
 * ⚠⚠ EGY ALAK, ÉS EZ IS TULAJDONOSI DÖNTÉS 2026-09-23. Mérve: négy lapon NÉGY
 * különböző tétel-markup —
 *
 *   `vallalatiranyitas`   `mt-6 lg:mt-0 border-l-2 border-accent pl-4`
 *   `gyartoszoftver`      `mt-8 border-l-2 border-accent pl-4`
 *   `agent-vezerelt…`     `mt-8 lg:mt-0 border-l-2 border-accent pl-6`
 *   `ugyviteli-rend`      NINCS szegély, `text-secondary`, `measure`
 *
 * A többségi alakra egységesítünk (akcentus-szegély, `pl-4`). ⚠ Ami láthatóan
 * változik: az `ugyviteli-rend` megkapja az akcentus-szegélyt, az
 * `agent-vezerelt-feluletek` `pl-6`-ja `pl-4` lesz (8px). Golden újrafelvétel
 * mindkettőre.
 */
export type SolutionNotIncludedProps = BlockTitle & {
  items: readonly string[];
  /**
   * Kereszt-hivatkozás egy másik lapra, a tételek UTÁN. Mérve egy lapon van
   * (`agent-vezerelt-feluletek` → `/kinek-nem-valo`).
   *
   * ⚠ HÁROM RÉSZ, nem egy string: a bevezető mondat, az ÚTVONAL és a hivatkozás
   * szövege. Egy stringgé olvasztva az útvonal a szövegbe ragadna, és a
   * locale-prefixet (`urlFor`) nem lehetne rátenni — az EN lapon HU útvonalra
   * mutatna.
   */
  crossLink?: {
    /** A hivatkozás előtti mondat. */
    lead: string;
    /** siteMap-útvonal, vezető `/`-rel. A renderelő `urlFor`-ral lokalizálja. */
    href: string;
    /** A hivatkozás látható szövege. */
    label: string;
  };
};

/**
 * Az eset státusza. MÉRVE 2026-09-23: négy modul definiálja, **bájtazonos
 * értékekkel** (`agent-vezerelt-feluletek`, `gyartoszoftver`, `tartalom-agentekkel`,
 * `ugyviteli-rend`), az ötödik (`vallalatiranyitas`) inline literál-unióként
 * ugyanezt a két értéket írja. A duplikáció valódi, az ÉRTÉKEK nem csúsztak szét —
 * ezért összevonható veszteség nélkül.
 */
/** ⚠ A TÍPUS ebből a tömbből származik — az ajtó választható-mező regisztere (`mezo-fa.ts`) is
 *  innen olvas, tehát egy új státusz nem sodródhat el a kettő között (`studio-door-1-7` D3). */
export const CASE_STATUSES = ['delivered', 'quoted'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

/**
 * Egy eset. ⚠ A STÁTUSZ SOHA NEM ELHAGYHATÓ: „a leszállítva és az ajánlatig jutott
 * megkülönböztetése a hitelesség ára" (`00-dontesek.md` §1, §7). Ügyfélnév sehol —
 * az esetet CÉGTÍPUS azonosítja.
 *
 * ⚠ EZ A KANONIKUS ALAK, ÉS ÖSSZEVON KÉT MÉRT, ELTÉRŐ ALAKOT. Mérve 2026-09-23:
 *
 *   3 modul:             `{ id, who, status, statusNote?, body }`
 *   `vallalatiranyitas`: `{ id, org, status, statusLabel, body }`
 *
 * A képzés, amit a migrációs script (3.1) naplóz és a 3.3 riport igazol:
 *   `org`         → `who`  — ugyanaz a fogalom (az eset ALANYA), más néven. A
 *                            `who` a többségi név, és általánosabb: az alany lehet
 *                            szerep is, nem csak szervezet.
 *   `statusLabel` → MARAD eset-mező, elhagyhatóan, a blokk-szintű `statusLabels`
 *                   pedig az ALAPÉRTELMEZÉS. L. lejjebb: ezt egy mérés kényszerítette
 *                   ki, az első feltevés HAMIS volt.
 *   `statusNote`  → marad eset-mező: ez SZABAD PRÓZA, nem a státusz címkéje.
 *
 * ⚠⚠ EGY FELTEVÉS, AMIT A MIGRÁCIÓ MEGDÖNTÖTT — 2026-09-23. Először úgy vettem
 * fel, hogy a címke KIZÁRÓLAG a blokk szintjén áll, mert „a címke a státuszból
 * SZÁRMAZIK", tehát egy státuszhoz egy címke tartozik. A migrációs script épp erre
 * tett egy őrt — és az ŐR BUKOTT: a `vallalatiranyitas` ugyanahhoz a
 * `delivered` státuszhoz KÉT címkét visz, `"leszállítva, élesben fut"` és
 * `"leszállítva"`. A blokk-szintű összevonás tehát tartalmat veszített volna:
 * az „élesben fut" egy MÉRT állítás arról az egy esetről, nem a státusz szinonimája.
 *
 * Ezért a mai alak: eset-szintű `statusLabel` FELÜLÍRJA a blokk-szintű
 * alapértelmezést. Mindkét mért forrás-alak veszteség nélkül képezhető bele.
 *
 * A tanulság ugyanaz, mint a `LineMark` `lcp`/`still` széthasításánál: egy
 * „szármaszik belőle, tehát elég egyszer tárolni" feltevés addig igaz, amíg valaki
 * nem ír a származtatott értékbe többletet. Az őr azért volt jó, mert MEGBUKOTT.
 */
export type SolutionCase = {
  id: string;
  /** Az elem nyelvfüggetlen kulcsa (`item-key.ts`, `studio-editor-fields` D5). */
  key?: string;
  /** CÉGTÍPUS és helyzet, soha nem cégnév. */
  who: string;
  status: CaseStatus;
  /**
   * A státusz címkéje CSAK ERRE AZ ESETRE. Ha megvan, felülírja a blokk-szintű
   * `statusLabels` alapértelmezést. L. a fenti ⚠⚠ bekezdést, miért kell.
   */
  statusLabel?: string;
  /** Szabad megjegyzés a státusz mellé. NEM a státusz címkéje. */
  statusNote?: string;
  body: string;
};

/** `cases` — az esetek, MINDIG státusszal. Forrás: `cases: BranchCase[]`. */
export type SolutionCasesProps = BlockTitle & {
  cases: readonly SolutionCase[];
  /**
   * Státusz → címke, ALAPÉRTELMEZÉSKÉNT. Az eset saját `statusLabel`-je felülírja.
   * Elhagyható: van lap, ahol minden eset a sajátját viszi.
   */
  statusLabels?: Partial<Record<CaseStatus, string>>;
};

/**
 * `figure` — az ábra. Forrás: `figure: BranchFigure`.
 *
 * ⚠ A `check:figures` 2/B szabálya érvényben marad: figure-szekción nincs
 * `surface="human"` (5.3 taszk).
 */
export type SolutionFigureProps = BlockTitle & {
  figure: Flat<BranchFigure>;
};

/** `proof` — mért számok, forrással. Forrás: `proof: ProofBlock`. */
export type SolutionProofProps = BlockTitle & {
  block: Flat<ProofBlock>;
};

/** `faq` — a kérdések. Forrás: `faq: FaqEntry[]`. */
export type SolutionFaqProps = BlockTitle & {
  items: readonly Flat<FaqEntry>[];
  /** Váltott felületen áll-e. Forrás: a `Faq` `alt` JSX-propja. */
  alt?: boolean;
};

/**
 * `cta` — a záró mondat.
 *
 * ⚠⚠ EGY ALAK, ÉS EZ TULAJDONOSI DÖNTÉS 2026-09-23. Mérve: a családban NÉGY
 * különböző CTA-markup élt ugyanerre a blokkra —
 *
 *   `vallalatiranyitas`  szakaszcím + `mt-8` bekezdés + hivatkozás
 *   `tartalom-agentekkel` `div.measure` + `<p>` + hivatkozás
 *   `gyartoszoftver`      `div.measure` + `text-lg` hivatkozás, `<p>` nélkül
 *   `agent-vezerelt…`     ugyanaz, `cta.hash`-ből
 *   `ugyviteli-rend`      KAMPÁNYSZÍNŰ GOMB
 *
 * A pixelre azonos megőrzés ezt NÉGY variánsként a dokumentumba írta volna — a
 * Studio szerkesztője pedig négy CTA-változatot kapott volna, mindenféle alap
 * nélkül, hogy melyiket válassza. Ez épp az, amit a blokk-modell megszüntetni
 * hivatott. Ezért a többségi alakra egységesítünk: `div.measure` + akcentusos
 * szöveg-hivatkozás.
 *
 * ⚠ AMI EZZEL LÁTHATÓAN VÁLTOZIK, és a 6.1-ben goldent kell újrafelvenni rá:
 * az `ugyviteli-rend` gombja szöveg-hivatkozás lesz, a `vallalatiranyitas`
 * elveszíti a CTA-szakaszcímét. A 6.1 „pixelre azonos" feltétele EZEKRE A LAPOKRA
 * kimondottan fel van oldva.
 *
 * ⚠ `hash` MEZŐ NINCS, mert nem kell: mérve mind a kettő `{label, hash}`-alakú
 * export `'#kapcsolat'`-ot visz, tehát a cél állandó. A migráció ŐRZI is ezt —
 * ha egyszer más értéket kap, a script elbukik, nem némán máshova mutat.
 */
export type SolutionCtaProps = BlockTitle & {
  text: string;
  /**
   * Vissza-hivatkozás az index-lapra, a CTA UTÁN. A renderelő a
   * `header.backToIndex`-ből tölti — mérve egy lapon van (`vallalatiranyitas`).
   */
  backToIndex?: string;
};

/**
 * `prose` — ÖNLEÍRÓ prózaszakasz: a címét a dokumentum adja, nem a típus.
 *
 * ⚠ EZ EGY TÍPUS, NEM HÁROM, ÉS MÉRÉS DÖNTI EL. Mérve 2026-09-23: az
 * `agent-vezerelt-feluletek` három extra szekciója — `operations`, `integrations`,
 * `measurement` — mind a `BranchSection = { heading, paragraphs }` alakot viszi,
 * BÁJTAZONOSAN, és a lap mindhármat ugyanúgy rendereli (`PageSection` + `h2` cím +
 * bekezdések). Három külön típus három NÉV volna ugyanarra, és a Studio
 * blokk-választója három azonos sort mutatna.
 *
 * ⚠ AKKOR MIÉRT KÜLÖN TÍPUS a `situation` és a `build`? Mert azok NEM önleírók: a
 * címük szekciónkénti cím-slot volt (`situationHeading`, `buildHeading`), a slot
 * maga pedig mind az öt lapon ott van, stabil jelentéssel. A `prose` az, aminek a
 * jelentését a SAJÁT címe adja — ezért egy típus elég belőle.
 *
 * A `tartalom-agentekkel` `publishLimit`-je is ide megy: `Localized[]`, cím nélkül
 * (a lapon egy másik szakasz belsejében áll), tehát `title` nélküli `prose`.
 */
export type SolutionProseProps = BlockTitle & {
  paragraphs: readonly string[];
  /** `studio-images` D1 — deklarált kép-slot (`TartalomKep`), a bekezdések után. */
  kep?: TartalomKep;
};

/**
 * `whySeparate` — „miért külön ág". Forrás: `whySeparate: Localized`, EGY lapon
 * mérve (`ugyviteli-rend`), ezért saját típus és nem a közös nyolcban.
 */
export type SolutionWhySeparateProps = BlockTitle & {
  text: string;
};

/**
 * `branch-cards` — az index-lap ág-kártyarácsa. Forrás: a `megoldasok/page.tsx`
 * `RuleCard` + `GlyphRow` rácsa, NEM egy data-export.
 *
 * ⚠ Ez a típus csak az `l3-index` sablonon engedélyezett. Azért kell, mert az
 * index-lap az EGYETLEN a falatban, ami `seam`-et és `surface="human"`-t visz — a
 * D7 döntés szerint épp ezért került be. Nélküle a D5 seam-invariánsa éles lapon
 * bizonyítatlan marad.
 */
export type SolutionBranchCardsProps = BlockTitle & {
  cards: readonly {
    /** Az elem nyelvfüggetlen kulcsa (`item-key.ts`, `studio-editor-fields` D5). */
    key?: string;
    /** A cél-útvonal, vezető `/`-rel: `/megoldasok/vallalatiranyitas`. */
    path: string;
    /**
     * A HELYZET-MONDAT — ez a kártya címe, `RuleCard as="h2"`-ként.
     * ⚠ Nem az ág neve: „az állítást a mondat viszi", a kategória csak tájékoztat.
     */
    situation: string;
    /** Az ág neve, a mondat ALATT, kisebb súllyal. */
    name: string;
    /** Egy bekezdés összefoglaló. */
    summary: string;
    /**
     * A termék JELE (`src/tenant/termek-jelek.ts`, `TERMEK_JELEK`): a sziluett a kártya fölött.
     * Zárt értékkészlet — ismeretlen érték esetén nincs jel. Ha van, a `cardGlyphs` ábráját váltja.
     */
    mark?: string;
  }[];
  /** A rács alatti záró bekezdés. Forrás: `solutionsIndexCopy.closing`. */
  closing?: string;
};

/**
 * `video` — rövid, lejátszható videók (a LinkedIn-re vágott egyperces kampány-videók).
 *
 * ⚠ A FÁJL `public/videos/` ALATT ÁLL, NEM az asset-tárban. Mérve 2026-10-03: az
 * `/api/assets` csak raszter-képet fogad (`ASSET_NAME_RE`, 4 MB plafon), az egész
 * fájlt memóriába olvassa, és NINCS Range-kezelése — egy mp4-ben ott nem lehetne
 * tekerni. A `public/` fájlt a Next/Vercel CDN Range-dzsel szolgálja ki.
 *
 * ⚠ A `src`/`poster` ÚTVONAL, nem próza: a Studióban nem szerkeszthető
 * (`NEM_SZERKESZTHETO_MEZOK`), különben egy elgépelés némán halott lejátszót adna.
 * The `youtube` link is the same kind of field: an address, not a sentence.
 */
export type SolutionVideoItem = {
  /** Az elem nyelvfüggetlen kulcsa (`item-key.ts`). */
  key?: string;
  /** Rövid átvezető a videó FÖLÖTT — a második videónál ez áll a kettő között. */
  intro?: string;
  /** A videó címe, a lejátszó alatt. */
  title: string;
  /** Egy mondat arról, mit mutat a videó. */
  caption?: string;
  /** `/videos/<név>.mp4` — H.264/AAC, `faststart` (a `moov` elöl). Optional when `youtube` is set. */
  src?: string;
  /**
   * The same video on YouTube (`https://youtu.be/<id>` or `https://www.youtube.com/watch?v=<id>`,
   * nothing after the id — `src/lib/youtube.ts`): then it plays from there, loaded only on the
   * visitor's click from youtube-nocookie.com (`src/components/YouTubeLejatszo.tsx`, the
   * `video-embed` spec). It wins over `src`. A link the parser rejects renders `src`, or no player.
   */
  youtube?: string;
  /** Előkép, `/videos/<név>.webp`. Enélkül a `preload="none"` üres dobozt mutatna. */
  poster?: string;
  /** A képkocka mérete. A `width`/`height` attribútumot adja, hogy a betöltés ne tolja el a lapot. */
  width: number;
  height: number;
};

export type SolutionVideoProps = BlockTitle & {
  /** Bevezető mondat a videók fölött. */
  lead?: string;
  videos: readonly SolutionVideoItem[];
};
