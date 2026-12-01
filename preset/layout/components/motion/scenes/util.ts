// Amit minden jelenet használ. Semmi állapot, semmi DOM a modul szintjén.

export const NS = 'http://www.w3.org/2000/svg';

/** A jelenetek koordinátarendszere — a hősképek natív mérete. */
export const W = 1344;
export const H = 768;

export const RED = '#f82f32';
export const GREEN = '#39e87e';

export function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, name) as SVGElementTagNameMap[K];
  for (const k in attrs) node.setAttribute(k, String(attrs[k]));
  return node;
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** smoothstep — a konvergencia élét lágyítja, hogy ne törjön meg a szál. */
export const smooth = (u: number) => u * u * (3 - 2 * u);

/**
 * Determinisztikus PRNG. A rács MINDEN betöltéskor ugyanaz — enélkül a lap
 * minden látogatásnál más képet mutatna, és a videórender sem egyezne a lappal.
 */
export function prng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
