import { Figure } from './primitives';

// A „Hogyan dolgozunk" szekció ábrája — az első, ami a §13.3 képi nyelvét használja.
//
// MIT ÁLLÍT. Kettőt. Egy: a szűk keresztmetszet a kivitelezésről a specifikálásra
// került át — ezt mondja a szekció `specBottleneck` mondata. Kettő: a kettő együtt
// rövidebb lett, ezért a második sáv TELJES hossza is kisebb.
//
// ⚠ A második állítás korábban szándékosan hiányzott innen: azonos hosszú sávok
// álltak itt, hogy az ábra ne állítson mérés nélküli gyorsulást. Mérve a renderelten
// (2026-08-26): az azonos hossz épp az ELLENKEZŐJÉT üzente: hogy ugyanannyi
// ideig tart. Egy ábra, amit félreolvasnak, nem óvatos, hanem rossz. A gyorsulás-
// állítást az oldal amúgy is teszi (a check:content külön figyeli a „napok-hetek,
// nem hónapok" adatpontot), tehát az ábra nem új állítást hoz be, hanem a meglévőt
// teszi láthatóvá. Konkrét SZÁMOT továbbra sem visel — az arány mutat, nem mér.
//
// MIÉRT NINCS RAJTA SZÁM. A többi ábra a cikkekben mért számot visel. Itt nincs mért
// szám — a `a márka-brief (docs/knowledge/)` §13.7/3 épp ezt sorolja a hiányzó inputok
// közé („megoldás-oldalanként egy mért szám"). Amíg nincs, az ábra arányt mutat, nem
// mennyiséget. Ha megjön a szám, ide egy HandCircle kerül köré.
//
// SZABÁLYOK (scripts/check-figures.mjs méri): nincs beégetett szín — minden vonás
// `var(--color-*)`-ból jön, mert a #C81E1E ezen a földön bukja az AA-t; az `alt` egész
// mondat, ami az ÁLLÍTÁST mondja ki, nem a médiumot.
//
// ⚠ A VONÁSOK `--color-text-muted`-ból jönnek, nem `--color-border`-ből. Az utóbbi a
// #16161c-en 1,29:1, és a WCAG 1.4.11 az információt hordozó grafikus elemre 3:1-et
// követel — a szakaszhatár pedig információ: azt mutatja, meddig tart a szakasz.
// A kapu 2/B szakasza méri; a hibát maga a kapu bővítése fogta el 2026-08-27-én.

export type SpecBottleneckLabels = {
  /** Egész mondat: mit állít az ábra. Ez megy az aria-label-be. */
  alt: string;
  before: string;
  now: string;
  spec: string;
  build: string;
  bottleneck: string;
  caption: string;
};

const W = 640;
const H = 224;

const TRACK_X = 132;
const TRACK_END = 612;
const TRACK_W = TRACK_END - TRACK_X;
const BAR_H = 30;

// `total`: a sor teljes hossza a sávhoz képest. `split`: hol vált a specifikálás
// kivitelezésre a SOR SAJÁT hosszán belül.
//
// A második sor 0.62-je nem mérés — arány. Elég kicsi ahhoz, hogy a rövidülés egy
// pillantásból látszódjon, és elég nagy ahhoz, hogy ne állítson nagyságrendet.
const ROWS = [
  { y: 54, total: 1, split: 0.22, accentFirst: false },
  { y: 132, total: 0.62, split: 0.72, accentFirst: true },
] as const;

export default function SpecBottleneck({ labels }: { labels: SpecBottleneckLabels }) {
  return (
    <Figure alt={labels.alt} width={W} height={H} caption={labels.caption}>
      {ROWS.map((row, i) => {
        const rowEnd = TRACK_X + TRACK_W * row.total;
        const cut = TRACK_X + TRACK_W * row.total * row.split;
        const rowLabel = i === 0 ? labels.before : labels.now;
        // Az akcentus mindig a szűk keresztmetszeten ül — felül a kivitelezésen,
        // alul a specifikáláson. Ez a megfordulás maga az állítás.
        const specAccent = row.accentFirst;

        return (
          <g key={rowLabel}>
            {/* Sor-címke, a sávtól balra */}
            <text
              x={TRACK_X - 20}
              y={row.y + BAR_H / 2 + 5}
              textAnchor="end"
              fill="var(--color-text-secondary)"
              fontSize={15}
              fontWeight={600}
              letterSpacing="0.08em"
            >
              {rowLabel}
            </text>

            {/* SPEC szakasz */}
            <rect
              x={TRACK_X}
              y={row.y}
              width={cut - TRACK_X}
              height={BAR_H}
              rx={2}
              fill={specAccent ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}
              stroke={specAccent ? 'none' : 'var(--color-text-muted)'}
              strokeWidth={1.5}
            />
            {/* KIVITELEZÉS szakasz */}
            <rect
              x={cut + 4}
              y={row.y}
              width={rowEnd - cut - 4}
              height={BAR_H}
              rx={2}
              fill={specAccent ? 'var(--color-bg-secondary)' : 'var(--color-accent)'}
              stroke={specAccent ? 'var(--color-text-muted)' : 'none'}
              strokeWidth={1.5}
            />

            {/* A második sor kivitelezés-szakaszában három párhuzamos sáv: a
                párhuzamos agentek. Ritmus, nem adat — három, mert a
                `max_parallel` alapértéke is három. */}
            {i === 1
              ? [0, 1, 2].map((k) => (
                  <line
                    key={k}
                    x1={cut + 14}
                    y1={row.y + 9 + k * 6}
                    x2={rowEnd - 10}
                    y2={row.y + 9 + k * 6}
                    stroke="var(--color-text-muted)"
                    strokeWidth={1.5}
                  />
                ))
              : null}

            {/* Szakasz-feliratok a sáv fölött */}
            <text
              x={TRACK_X}
              y={row.y - 10}
              fill="var(--color-text-secondary)"
              fontSize={13}
              letterSpacing="0.06em"
            >
              {labels.spec}
            </text>
            {/* A kivitelezés-felirat a SOR saját jobb végéhez igazodik, nem a
                szakasz elejéhez és nem a sáv végéhez. Mérve: balra igazítva a
                második sorban a felirat szélesebb lett, mint a szakasz, amit
                jelöl, és elszakadt tőle. */}
            <text
              x={rowEnd}
              y={row.y - 10}
              textAnchor="end"
              fill="var(--color-text-secondary)"
              fontSize={13}
              letterSpacing="0.06em"
            >
              {labels.build}
            </text>
          </g>
        );
      })}

      {/* A korábbi végpont függőleges nyoma: enélkül a rövidülés csak akkor
          látszik, ha valaki a két sáv jobb szélét összeméri a szemével.
          A felső sáv ALJÁTÓL indul — a sáv magasságában áthúzva bevágásnak
          látszott rajta, nem vonatkoztatási vonalnak. */}
      <line
        x1={TRACK_END}
        y1={ROWS[0].y + BAR_H}
        x2={TRACK_END}
        y2={ROWS[1].y + BAR_H}
        stroke="var(--color-text-muted)"
        strokeWidth={1.5}
        strokeDasharray="3 4"
      />

      {/* Jelmagyarázat: az akcentus jelentése kimondva, mert egy szín önmagában
          nem információ — és mert a piros itt nem „rossz", hanem „ez tart sokáig". */}
      <rect x={TRACK_X} y={H - 26} width={22} height={10} rx={2} fill="var(--color-accent)" />
      <text
        x={TRACK_X + 32}
        y={H - 17}
        fill="var(--color-text-secondary)"
        fontSize={13}
        letterSpacing="0.04em"
      >
        {labels.bottleneck}
      </text>
    </Figure>
  );
}
