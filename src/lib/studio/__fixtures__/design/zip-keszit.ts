/**
 * Tesztekhez: egy kis zip-író (stored vagy deflate), hogy a jó és a rossz design-csomagokat a teszt maga rakja össze,
 * bináris fixture nélkül. A rossz esetekhez a mezők felülírhatók (deklarált méret, külső attribútum, flag).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

export type ZipBejegyzes = {
  ut: string;
  adat: Uint8Array;
  deflate?: boolean;
  /** Hamis deklarált kibontott méret (a zip-bomba és a hazug fejléc teszteléséhez). */
  kibontottHazug?: number;
  kulsoAttr?: number;
  flag?: number;
};

export function zipKeszit(bejegyzesek: readonly ZipBejegyzes[]): Uint8Array {
  const helyiek: Buffer[] = [];
  const kozpontiak: Buffer[] = [];
  let eltolas = 0;
  for (const e of bejegyzesek) {
    const nev = Buffer.from(e.ut, 'utf8');
    const adat = Buffer.from(e.adat);
    const tomor = e.deflate ? deflateRawSync(adat) : adat;
    const crc = crc32(adat);
    const kibontott = e.kibontottHazug ?? adat.length;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(e.flag ?? 0, 6);
    h.writeUInt16LE(e.deflate ? 8 : 0, 8);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(tomor.length, 18);
    h.writeUInt32LE(kibontott, 22);
    h.writeUInt16LE(nev.length, 26);
    const k = Buffer.alloc(46);
    k.writeUInt32LE(0x02014b50, 0);
    k.writeUInt16LE(0x031e, 4);
    k.writeUInt16LE(20, 6);
    k.writeUInt16LE(e.flag ?? 0, 8);
    k.writeUInt16LE(e.deflate ? 8 : 0, 10);
    k.writeUInt32LE(crc, 16);
    k.writeUInt32LE(tomor.length, 20);
    k.writeUInt32LE(kibontott, 24);
    k.writeUInt16LE(nev.length, 28);
    k.writeUInt32LE(e.kulsoAttr ?? (0o100644 << 16) >>> 0, 38);
    k.writeUInt32LE(eltolas, 42);
    helyiek.push(h, nev, tomor);
    kozpontiak.push(k, nev);
    eltolas += h.length + nev.length + tomor.length;
  }
  const kozponti = Buffer.concat(kozpontiak);
  const veg = Buffer.alloc(22);
  veg.writeUInt32LE(0x06054b50, 0);
  veg.writeUInt16LE(bejegyzesek.length, 8);
  veg.writeUInt16LE(bejegyzesek.length, 10);
  veg.writeUInt32LE(kozponti.length, 12);
  veg.writeUInt32LE(eltolas, 16);
  return new Uint8Array(Buffer.concat([...helyiek, kozponti, veg]));
}

/** A fixture folder's files, `/`-separated paths relative to it, sorted. */
export function mappaFajlok(mappa: string): Map<string, Uint8Array> {
  const gyoker = fileURLToPath(new URL(`./${mappa}/`, import.meta.url));
  const ki = new Map<string, Uint8Array>();
  const bejar = (d: string) => {
    for (const n of readdirSync(d).sort()) {
      const t = join(d, n);
      if (statSync(t).isDirectory()) bejar(t);
      else ki.set(relative(gyoker, t).split('\\').join('/'), new Uint8Array(readFileSync(t)));
    }
  };
  bejar(gyoker);
  return ki;
}

const mappaZip = (mappa: string) => zipKeszit([...mappaFajlok(mappa)].map(([ut, adat]) => ({ ut, adat, deflate: true })));

/** A minta-export (kitalált asztalosműhely, a Claude Design formátumában) zipként, `project/…` utakkal. */
export function mintaZip(): Uint8Array {
  return mappaZip('minta');
}

/**
 * `design-utod`: an invented „Design" artifact package, as the client's Claude packs it — two page boards, one
 * 1080×1350 social board, one blob image referenced as `/_blob/<id>`, a design system's `tokens.json`, and no runtime.
 */
export function artifactZip(): Uint8Array {
  return mappaZip('artifact');
}

/** The artifact fixture's blob map (`project/blobs.json`). */
export const ARTIFACT_BLOB_ID = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
