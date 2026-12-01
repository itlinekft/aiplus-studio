import type { Scene, SceneParams } from './types';
import { el, prng } from './util';

// IZOMETRIKUS RÁCS — a /open-source lap rasztere. A csúcsok külön-külön
// sodródnak, és MINDEN ÉL a két végpontjából származik újra képkockánként, tehát
// a gráf hajlik, nem a kép mozdul. A lap állítása maga a nyílt rács: „megnézhető,
// szétbontható drótváz" — egy PNG ennek a képe, ez maga az.

const S = 52;
const IX = Math.cos(Math.PI / 6);
const IY = Math.sin(Math.PI / 6);
const OX = 1070;
const OY = 262;

type Group = 'dim' | 'diag' | 'main' | 'chord' | 'sat' | 'cube';
type Vertex = { x: number; y: number; z: number; g: 'main' | 'sat' | 'cube'; r: number; p1: number; p2: number; p3: number };
type Edge = readonly [number, number];

const ORDER: Group[] = ['dim', 'diag', 'main', 'chord', 'sat', 'cube'];
const STROKE: Record<Group, { stroke: string; width: number; opacity: number }> = {
  dim: { stroke: 'var(--color-accent)', width: 1.0, opacity: 0.17 },
  diag: { stroke: 'var(--color-accent)', width: 1.15, opacity: 0.46 },
  main: { stroke: 'var(--color-accent)', width: 1.7, opacity: 0.88 },
  chord: { stroke: '#ff7a6b', width: 1.2, opacity: 0.4 },
  sat: { stroke: 'var(--color-accent)', width: 1.4, opacity: 0.72 },
  cube: { stroke: '#39e87e', width: 1.9, opacity: 0.95 },
};

export function lattice(root: SVGSVGElement): Scene {
  const rng = prng(20260830);
  const nodes: Vertex[] = [];
  const edges: Record<Group, Edge[]> = { dim: [], diag: [], main: [], chord: [], sat: [], cube: [] };
  const id = new Map<string, number>();
  const key = (x: number, y: number, z: number) => `${x}|${y}|${z}`;

  const push = (x: number, y: number, z: number, g: Vertex['g'], r?: number) => {
    nodes.push({
      x, y, z, g,
      p1: rng() * Math.PI * 2, p2: rng() * Math.PI * 2, p3: rng() * Math.PI * 2,
      r: r !== undefined ? r : g === 'main' ? 3.2 : 2.6,
    });
    return nodes.length - 1;
  };

  // 5×4 alapon, balra hat szint magas, jobbra háromra lépcsőzik.
  const NX = 5;
  const NY = 4;
  const topZ = (x: number) => (x <= 2 ? 5 : 2);
  const has = (x: number, y: number, z: number) => id.has(key(x, y, z));

  for (let x = 0; x < NX; x++)
    for (let y = 0; y < NY; y++)
      for (let z = 0; z <= topZ(x); z++) id.set(key(x, y, z), push(x, y, z, 'main'));

  const surf = new Map<number, boolean>();
  for (const i of id.values()) {
    const { x, y, z } = nodes[i];
    surf.set(i, !(has(x + 1, y, z) && has(x - 1, y, z) && has(x, y + 1, z) && has(x, y - 1, z) && has(x, y, z + 1) && has(x, y, z - 1)));
  }
  for (const i of id.values()) {
    const { x, y, z } = nodes[i];
    for (const [dx, dy, dz] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) {
      const j = id.get(key(x + dx, y + dy, z + dz));
      if (j === undefined) continue;
      (surf.get(i) && surf.get(j) ? edges.main : edges.dim).push([i, j]);
    }
  }
  const AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;
  for (const i of id.values()) {
    const { x, y, z } = nodes[i];
    for (let u = 0; u < 3; u++)
      for (let v = u + 1; v < 3; v++) {
        const U = AX[u];
        const V = AX[v];
        const a = id.get(key(x + U[0], y + U[1], z + U[2]));
        const b = id.get(key(x + V[0], y + V[1], z + V[2]));
        const d = id.get(key(x + U[0] + V[0], y + U[1] + V[1], z + U[2] + V[2]));
        if (a === undefined || b === undefined || d === undefined) continue;
        if (!(surf.get(i) && surf.get(a) && surf.get(b) && surf.get(d))) continue;
        if (rng() < 0.22) continue;
        edges.diag.push(rng() < 0.5 ? [i, d] : [a, b]);
      }
  }
  const surfList = [...id.values()].filter((i) => surf.get(i));
  for (let n = 0; n < 3; n++) {
    const a = surfList[(rng() * surfList.length) | 0];
    let b = a;
    let best = -1;
    for (let t = 0; t < 40; t++) {
      const c = surfList[(rng() * surfList.length) | 0];
      const d = (nodes[a].x - nodes[c].x) ** 2 + (nodes[a].y - nodes[c].y) ** 2 + (nodes[a].z - nodes[c].z) ** 2;
      if (d > best) { best = d; b = c; }
    }
    if (a !== b) edges.chord.push([a, b]);
  }
  for (const n of nodes) { n.x -= (NX - 1) / 2; n.y -= (NY - 1) / 2; n.z -= 2.2; }

  /** Szabad elem elhelyezése azzal a képernyőponttal, ahová esnie kell. */
  const at = (px: number, py: number, z: number): [number, number, number] => {
    const s = (px - OX) / (2 * IX * S);
    const t = (py - OY + z * S) / (2 * IY * S);
    return [t + s, t - s, z];
  };

  const plate = (px: number, py: number, z: number, w: number, h: number, s: number, cluster: boolean) => {
    const [ox, oy, oz] = at(px, py, z);
    const g: number[][] = [];
    for (let i = 0; i <= w; i++) {
      g[i] = [];
      for (let j = 0; j <= h; j++) g[i][j] = push(ox + i * s, oy + j * s, oz, 'sat');
    }
    for (let i = 0; i <= w; i++)
      for (let j = 0; j <= h; j++) {
        if (i < w) edges.sat.push([g[i][j], g[i + 1][j]]);
        if (j < h) edges.sat.push([g[i][j], g[i][j + 1]]);
        if (i < w && j < h) edges.sat.push([g[i][j], g[i + 1][j + 1]]);
      }
    if (!cluster) return;
    const c: number[][] = [];
    for (let i = 0; i < 2; i++) {
      c[i] = [];
      for (let j = 0; j < 2; j++) {
        const n = push(ox + i * s, oy + j * s, oz + 0.5, 'sat', 2.4);
        c[i][j] = n;
        edges.sat.push([n, g[i][j]]);
      }
    }
    edges.sat.push([c[0][0], c[1][0]], [c[1][0], c[1][1]], [c[1][1], c[0][1]], [c[0][1], c[0][0]], [c[0][0], c[1][1]]);
  };
  plate(846, 128, 2.6, 2, 1, 0.95, false);
  plate(748, 182, 1.8, 2, 2, 0.95, false);
  plate(722, 318, 0.2, 2, 2, 0.92, true);
  plate(892, 388, -0.6, 2, 2, 0.92, true);

  // A magányos zöld egységkocka — a rácsban az EGY elem, ami nem a tömbé.
  {
    const [ox, oy, oz] = at(886, 236, 2.0);
    const s = 0.95;
    const c: number[] = [];
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++)
        for (let m = 0; m < 2; m++) c.push(push(ox + i * s, oy + j * s, oz + m * s, 'cube', 0));
    const bit = (n: number, b: number) => (n >> b) & 1;
    for (let a = 0; a < 8; a++)
      for (let b = a + 1; b < 8; b++) {
        let diff = 0;
        for (let q = 0; q < 3; q++) if (bit(a, q) !== bit(b, q)) diff++;
        if (diff === 1) edges.cube.push([c[a], c[b]]);
      }
  }

  // Talajrács — statikus, egyszer épül, sosem mozog.
  {
    const R = 15;
    const out: string[] = [];
    const flat = (x: number, y: number) => [OX + (x - y) * IX * S, OY + (x + y) * IY * S + 2.4 * S];
    for (let i = -R; i <= R; i++) {
      const [ax, ay] = flat(i, -R);
      const [bx, by] = flat(i, R);
      const [cx, cy] = flat(-R, i);
      const [ex, ey] = flat(R, i);
      out.push(`M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`);
      out.push(`M${cx.toFixed(1)} ${cy.toFixed(1)}L${ex.toFixed(1)} ${ey.toFixed(1)}`);
    }
    root.appendChild(el('path', { d: out.join(''), fill: 'none', stroke: '#1b2334', 'stroke-width': 1, opacity: 0.55 }));
  }

  const layer = el('g', { filter: 'url(#hb-soft)' });
  root.appendChild(layer);
  const lines = {} as Record<Group, SVGPathElement>;
  for (const g of ORDER) {
    const p = el('path', {
      fill: 'none', stroke: STROKE[g].stroke,
      'stroke-width': STROKE[g].width, opacity: STROKE[g].opacity,
    });
    layer.appendChild(p);
    lines[g] = p;
  }
  const dots = nodes.map((n) => {
    if (n.r === 0) return null;
    const c = el('circle', { r: n.r, fill: n.g === 'cube' ? '#39e87e' : 'var(--color-accent)' });
    layer.appendChild(c);
    return c;
  });

  const sx = new Float64Array(nodes.length);
  const sy = new Float64Array(nodes.length);

  return {
    draw(t: number, p: SceneParams) {
      const w = (2 * Math.PI) / p.period;
      const A = p.amount;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const x = n.x + A * Math.sin(w * t + n.p1);
        const y = n.y + A * Math.sin(2 * w * t + n.p2);
        const z = n.z + A * 0.8 * Math.sin(3 * w * t + n.p3);
        sx[i] = OX + (x - y) * IX * S;
        sy[i] = OY + (x + y) * IY * S - z * S;
        const c = dots[i];
        if (!c) continue;
        c.setAttribute('cx', sx[i].toFixed(1));
        c.setAttribute('cy', sy[i].toFixed(1));
        c.setAttribute('r', (n.r * (0.86 + 0.22 * Math.sin(2 * w * t + n.p2))).toFixed(2));
      }
      for (const g of ORDER) {
        const list = edges[g];
        let d = '';
        for (let i = 0; i < list.length; i++) {
          const a = list[i][0];
          const b = list[i][1];
          d += `M${sx[a].toFixed(1)} ${sy[a].toFixed(1)}L${sx[b].toFixed(1)} ${sy[b].toFixed(1)}`;
        }
        lines[g].setAttribute('d', d);
      }
    },
  };
}
