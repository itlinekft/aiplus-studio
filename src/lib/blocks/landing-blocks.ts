/**
 * A FŐOLDAL BLOKK-TÍPUSAI — `landing-page-blocks` 1.1.
 *
 * A főoldal tíz szakaszának szövege eddig négy helyen élt: a `messages/*.json`
 * katalógusban (`hero`, `metrics`, `workflow`, `persona`, `faq`, `about`,
 * `notForYouPage`), hat `src/data/*` modulban, és az `Evidence.tsx` `COPY`
 * literáljában. A Studio egyiket sem látta. Most egy dokumentum:
 * `pages/landing.<nyelv>.json`, `l1-landing` sablonnal — a referencia
 * (a referencia-tár `content/lapok/hu/landing.hu.json` fájlja, `sablon: l1-landing`)
 * ugyanígy tartja a nyitólapját: egy közönséges lap-dokumentumként, a `landing`
 * úttal, szakaszonként egy blokk-típussal.
 *
 * ⚠ MIÉRT SZAKASZONKÉNT SAJÁT TÍPUS, és miért nem a négy általános `content-*`:
 * a tíz szakasz tíz különböző elrendezés (számláló-rács, lépéssor, lenyíló
 * kérdések, idősor, űrlap). A `content-*` család egy szakasz-FOLYAMOT tud; ezek
 * közül egyiket sem. A típus itt a SZAKASZ ALAKJÁT nevezi meg — a szöveg a
 * dokumentumé.
 *
 * ⚠ A SZÁMOK SZÖVEGKÉNT állnak (`value`, `to`, `from`). A Studio mező-fája a
 * számot „technikai", nem szerkeszthető levélként mutatja (`mezo-fa.ts`) — a
 * főoldal mért számai viszont tartalom, a szerkesztőnek át kell tudnia írni őket.
 * A renderelő parszolja, és nem-szám értékre DOB a blokk-azonosítóval
 * (`landingNumber`), nem rajzol `NaN`-t.
 */
import type { KapcsolatBovites } from '../urlap/mezok.ts';
import type { TartalomKep } from './kep.ts';

/**
 * Egy szöveg, a közepén kiemelt szakasszal (`tx__key`).
 *
 * ⚠ `highlight`, NEM `key`: a `key` a tár fenntartott elem-kulcs mezője (`item-key.ts`,
 * `KEY_FIELD`), a Studio nem-szerkeszthetőnek mutatja — a kiemelt szám így zárolt lett volna.
 * Mérve 2026-09-26, a `check:horgony` H7-je fogta el.
 */
export type KeySplit = { before: string; highlight: string; after: string };

export type LandingHeroProps = {
  /** A keresők H1-e (`KeywordH1`), kicsiben. */
  h1: string;
  /** A nagy hitvallás-mondat első fele — az LCP-elem. */
  tagline1: string;
  /** A második fele, akcentus-színnel. */
  tagline2: string;
  subtitle: string;
  beliefs: { key: string; text: string }[];
  cta: string;
};

export type LandingMetricsProps = {
  heading: string;
  tagline: string;
  items: {
    key: string;
    /** Egész szám, szövegként (l. a fejlécet). */
    value: string;
    suffix: string;
    label: string;
    /** A kézírásos karika — a sor legerősebb állítása. */
    circled?: boolean;
  }[];
};

/** Egy számláló-kártya az `evidence` szakaszban. */
export type EvidenceMetric = { key: string; k: string; u: string; to: string; from?: string };

export type LandingEvidenceProps = {
  heading: string;
  lead: string;
  systems: { key: string; title: string; body: string }[];
  ops: {
    heading: string;
    intro: string;
    cards: EvidenceMetric[];
    weeklyLabel: string;
    /** Gépi adat (mono): a heti rendelésszámok, `·`-tal elválasztva. */
    weekly: string;
    weeklyNote: string;
    accuracy: KeySplit;
    errors: string;
  };
  price: {
    heading: string;
    intro: string;
    cases: { key: string; title: string; industry: string; rows: { key: string; label: string; value: string }[] }[];
    rate: KeySplit;
    claim: string;
  };
};

export type LandingWorkflowProps = {
  heading: string;
  keyMessage: string;
  steps: { key: string; title: string; description: string; note?: string }[];
  photo: { alt: string; caption: string };
  figure: {
    alt: string;
    before: string;
    now: string;
    spec: string;
    build: string;
    bottleneck: string;
    caption: string;
  };
  paradigmShift: string;
  moreLink: string;
};

export type LandingPersonaProps = {
  heading: string;
  /** `href`: belső út (`/megoldasok`), opcionális `#horgony`-nyal, vagy csak `#horgony`. */
  options: { key: string; href: string; label: string; description: string }[];
  secondaryLinks: { key: string; href: string; label: string }[];
  bypass: string;
};

export type LandingSolutionsProps = {
  heading: string;
  /** `href`: a megoldás-ág belső útja — a glifa-sort is ez választja ki (`cardGlyphs`). */
  cards: { key: string; href: string; situation: string; build: string; name: string }[];
};

export type LandingNotForYouProps = {
  heading: string;
  lede: string;
  items: { key: string; heading: string }[];
  moreLink: string;
};

export type LandingFaqProps = {
  heading: string;
  /** `a`: a `richText` jelölést viheti (link, kiemelés). */
  items: { key: string; q: string; a: string }[];
};

export type TimelineItem = {
  key: string;
  label: string;
  title: string;
  detail?: string;
  /** A cég szünetelő szakasza — más jelölést kap. */
  dormant?: boolean;
  /** Forrás-jegyzet (MÉRT / DIKTÁLT) — nem renderelődik, a szerkesztőnek szól. */
  source: string;
};

export type LandingAboutProps = {
  heading: string;
  /**
   * A három bekezdés, `**kiemelés**` jelöléssel (`bold`). NEVESÍTVE, nem tömbként: a
   * három MÁS alakú — a `lead` kiemelése `tx__key`, a `claim` tinta-színű, félkövér —,
   * tehát egy negyedik bekezdésnek nem lenne helye, egy törölt pedig a hangsúlyt vinné el.
   */
  lead: string;
  body: string;
  claim: string;
  setMention?: string;
  setLinkLabel?: string;
  setLinkHref?: string;
  partners: string;
  timelineHeading: string;
  timeline: TimelineItem[];
};

/**
 * A kapcsolat-szakasz: CSAK a címsora a főoldalé.
 *
 * ⚠ A többi (telefon, e-mail, cégadatok, az űrlap feliratai, a „hol dolgozunk" blokk)
 * SZÁNDÉKOSAN a katalógusban és a `geo.ts`-ben marad: ugyanazt a `Contact` komponenst a
 * `/kapcsolat` lap is rendereli, a lábléc is ezekből a kulcsokból él, és egy telefonszám,
 * ami a főoldalon más, mint a kapcsolat-lapon, hiba — nem szerkesztői szabadság.
 *
 * `first-tenant-fixes` (D1, D6): a blokk hordozhat űrlapot (`urlap`: mezők a zárt listából +
 * adatkezelési link) és kapcsolattartókat — ezek a blokké, mert lapról lapra mások lehetnek.
 */
export type LandingContactProps = {
  heading: string;
  /**
   * An image slot a THEME may declare (`tema.ts` `kepMintak`, the preset does): the core declares none
   * here, because the renderer is the tenant's and an older copy would not draw it.
   */
  kep?: TartalomKep;
} & KapcsolatBovites;
