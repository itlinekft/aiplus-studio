import { Figure, StylizedSurface, Arrow } from './primitives';

// Az /email-rendelesfeldolgozas hero ábrája — a brief §9 koncepciója (Andris).
// Terv és az elvetett alternatívák: openspec/changes/eoi-hero-abra/design.md
//
// MIT ÁLLÍT. „Rendezetlen levelek érkeznek, sokan; ami emberhez ér belőlük, az egy
// rendezett tétel és egy döntés."
//
// MIÉRT PONT EZT. Az oldal már sűrű, és három dolgot NEM mondhat el ez az ábra, mert
// más elem jobban mondja:
//   · szám       → a StatGrid közvetlenül fölötte kiírja (1082 · 1 · 80,6% · 0)
//   · időarány   → a FlowCompare két szekcióval lejjebb PONTOSAN ezt csinálja
//   · a levél    → a LetterAndApproval mutatja, és ott bizonyíték, itt illusztráció lenne
// Marad a szűrés maga — az egyetlen, amit semmi más nem mutat meg, és pont a §9 üzenete.
//
// AMI SZÁNDÉKOSAN HIÁNYZIK:
//   · reject-gesztus. Két egyenrangú gomb azt állítaná a kimenetek arányáról, amit a mért
//     80,6% nem támaszt alá. Egy gesztus áll ott: hogy VAN döntés, és hogy EGY.
//   · felirat és szám a felületen. A StylizedSurface doksija tiltja — „a sorok RITMUS";
//     amint olvasható lesz, állítás lesz arról, mi van a termékben.
//   · mozgás. A hero H1-e az LCP-elem (brief §7, mozgáskatalógus 00/02).

export type EmailFunnelLabels = {
  /** Egész mondat: mit állít az ábra. Ez megy az aria-label-be. */
  alt: string;
  letters: string;
  item: string;
  decision: string;
  caption: string;
};

const W = 580;
const H = 158;   // a feliratok kikerültek HTML-be, a rajz ennyi

// ⚠ SZÍNVÁLASZTÁS — MÉRVE, nem ízlés. A rajz eredetileg `--color-border`-ből jött
// (#2a2a3e), ami a #16161c alapon **1,29:1**. A WCAG 1.4.11 az információt hordozó
// grafikus elemre 3:1-et követel, tehát ez bukta — miközben a `check:figures` ZÖLDEN
// átengedte, mert szövegkontrasztot mér, keretvonal-kontrasztot nem.
// A `--color-text-muted` (#7e7e91) ugyanezen az alapon **4,53:1**, ezért az áll itt.
// Se a töredékek, se a tölcsér nem dekoráció: a tömeg és a szűkülés MAGA az állítás.
//
// ⚠ A `StylizedSurface` kerete és nem-akcentus sorai továbbra is `--color-border`-ből
// jönnek — az a megosztott primitív, nem ez a fájl. Jelentve, külön döntést kér.

// ── Bal zóna: a rendezetlen levelek ────────────────────────────────────────
const COLS = 4;
const ROWS = 3;
const ENV_W = 46;
const ENV_H = 30;
const BLOCK_GAP_X = 12;
const BLOCK_GAP_Y = 46;
const ZONE_A_X = 10;
const ZONE_A_Y = 26;

// ⚠ ELSŐ VERZIÓ: szövegtömbök álltak itt, rongyos jobb széllel. Olvasható volt, de
// A tulajdonos észrevétele áll: BORÍTÉK egyértelműbb. Egy szövegtömb sokféle lehet, egy
// boríték egy dolog — és a lap első mondata amúgy is az e-mailről szól.
//
// A rendezetlenséget most a DŐLÉS hordozza, nem a rongyos szél: a borítékok kicsit
// elfordulva állnak, mint egy halom. A szögek RÖGZÍTETT sorozatból jönnek, nem
// Math.random()-ból — véletlennel az ábra minden buildnél mást rajzol, és egy vizuális
// diff soha nem tudja megkülönböztetni a valódi változást a zajtól.
const ENV_TILT = [-5, 3, -2, 6, -4, 1, 4, -6, 2, -3, 5, -1];

// A levélmező tényleges befoglalója — ebből indulnak a tölcsér vonalai, hogy a
// szűkülés a levelektől a felületig VEZESSEN, ne a levegőben lógjon.
const ZONE_A_RIGHT = ZONE_A_X + COLS * (ENV_W + BLOCK_GAP_X) - BLOCK_GAP_X + 14;
const ZONE_A_TOP = ZONE_A_Y - 8;
const ZONE_A_BOTTOM = ZONE_A_Y + (ROWS - 1) * BLOCK_GAP_Y + ENV_H + 8;

// ── Jobb zóna ──────────────────────────────────────────────────────────────
// ⚠ A felület függőleges KÖZEPE egybeesik a levélmezőével — enélkül a tölcsér
// féloldalas lett: a felső vonal 38 egységet esett, az alsó hármat, és a rajz nem
// szűkülésnek látszott, hanem két véletlen átlónak. Mérve a renderelten.
const SURFACE_H = 88;
const SURFACE = {
  x: 300,
  y: Math.round((ZONE_A_TOP + ZONE_A_BOTTOM) / 2 - SURFACE_H / 2),
  width: 176,
  height: SURFACE_H,
};
const CHECK_CX = 544;
const CHECK_CY = SURFACE.y + SURFACE.height / 2;

// A három zóna vízszintes közepe a viewBox szélességének százalékában — a HTML-feliratok
// ebből igazodnak, tehát a rajz és a felirat együtt mozog, ha a geometria változik.
const ZONE_LABEL_X = [
  ((ZONE_A_X + (COLS * (ENV_W + BLOCK_GAP_X) - BLOCK_GAP_X) / 2) / W) * 100,
  ((SURFACE.x + SURFACE.width / 2) / W) * 100,
  (CHECK_CX / W) * 100,
];


export default function EmailFunnel({ labels }: { labels: EmailFunnelLabels }) {
  return (
    <Figure
      alt={labels.alt}
      width={W}
      height={H}
      caption={
        <>
          {/* ⚠ A zóna-feliratok HTML-ben állnak, NEM az SVG-ben. Mérve 375 px-en: az
              SVG-be írt 13 px-es szöveg a viewBox-szal együtt zsugorodik, és ~6 px-en
              olvashatatlan. A HTML-szöveg mérete független a viewBox-tól.

              ⚠ És KÉT elrendezés kell, nem egy. Mérve ugyanott: három, zónához igazított
              felirat 343 px-en egymásba ér, és a harmadik levágódik a jobb szélen. Kis
              képernyőn ezért folyószöveg nyíllal — ott a sorrend hordozza az igazítást,
              amit a pozíció nem tud. */}
          <p className="sm:hidden mb-3 text-[11px] text-text-secondary">
            {labels.letters} <span aria-hidden="true">→</span> {labels.item}{' '}
            <span aria-hidden="true">→</span> {labels.decision}
          </p>
          <div className="hidden sm:block relative h-5 mb-3" aria-hidden="true">
            {ZONE_LABEL_X.map((left, i) => (
              <span
                key={left}
                className="absolute whitespace-nowrap text-xs text-text-secondary tracking-wide"
                // Az utolsó felirat a jobb SZÉLHEZ igazodik, nem a zóna közepéhez: a
                // döntés-jel amúgy is a rajz jobb végén ül, középre húzva viszont
                // kilógna a keretből.
                style={
                  i === ZONE_LABEL_X.length - 1
                    ? { right: 0 }
                    : { left: `${left}%`, transform: 'translateX(-50%)' }
                }
              >
                {[labels.letters, labels.item, labels.decision][i]}
              </span>
            ))}
          </div>
          {labels.caption}
        </>
      }
    >
      {/* ── A levelek: tizenkét boríték, mindegyik kicsit másképp dőlve.
             Tizenkettő nem darabszám-állítás — a mennyiséget „beérkezett levél"
             bontásban nem mértük, csak rendelésben. Ritmus, nem adat. */}
      {ENV_TILT.map((tilt, i) => {
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        const bx = ZONE_A_X + col * (ENV_W + BLOCK_GAP_X);
        const by = ZONE_A_Y + row * BLOCK_GAP_Y;
        const cx = bx + ENV_W / 2;
        const cy = by + ENV_H / 2;
        return (
          <g key={i} transform={`rotate(${tilt} ${cx} ${cy})`}>
            <rect
              x={bx}
              y={by}
              width={ENV_W}
              height={ENV_H}
              rx={1.5}
              stroke="var(--color-text-muted)"
              strokeWidth={1.5}
              fill="none"
            />
            {/* A fedél: a két felső saroktól a boríték közepéig. Ez az egyetlen
                vonal, amitől a téglalap borítékká válik. */}
            <path
              d={`M ${bx + 1.5} ${by + 2} L ${cx} ${by + ENV_H * 0.52} L ${
                bx + ENV_W - 1.5
              } ${by + 2}`}
              stroke="var(--color-text-muted)"
              strokeWidth={1.5}
              fill="none"
            />
          </g>
        );
      })}

      {/* ── A szűkülés: két összetartó vezetővonal. Nem tölcsér-ikon — két vonal,
             ami összefut. A levelek mezejének teljes magasságából indul, és a
             felület magasságára fut be. */}
      <path
        d={`M ${ZONE_A_RIGHT} ${ZONE_A_TOP} L ${SURFACE.x - 6} ${SURFACE.y}`}
        stroke="var(--color-text-muted)"
        strokeWidth={1.5}
      />
      <path
        d={`M ${ZONE_A_RIGHT} ${ZONE_A_BOTTOM} L ${SURFACE.x - 6} ${SURFACE.y + SURFACE.height}`}
        stroke="var(--color-text-muted)"
        strokeWidth={1.5}
      />

      {/* ── Egy rendezett tétel: cikkszám-mezős sorok, egy akcentus-sorral. */}
      {/* `leadingField`: minden sor rövid, ÁLLANDÓ szélességű mezővel kezdődik — ez a
          cikkszám helye. MEZŐ, nem ÉRTÉK: karakter nem kerül rá, tehát az ábra azt
          mondja, hogy a szerkezet létezik, anélkül hogy kitalálná, mi van benne.
          A lap H1-e „E-mailből cikkszám" — ez a mező az, ahová az a cikkszám kerül. */}
      <StylizedSurface {...SURFACE} rows={4} accentRows={[1]} leadingField />

      {/* ── Egy döntés. Az akcentus a kiemelt sorról ide fut át — ugyanaz az
             állítás két végpontja, nem két külön hangsúly. */}
      <Arrow
        x1={SURFACE.x + SURFACE.width + 10}
        y1={CHECK_CY}
        x2={CHECK_CX - 24}
        y2={CHECK_CY}
        accent
      />
      <circle
        cx={CHECK_CX}
        cy={CHECK_CY}
        r={17}
        stroke="var(--color-accent)"
        strokeWidth={1.5}
        fill="none"
      />
      <path
        d={`M ${CHECK_CX - 7.5} ${CHECK_CY} l 5 5.5 l 10 -11`}
        stroke="var(--color-accent)"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

    </Figure>
  );
}
