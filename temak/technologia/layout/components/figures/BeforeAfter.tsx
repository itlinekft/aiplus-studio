// BeforeAfter — the solution pages' figure: the same work, today and after.
//
// WHAT IT REPLACES (2026-09-21, owner): five generated blueprint rasters
// (public/figures/agak/*.webp) whose balloons were empty and whose boxes named
// nothing. They looked professional and stated nothing; the owner rejected them.
//
// WHAT IT CLAIMS. Two rows. Each row is a chain of the concrete objects the page's
// own copy names (letter, table, invoicing, phone, notebook, drawing, machine…),
// joined by the steps between them. A step done BY HAND is drawn in the accent
// colour, dashed, with what does it (keyboard, person) above it. The claim is the
// difference between the rows: where the red steps went, and what the chain
// became. One colour meaning for every page — red is the manual hand-off or the
// thing that ends (a strike), never decoration — so the five figures read as one
// set.
//
// Every label comes from the page's data file (HU + EN), in the page's own words.
// No numbers are drawn that the copy does not state.

import { Figure } from './primitives';
import { Glyph, type GlyphName } from '../../../../components/glyphs/Glyphs';

export type BeforeAfterNode = {
  /** One glyph, or several side by side (e.g. three scattered tools). */
  glyph: GlyphName | GlyphName[];
  label: string;
  /** Strike every glyph of this node: the copy says this thing ends. */
  struck?: boolean;
  /** Draw the node in the primary ink — the one object the row resolves to. */
  strong?: boolean;
};

export type BeforeAfterLink = {
  /** No connection at all: the nodes sit side by side and nothing joins them. */
  none?: boolean;
  /** A step done by hand: accent, dashed, with `by` drawn above it. */
  manual?: boolean;
  /** What performs the step, drawn small above the line. */
  by?: GlyphName;
  /** A short word under the line. */
  label?: string;
};

export type BeforeAfterRow = {
  /** Row name, e.g. MA / UTÁNA. */
  name: string;
  nodes: BeforeAfterNode[];
  /** links[i] joins nodes[i] and nodes[i + 1]. */
  links: BeforeAfterLink[];
};

export type BeforeAfterProps = {
  alt: string;
  caption?: string;
  /**
   * A blokk azonosítója — ha van, a feliratok `data-blokk-id` / `data-mezo-ut` horgonyt kapnak
   * (`studio-preview-editing` D2). SVG-ben a horgony ATTRIBÚTUM a `<text>`-en: `span` ott nem
   * érvényes, és a `contentEditable` sem működik — a Studio egy rávetített mezővel szerkeszti.
   */
  blokkId?: string;
  /** A tömb útja a blokk props-fájában — a `figure/rows`. */
  sorokUt?: string;
  rows: BeforeAfterRow[];
  /**
   * The legend, one entry per red mark. An entry is drawn ONLY if the figure
   * uses that mark (2026-09-21, owner: the Ügyviteli figure has strikes but no
   * dashed line, and a legend for a line that is not there is noise).
   */
  legend: { manual: string; struck: string };
  className?: string;
};

const W = 640;
const ROW_H = 132;
const TOP = 18;
const LABEL_W = 78;
const EDGE = 62; // half the widest node label, plus air
const G = 40; // glyph edge
const G_MULTI = 30; // glyph edge when a node carries several
const GAP = 6;
const WEIGHT = 1.75;
const INK = 'var(--color-text-secondary)';
const STRONG = 'var(--color-text-primary)';
const ACCENT = 'var(--color-accent)';

function nodeWidth(n: BeforeAfterNode) {
  const k = Array.isArray(n.glyph) ? n.glyph.length : 1;
  const g = k > 1 ? G_MULTI : G;
  return k * g + (k - 1) * GAP;
}

export default function BeforeAfter({
  alt,
  caption,
  rows,
  legend,
  className,
  blokkId,
  sorokUt = 'figure/rows',
}: BeforeAfterProps) {
  const horgony = (ut: string) =>
    blokkId === undefined ? {} : { 'data-blokk-id': blokkId, 'data-mezo-ut': ut };
  const H = TOP + rows.length * ROW_H + 26;
  const usesManual = rows.some((r) => r.links.some((l) => l.manual && !l.none));
  const usesStrike = rows.some((r) => r.nodes.some((n) => n.struck));
  return (
    <Figure
      alt={alt}
      width={W}
      height={H}
      caption={
        caption !== undefined && blokkId !== undefined ? (
          <span data-blokk-id={blokkId} data-mezo-ut={sorokUt.replace(/\/rows$/, '/caption')}>
            {caption}
          </span>
        ) : (
          caption
        )
      }
      className={className}
    >
      {rows.map((row, ri) => {
        const y0 = TOP + ri * ROW_H;
        const cy = y0 + 44; // glyph centre line
        // Node CENTRES are spaced evenly between two margins wide enough for
        // half a label: a label wider than its glyph is centred under it, and
        // at the row's ends it would otherwise run past the viewBox (measured
        // 2026-09-21: „számlázó", „a számlázó marad" were clipped).
        const widths = row.nodes.map(nodeWidth);
        const n = row.nodes.length;
        const c0 = LABEL_W + EDGE;
        const c1 = W - EDGE;
        const xs = widths.map((w, i) => (n > 1 ? c0 + ((c1 - c0) * i) / (n - 1) : (c0 + c1) / 2) - w / 2);

        return (
          <g key={row.name}>
            {/* Row name, left, on the glyph line */}
            <text
              x={0}
              y={cy + 5}
              fill={INK}
              fontSize={13}
              fontWeight={600}
              letterSpacing="0.08em"
              {...horgony(`${sorokUt}/${ri}/name`)}
            >
              {row.name}
            </text>

            {/* A separator between rows: the two chains are compared, not joined */}
            {ri > 0 ? (
              <line
                x1={0}
                y1={y0 - 10}
                x2={W}
                y2={y0 - 10}
                stroke="var(--color-border)"
                strokeWidth={1}
              />
            ) : null}

            {row.links.map((link, li) => {
              if (link.none) return null;
              const from = xs[li] + widths[li] + 8;
              const to = xs[li + 1] - 8;
              const mid = (from + to) / 2;
              const color = link.manual ? ACCENT : INK;
              return (
                <g key={`l${li}`}>
                  <line
                    x1={from}
                    y1={cy}
                    x2={to - 2}
                    y2={cy}
                    stroke={color}
                    strokeWidth={link.manual ? 2 : 1.5}
                    strokeDasharray={link.manual ? '5 4' : undefined}
                    strokeLinecap="round"
                  />
                  <path
                    d={`M${to - 7} ${cy - 5}l5 5-5 5`}
                    stroke={color}
                    strokeWidth={link.manual ? 2 : 1.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {link.by ? (
                    <Glyph name={link.by} x={mid - 11} y={cy - 32} size={22} color={color} weight={1.5} />
                  ) : null}
                  {link.label ? (
                    <text
                      x={mid}
                      y={cy + 22}
                      textAnchor="middle"
                      fill={link.manual ? ACCENT : INK}
                      fontSize={12}
                      letterSpacing="0.02em"
                      {...horgony(`${sorokUt}/${ri}/links/${li}/label`)}
                    >
                      {link.label}
                    </text>
                  ) : null}
                </g>
              );
            })}

            {row.nodes.map((node, ni) => {
              const names = Array.isArray(node.glyph) ? node.glyph : [node.glyph];
              const g = names.length > 1 ? G_MULTI : G;
              const color = node.strong ? STRONG : INK;
              return (
                <g key={`n${ni}`}>
                  {names.map((name, gi) => (
                    <Glyph
                      key={name + gi}
                      name={name}
                      x={xs[ni] + gi * (g + GAP)}
                      y={cy - g / 2}
                      size={g}
                      color={color}
                      struck={node.struck}
                      weight={WEIGHT}
                    />
                  ))}
                  <text
                    x={xs[ni] + widths[ni] / 2}
                    y={cy + G / 2 + 22}
                    textAnchor="middle"
                    fill={node.strong ? STRONG : INK}
                    fontSize={13}
                    fontWeight={node.strong ? 600 : 400}
                    {...horgony(`${sorokUt}/${ri}/nodes/${ni}/label`)}
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}

      {/* Legend: a colour alone is not information — say what red means here,
          and only for the marks this figure actually draws. */}
      {usesManual ? (
        <g>
          <line
            x1={0}
            y1={H - 12}
            x2={22}
            y2={H - 12}
            stroke={ACCENT}
            strokeWidth={2}
            strokeDasharray="5 4"
            strokeLinecap="round"
          />
          <text x={32} y={H - 8} fill={INK} fontSize={12} letterSpacing="0.04em">
            {legend.manual}
          </text>
        </g>
      ) : null}
      {usesStrike ? (
        <g transform={`translate(${usesManual ? 200 : 0} 0)`}>
          <line x1={4} y1={H - 4} x2={18} y2={H - 20} stroke={ACCENT} strokeWidth={2} strokeLinecap="round" />
          <text x={32} y={H - 8} fill={INK} fontSize={12} letterSpacing="0.04em">
            {legend.struck}
          </text>
        </g>
      ) : null}
    </Figure>
  );
}
