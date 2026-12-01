import { Arrow, Figure, StylizedSurface } from './primitives';

// A „Mi van, ha félúton megállunk?" szekció ábrája a /hogyan-dolgozunk lapon.
//
// MIT ÁLLÍT. Egyetlen dolgot: a kilépési pont NEM a projekt végén van, hanem
// minden fázis végén — az addig elkészült rész ott már éles rendszerben fut. A
// szöveg ezt kimondja, de mondatként nehéz elhinni, mert a szoftverprojektről
// alkotott alapértelmezett kép egyetlen nagy szállítás a végén. Az ábra ezt az
// alapértelmezett képet cseréli le: három szakasz, három csomópont, három
// felület — a ritmus maga az állítás.
//
// ⚠ A FELÜLETEK NÖVEKSZENEK, és ez nem díszítés. Az első kiadásban mindhárom
// felület azonos volt (`rows={3}`), és ezzel az ábra azt mondta, hogy minden
// fázis végén UGYANAZ a rendszer fut — szemben a mellette álló mondattal, ami
// szerint az ADDIG ELKÉSZÜLT rész fut. Egy ábra, ami a saját szekciója
// állítását gyengíti, rosszabb, mint a hiánya. Ezért `rows={i + 1}`: a
// felület fázisonként egy sorral bővül, és az akcentus mindig azon a soron ül,
// ami az adott fázisban került bele.
//
// MIÉRT NINCS RAJTA SZÁM. Mert nincs mérésünk rá. Egyetlen leszállított
// rendszerről van napra pontos átfutási adatunk; egyből átlagot csinálni
// találgatás lenne. A szakaszok tehát EGYFORMA hosszúak, és a felirat ki is
// mondja, hogy a hosszuk nem méret. Ez nem óvatosság: a főoldali SpecBottleneck
// ábrán mérve (2026-08-26) az azonos hossz önmagában is üzen — ott az
// „ugyanannyi ideig tart" félreolvasáshoz vezetett. Itt éppen ezért van
// kiírva, hogy mit nem állít.
//
// ⛔ MIÉRT NEM A MEGLÉVŐ ÁBRA. A SpecBottleneck a FŐOLDAL állítása (a szűk
// keresztmetszet átkerülése), és a Workflow.tsx már mountolja. Ez a lap a
// főoldali szekció kibontása, nem a megismétlése — az ábra újrahasználata pont
// azt az ismétlést hozná vissza, amit a lap el akar kerülni.
//
// SZABÁLYOK (scripts/check-figures.mjs méri): nulla beégetett szín — minden
// vonás `var(--color-*)`-ból jön, mert a márkapiros a sötét alapon bukja az
// AA-t, és ott a `--color-accent` az, ami átmegy; az `alt` egész mondat, ami az
// ÁLLÍTÁST mondja ki, nem a médiumot; szerver-oldali render, chart-könyvtár és
// külső kérés nélkül, JavaScript nélkül is működik.
//
// ⚠ Minden felirat propból jön: a komponensben egyetlen beégetett szöveg sincs,
// a page.tsx tölti fel a `howWeWorkPage.figure.*` kulcsokból. Egy ábrába írt
// magyar szó a lap angol változatán csendben marad magyarul.

export type PhaseExitsLabels = {
  /** Egész mondat: mit állít az ábra. Ez megy az aria-label-be. */
  alt: string;
  caption: string;
  /** A szakaszok neve; a sorszám a komponensben áll hozzá. */
  phase: string;
  /** A felületek alatti felirat: ami ott már éles rendszerben fut. */
  live: string;
  /** A jelmagyarázat szövege az akcentusos csomópontokhoz. */
  exit: string;
};

const W = 640;
const H = 248;

// Geometria modul-szintű konstansokból, fix számsorozatból — soha nem
// véletlenből: az ábrának minden buildben azonosan kell renderelődnie,
// különben egy vizuális diff nem tudja megkülönböztetni a valódi változást
// a zajtól.
const BAR_Y = 56;
const BAR_H = 26;
const BAR_W = 160;
const BAR_GAP = 16;
const PHASES = 3;
const RUN_W = PHASES * BAR_W + (PHASES - 1) * BAR_GAP;
const RUN_X = (W - RUN_W) / 2;

const SURFACE_W = 104;
const SURFACE_H = 64;
const SURFACE_Y = 116;

export default function PhaseExits({ labels }: { labels: PhaseExitsLabels }) {
  return (
    <Figure alt={labels.alt} width={W} height={H} caption={labels.caption}>
      {Array.from({ length: PHASES }, (_, i) => {
        const x = RUN_X + i * (BAR_W + BAR_GAP);
        // A csomópont a szakasz JOBB szélén ül: a kilépési pont a fázis végén
        // van, nem a közepén és nem a határok között valahol.
        const nodeX = x + BAR_W;
        const surfaceX = nodeX - SURFACE_W / 2;

        return (
          <g key={i}>
            {/* Szakasz-felirat a sáv fölött. A sorszám a szakasz sorrendjét
                mondja, nem a hosszát — a hosszak szándékosan egyformák. */}
            <text
              x={x}
              y={BAR_Y - 12}
              fill="var(--color-text-secondary)"
              fontSize={13}
              letterSpacing="0.06em"
            >
              {labels.phase} {i + 1}
            </text>

            <rect
              x={x}
              y={BAR_Y}
              width={BAR_W}
              height={BAR_H}
              rx={2}
              fill="var(--color-bg-secondary)"
              // Ugyanaz az eset, mint a StylizedSurface kerete: a sáv LÉTÉT ez a
              // vonal hordozza, a kitöltés alig válik el a földtől. 1,41:1 → 4,70:1.
              stroke="var(--color-text-muted)"
              strokeWidth={1.5}
            />

            {/* A kilépési pont. Ez az egyetlen akcentusos elem a felső sávban:
                az akcentus itt nem díszít, hanem megnevezi, hol lehet megállni. */}
            <circle cx={nodeX} cy={BAR_Y + BAR_H / 2} r={5} fill="var(--color-accent)" />

            <Arrow x1={nodeX} y1={BAR_Y + BAR_H + 6} x2={nodeX} y2={SURFACE_Y - 4} accent />

            {/* Stilizált felület: ami a fázis végén él. SOHA nem olvasható —
                se felirat, se adat, se menüpont. Egyetlen akcentus-sor jelöli,
                hogy ez a rész az, ami ettől a ponttól használható. */}
            <StylizedSurface
              x={surfaceX}
              y={SURFACE_Y}
              width={SURFACE_W}
              height={SURFACE_H}
              rows={i + 1}
              accentRows={[i]}
            />

            <text
              x={nodeX}
              y={SURFACE_Y + SURFACE_H + 22}
              textAnchor="middle"
              fill="var(--color-text-secondary)"
              fontSize={13}
              letterSpacing="0.04em"
            >
              {labels.live}
            </text>
          </g>
        );
      })}

      {/* Jelmagyarázat: az akcentus jelentése kimondva, mert egy szín önmagában
          nem információ. */}
      <circle cx={RUN_X + 5} cy={H - 16} r={5} fill="var(--color-accent)" />
      <text
        x={RUN_X + 20}
        y={H - 11}
        fill="var(--color-text-secondary)"
        fontSize={13}
        letterSpacing="0.04em"
      >
        {labels.exit}
      </text>
    </Figure>
  );
}
