import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

// next/og without an exports map: the ESM test needs the file name; the Studio imports `next/og` (same module).
import { ImageResponse } from 'next/og.js';

import jpegJs from 'jpeg-js';

import { googleBetuTolto } from './social-kep-betu.ts';
import { INSTAGRAM_KEP_MAX_BAJT, jpegE, pngbolJpeg } from './social-kep-jpeg.ts';
import { socialKepRajzolo, type RajzoloFuggosegek } from './social-kep-rajzolo.ts';

// SELFTEST — `kozossegi-kep` D3, D5: the real Satori + resvg render (offline, on the font next/og ships), the PNG
// sizes, determinism, the refusals, and the font loader's network rules on an injected fetch.

const OG = join(dirname(createRequire(import.meta.url).resolve('next/package.json')), 'dist/compiled/@vercel/og');
const GEIST = new Uint8Array(readFileSync(join(OG, 'Geist-Regular.ttf')));
const CSS = "@theme { --color-bg-primary: #f6f1e9; --color-text-primary: #291c15; --color-text-secondary: #53443b; --color-text-muted: #615248; --color-accent: oklch(0.42 0.09 50); --font-sans: 'Geist', sans-serif; }";

const csendben = async <T>(fn: () => Promise<T>) => {
  const [i, w, e] = [console.info, console.warn, console.error];
  console.info = console.warn = console.error = () => {};
  try {
    return await fn();
  } finally {
    [console.info, console.warn, console.error] = [i, w, e];
  }
};

function fuggosegek(felul: Partial<RajzoloFuggosegek> = {}): RajzoloFuggosegek {
  return {
    cssek: async () => [CSS],
    betu: async () => GEIST,
    png: async (elem, o) =>
      new Uint8Array(
        await new ImageResponse(elem as never, { width: o.width, height: o.height, fonts: o.fonts.map((b) => ({ ...b, data: b.data.slice().buffer })) }).arrayBuffer(),
      ),
    marka: { wordmark: { accent: 'Próba', rest: 'ív' }, logoSvg: null },
    ...felul,
  };
}

/** Width and height from a PNG's IHDR. */
function pngMeret(b: Uint8Array): { w: number; h: number } {
  assert.deepEqual([...b.slice(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'not a PNG');
  const v = new DataView(b.buffer, b.byteOffset);
  return { w: v.getUint32(16), h: v.getUint32(20) };
}

const DIAK = [
  { cim: 'Három dolog, amit egy jó tölgyfa konyhapult elbír', szoveg: null },
  { cim: 'Forró edény, víz, kés', szoveg: 'Olajjal kezelt tölgyfa: évente egyszer kap új réteget.' },
  { cim: 'Őszi rendelés, téli beépítés', szoveg: 'őűŐŰ áéíóöúü — a műhelyben készül, méretre.' },
];

test('RJ-01 a 3-slide 4:5 carousel renders to three 1080×1350 PNGs, without any network call', async () => {
  const eredeti = globalThis.fetch;
  globalThis.fetch = (() => Promise.reject(new Error('no network in the render'))) as typeof fetch;
  try {
    const r = await csendben(() => socialKepRajzolo(fuggosegek())({ formatum: '4x5', diak: DIAK }));
    assert.equal(r.ok, true, JSON.stringify(r));
    if (!r.ok) return;
    assert.equal(r.kepek.length, 3);
    for (const k of r.kepek) assert.deepEqual(pngMeret(k), { w: 1080, h: 1350 });
    // the accent is converted from oklch for Satori
    assert.match(r.tokenek.akcentus, /^#[0-9a-f]{6}$/);
  } finally {
    globalThis.fetch = eredeti;
  }
});

test('RJ-02 a 1:1 cover is 1080×1080, and the same input gives the same bytes', async () => {
  const rajzol = socialKepRajzolo(fuggosegek());
  const a = await csendben(() => rajzol({ formatum: '1x1', diak: [{ cim: 'Elkészült Kovácsék új konyhája', szoveg: null }] }));
  const b = await csendben(() => rajzol({ formatum: '1x1', diak: [{ cim: 'Elkészült Kovácsék új konyhája', szoveg: null }] }));
  assert.ok(a.ok && b.ok);
  if (!a.ok || !b.ok) return;
  assert.deepEqual(pngMeret(a.kepek[0]!), { w: 1080, h: 1080 });
  assert.deepEqual(a.kepek[0], b.kepek[0]);
});

test('RJ-03 refusals: no font → betu_nem_toltheto; an emoji → hianyzo_betu before any render; a failed render → rajzolas_sikertelen', async () => {
  const nincs = await csendben(() => socialKepRajzolo(fuggosegek({ betu: async () => null }))({ formatum: '4x5', diak: DIAK }));
  assert.deepEqual(nincs, { ok: false, error: 'betu_nem_toltheto', csalad: 'Geist' });
  let hivas = 0;
  const emoji = await csendben(() =>
    socialKepRajzolo(fuggosegek({ png: async () => ((hivas += 1), new Uint8Array()) }))({ formatum: '4x5', diak: [{ cim: 'Kész 😀', szoveg: null }] }),
  );
  assert.deepEqual(emoji, { ok: false, error: 'hianyzo_betu', dia: 1, karakterek: ['😀'] });
  assert.equal(hivas, 0);
  const hibas = await csendben(() => socialKepRajzolo(fuggosegek({ png: async () => Promise.reject(new Error('x')) }))({ formatum: '4x5', diak: DIAK }));
  assert.deepEqual(hibas, { ok: false, error: 'rajzolas_sikertelen' });
});

test('RJ-04 a missing mark font falls back to the heading font, with a warning', async () => {
  const css = `${CSS} @theme { --font-mono: 'Nincs Ilyen Mono'; }`;
  const r = await csendben(() =>
    socialKepRajzolo(fuggosegek({ cssek: async () => [css], betu: async (c) => (c === 'Nincs Ilyen Mono' ? null : GEIST) }))({ formatum: '1x1', diak: [{ cim: 'Cím', szoveg: null }] }),
  );
  assert.ok(r.ok);
  assert.equal(r.ok && r.tokenek.betuMarka, 'Geist');
  assert.equal(r.ok && r.figyelmeztetesek.length, 1);
});

/* ── `kozossegi-poszt-2` D1, D4: JPEG out, and the demo mark ─────────────── */

test('RJ-05 JPEG for Instagram: every slide a 1080×1350 JFIF under 8 MB; „kisebb” keeps whichever file is smaller; no encoder → refused', async () => {
  const f = fuggosegek({ jpeg: (b) => pngbolJpeg(b) });
  const j = await csendben(() => socialKepRajzolo(f)({ formatum: '4x5', diak: DIAK.slice(0, 2), kimenet: 'jpeg' }));
  assert.ok(j.ok, JSON.stringify(j));
  if (!j.ok) return;
  assert.equal(j.tipus, 'image/jpeg');
  for (const k of j.kepek) {
    assert.ok(jpegE(k));
    const d = jpegJs.decode(k, { useTArray: true });
    assert.deepEqual([d.width, d.height], [1080, 1350]);
    assert.ok(k.length < INSTAGRAM_KEP_MAX_BAJT);
  }
  const p = await csendben(() => socialKepRajzolo(f)({ formatum: '4x5', diak: DIAK.slice(0, 2) }));
  assert.ok(p.ok && p.tipus === 'image/png');
  const kisebb = await csendben(() => socialKepRajzolo(f)({ formatum: '4x5', diak: DIAK.slice(0, 2), kimenet: 'kisebb' }));
  assert.ok(kisebb.ok && p.ok && j.ok);
  if (!kisebb.ok || !p.ok) return;
  const osszeg = (l: readonly Uint8Array[]) => l.reduce((s, b) => s + b.length, 0);
  assert.equal(kisebb.tipus, osszeg(j.kepek) < osszeg(p.kepek) ? 'image/jpeg' : 'image/png');
  const nincs = await csendben(() => socialKepRajzolo(fuggosegek())({ formatum: '4x5', diak: DIAK.slice(0, 1), kimenet: 'jpeg' }));
  assert.equal(!nincs.ok && nincs.error, 'rajzolas_sikertelen');
});

test('RJ-06 the demo mark changes the drawn slide; the same input with it is still deterministic', async () => {
  const rajzol = socialKepRajzolo(fuggosegek());
  const dia = [{ cim: 'Elkészült Kovácsék új konyhája', szoveg: null }];
  const sima = await csendben(() => rajzol({ formatum: '1x1', diak: dia }));
  const demo1 = await csendben(() => rajzol({ formatum: '1x1', diak: dia, demoJel: 'Bemutató' }));
  const demo2 = await csendben(() => rajzol({ formatum: '1x1', diak: dia, demoJel: 'Bemutató' }));
  assert.ok(sima.ok && demo1.ok && demo2.ok);
  if (!sima.ok || !demo1.ok || !demo2.ok) return;
  assert.notDeepEqual(demo1.kepek[0], sima.kepek[0]);
  assert.deepEqual(demo1.kepek[0], demo2.kepek[0]);
});

test('RJ-07 YouTube sizes (`youtube-platform` D4): a 16:9 thumbnail is 1280×720 and a 9:16 Shorts cover 1080×1920, with the demo mark; a 100-character title still fits', async () => {
  const rajzol = socialKepRajzolo(fuggosegek());
  const cim = 'Tölgyfa konyhapult: három tanulság egy klubestről';
  const fekvo = await csendben(() => rajzol({ formatum: '16x9', diak: [{ cim, szoveg: null }], demoJel: 'Bemutató' }));
  const allo = await csendben(() => rajzol({ formatum: '9x16', diak: [{ cim, szoveg: 'Őszi rendelés, téli beépítés.' }], demoJel: 'Bemutató' }));
  assert.ok(fekvo.ok && allo.ok, JSON.stringify([fekvo, allo]));
  if (!fekvo.ok || !allo.ok) return;
  assert.deepEqual(pngMeret(fekvo.kepek[0]!), { w: 1280, h: 720 });
  assert.deepEqual(pngMeret(allo.kepek[0]!), { w: 1080, h: 1920 });
  // YouTube's custom thumbnail: at least 640 wide (Shorts: 640 high), and well under the 2 MB limit of a phone upload
  assert.ok(fekvo.kepek[0]!.length < 2 * 1024 * 1024);
  // a title of YouTube's full 100 characters still fits the 16:9 box at a legible size
  const szaz = await csendben(() => rajzol({ formatum: '16x9', diak: [{ cim: 'Konyhapult '.repeat(9) + 'x', szoveg: null }] }));
  assert.equal(szaz.ok, true, JSON.stringify(szaz));
});

/* ── the font loader, on an injected fetch ─────────────────────────────── */

const TTF = new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3]);

function hamisFetch(valaszok: Record<string, { status: number; body: string | Uint8Array }>, naplo: string[]): typeof fetch {
  return (async (url: string | URL) => {
    const u = String(url);
    naplo.push(u);
    const v = valaszok[u];
    if (!v) return new Response('nope', { status: 404 });
    return new Response(typeof v.body === 'string' ? v.body : new Blob([v.body.slice()]), { status: v.status });
  }) as typeof fetch;
}

const css = (url: string) => `@font-face { font-family: 'X'; src: url(${url}) format('truetype'); }`;

test('BT-01 the family is asked as TrueType from Google Fonts, never with the text; a missing weight falls back', async () => {
  const naplo: string[] = [];
  const tolto = googleBetuTolto({
    fetch: hamisFetch(
      {
        'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@600': { status: 200, body: css('https://fonts.gstatic.com/s/hk/v1/a.ttf') },
        'https://fonts.gstatic.com/s/hk/v1/a.ttf': { status: 200, body: TTF },
      },
      naplo,
    ),
  });
  const b = await csendben(() => tolto('Hanken Grotesk', 700));
  assert.deepEqual(b, TTF);
  assert.deepEqual(naplo, [
    'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@700',
    'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@600',
    'https://fonts.gstatic.com/s/hk/v1/a.ttf',
  ]);
  assert.ok(naplo.every((u) => !u.includes('text=')));
  // cached: a second call asks nothing
  await tolto('Hanken Grotesk', 700);
  assert.equal(naplo.length, 3);
});

test('BT-02 refusals: a family name with other characters asks nothing; a non-gstatic file or a non-font is null', async () => {
  const naplo: string[] = [];
  const tolto = googleBetuTolto({
    fetch: hamisFetch(
      {
        'https://fonts.googleapis.com/css2?family=Rossz:wght@400': { status: 200, body: css('https://evil.example/a.ttf') },
        'https://fonts.googleapis.com/css2?family=Html:wght@400': { status: 200, body: css('https://fonts.gstatic.com/h.ttf') },
        'https://fonts.gstatic.com/h.ttf': { status: 200, body: '<html></html>' },
      },
      naplo,
    ),
  });
  assert.equal(await csendben(() => tolto('a&text=titok', 400)), null);
  assert.equal(naplo.length, 0);
  assert.equal(await csendben(() => tolto('Rossz', 400)), null);
  assert.ok(!naplo.some((u) => u.includes('evil.example')));
  assert.equal(await csendben(() => tolto('Html', 400)), null);
});

test('BT-03 a failure is not cached: the next render asks again', async () => {
  const naplo: string[] = [];
  let elso = true;
  const tolto = googleBetuTolto({
    fetch: (async (url: string | URL) => {
      naplo.push(String(url));
      if (elso) {
        elso = false;
        throw new Error('offline');
      }
      return String(url).includes('gstatic') ? new Response(new Blob([TTF.slice()])) : new Response(css('https://fonts.gstatic.com/x.ttf'));
    }) as typeof fetch,
  });
  assert.equal(await csendben(() => tolto('Inter', 400)), null);
  assert.deepEqual(await csendben(() => tolto('Inter', 400)), TTF);
});
