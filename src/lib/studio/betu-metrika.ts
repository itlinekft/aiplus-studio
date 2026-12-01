/**
 * FONT METRICS FROM THE FONT FILE ITSELF — `kozossegi-kep` D3.
 *
 * The social image renderer (`social-kep.ts`) breaks every line itself and hands Satori one element per line, so the
 * text cannot overflow or wrap differently from what was measured. That needs the advance width of each character in
 * the tenant's own font, read here from the TrueType / OpenType tables: `head` (units per em), `hhea` + `hmtx` (the
 * advance widths) and `cmap` (character → glyph; formats 4 and 12).
 *
 * The same table answers which characters the font has NO glyph for. That is the guard against a cut or replaced
 * glyph: a slide text with a character the font lacks is refused before rendering (principle 2: a fallback-font image
 * is silently worse than none), and Satori is never left to fetch a fallback font with the slide text in the URL.
 *
 * Kerning is ignored: it only narrows a line, so the measured width is an upper bound and the fit stays safe.
 *
 * ⚠ PURE (no I/O): the unit tests feed it the font next/og ships. Imports are RELATIVE.
 */

export type BetuMetrika = {
  /** The width of `szoveg` at `px` font size, in pixels. Characters without a glyph count as the font's `.notdef`. */
  readonly szelesseg: (szoveg: string, px: number) => number;
  /** The distinct characters of `szoveg` the font has no glyph for (whitespace and line breaks excepted). */
  readonly hianyzik: (szoveg: string) => string[];
};

export class BetuFormatumHiba extends Error {
  constructor(ok: string) {
    super(`[betu-metrika] not a TrueType/OpenType font: ${ok}`);
    this.name = 'BetuFormatumHiba';
  }
}

/** The first four bytes of a font file Satori reads: TrueType (`0x00010000`, `true`) or CFF OpenType (`OTTO`). */
export function betuFajl(b: Uint8Array): boolean {
  if (b.length < 12) return false;
  const tag = String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!);
  return (b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || tag === 'true' || tag === 'OTTO';
}

export function betuMetrika(bajtok: Uint8Array): BetuMetrika {
  if (!betuFajl(bajtok)) throw new BetuFormatumHiba('signature');
  const v = new DataView(bajtok.buffer, bajtok.byteOffset, bajtok.byteLength);
  const tablak = new Map<string, number>();
  const n = v.getUint16(4);
  for (let i = 0; i < n; i++) {
    const r = 12 + i * 16;
    const tag = String.fromCharCode(v.getUint8(r), v.getUint8(r + 1), v.getUint8(r + 2), v.getUint8(r + 3));
    tablak.set(tag, v.getUint32(r + 8));
  }
  const head = tablak.get('head');
  const hhea = tablak.get('hhea');
  const hmtx = tablak.get('hmtx');
  const cmap = tablak.get('cmap');
  if (head === undefined || hhea === undefined || hmtx === undefined || cmap === undefined) throw new BetuFormatumHiba('missing table');
  const unitsPerEm = v.getUint16(head + 18);
  const hMetrikaSzam = v.getUint16(hhea + 34);
  if (unitsPerEm === 0 || hMetrikaSzam === 0) throw new BetuFormatumHiba('empty metrics');

  const elorehaladas = (glyph: number) => v.getUint16(hmtx + 4 * Math.min(glyph, hMetrikaSzam - 1));
  const glyph = cmapOlvaso(v, cmap);

  const cache = new Map<number, number>();
  const egyseg = (cp: number) => {
    let w = cache.get(cp);
    if (w === undefined) {
      w = elorehaladas(glyph(cp));
      cache.set(cp, w);
    }
    return w;
  };

  return {
    szelesseg(szoveg, px) {
      let egysegek = 0;
      for (const c of szoveg) egysegek += egyseg(c.codePointAt(0)!);
      return (egysegek * px) / unitsPerEm;
    },
    hianyzik(szoveg) {
      const ki = new Set<string>();
      for (const c of szoveg) {
        if (/\s/u.test(c)) continue;
        if (glyph(c.codePointAt(0)!) === 0) ki.add(c);
      }
      return [...ki];
    },
  };
}

/** The best Unicode `cmap` subtable: (3,10) or (0,4+) format 12 first, then (3,1) or (0,*) format 4. */
function cmapOlvaso(v: DataView, cmap: number): (cp: number) => number {
  const szam = v.getUint16(cmap + 2);
  let f12: number | null = null;
  let f4: number | null = null;
  for (let i = 0; i < szam; i++) {
    const r = cmap + 4 + i * 8;
    const platform = v.getUint16(r);
    const kodolas = v.getUint16(r + 2);
    const hely = cmap + v.getUint32(r + 4);
    const formatum = v.getUint16(hely);
    const unicode = platform === 0 || (platform === 3 && (kodolas === 1 || kodolas === 10));
    if (!unicode) continue;
    if (formatum === 12 && f12 === null) f12 = hely;
    if (formatum === 4 && f4 === null) f4 = hely;
  }
  if (f12 !== null) {
    const csoportok = v.getUint32(f12 + 12);
    const t = f12 + 16;
    return (cp) => {
      let lo = 0;
      let hi = csoportok - 1;
      while (lo <= hi) {
        const k = (lo + hi) >> 1;
        const eleje = v.getUint32(t + k * 12);
        const vege = v.getUint32(t + k * 12 + 4);
        if (cp < eleje) hi = k - 1;
        else if (cp > vege) lo = k + 1;
        else return v.getUint32(t + k * 12 + 8) + (cp - eleje);
      }
      return 0;
    };
  }
  if (f4 !== null) {
    const seg = v.getUint16(f4 + 6) / 2;
    const vegek = f4 + 14;
    const kezdetek = vegek + seg * 2 + 2;
    const deltak = kezdetek + seg * 2;
    const tolasok = deltak + seg * 2;
    return (cp) => {
      if (cp > 0xffff) return 0;
      for (let i = 0; i < seg; i++) {
        if (v.getUint16(vegek + i * 2) < cp) continue;
        const eleje = v.getUint16(kezdetek + i * 2);
        if (eleje > cp) return 0;
        const delta = v.getInt16(deltak + i * 2);
        const tolas = v.getUint16(tolasok + i * 2);
        if (tolas === 0) return (cp + delta) & 0xffff;
        const g = v.getUint16(tolasok + i * 2 + tolas + (cp - eleje) * 2);
        return g === 0 ? 0 : (g + delta) & 0xffff;
      }
      return 0;
    };
  }
  throw new BetuFormatumHiba('no unicode cmap');
}
