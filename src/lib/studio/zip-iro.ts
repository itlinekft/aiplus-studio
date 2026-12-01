/**
 * A MINIMAL ZIP WRITER — `kozossegi-anyagok` D4. Stored entries only (no compression: JPEG and PNG are compressed
 * already), CRC-32 from `node:zlib`, UTF-8 names (general-purpose flag bit 11), a fixed timestamp so the same images
 * give the same bytes. Enough for a carousel's few megabytes; no ZIP64, so the caller keeps the total far under 4 GB
 * (the Studio's images are at most 4 MB each and at most 20 per post).
 *
 * ⚠ Imports are RELATIVE (Node tests load this module).
 */
import { crc32 } from 'node:zlib';

export type ZipBejegyzes = { readonly nev: string; readonly adat: Uint8Array };

/** 1980-01-01 00:00 in DOS time/date: the zip's fixed timestamp (the archive is built per download, nothing to date). */
const DOS_IDO = 0;
const DOS_DATUM = (0 << 9) | (1 << 5) | 1;
const UTF8_JELZO = 0x0800;

export function zipIr(bejegyzesek: readonly ZipBejegyzes[]): Uint8Array {
  const reszek: Buffer[] = [];
  const kozpont: Buffer[] = [];
  let eltolas = 0;
  for (const b of bejegyzesek) {
    const nev = Buffer.from(b.nev, 'utf8');
    const adat = Buffer.from(b.adat.buffer, b.adat.byteOffset, b.adat.byteLength);
    const crc = crc32(adat);
    const helyi = Buffer.alloc(30);
    helyi.writeUInt32LE(0x04034b50, 0);
    helyi.writeUInt16LE(20, 4);
    helyi.writeUInt16LE(UTF8_JELZO, 6);
    helyi.writeUInt16LE(0, 8);
    helyi.writeUInt16LE(DOS_IDO, 10);
    helyi.writeUInt16LE(DOS_DATUM, 12);
    helyi.writeUInt32LE(crc, 14);
    helyi.writeUInt32LE(adat.length, 18);
    helyi.writeUInt32LE(adat.length, 22);
    helyi.writeUInt16LE(nev.length, 26);
    helyi.writeUInt16LE(0, 28);
    const k = Buffer.alloc(46);
    k.writeUInt32LE(0x02014b50, 0);
    k.writeUInt16LE(20, 4);
    k.writeUInt16LE(20, 6);
    k.writeUInt16LE(UTF8_JELZO, 8);
    k.writeUInt16LE(0, 10);
    k.writeUInt16LE(DOS_IDO, 12);
    k.writeUInt16LE(DOS_DATUM, 14);
    k.writeUInt32LE(crc, 16);
    k.writeUInt32LE(adat.length, 20);
    k.writeUInt32LE(adat.length, 24);
    k.writeUInt16LE(nev.length, 28);
    k.writeUInt32LE(eltolas, 42);
    reszek.push(helyi, nev, adat);
    kozpont.push(k, nev);
    eltolas += helyi.length + nev.length + adat.length;
  }
  const kozpontHossz = kozpont.reduce((s, b) => s + b.length, 0);
  const veg = Buffer.alloc(22);
  veg.writeUInt32LE(0x06054b50, 0);
  veg.writeUInt16LE(bejegyzesek.length, 8);
  veg.writeUInt16LE(bejegyzesek.length, 10);
  veg.writeUInt32LE(kozpontHossz, 12);
  veg.writeUInt32LE(eltolas, 16);
  return new Uint8Array(Buffer.concat([...reszek, ...kozpont, veg]));
}
