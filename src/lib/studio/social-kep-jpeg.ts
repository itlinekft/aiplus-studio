/**
 * PNG → JPEG for the social images — `kozossegi-poszt-2` D1. Instagram's content-publishing API takes JPEG only
 * („JPEG is the only image format supported", IG User media reference), so the Studio-drawn slides of an Instagram
 * draft are stored as JPEG.
 *
 * No native dependency (no `sharp`, no canvas): the PNG that `next/og` gives is decoded here with `node:zlib`, and
 * the pixels are encoded by `jpeg-js` (pure JavaScript, BSD-3-Clause, pinned to 0.4.4 in `package.json`). Both run in
 * `next build`, on Vercel's Node runtime and in the Node unit tests alike.
 *
 * The decoder reads only what a PNG writer produces for a flat image: 8-bit samples, no interlace, colour types 0, 2,
 * 3, 4 and 6. Anything else is refused by name (`PngNemOlvashatoError`), never guessed at. Transparent pixels are laid
 * on white, because a JPEG has no alpha channel.
 *
 * ⚠ Server only (`node:zlib`). Imports are RELATIVE (Node tests load this module).
 */
import { inflateSync } from 'node:zlib';

import jpegJs from 'jpeg-js';

/** The JPEG quality the Studio uses. 90 keeps the flat colours and the text edges clean (measured in D1). */
export const JPEG_MINOSEG = 90;

/** Instagram's ceiling per image (IG User media reference: „File size: 8 MB maximum."). */
export const INSTAGRAM_KEP_MAX_BAJT = 8 * 1024 * 1024;

/** The largest PNG this decoder unpacks: 40 megapixels, far above a 1080 × 1350 slide. */
const MAX_PIXEL = 40_000_000;

export class PngNemOlvashatoError extends Error {
  readonly ok: string;
  constructor(ok: string) {
    super(`the PNG cannot be decoded here: ${ok}`);
    this.name = 'PngNemOlvashatoError';
    this.ok = ok;
  }
}

export type RgbaKep = { readonly width: number; readonly height: number; readonly data: Uint8Array };

const ALAIRAS = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The number of samples per pixel of a colour type. */
const MINTAK: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** A PNG's pixels as RGBA, 8 bits per sample. */
export function pngDekodol(png: Uint8Array): RgbaKep {
  if (png.length < 33 || ALAIRAS.some((b, i) => png[i] !== b)) throw new PngNemOlvashatoError('not a PNG');
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let width = 0;
  let height = 0;
  let szinTipus = -1;
  let paletta: Uint8Array | null = null;
  let atlatszo: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  for (let p = 8; p + 8 <= png.length; ) {
    const hossz = v.getUint32(p);
    const tipus = String.fromCharCode(png[p + 4]!, png[p + 5]!, png[p + 6]!, png[p + 7]!);
    const adat = png.subarray(p + 8, p + 8 + hossz);
    if (adat.length !== hossz) throw new PngNemOlvashatoError('truncated chunk');
    if (tipus === 'IHDR') {
      width = v.getUint32(p + 8);
      height = v.getUint32(p + 12);
      const melyseg = png[p + 16]!;
      szinTipus = png[p + 17]!;
      const atsoroz = png[p + 20]!;
      if (melyseg !== 8) throw new PngNemOlvashatoError(`bit depth ${melyseg}`);
      if (atsoroz !== 0) throw new PngNemOlvashatoError('interlaced');
      if (MINTAK[szinTipus] === undefined) throw new PngNemOlvashatoError(`colour type ${szinTipus}`);
      if (width === 0 || height === 0 || width * height > MAX_PIXEL) throw new PngNemOlvashatoError(`size ${width}x${height}`);
    } else if (tipus === 'PLTE') paletta = adat;
    else if (tipus === 'tRNS') atlatszo = adat;
    else if (tipus === 'IDAT') idat.push(adat);
    else if (tipus === 'IEND') break;
    p += 12 + hossz;
  }
  if (szinTipus < 0) throw new PngNemOlvashatoError('no IHDR');
  if (szinTipus === 3 && paletta === null) throw new PngNemOlvashatoError('palette image without PLTE');

  const bpp = MINTAK[szinTipus]!;
  const sorHossz = width * bpp;
  const nyers = inflateSync(Buffer.concat(idat));
  if (nyers.length < height * (sorHossz + 1)) throw new PngNemOlvashatoError('short image data');

  // Unfilter in place, row by row (RFC 2083 §6).
  const minta = new Uint8Array(height * sorHossz);
  for (let y = 0; y < height; y++) {
    const szuro = nyers[y * (sorHossz + 1)]!;
    const be = y * (sorHossz + 1) + 1;
    const ki = y * sorHossz;
    for (let x = 0; x < sorHossz; x++) {
      const r = nyers[be + x]!;
      const a = x >= bpp ? minta[ki + x - bpp]! : 0;
      const b = y > 0 ? minta[ki - sorHossz + x]! : 0;
      const c = x >= bpp && y > 0 ? minta[ki - sorHossz + x - bpp]! : 0;
      let ertek: number;
      switch (szuro) {
        case 0: ertek = r; break;
        case 1: ertek = r + a; break;
        case 2: ertek = r + b; break;
        case 3: ertek = r + ((a + b) >> 1); break;
        case 4: ertek = r + paeth(a, b, c); break;
        default: throw new PngNemOlvashatoError(`filter ${szuro}`);
      }
      minta[ki + x] = ertek & 0xff;
    }
  }

  // To RGBA, laid on white where a pixel is not opaque.
  const data = new Uint8Array(width * height * 4);
  for (let i = 0, o = 0; i < width * height; i++, o += 4) {
    let r: number, g: number, b: number, a: number;
    switch (szinTipus) {
      case 0: r = g = b = minta[i]!; a = 255; break;
      case 2: r = minta[i * 3]!; g = minta[i * 3 + 1]!; b = minta[i * 3 + 2]!; a = 255; break;
      case 3: {
        const k = minta[i]!;
        r = paletta![k * 3] ?? 0; g = paletta![k * 3 + 1] ?? 0; b = paletta![k * 3 + 2] ?? 0;
        a = atlatszo && k < atlatszo.length ? atlatszo[k]! : 255;
        break;
      }
      case 4: r = g = b = minta[i * 2]!; a = minta[i * 2 + 1]!; break;
      default: r = minta[i * 4]!; g = minta[i * 4 + 1]!; b = minta[i * 4 + 2]!; a = minta[i * 4 + 3]!;
    }
    if (a < 255) {
      r = Math.round((r * a + 255 * (255 - a)) / 255);
      g = Math.round((g * a + 255 * (255 - a)) / 255);
      b = Math.round((b * a + 255 * (255 - a)) / 255);
    }
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return { width, height, data };
}

/** A PNG as a baseline JFIF JPEG (4:4:4, the given quality). Throws `PngNemOlvashatoError` on a PNG it cannot read. */
export function pngbolJpeg(png: Uint8Array, minoseg: number = JPEG_MINOSEG): Uint8Array {
  const kep = pngDekodol(png);
  const ki = jpegJs.encode({ width: kep.width, height: kep.height, data: kep.data }, minoseg);
  return new Uint8Array(ki.data.buffer, ki.data.byteOffset, ki.data.byteLength);
}

/** Whether the bytes are a JPEG (SOI marker). */
export function jpegE(b: Uint8Array): boolean {
  return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}
