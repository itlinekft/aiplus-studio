import type { Scene, SceneParams } from './types';
import { el, prng, RED, GREEN, W, H } from './util';

// PLEXUS — a kapcsolatok a mozgás KÖVETKEZMÉNYEI, nem koreográfia.
//
// 185 pont sodródik a saját lassú pályáján, és két pont közé akkor kerül él, ha
// egymás `link` sugarán belülre érnek. Semmi nem írja elő, mikor kapcsolódnak:
// a topológia a mező lélegzéséből esik ki. Ez a különbség egy „hálózat képe" és
// egy hálózat között, és ez a /  lap állítása is.
//
// A közép ÜRESEN MARAD (a `hole` elutasítja az odaeső mintákat) — oda szöveg jön.

type Point = {
  x: number; y: number;
  p1: number; p2: number;
  r: number;
  soft: boolean;
  green: boolean;
  /** 0 = sima pont; >0 = a forrás fényes vízszintes szakaszainak hossza. */
  dash: number;
  cx: number; cy: number;
};

export function network(root: SVGSVGElement): Scene {
  const rng = prng(4417);
  root.appendChild(el('rect', { width: W, height: H, fill: '#0c0d11' }));

  // A sűrű csomók a peremen ülnek, ahogy a forráson is.
  const knots = [
    [55, 255], [150, 470], [300, 700], [700, 725], [915, 700],
    [1245, 300], [1160, 545], [850, 45], [205, 60], [1290, 470],
  ];
  const hole = (x: number, y: number) =>
    ((x - W * 0.5) / (W * 0.335)) ** 2 + ((y - H * 0.5) / (H * 0.4)) ** 2 < 1;

  const pts: Point[] = [];
  while (pts.length < 185) {
    let x: number, y: number;
    if (rng() < 0.66) {
      const q = knots[(rng() * knots.length) | 0];
      const s = 34 + rng() * 95;
      x = q[0] + (rng() + rng() + rng() - 1.5) * s;
      y = q[1] + (rng() + rng() + rng() - 1.5) * s;
    } else {
      x = rng() * W;
      y = rng() * H;
    }
    if (x < -60 || x > W + 60 || y < -60 || y > H + 60) continue;
    if (hole(x, y)) continue;
    pts.push({
      x, y, cx: x, cy: y,
      p1: rng() * Math.PI * 2, p2: rng() * Math.PI * 2,
      r: 1.7 + rng() * 2.4,
      soft: rng() < 0.34,
      green: rng() < 0.03,
      dash: rng() < 0.055 ? 14 + rng() * 22 : 0,
    });
  }

  const eFar = el('path', { fill: 'none', stroke: RED, 'stroke-width': 0.8, opacity: 0.2 });
  const eNear = el('path', { fill: 'none', stroke: RED, 'stroke-width': 1.0, opacity: 0.42 });
  root.appendChild(eFar);
  root.appendChild(eNear);

  // Két réteg: a harmaduk elmosva ül, ez adja vissza a forrás mélységélességét.
  const far = el('g', { filter: 'url(#hb-soft)' });
  const near = el('g');
  root.appendChild(far);
  root.appendChild(near);

  const marks = pts.map((n) => {
    if (!n.dash) return null;
    const m = el('line', {
      stroke: n.green ? GREEN : '#ff5a4a',
      'stroke-width': 6.5, 'stroke-linecap': 'round', opacity: 0.9,
    });
    (n.soft ? far : near).appendChild(m);
    return m;
  });
  const dots = pts.map((n) => {
    const c = el('circle', { fill: n.green ? GREEN : '#ff3b3e' });
    (n.soft ? far : near).appendChild(c);
    return c;
  });

  return {
    draw(t: number, p: SceneParams) {
      const w = (2 * Math.PI) / p.period;
      const A = p.amount * 230;
      const L = p.link;
      const L2 = L * L;
      const near2 = (L * 0.58) ** 2;

      for (let i = 0; i < pts.length; i++) {
        const n = pts[i];
        n.cx = n.x + A * Math.sin(w * t + n.p1);
        n.cy = n.y + A * 0.8 * Math.sin(2 * w * t + n.p2);
        const c = dots[i];
        c.setAttribute('cx', n.cx.toFixed(1));
        c.setAttribute('cy', n.cy.toFixed(1));
        c.setAttribute('r', (n.r * (0.85 + 0.3 * Math.sin(3 * w * t + n.p1))).toFixed(2));
        const m = marks[i];
        if (m) {
          m.setAttribute('x1', (n.cx - n.dash / 2).toFixed(1));
          m.setAttribute('x2', (n.cx + n.dash / 2).toFixed(1));
          m.setAttribute('y1', n.cy.toFixed(1));
          m.setAttribute('y2', n.cy.toFixed(1));
          m.setAttribute('opacity', (0.45 + 0.5 * Math.abs(Math.sin(w * t + n.p2))).toFixed(2));
        }
      }

      let a = '';
      let b = '';
      for (let i = 0; i < pts.length; i++) {
        const q = pts[i];
        for (let j = i + 1; j < pts.length; j++) {
          const r = pts[j];
          const dx = q.cx - r.cx;
          const dy = q.cy - r.cy;
          const d2 = dx * dx + dy * dy;
          if (d2 > L2) continue;
          const seg = `M${q.cx.toFixed(1)} ${q.cy.toFixed(1)}L${r.cx.toFixed(1)} ${r.cy.toFixed(1)}`;
          if (d2 < near2) b += seg;
          else a += seg;
        }
      }
      eFar.setAttribute('d', a);
      eNear.setAttribute('d', b);
    },
  };
}
