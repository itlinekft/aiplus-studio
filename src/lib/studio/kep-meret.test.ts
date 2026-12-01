import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { kepMeret } from './kep-meret.ts';

// SELFTEST — `studio-images` 1.3. VALÓDI fájlok (PIL, ffmpeg): 13×7, szándékosan páratlan oldallal.

const minta = (f: string) => new Uint8Array(readFileSync(new URL(`./__fixtures__/kepek/${f}`, import.meta.url)));

test('MERET-FORMATUM mind az öt formátum (és a három WebP-ág) a VALÓDI 13×7-et adja', () => {
  for (const f of ['13x7.png', '13x7.jpg', '13x7.gif', '13x7-lossy.webp', '13x7-lossless.webp', '13x7-alfa.webp']) {
    assert.deepEqual(kepMeret(minta(f)), { szelesseg: 13, magassag: 7 }, f);
  }
});

test('MERET-AVIF a valódi AVIF az `ispe`-ből 13×7; a `clap` (szintetikus doboz) a kódolt 14×8 helyett a kivágást adja', () => {
  assert.deepEqual(kepMeret(minta('13x7.avif')), { szelesseg: 13, magassag: 7 });
  // ⚠ A libaom `clap` nélkül ír — a kivágás-ágat egy kézzel épített fejléc méri.
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const asc = (t: string) => [...t].map((c) => c.charCodeAt(0));
  const fej = [...u32(20), ...asc('ftypavif'), 0, 0, 0, 0, ...asc('mif1')];
  const ispe = [...u32(20), ...asc('ispe'), 0, 0, 0, 0, ...u32(14), ...u32(8)];
  const clap = [...u32(40), ...asc('clap'), ...u32(13), ...u32(1), ...u32(7), ...u32(1), ...u32(0), ...u32(1), ...u32(0), ...u32(1)];
  assert.deepEqual(kepMeret(new Uint8Array([...fej, ...ispe, ...clap])), { szelesseg: 13, magassag: 7 });
  assert.deepEqual(kepMeret(new Uint8Array([...fej, ...ispe])), { szelesseg: 14, magassag: 8 });
});

test('MERET-BIZONYTALAN csonka fejlécre, nem-képre és abszurd méretre null — tipp soha', () => {
  assert.equal(kepMeret(minta('13x7.png').slice(0, 20)), null);
  assert.equal(kepMeret(new TextEncoder().encode('<svg width="13" height="7"></svg>')), null);
  const nulla = minta('13x7.png');
  nulla.set([0, 0, 0, 0], 16);
  assert.equal(kepMeret(nulla), null);
});
