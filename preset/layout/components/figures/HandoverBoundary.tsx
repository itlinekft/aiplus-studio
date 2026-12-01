import { Figure, StylizedSurface } from './primitives';

// Az „Ami nálad marad" szekció ábrája a /hogyan-dolgozunk/folytonossag lapon.
//
// MIT ÁLLÍT. Egyetlen dolgot, és pontosan azt, amit a szekció szövege: az öt
// artefaktum a MEGRENDELŐ oldalán van, nem a szállítóén — a kapcsolat tehát
// elvágható anélkül, hogy bármelyik elveszne. A lap ezt mondatban kimondja, de
// mondatként nehéz elhinni, mert a beszállítós szoftverről alkotott
// alapértelmezett kép az, hogy minden a szállítónál van, és a kapcsolat
// megszakadása mindent visz. Az ábra ezt az alapértelmezett képet cseréli le.
//
// ⚠ MIÉRT A VONAL AZ AKCENTUS, ÉS NEM AZ ÖT DOBOZ. Kézenfekvő lett volna az öt
// artefaktumot pirosra tenni — „ez a fontos". De akkor az ábra azt mondaná,
// hogy az öt dolog a hír. Nem az: a listát a szekció amúgy is felsorolja
// mellette. A HÍR az, hogy a kettő közti kapcsolat ELVÁGHATÓ, és attól a jobb
// oldal nem változik. Ezért a szaggatott vonal metszéspontja az egyetlen
// akcentus (a családi szabály: pontosan egy akcentus ábránként).
//
// ⚠ A BAL OLDAL NEM „ELTŰNIK". Nincs áthúzva, nincs kifakítva. Egy áthúzott
// szállító azt üzenné, hogy a cég megszűnése a valószínű forgatókönyv — ez
// ijesztgetés, nem állítás. Az ábra csak annyit mond, hogy a HATÁR ott van.
//
// MIÉRT NINCS RAJTA SZÁM. Mert nincs mérésünk rá: egyetlen leszállított
// rendszer folytonosságát tudnánk idézni, abból arányt csinálni találgatás.
// Ugyanaz a szabály, mint a `SpecBottleneck` és a `PhaseExits` esetében.
//
// SZABÁLYOK (scripts/check-figures.mjs méri): nulla beégetett szín — minden
// vonás `var(--color-*)`-ból jön; az `alt` egész mondat, ami az ÁLLÍTÁST
// mondja ki, nem a médiumot; szerver-oldali render, chart-könyvtár és külső
// kérés nélkül, JavaScript nélkül is működik.
//
// ⚠ Minden felirat propból jön (`continuityFigure` a `src/data/continuity.ts`-ben):
// egy ábrába írt magyar szó a lap angol változatán csendben magyarul maradna.

export type HandoverBoundaryLabels = {
  /** Egész mondat: mit állít az ábra. Ez megy az aria-label-be. */
  alt: string;
  supplier: string;
  client: string;
  cut: string;
  /** Az öt artefaktum rövid neve, a lista sorrendjében. */
  items: readonly string[];
  caption: string;
};

const W = 640;
const H = 250;

/** A határvonal x-e. Balra a szállító, jobbra a megrendelő — a bal oldal
 *  szándékosan KESKENYEBB: a súly a megrendelő oldalán van. */
const BOUNDARY_X = 208;

/** A szállítói felület doboza. */
const SUPPLIER = { x: 24, y: 74, width: 150, height: 96 };

/** A megrendelői doboz. */
const CLIENT = { x: 258, y: 44, width: W - 258 - 24, height: 162 };

const ROW_H = 28;
const ROW_TOP = CLIENT.y + 22;

export default function HandoverBoundary({ labels }: { labels: HandoverBoundaryLabels }) {
  const midY = H / 2;

  return (
    <Figure alt={labels.alt} width={W} height={H} caption={labels.caption}>
      {/* ── A SZÁLLÍTÓ OLDALA ────────────────────────────────────────────── */}
      <text
        x={SUPPLIER.x}
        y={SUPPLIER.y - 14}
        fill="var(--color-text-muted)"
        fontSize={13}
        fontFamily="var(--font-mono, monospace)"
        letterSpacing="0.08em"
      >
        {labels.supplier}
      </text>
      <StylizedSurface {...SUPPLIER} rows={3} />

      {/* ── A HATÁR ──────────────────────────────────────────────────────
          Szaggatott, mert szaggatott vonalat el lehet képzelni elvágva; egy
          folytonos vonal falat mond, és a fal nem ugyanaz az állítás. */}
      <line
        x1={BOUNDARY_X}
        y1={20}
        x2={BOUNDARY_X}
        y2={H - 34}
        stroke="var(--color-text-muted)"
        strokeWidth={1.5}
        strokeDasharray="6 6"
      />

      {/* A vágás jele: két rövid akcentus-vonás a határon, egy réssel köztük.
          Ez az ábra EGYETLEN akcentusa — l. a fejléc indoklását. */}
      <line
        x1={BOUNDARY_X - 9}
        y1={midY - 9}
        x2={BOUNDARY_X + 9}
        y2={midY - 15}
        stroke="var(--color-accent)"
        strokeWidth={2}
      />
      <line
        x1={BOUNDARY_X - 9}
        y1={midY + 15}
        x2={BOUNDARY_X + 9}
        y2={midY + 9}
        stroke="var(--color-accent)"
        strokeWidth={2}
      />
      <text
        x={BOUNDARY_X}
        y={H - 16}
        fill="var(--color-accent)"
        fontSize={13}
        fontFamily="var(--font-mono, monospace)"
        textAnchor="middle"
      >
        {labels.cut}
      </text>

      {/* ── A MEGRENDELŐ OLDALA ──────────────────────────────────────────
          Zárt keret, mert ez a lényeg: az öt tétel EGY helyen, a te oldaladon.
          A keret `--color-text-muted`-ból van, nem `--color-border`-ből — az
          utóbbi a #16161c alapon 1,29:1, és ez a keret INFORMÁCIÓ: ő mondja
          ki, hogy hol van a „nálad" határa (WCAG 1.4.11, l. primitives.tsx). */}
      <text
        x={CLIENT.x}
        y={CLIENT.y - 14}
        fill="var(--color-text-primary)"
        fontSize={13}
        fontFamily="var(--font-mono, monospace)"
        letterSpacing="0.08em"
      >
        {labels.client}
      </text>
      <rect
        x={CLIENT.x}
        y={CLIENT.y}
        width={CLIENT.width}
        height={CLIENT.height}
        rx={3}
        stroke="var(--color-text-muted)"
        strokeWidth={1.5}
        fill="none"
      />

      {labels.items.map((item, i) => {
        const y = ROW_TOP + i * ROW_H;
        return (
          <g key={item}>
            {/* A jelölő NÉGYZET, nem pötty: a pötty felsorolásjel, a négyzet
                tárgy. Az öt tétel öt DOLOG, nem öt felsoroláspont.
                ⚠ KITÖLTVE, nem körvonallal: rendereltre próbálva az üres
                négyzet CHECKBOX-nak olvasódott, vagyis „még nincs kipipálva" —
                pont az ellenkezője annak, amit a szekció állít (mind az öt
                MEGVAN). Egy ábra, amit félreolvasnak, nem semleges, hanem rossz. */}
            <rect
              x={CLIENT.x + 18}
              y={y - 5}
              width={10}
              height={10}
              rx={1}
              fill="var(--color-text-secondary)"
            />
            <text
              x={CLIENT.x + 40}
              y={y + 4}
              fill="var(--color-text-secondary)"
              fontSize={14}
            >
              {item}
            </text>
          </g>
        );
      })}
    </Figure>
  );
}
