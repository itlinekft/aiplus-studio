import type { Scene, SceneParams } from './types';
import { el, prng, RED, GREEN, W, H } from './util';

// NYÁK — a lemez NEM mozog, a jel igen.
//
// Ez szándékos ellentét a többi jelenettel: egy panel nyomvonala merev, tehát a
// hullámoztatása hazugság lenne. A mozgás egy VILÁGÍTÓ SZAKASZ, amely végigfut a
// nyomvonalon — `stroke-dasharray` mintával, aminek az eltolása hurkonként EGÉSZ
// számú mintahosszt lép, így a kör varrat nélkül zár.

const GRID = 26;
const CHAMFER = 7;

type TraceSpec = { d: string; total: number; colour: string; loops: number; ph: number };
type Trace = TraceSpec & { hot: SVGPathElement };
type Pad = { x: number; y: number; colour: string };

export function circuit(root: SVGSVGElement): Scene {
  const rng = prng(5150);
  root.appendChild(el('rect', { width: W, height: H, fill: '#0e0f12' }));

  const specs: TraceSpec[] = [];
  const pads: Pad[] = [];

  const route = (x: number, y: number, dir: number, colour: string, steps: number) => {
    const pts: [number, number][] = [[x, y]];
    let cx = x;
    let cy = y;
    let d = dir;
    for (let s = 0; s < steps; s++) {
      const len = (1 + ((rng() * 4) | 0)) * GRID;
      const nx = cx + (d === 0 ? len : d === 2 ? -len : 0);
      const ny = cy + (d === 1 ? len : d === 3 ? -len : 0);
      if (nx < -40 || nx > W + 40 || ny < 10 || ny > H - 10) break;
      pts.push([nx, ny]);
      cx = nx;
      cy = ny;
      d = rng() < 0.55 ? d : (d + (rng() < 0.5 ? 1 : 3)) % 4;
      if (rng() < 0.34) d = d === 1 || d === 3 ? 0 : d;
    }
    if (pts.length < 2) return;

    // 45°-os letörés minden sarkon — ettől olvasódik NYÁK-nak és nem labirintusnak.
    const out: [number, number][] = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const v1 = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
      const v2 = [Math.sign(c[0] - b[0]), Math.sign(c[1] - b[1])];
      out.push([b[0] - v1[0] * CHAMFER, b[1] - v1[1] * CHAMFER]);
      out.push([b[0] + v2[0] * CHAMFER, b[1] + v2[1] * CHAMFER]);
    }
    out.push(pts[pts.length - 1]);

    let d2 = '';
    let total = 0;
    out.forEach((q, i) => {
      d2 += (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1);
      if (i) total += Math.hypot(q[0] - out[i - 1][0], q[1] - out[i - 1][1]);
    });
    specs.push({ d: d2, total, colour, loops: 1 + ((rng() * 3) | 0), ph: rng() });
    pads.push(
      { x: out[0][0], y: out[0][1], colour },
      { x: out[out.length - 1][0], y: out[out.length - 1][1], colour },
    );
  };

  for (let i = 0; i < 26; i++)
    route(Math.round(rng() * 15) * GRID - 70, Math.round(rng() * 26) * GRID + 50, rng() < 0.84 ? 0 : 1, RED, 3 + ((rng() * 3) | 0));
  for (let i = 0; i < 28; i++)
    route(820 + Math.round(rng() * 17) * GRID, Math.round(rng() * 26) * GRID + 50, rng() < 0.84 ? 0 : 1, GREEN, 3 + ((rng() * 3) | 0));

  const gBase = el('g', { opacity: 0.62 });
  const gHot = el('g', { filter: 'url(#hb-soft)' });
  const gPad = el('g');
  root.appendChild(gBase);
  root.appendChild(gHot);
  root.appendChild(gPad);

  const traces: Trace[] = specs.map((tr) => {
    gBase.appendChild(el('path', { d: tr.d, fill: 'none', stroke: tr.colour, 'stroke-width': 1.45 }));
    const hot = el('path', {
      d: tr.d, fill: 'none',
      stroke: tr.colour === RED ? '#ff6a55' : '#7cffbc',
      'stroke-width': 1.9, 'stroke-linecap': 'round',
    });
    gHot.appendChild(hot);
    return { ...tr, hot };
  });

  const padEls = pads.map((q) => {
    const c = el('circle', { cx: q.x, cy: q.y, r: 2.6, fill: q.colour, opacity: 0.92 });
    gPad.appendChild(c);
    return c;
  });

  return {
    draw(t: number, p: SceneParams) {
      const u = t / p.period;
      for (const tr of traces) {
        const lit = p.lit;
        const pattern = lit + tr.total;
        tr.hot.setAttribute('stroke-dasharray', `${lit} ${tr.total}`);
        tr.hot.setAttribute('stroke-dashoffset', (-((u * tr.loops + tr.ph) % 1) * pattern).toFixed(1));
        tr.hot.setAttribute('opacity', (0.55 + 0.4 * Math.min(1, p.amount * 12)).toFixed(2));
      }
      const w = (2 * Math.PI) / p.period;
      padEls.forEach((c, i) => c.setAttribute('r', (2.6 * (0.8 + 0.35 * Math.sin(2 * w * t + i))).toFixed(2)));
    },
  };
}
