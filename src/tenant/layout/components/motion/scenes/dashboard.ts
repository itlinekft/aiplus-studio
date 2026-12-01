import type { Scene, SceneParams } from './types';
import { el, prng, clamp, RED, GREEN, W, H } from './util';

// ÜVEGLAPOK — ez az egyetlen hős, amelynek a TÁRGYA egy felület, tehát a
// felület mozog: a lapok külön-külön fázison sodródnak, ezért nyílnak és
// fedik egymást, és a halom mélységnek olvasódik, nem kollázsnak.
//
// Bent az adat él: az oszlopok saját periódusukon lélegeznek, a vonal újrarajzolódik,
// és egy fényes fej fut végig rajta. Kitalált szám nem látszik sehol — a diagramok
// absztraktak, épp mint a forráson.

type Bar = { rect: SVGRectElement; glow: SVGRectElement; base: number; ph: number };
type Pt = { base: number; ph: number };
type Geom = { px: number; py: number; iw: number; ih: number };

type Card = {
  kind: 'bar' | 'line';
  n: number;
  ph: number;
  g: SVGGElement;
  geom: Geom;
  bars: Bar[];
  pts: Pt[];
  line: SVGPathElement | null;
  lineGlow: SVGPathElement | null;
  head: SVGCircleElement | null;
};

type Spec = {
  x: number; y: number; w: number; h: number;
  kind: 'bar' | 'line'; colour: string; n: number; ph: number;
};

export function dashboard(root: SVGSVGElement): Scene {
  const rng = prng(3311);
  root.appendChild(el('rect', { width: W, height: H, fill: '#0d0d10' }));

  const specs: Spec[] = [
    { x: 840, y: 180, w: 270, h: 140, kind: 'bar', colour: RED, n: 8, ph: 0.0 },
    { x: 985, y: 262, w: 300, h: 175, kind: 'line', colour: RED, n: 11, ph: 1.7 },
    { x: 1185, y: 355, w: 250, h: 140, kind: 'bar', colour: RED, n: 8, ph: 3.1 },
    { x: 990, y: 468, w: 270, h: 135, kind: 'bar', colour: GREEN, n: 9, ph: 4.6 },
  ];

  const cards: Card[] = specs.map((s) => {
    const g = el('g');
    g.appendChild(el('rect', {
      x: s.x, y: s.y, width: s.w, height: s.h, rx: 18,
      fill: 'rgba(255,255,255,0.037)', stroke: 'rgba(255,255,255,0.10)', 'stroke-width': 1,
    }));
    const glow = el('g', { filter: 'url(#hb-soft)', opacity: 0.85 });
    const ink = el('g');
    g.appendChild(glow);
    g.appendChild(ink);
    root.appendChild(g);

    const px = s.x + 26;
    const py = s.y + s.h - 26;
    const iw = s.w - 52;
    const ih = s.h - 52;
    ink.appendChild(el('path', {
      d: `M${px} ${s.y + 22}L${px} ${py}L${s.x + s.w - 22} ${py}`,
      fill: 'none', stroke: s.colour, 'stroke-width': 1.6, opacity: 0.85,
    }));

    const card: Card = {
      kind: s.kind, n: s.n, ph: s.ph, g,
      geom: { px, py, iw, ih },
      bars: [], pts: [], line: null, lineGlow: null, head: null,
    };

    if (s.kind === 'bar') {
      const bw = iw / (s.n * 1.75);
      for (let i = 0; i < s.n; i++) {
        const x = px + 8 + i * (iw / s.n);
        const rect = el('rect', { x, width: bw, fill: s.colour, rx: 1 });
        const glowRect = el('rect', { x, width: bw, fill: s.colour, rx: 1 });
        ink.appendChild(rect);
        glow.appendChild(glowRect);
        card.bars.push({ rect, glow: glowRect, base: 0.25 + rng() * 0.72, ph: rng() * Math.PI * 2 });
      }
    } else {
      for (let i = 0; i < s.n; i++) {
        card.pts.push({ base: 0.16 + (i / (s.n - 1)) * 0.6 + rng() * 0.24, ph: rng() * Math.PI * 2 });
      }
      card.line = el('path', { fill: 'none', stroke: s.colour, 'stroke-width': 2.1, 'stroke-linejoin': 'round' });
      card.lineGlow = el('path', { fill: 'none', stroke: s.colour, 'stroke-width': 2.6, 'stroke-linejoin': 'round' });
      card.head = el('circle', { r: 3.4, fill: '#ffd8cf' });
      ink.appendChild(card.line);
      glow.appendChild(card.lineGlow);
      ink.appendChild(card.head);
    }
    return card;
  });

  return {
    draw(t: number, p: SceneParams) {
      const w = (2 * Math.PI) / p.period;
      const D = p.drift;

      for (const c of cards) {
        const dx = D * Math.sin(w * t + c.ph);
        const dy = D * 0.62 * Math.sin(2 * w * t + c.ph * 1.6);
        c.g.setAttribute('transform', `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`);

        const { py, px, iw, ih } = c.geom;
        if (c.kind === 'bar') {
          for (const b of c.bars) {
            const v = clamp(b.base + p.amount * 3.2 * Math.sin(w * t + b.ph), 0.06, 1);
            const h = v * ih;
            const y = py - h;
            b.rect.setAttribute('y', y.toFixed(1));
            b.rect.setAttribute('height', h.toFixed(1));
            b.glow.setAttribute('y', y.toFixed(1));
            b.glow.setAttribute('height', h.toFixed(1));
          }
        } else if (c.line && c.lineGlow && c.head) {
          let d = '';
          const xs: [number, number][] = [];
          c.pts.forEach((q, i) => {
            const v = clamp(q.base + p.amount * 2.4 * Math.sin(w * t + q.ph), 0.05, 1);
            const x = px + 8 + (i / (c.n - 1)) * (iw - 16);
            const y = py - v * ih;
            xs.push([x, y]);
            d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
          });
          c.line.setAttribute('d', d);
          c.lineGlow.setAttribute('d', d);
          const u = (t / p.period) % 1;
          const fi = u * (xs.length - 1);
          const i0 = Math.floor(fi);
          const f = fi - i0;
          const a = xs[i0];
          const b = xs[Math.min(i0 + 1, xs.length - 1)];
          c.head.setAttribute('cx', (a[0] + (b[0] - a[0]) * f).toFixed(1));
          c.head.setAttribute('cy', (a[1] + (b[1] - a[1]) * f).toFixed(1));
        }
      }
    },
  };
}
