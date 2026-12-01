import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';

import jpegJs from 'jpeg-js';

import { INSTAGRAM_KEP_MAX_BAJT, jpegE, pngbolJpeg, pngDekodol, PngNemOlvashatoError } from './social-kep-jpeg.ts';

// SELFTEST — `kozossegi-poszt-2` D1: the PNG decoder and the JPEG step, on PNGs built here byte by byte (every colour
// type the decoder reads, every filter), and the refusals. The real render → JPEG is measured in
// `social-kep-rajzolo.test.ts` (RJ-05).

const CRC_TABLA = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC_TABLA[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(tipus: string, adat: Uint8Array): Uint8Array {
  const ki = new Uint8Array(12 + adat.length);
  const v = new DataView(ki.buffer);
  v.setUint32(0, adat.length);
  ki.set(new TextEncoder().encode(tipus), 4);
  ki.set(adat, 8);
  v.setUint32(8 + adat.length, crc(ki.subarray(4, 8 + adat.length)));
  return ki;
}

/** A PNG with the given rows of raw samples; each row is filtered with `szurok[y % len]` (the filter is applied here). */
function png(o: { w: number; h: number; tipus: number; melyseg?: number; atsoroz?: number; sorok: number[][]; szurok?: number[]; plte?: number[]; trns?: number[] }): Uint8Array {
  const bpp = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[o.tipus as 0 | 2 | 3 | 4 | 6];
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, o.w);
  v.setUint32(4, o.h);
  ihdr.set([o.melyseg ?? 8, o.tipus, 0, 0, o.atsoroz ?? 0], 8);
  const nyers: number[] = [];
  o.sorok.forEach((sor, y) => {
    const f = o.szurok ? o.szurok[y % o.szurok.length]! : 0;
    const elozo = y > 0 ? o.sorok[y - 1]! : sor.map(() => 0);
    nyers.push(f);
    sor.forEach((x, i) => {
      const a = i >= bpp ? sor[i - bpp]! : 0;
      const b = elozo[i]!;
      const c = i >= bpp ? elozo[i - bpp]! : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]!;
      nyers.push((x - pred + 256) & 0xff);
    });
  });
  const reszek = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    ...(o.plte ? [chunk('PLTE', new Uint8Array(o.plte))] : []),
    ...(o.trns ? [chunk('tRNS', new Uint8Array(o.trns))] : []),
    chunk('IDAT', new Uint8Array(deflateSync(new Uint8Array(nyers)))),
    chunk('IEND', new Uint8Array()),
  ];
  const ki = new Uint8Array(reszek.reduce((s, r) => s + r.length, 0));
  let p = 0;
  for (const r of reszek) {
    ki.set(r, p);
    p += r.length;
  }
  return ki;
}

const pixel = (k: { data: Uint8Array; width: number }, x: number, y: number) => [...k.data.subarray((y * k.width + x) * 4, (y * k.width + x) * 4 + 4)];

test('JP-01 RGB and RGBA through every filter decode to the same pixels; a transparent pixel lands on white', () => {
  // 3 × 5 RGB rows, filters None, Sub, Up, Average, Paeth
  const sorok = Array.from({ length: 5 }, (_, y) => Array.from({ length: 9 }, (_, i) => (y * 40 + i * 25) % 256));
  const k = pngDekodol(png({ w: 3, h: 5, tipus: 2, sorok, szurok: [0, 1, 2, 3, 4] }));
  assert.equal(k.width, 3);
  assert.equal(k.height, 5);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) assert.deepEqual(pixel(k, x, y), [...sorok[y]!.slice(x * 3, x * 3 + 3), 255]);

  const rgba = pngDekodol(png({ w: 2, h: 1, tipus: 6, sorok: [[10, 20, 30, 255, 0, 0, 0, 0]], szurok: [4] }));
  assert.deepEqual(pixel(rgba, 0, 0), [10, 20, 30, 255]);
  assert.deepEqual(pixel(rgba, 1, 0), [255, 255, 255, 255], 'a fully transparent black pixel is white in the JPEG');
});

test('JP-02 grey, grey + alpha and palette (with tRNS) decode', () => {
  assert.deepEqual(pixel(pngDekodol(png({ w: 1, h: 1, tipus: 0, sorok: [[77]] })), 0, 0), [77, 77, 77, 255]);
  assert.deepEqual(pixel(pngDekodol(png({ w: 1, h: 1, tipus: 4, sorok: [[0, 128]] })), 0, 0), [127, 127, 127, 255]);
  const p = pngDekodol(png({ w: 2, h: 1, tipus: 3, sorok: [[1, 0]], plte: [0, 0, 0, 200, 100, 50], trns: [0] }));
  assert.deepEqual(pixel(p, 0, 0), [200, 100, 50, 255]);
  assert.deepEqual(pixel(p, 1, 0), [255, 255, 255, 255], 'palette entry 0 is transparent');
});

test('JP-03 refused by name, never guessed: not a PNG, 16-bit, interlaced, a palette without PLTE', () => {
  const kod = (b: Uint8Array) => {
    try {
      pngDekodol(b);
      return 'decoded';
    } catch (err) {
      assert.ok(err instanceof PngNemOlvashatoError);
      return err.ok;
    }
  };
  assert.equal(kod(new TextEncoder().encode('GIF89a not a png at all, padded to length....')), 'not a PNG');
  assert.equal(kod(png({ w: 1, h: 1, tipus: 2, melyseg: 16, sorok: [[0, 0, 0, 0, 0, 0]] })), 'bit depth 16');
  assert.equal(kod(png({ w: 1, h: 1, tipus: 2, atsoroz: 1, sorok: [[0, 0, 0]] })), 'interlaced');
  assert.equal(kod(png({ w: 1, h: 1, tipus: 3, sorok: [[0]] })), 'palette image without PLTE');
});

test('JP-04 the JPEG is a baseline JFIF file of the same size whose colours come back within a JPEG’s error', () => {
  const w = 16;
  const h = 8;
  const sorok = Array.from({ length: h }, () => Array.from({ length: w }, () => [246, 241, 233]).flat());
  const j = pngbolJpeg(png({ w, h, tipus: 2, sorok }));
  assert.ok(jpegE(j));
  assert.equal(new TextDecoder().decode(j.subarray(6, 10)), 'JFIF', 'APP0 JFIF right after SOI: what Instagram reads');
  assert.ok(j.length < INSTAGRAM_KEP_MAX_BAJT);
  const vissza = jpegJs.decode(j, { useTArray: true });
  assert.equal(vissza.width, w);
  assert.equal(vissza.height, h);
  const [r, g, b] = [...vissza.data.subarray(0, 3)];
  for (const [x, cel] of [[r!, 246], [g!, 241], [b!, 233]] as const) assert.ok(Math.abs(x - cel) <= 3, `${x} vs ${cel}`);
  assert.equal(jpegE(png({ w: 1, h: 1, tipus: 0, sorok: [[0]] })), false);
});
