import type { Scene, SceneParams } from './types';
import { el, prng, clamp, smooth, RED, GREEN, W, H } from './util';

// SZÁLAK — hullámoznak, ahol lazák, és befognak, ahol összeérnek.
//
// Minden szál képkockánként ÚJRA MINTÁZÓDIK egy haladó szinuszból, amelynek az
// amplitúdója a konvergencia felé elhal (`env`). Ezért hullámzik a bal oldal és
// merev a jobb: nem két animáció, egy képlet két vége.
//
// A fényerőt egy `linearGradient` viszi a vonalon: balra majdnem fekete, a
// csomó után teljes — a forráson is ez a legerősebb jel.

type Strand = {
  y0: number; yb: number;
  k: number; ph: number;
  green: boolean; lw: number;
  /** Egész szám: ennyi kört tesz a szikra egy hurok alatt, így varrat nélkül zár. */
  loops: number;
  pt: number[];
};

export function streams(root: SVGSVGElement): Scene {
  const rng = prng(9012);
  root.appendChild(el('rect', { width: W, height: H, fill: '#0b0b0e' }));

  const defs = el('defs');
  const grad = el('linearGradient', { id: 'hb-flow', x1: '0', y1: '0', x2: '1', y2: '0' });
  const stops: [string, string][] = [
    ['0', '0'], ['0.18', '0.35'], ['0.62', '0.75'], ['0.80', '1'], ['1', '0.95'],
  ];
  for (const [offset, o] of stops) {
    grad.appendChild(el('stop', { offset, 'stop-color': '#ffffff', 'stop-opacity': o }));
  }
  defs.appendChild(grad);
  root.appendChild(defs);

  const XC = W * 0.72;
  const CY = H * 0.47;
  const COUNT = 17;

  const strands: Strand[] = [];
  for (let i = 0; i < COUNT; i++) {
    const u = (i / (COUNT - 1)) * 2 - 1;
    strands.push({
      y0: CY + u * 230 + (rng() - 0.5) * 26,
      yb: CY + u * 13,
      k: 0.0052 + rng() * 0.0042,
      ph: rng() * Math.PI * 2,
      green: i === 5 || i === 12,
      lw: 0.9 + rng() * 1.5,
      loops: 1 + ((rng() * 2) | 0),
      pt: [rng(), rng(), rng()],
    });
  }

  const g = el('g', { filter: 'url(#hb-soft)' });
  root.appendChild(g);

  const paths = strands.map((s) => {
    const p = el('path', {
      fill: 'none', stroke: s.green ? GREEN : RED,
      'stroke-width': s.lw, opacity: 0.85, 'stroke-linecap': 'round',
    });
    g.appendChild(p);
    return p;
  });

  const sparks: SVGCircleElement[] = [];
  for (const s of strands) {
    for (let i = 0; i < s.pt.length; i++) {
      const c = el('circle', { r: 1.9, fill: '#fff2ec', opacity: 0.9 });
      g.appendChild(c);
      sparks.push(c);
    }
  }

  const yAt = (s: Strand, x: number, t: number, w: number, A: number) => {
    const u = clamp((x + 60) / (XC + 60), 0, 1);
    const e = smooth(u);
    const base = s.y0 + (s.yb - s.y0) * e;
    const env = (1 - e) * (1 - e) + 0.055;
    return base + A * env * Math.sin(s.k * x - w * t * 3 + s.ph);
  };

  return {
    draw(t: number, p: SceneParams) {
      const w = (2 * Math.PI) / p.period;
      const A = p.amount * 520;

      for (let i = 0; i < strands.length; i++) {
        const s = strands[i];
        let d = '';
        for (let x = -60; x <= W + 60; x += 14) {
          d += (x === -60 ? 'M' : 'L') + x.toFixed(0) + ' ' + yAt(s, x, t, w, A).toFixed(1);
        }
        paths[i].setAttribute('d', d);
      }

      let n = 0;
      for (const s of strands) {
        for (let j = 0; j < s.pt.length; j++) {
          const c = sparks[n++];
          if (j >= p.flow / 3.4) {
            c.setAttribute('opacity', '0');
            continue;
          }
          const u = (s.pt[j] + (t / p.period) * s.loops) % 1;
          const x = -60 + u * (W + 120);
          c.setAttribute('cx', x.toFixed(1));
          c.setAttribute('cy', yAt(s, x, t, w, A).toFixed(1));
          c.setAttribute('fill', s.green ? '#d8ffe8' : '#fff2ec');
          c.setAttribute('opacity', (0.25 + 0.75 * Math.sin(Math.PI * u)).toFixed(2));
        }
      }
    },
  };
}
