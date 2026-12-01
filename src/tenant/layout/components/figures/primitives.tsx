// Figure primitives — the shared parts every diagram on the site is built from.
//
// THE DECISION THIS FILE IMPLEMENTS (brief §13.3, 2026-08-25 evening): the site's
// visual language is CODE-DERIVED STYLISED DIAGRAM. Not a raster generator, not a
// screenshot. Where a diagram shows an application surface, that surface is
// STYLISED — geometric abstraction, not a redrawing of the real product.
//
// Why that resolves the conflict rather than dodging it: a stylised diagram
// cannot fabricate evidence, because it is visibly a diagram. A generated
// product screen would do exactly that — look like proof without being any. The
// demo database in f264e7e was built precisely so screenshots could be a REAL
// surface with invented data; a generated screen is weaker than both.
//
// ⚠ THIS FILE IS ONE OF TWO TOOLS, not the only one. Since 2026-08-26 generated
// raster images (scripts/gen-image.mjs, the Nano Banana family) carry the
// article and content illustrations. The line between them is NOT the
// technology — it is what the image claims. SVG lives on the page surface, where
// it must change colour with the theme and stay sharp at any size; a raster
// carries a dense infographic that would take days to hand-draw. What stays
// forbidden for both: an image that pretends to be the real product surface.
//
// FOUR RULES, enforced by scripts/check-figures.mjs:
//
//   1. No hard-coded colour. Every stroke and fill comes from `currentColor` or
//      a `--color-*` token. A baked hex is how a figure survives a palette
//      change looking wrong — and this palette has a live trap in it: #C81E1E
//      reads 5.7:1 on white but only 3.1:1 on the #16161c ground, where #FF2B2B
//      (the `--color-accent` token, 5.3:1) is the value that passes. Both
//      figures are machine-measured — `npm run check:figures -- --verbose`.
//   2. Every figure carries a real `alt` — a sentence stating what the figure
//      CLAIMS, never "diagram" or "illustration".
//   3. Under 50 KB. Today's article hero PNGs are 3.4 MB each; that is the
//      comparison these replace.
//   4. Rendered server-side, no chart library, no external request (the CSP
//      forbids one anyway), works with JavaScript off.
//
// See openspec/changes/site-rebuild/specs/visual-language/spec.md.

import type { ReactNode } from 'react';

// ---------------------------------------------------------------------------
// Figure — the wrapper every diagram goes through
// ---------------------------------------------------------------------------

export type FigureProps = {
  /**
   * What the figure CLAIMS, as a sentence. Not "diagram", not "illustration" —
   * those describe the medium, and the medium is not information. The gate
   * rejects a caption shorter than a sentence.
   */
  alt: string;
  /** viewBox width/height in abstract units; the figure scales to its container. */
  width: number;
  height: number;
  /** Optional visible caption under the figure. */
  caption?: ReactNode;
  className?: string;
  children: ReactNode;
};

export function Figure({ alt, width, height, caption, className = '', children }: FigureProps) {
  return (
    <figure className={`m-0 ${className}`}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={alt}
        className="w-full h-auto"
        // The figure inherits the surrounding text colour, so it reads correctly
        // on the page ground, on a card, and in any future light theme without
        // a second copy of the file.
        fill="none"
      >
        {children}
      </svg>
      {caption ? (
        <figcaption className="mt-3 text-sm text-text-muted leading-snug">{caption}</figcaption>
      ) : null}
    </figure>
  );
}

// ---------------------------------------------------------------------------
// StylizedSurface — an application surface, abstracted
// ---------------------------------------------------------------------------

export type StylizedSurfaceProps = {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Number of content rows drawn inside. Rhythm, not data. */
  rows?: number;
  /** Rows drawn in the accent colour — "this is the part that matters". */
  accentRows?: number[];
  /** Draw the window chrome bar across the top. */
  chrome?: boolean;
  /**
   * Draw a short block at the START of every row, separated from the rest.
   *
   * WHAT IT MEANS: "each row here begins with a code field" — an article number, an
   * id, a reference. It is a FIELD, never a VALUE: no characters are drawn, so the
   * figure says the structure exists without inventing what is in it. That line is
   * the whole reason the rows may not become readable (see the warning above).
   *
   * ⚠ Optional and OFF by default: switching it on changes every surface that opts
   * in, and nothing else.
   */
  leadingField?: boolean;
};

/**
 * A stylised application surface: a frame, a chrome bar, and content rows.
 *
 * ⚠ WHAT IT MUST NEVER BECOME: readable. No labels, no data values, no menu
 * items. The moment a viewer can read something off it, it stops being an
 * abstraction and starts being a claim about what the product contains — which
 * is the fabrication this whole approach exists to avoid.
 *
 * The rows are RHYTHM. They say "this is a working surface with structure in
 * it", and nothing more specific than that.
 */
export function StylizedSurface({
  x,
  y,
  width,
  height,
  rows = 4,
  accentRows = [],
  chrome = true,
  leadingField = false,
}: StylizedSurfaceProps) {
  const chromeH = chrome ? 14 : 0;
  const padX = 12;
  const contentTop = y + chromeH + 12;
  const contentH = height - chromeH - 24;
  const rowGap = rows > 1 ? contentH / rows : contentH;
  const rowH = Math.min(6, rowGap * 0.42);

  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={3}
        // ⚠ MÉRVE, nem ízlés (eoi-hero-abra 6.2). A keret `--color-border`-ből jött:
        // 1,41:1 a lap földjén, 1,33:1 a saját paneljén — a WCAG 1.4.11 3:1-et kér
        // arra a grafikus elemre, ami a tartalom megértéséhez kell. A panel kitöltése
        // (#1d1d25) alig válik el a földtől (#16161c), tehát a felület LÉTÉT egyedül
        // ez a vonal hordozza: nélküle egy lebegő akcentus-sor marad.
        // A SOROK szándékosan maradnak `--color-border`-en: rendereltre próbálva a
        // text-muted-re emelt sorok elvitték a hangsúlyt az akcentusról, vagyis pont
        // azt rontották el, amiért a primitív a sorokat RITMUS-nak nevezi.
        stroke="var(--color-text-muted)"
        strokeWidth={1.5}
        fill="var(--color-bg-secondary)"
      />
      {chrome ? (
        <>
          <line
            x1={x}
            y1={y + chromeH}
            x2={x + width}
            y2={y + chromeH}
            // ⚠ MÉRVE 2026-08-29: `--color-border` volt, ami a #16161c alapon
            // 1,29:1 — a WCAG 1.4.11 3:1-et kér. A kapu ezt eddig NEM blokkoló
            // megjegyzésként vitte, azzal az indokkal, hogy „a `chrome` ágat
            // egyetlen hívó sem használja". Ez TÉVES volt: a prop alapértéke
            // `true`, és egyik hívó sem adja meg — a renderelt
            // /hogyan-dolgozunk ábrán 15 elem hozta ezt a tokent. Az ablak-jel
            // a felület LÉTÉT mondja ki, tehát információ, nem dísz.
            stroke="var(--color-text-muted)"
            strokeWidth={1.5}
          />
          {/* Three dots: the universal "this is a window" mark. Deliberately not
              traffic-light coloured — colour here would carry meaning it does
              not have. */}
          {[0, 1, 2].map((i) => (
            <circle
              key={i}
              cx={x + 10 + i * 8}
              cy={y + chromeH / 2}
              r={2}
              // Ugyanaz a mérés, mint a sávon — a három pont az ablak-jel
              // másik fele, tehát ugyanazt a küszöböt kell tartania.
              fill="var(--color-text-muted)"
            />
          ))}
        </>
      ) : null}
      {Array.from({ length: rows }, (_, i) => {
        const accent = accentRows.includes(i);
        // Varying widths, from a fixed sequence rather than randomness: a
        // figure must render identically on every build, or a visual diff can
        // never distinguish a real change from noise.
        const widths = [0.86, 0.62, 0.74, 0.5, 0.8, 0.58];
        const available = width - padX * 2;
        const fill = accent ? 'var(--color-accent)' : 'var(--color-border)';
        const opacity = accent ? 1 : 0.75;
        const rowY = contentTop + i * rowGap;

        if (!leadingField) {
          return (
            <rect
              key={i}
              x={x + padX}
              y={rowY}
              width={available * widths[i % widths.length]}
              height={rowH}
              rx={rowH / 2}
              fill={fill}
              opacity={opacity}
            />
          );
        }

        // A code field plus the rest of the row. The field keeps a CONSTANT width
        // while the rest varies — that is what makes a column read as a column: the
        // ragged edge is on the right, never on the left.
        const fieldW = available * 0.22;
        const gap = available * 0.05;
        return (
          <g key={i}>
            <rect
              x={x + padX}
              y={rowY}
              width={fieldW}
              height={rowH}
              rx={1}
              fill={fill}
              opacity={opacity}
            />
            <rect
              x={x + padX + fieldW + gap}
              y={rowY}
              width={(available - fieldW - gap) * widths[i % widths.length]}
              height={rowH}
              rx={rowH / 2}
              fill={fill}
              opacity={accent ? 1 : 0.45}
            />
          </g>
        );
      })}
    </g>
  );
}

// ---------------------------------------------------------------------------
// Arrow — a step leading to the next
// ---------------------------------------------------------------------------

export function Arrow({
  x1,
  y1,
  x2,
  y2,
  accent = false,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  accent?: boolean;
}) {
  const colour = accent ? 'var(--color-accent)' : 'var(--color-text-muted)';
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = 6;
  const hx = x2 - Math.cos(angle) * 1.5;
  const hy = y2 - Math.sin(angle) * 1.5;
  return (
    <g>
      <line x1={x1} y1={y1} x2={hx} y2={hy} stroke={colour} strokeWidth={1.5} />
      <path
        d={`M ${x2} ${y2}
            L ${hx - Math.cos(angle - 0.5) * head} ${hy - Math.sin(angle - 0.5) * head}
            L ${hx - Math.cos(angle + 0.5) * head} ${hy - Math.sin(angle + 0.5) * head} Z`}
        fill={colour}
      />
    </g>
  );
}

// ---------------------------------------------------------------------------
// HandCircle — the one human gesture
// ---------------------------------------------------------------------------

/**
 * A hand-drawn ellipse, for circling exactly one number.
 *
 * WHY IT EARNS ITS PLACE: on an otherwise geometric surface, one handwritten
 * mark is where the eye goes. It is the single element worth taking from the
 * competitor's page (design-referenciak.md) — cheap, and nothing on the §7
 * forbidden list. ⚠ ONE per page. Two gestures is a style; one is a gesture.
 *
 * The path is deliberately imperfect: the two arcs differ, and the stroke
 * overshoots its own start — the way a real pen does. A perfect ellipse reads
 * as a shape; this reads as someone marking something.
 *
 * `preserveAspectRatio="none"` lets it stretch over a number of any width,
 * and `vector-effect="non-scaling-stroke"` keeps the line weight even while it
 * stretches — without that pairing, a wide number gets a fat vertical stroke
 * and a thin horizontal one.
 *
 * The negative inset is not decoration: measured on the first render, `inset-0`
 * put the stroke straight through the top of the digits. A pen circling a
 * number leaves air around it, and without that air the mark reads as a strike-
 * through — the opposite of emphasis.
 */
export function HandCircle({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 96"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`pointer-events-none absolute -inset-x-4 -inset-y-3 h-[calc(100%+1.5rem)] w-[calc(100%+2rem)] ${className}`}
      fill="none"
    >
      <path
        d="M 26 44
           C 30 20, 92 9, 148 12
           C 204 15, 230 27, 228 48
           C 226 70, 168 87, 108 85
           C 48 83, 14 71, 16 50
           C 17 36, 40 22, 78 15"
        stroke="var(--color-accent)"
        strokeWidth={2.5}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        opacity={0.9}
      />
    </svg>
  );
}
