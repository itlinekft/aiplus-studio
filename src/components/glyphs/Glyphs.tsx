// Pictograms — the concrete objects the solution pages talk about.
//
// WHY THEY EXIST (2026-09-21, owner): the five solution pages carried generated
// blueprint images with empty balloons and unnamed boxes — professional-looking,
// but they named nothing. The copy on those pages does name things: the order
// arrives in a LETTER, is typed into a TABLE, then into the INVOICING program; the
// calendar lives in the PHONE, requests in a NOTEBOOK; the DRAWING goes to the
// MACHINE. A glyph here is that noun, drawn — so the picture states what the
// sentence states (brief §13.3: an image without a claim is §7's first ban).
//
// RULES (the same as src/components/figures, see primitives.tsx):
//   · no hard-coded colour — currentColor or var(--color-*) only, so every glyph
//     reads on the machine surface (dark) and on .surface-human (light) alike;
//   · drawn on a 24-unit box with whole or half units, stroke 1.75 — legible from
//     20 px (card titles) to 64 px (page figures);
//   · no readable data inside any glyph: an invoice has lines, never amounts.
//
// ⚠ This folder is deliberately NOT under components/figures: the solution cards
// render on the human surface, and check-figures forbids a human-surface section
// importing from figures/ (its contrast gate measures against the dark ground).

import type { ReactNode } from 'react';

export type GlyphName =
  | 'envelope'
  | 'sheet'
  | 'invoice'
  | 'keyboard'
  | 'phone'
  | 'browser'
  | 'notebook'
  | 'system'
  | 'person'
  | 'check'
  | 'bubble'
  | 'agent'
  | 'database'
  | 'code'
  | 'document'
  | 'publish'
  | 'drawing'
  | 'toolpath'
  | 'machine';

const S = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const PATHS: Record<GlyphName, ReactNode> = {
  envelope: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="1.5" />
      <path d="M3 6l9 7 9-7" />
    </>
  ),
  sheet: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="1.5" />
      <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
    </>
  ),
  invoice: (
    <>
      <path d="M6 2.5h12v19l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z" />
      <path d="M9 7.5h6M9 11h6M9 14.5h3.5" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2" y="6.5" width="20" height="11" rx="1.5" />
      <path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M8 14h8" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2" />
      <path d="M10.5 18.5h3" />
    </>
  ),
  browser: (
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="1.5" />
      <path d="M2.5 8.5h19M5.5 6.25h.01M8 6.25h.01" />
    </>
  ),
  notebook: (
    <>
      <rect x="6" y="2.5" width="14" height="19" rx="1.5" />
      <path d="M4 6.5h4M4 10.5h4M4 14.5h4M4 18.5h4M11 8h6M11 11.5h6" />
    </>
  ),
  system: (
    <>
      <rect x="2.5" y="3" width="19" height="14" rx="1.5" />
      <path d="M12 17v4M8 21h8M6 7.5h12M6 10.5h12M6 13.5h7" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="7.5" r="3.5" />
      <path d="M5 21c0-4.5 3-7 7-7s7 2.5 7 7" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  bubble: (
    <>
      <path d="M4 4.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4v-4H4A1.5 1.5 0 0 1 2.5 15V6A1.5 1.5 0 0 1 4 4.5z" />
      <path d="M7 9h10M7 12h6" />
    </>
  ),
  agent: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <path d="M8 16l2.5-8h3L16 16M9 13h6" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="5.5" rx="8" ry="3" />
      <path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </>
  ),
  code: <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4.5l-4 15" />,
  document: (
    <>
      <path d="M6 2.5h8l4.5 4.5v14.5H6z" />
      <path d="M14 2.5V7h4.5M9 11h6M9 14.5h6M9 18h4" />
    </>
  ),
  publish: (
    <>
      <rect x="2.5" y="7" width="19" height="10" rx="5" />
      <path d="M12 14.5v-5M9.5 11.5L12 9l2.5 2.5" />
    </>
  ),
  drawing: (
    <>
      <rect x="2.5" y="3.5" width="19" height="17" rx="1" />
      <path d="M6.5 16.5v-9h4v5h6.5v4z" />
      <path d="M6.5 5.5h4M6.5 4.75v1.5M10.5 4.75v1.5" />
    </>
  ),
  toolpath: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="1.5" />
      <path d="M7 17V7h10v10H9.5V9.5h5v5H12" />
    </>
  ),
  machine: (
    <>
      <path d="M3 21h18M5 21V4.5M19 21V4.5M5 4.5h14" />
      <rect x="10" y="4.5" width="4" height="7" />
      <path d="M12 11.5v3M7.5 17.5h9" />
    </>
  ),
};

export type GlyphProps = {
  name: GlyphName;
  /** Top-left corner and edge length, in the parent SVG's units. */
  x?: number;
  y?: number;
  size?: number;
  /** Stroke colour — a token or currentColor. */
  color?: string;
  /**
   * A diagonal strike in the accent colour: „this goes away". Used only where the
   * copy says the thing ends — never as a style.
   */
  struck?: boolean;
  /**
   * Stroke weight in the PARENT's units. Default: 1.75 glyph units, i.e. it grows
   * with `size`. A page figure passes a fixed weight so a 56-unit glyph draws with
   * the same line as the figure's arrows, not a line 2.3× heavier.
   */
  weight?: number;
};

/** One pictogram as an SVG group, for use inside a larger <svg>. */
export function Glyph({
  name,
  x = 0,
  y = 0,
  size = 24,
  color = 'currentColor',
  struck = false,
  weight,
}: GlyphProps) {
  const k = size / 24;
  const sw = weight === undefined ? 1.75 : weight / k;
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <g stroke={color} fill="none" strokeWidth={sw} {...S}>
        {PATHS[name]}
      </g>
      {struck ? (
        <path d="M1 23L23 1" stroke="var(--color-accent)" strokeWidth={sw * 1.3} strokeLinecap="round" />
      ) : null}
    </g>
  );
}

/**
 * A short row of glyphs with arrows between them — a card-title pictogram.
 * aria-hidden: it restates the title next to it, and a screen reader would read
 * the same claim twice.
 */
/**
 * accent = a manual step (red, as in the page figures); strong = the outcome the
 * sentence resolves to (primary ink). Red never marks the good result.
 */
export type GlyphStep = { name: GlyphName; struck?: boolean; accent?: boolean; strong?: boolean };

export function GlyphRow({ steps, className = '' }: { steps: GlyphStep[][]; className?: string }) {
  // steps: groups separated by arrows; glyphs within a group sit side by side.
  const G = 24;
  const GAP = 4;
  const ARROW = 22;
  let x = 0;
  const parts: ReactNode[] = [];
  steps.forEach((group, gi) => {
    if (gi > 0) {
      parts.push(
        <path
          key={`a${gi}`}
          d={`M${x + 3} 12h${ARROW - 6}M${x + ARROW - 7} 8.5l3.5 3.5-3.5 3.5`}
          stroke="var(--color-text-muted)"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />,
      );
      x += ARROW;
    }
    group.forEach((g, i) => {
      if (i > 0) x += GAP;
      parts.push(
        <Glyph
          key={`g${gi}-${i}`}
          name={g.name}
          x={x}
          struck={g.struck}
          color={
            g.accent
              ? 'var(--color-accent)'
              : g.strong
                ? 'var(--color-text-primary)'
                : 'var(--color-text-secondary)'
          }
        />,
      );
      x += G;
    });
  });
  return (
    <svg
      viewBox={`-2 -2 ${x + 4} ${G + 4}`}
      height={28}
      width={((x + 4) / (G + 4)) * 28}
      aria-hidden="true"
      focusable="false"
      className={`block ${className}`}
    >
      {parts}
    </svg>
  );
}

/**
 * The card pictogram per solution path. A branch without an entry gets none — a
 * glyph is added only where the card's sentence names objects.
 */
export const cardGlyphs: Record<string, GlyphStep[][]> = {
  // „A rendelések e-mailben jönnek, és valaki kézzel viszi be"
  '/megoldasok/vallalatiranyitas': [[{ name: 'envelope' }], [{ name: 'keyboard', accent: true }]],
  // „Nem kell nekem ERP. Csak legyen vége a káosznak" — the page names the chaos
  // (calendar in the phone, invoicing on a website, requests in a notebook) and
  // says what ends: the calendar and the notebook. Invoicing STAYS
  // (ugyviteli-rend.ts FAQ), so it is not struck here.
  '/megoldasok/ugyviteli-rend': [
    [
      { name: 'phone', struck: true },
      { name: 'notebook', struck: true },
    ],
    [{ name: 'system', strong: true }],
  ],
  // „Agentekkel akarok dolgozni, nem képernyőkkel"
  '/megoldasok/agent-vezerelt-feluletek': [[{ name: 'system', struck: true }], [{ name: 'agent', strong: true }]],
  // „A szerkesztő ne HTML-lel küzdjön"
  '/megoldasok/tartalom-agentekkel': [[{ name: 'code', struck: true }]],
  // „A terv és a gép között kézi munka van"
  '/megoldasok/gyartoszoftver': [[{ name: 'drawing' }], [{ name: 'person', accent: true }], [{ name: 'machine' }]],
};
