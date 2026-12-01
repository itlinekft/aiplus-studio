import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

// next/og without an exports map: the ESM test needs the file name; the Studio imports `next/og` (same module).
import { ImageResponse } from 'next/og.js';

import jpegJs from 'jpeg-js';

import { alany, csendben, memoriaTar } from './__fixtures__/social-tar.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { kepValasztas, RenderSocialPostImageSchema, SetSocialPostImageSchema } from './social-mcp.ts';
import { szabalyFindings, tervAzonosito, ujraRajzolasDiak, type SocialPosztDraft } from './social-poszt.ts';
import {
  jovahagySocialPoszt,
  kepBeallitSocialPoszt,
  kepRajzolSocialPoszt,
  letrehozSocialPoszt,
  olvasSocialPoszt,
  type SocialKepFuggosegek,
} from './social-poszt-tar.ts';
import { diaElem, diaMeret, fatyolAlfa, keveres, type KepElem, type KepMerok } from './social-kep.ts';
import { socialKepCsomag } from './social-kep-csomag.ts';
import { socialKepCsomagUrl } from './social-kep-csomag-url.ts';
import { pngDekodol } from './social-kep-jpeg.ts';
import { socialKepRajzolo, type HatterKep, type RajzolasEredmeny, type SocialKepKeres } from './social-kep-rajzolo.ts';
import { ALAP_TOKENEK, kepTokenek, kontraszt, type KepTokenek } from './social-kep-tokenek.ts';
import { betuMetrika } from './betu-metrika.ts';
import { STUDIO_TOOLS } from './tool-katalogus.ts';
import { zipIr } from './zip-iro.ts';
import type { Subject } from './types.ts';
import { z } from 'zod';

// SELFTEST — `kozossegi-anyagok` D1–D4: the uploaded carousel and its refusals, the measured sizes and the platform
// warnings, the photo behind a drawn slide (the scrim's contrast proven, and a real Satori + resvg render looked at by
// pixel), and the ZIP of an approved post. Offline: no model, no network.

/* ── fixtures ─────────────────────────────────────────────────────────────── */

/** A real JPEG of `w × h`: the top half `felso`, the bottom half `also` (RGB). */
function jpeg(w: number, h: number, felso: [number, number, number] = [200, 40, 40], also: [number, number, number] = [0, 0, 0]): Uint8Array {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = y < h / 2 ? felso : also;
      data.set([...c, 255], (y * w + x) * 4);
    }
  return new Uint8Array(jpegJs.encode({ width: w, height: h, data }, 95).data);
}

/** The first 24 bytes of a PNG: enough for `kep-meret.ts` (signature + IHDR). Never rendered. */
function pngFej(w: number, h: number): Uint8Array {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return new Uint8Array(b);
}

const nevE = (b: Uint8Array, ext: string) => `${createHash('sha256').update(b).digest('hex')}.${ext}`;

/** An in-memory asset store with `read`, `exists` and `put`. */
function kepTar(kezdo: Record<string, Uint8Array> = {}) {
  const t = new Map(Object.entries(kezdo));
  return {
    t,
    tar: {
      read: async (n: string) => t.get(n) ?? null,
      exists: async (n: string) => t.has(n),
      put: async (b: Uint8Array, tipus: string) => {
        const n = nevE(b, tipus === 'image/jpeg' ? 'jpg' : 'png');
        t.set(n, b);
        return n;
      },
    },
  };
}

function kornyezet(kepek: Record<string, Uint8Array> = {}, rajzolas?: (k: SocialKepKeres) => RajzolasEredmeny) {
  const tar = memoriaTar();
  const audit = createMemoryAuditBackend();
  const assets = kepTar(kepek);
  const rajzolt: SocialKepKeres[] = [];
  let n = 0;
  const f = (subject: Subject): SocialKepFuggosegek => ({
    store: tar.store,
    subject,
    audit: { backend: audit },
    assets: assets.tar,
    kepTar: assets.tar,
    rajzolo: async (k) => {
      rajzolt.push(k);
      return rajzolas
        ? rajzolas(k)
        : { ok: true, kepek: k.diak.map((d) => new TextEncoder().encode(`${k.formatum}:${d.cim}:${d.hatterKep ?? '-'}`)), tipus: 'image/png', figyelmeztetesek: [], tokenek: ALAP_TOKENEK };
    },
    siteUrl: 'https://www.pelda.hu',
    nyelvek: ['hu', 'en'],
    szovegEllenor: () => [],
    // tenant-neutral: a real company, whatever the tree's own `demoCeg`
    demo: false,
    most: () => new Date('2026-11-07T10:00:00Z'),
    veletlen: () => ((n++ * 7) % 36) / 36,
  });
  return { tar, assets, rajzolt, gep: f(alany('machine')), ember: f(alany('human')) };
}

async function poszt(k: ReturnType<typeof kornyezet>, platform = 'instagram', extra: Record<string, unknown> = {}) {
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform, nyelv: 'hu', szoveg: 'Elkészült az új konyha.\nTölgy, olaj, kézi munka.', cel: '/munkaink', ...extra }));
  assert.ok(v.ok, JSON.stringify(v));
  return v.ok ? v.poszt.id : '';
}

const KEP_A = jpeg(1080, 1350);
const KEP_B = jpeg(1080, 1080, [40, 40, 200]);
const KEP_C = jpeg(1600, 1200, [40, 200, 40]);
const [A, B, C] = [nevE(KEP_A, 'jpg'), nevE(KEP_B, 'jpg'), nevE(KEP_C, 'jpg')];

/* ── D1: the uploaded carousel ────────────────────────────────────────────── */

test('KA-01 an uploaded carousel: the list in order, the first as `kep`, no drawn note, the sizes measured; asset.url accepted', async () => {
  const k = kornyezet({ [A]: KEP_A, [B]: KEP_B, [C]: KEP_C });
  const id = await poszt(k);
  const v = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [A, `/api/assets/${B}`, C]));
  assert.ok(v.ok, JSON.stringify(v));
  const d = k.tar.json(id);
  assert.deepEqual(d.kepek, [A, B, C]);
  assert.equal(d.kep, A);
  assert.equal(d.grafika, null);
  assert.equal(d.allapot, 'draft');
  assert.deepEqual(d.kepMeretek[A], { szelesseg: 1080, magassag: 1350, bajt: KEP_A.length });
  assert.deepEqual(d.kepMeretek[C], { szelesseg: 1600, magassag: 1200, bajt: KEP_C.length });
  assert.equal(v.ok && v.elonezet.kepUrlek.length, 3);
  // read back the same way, and the plan id is the one the view gave
  const g = await olvasSocialPoszt(k.gep, id);
  assert.ok(g.ok);
  assert.deepEqual(g.ok && g.poszt.kepMeretek, d.kepMeretek);
  assert.equal(g.ok && g.tervAzonosito, v.ok && v.tervAzonosito);
  // one image again: the list shrinks to it, and `null` removes every image
  const egy = await csendben(() => kepBeallitSocialPoszt(k.gep, id, B));
  assert.ok(egy.ok);
  assert.deepEqual(k.tar.json(id).kepek, [B]);
  assert.deepEqual(Object.keys(k.tar.json(id).kepMeretek), [B]);
  const le = await csendben(() => kepBeallitSocialPoszt(k.gep, id, null));
  assert.ok(le.ok);
  assert.deepEqual(k.tar.json(id).kepek, []);
  assert.equal(k.tar.json(id).kepMeretek, undefined);
});

test('KA-02 refusals name the image and write nothing: over the limit, twice, not a name, not in the store, empty', async () => {
  const k = kornyezet({ [A]: KEP_A, [B]: KEP_B });
  const fb = await poszt(k, 'facebook');
  const elotte = JSON.stringify(k.tar.json(fb));
  const tizenegy = Array.from({ length: 11 }, (_, i) => `${String(i).padStart(64, 'a')}.jpg`);
  const esetek: [unknown, string, RegExp?][] = [
    [tizenegy, 'tul_sok_kep', /Facebook egy posztban legfeljebb 10/],
    [[A, B, A], 'ismetlodo_kep', /A 3\. kép ugyanaz, mint az 1\. kép/],
    [[A, 'nem-kep.jpg'], 'ervenytelen_kep', /A 2\. kép neve/],
    [[A, C], 'kep_nem_talalhato', /A 2\. kép nincs/],
    [[], 'ures_kepek'],
  ];
  for (const [kepek, kod, uzenet] of esetek) {
    const v = await csendben(() => kepBeallitSocialPoszt(k.gep, fb, kepek as string[]));
    assert.equal(!v.ok && v.error, kod, JSON.stringify(v));
    if (uzenet && !v.ok) assert.match(v.message, uzenet);
    assert.equal(JSON.stringify(k.tar.json(fb)), elotte, `${kod} wrote nothing`);
  }
  // YouTube takes one thumbnail
  const yt = await poszt(k, 'youtube', { youtube: { cim: 'Bemutató videó a konyháról' } });
  const ketto = await csendben(() => kepBeallitSocialPoszt(k.gep, yt, [A, B]));
  assert.equal(!ketto.ok && ketto.error, 'tul_sok_kep');
  assert.match(!ketto.ok ? ketto.message : '', /egy bélyegképe van/);
  // Instagram takes 20
  const ig = await poszt(k, 'instagram');
  const husz = Array.from({ length: 21 }, (_, i) => `${String(i).padStart(64, 'b')}.jpg`);
  const v = await csendben(() => kepBeallitSocialPoszt(k.gep, ig, husz));
  assert.match(!v.ok ? v.message : '', /Instagram egy posztban legfeljebb 20/);
});

test('KA-03 the tool: kep or kepek, never both or neither; the schema takes up to 20 images and a photo per slide', () => {
  assert.deepEqual(kepValasztas({ kep: A }), { kep: A });
  assert.deepEqual(kepValasztas({ kep: null }), { kep: null });
  assert.deepEqual(kepValasztas({ kepek: [A, B] }), { kep: [A, B] });
  const ketto = kepValasztas({ kep: A, kepek: [B] });
  assert.equal('ok' in ketto && ketto.error, 'kep_vagy_kepek');
  const semmi = kepValasztas({});
  assert.equal('ok' in semmi && semmi.error, 'kep_kell');
  const s = z.object(SetSocialPostImageSchema).strict();
  assert.ok(s.safeParse({ id: 'instagram-20261107-abcdef', kepek: Array(20).fill(A) }).success);
  assert.ok(!s.safeParse({ id: 'instagram-20261107-abcdef', kepek: Array(21).fill(A) }).success);
  assert.ok(!s.safeParse({ id: 'instagram-20261107-abcdef', kepek: [] }).success);
  assert.ok(s.safeParse({ id: 'instagram-20261107-abcdef', kep: null }).success, 'the old call still parses');
  const r = z.object(RenderSocialPostImageSchema).strict();
  assert.ok(r.safeParse({ id: 'instagram-20261107-abcdef', diak: [{ cim: 'Cím', hatterKep: A }], hatterKep: B }).success);
  assert.ok(!r.safeParse({ id: 'instagram-20261107-abcdef', diak: [{ cim: 'Cím', foto: A }] }).success, 'closed whitelist');
});

/* ── D2: sizes and formats ────────────────────────────────────────────────── */

const ALAP: Pick<SocialPosztDraft, 'platform' | 'nyelv' | 'szoveg' | 'hashtagek' | 'link' | 'kep'> = {
  platform: 'instagram',
  nyelv: 'hu',
  szoveg: 'Szöveg',
  hashtagek: [],
  link: null,
  kep: null,
};
const kodok = (p: Parameters<typeof szabalyFindings>[0]) => szabalyFindings(p, []).map((f) => `${f.code}:${f.severity}`);
const meret = (szelesseg: number, magassag: number) => ({ szelesseg, magassag, bajt: 1000 });

test('KA-04 Instagram ratio: 4:5 to 1.91:1 passes, outside warns with the size, never blocks; drawn images are not measured', () => {
  const ig = (m: Record<string, ReturnType<typeof meret>>, kepek = Object.keys(m)) => ({ ...ALAP, kep: kepek[0]!, kepek, kepMeretek: m });
  assert.deepEqual(kodok(ig({ [A]: meret(1080, 1350) })), []);
  assert.deepEqual(kodok(ig({ [A]: meret(1080, 566) })), [], '1.91:1 is in');
  assert.deepEqual(kodok(ig({ [A]: meret(1080, 1080), [B]: meret(1350, 1080) })), []);
  const szeles = szabalyFindings(ig({ [A]: meret(2000, 1000) }), []);
  assert.deepEqual(szeles.map((f) => `${f.code}:${f.severity}`), ['kep-arany:warn']);
  assert.match(szeles[0]!.message, /4:5 és 1,91:1 .*2000 × 1000 \(2,00:1\)/);
  const allo = szabalyFindings(ig({ [A]: meret(1080, 1350), [B]: meret(900, 1600) }), []);
  assert.match(allo[0]!.message, /2\. kép 900 × 1600/);
  // a size the store could not measure stays silent; Facebook has no stated range
  assert.deepEqual(kodok({ ...ALAP, kep: A, kepek: [A] }), []);
  assert.deepEqual(kodok({ ...ALAP, platform: 'facebook', kep: A, kepek: [A], kepMeretek: { [A]: meret(2000, 600) } }), []);
});

test('KA-05 file types per platform: WebP warns on LinkedIn naming the formats; Instagram keeps its JPEG sentence; PNG fine on Facebook', () => {
  const webp = `${'d'.repeat(64)}.webp`;
  const png = `${'e'.repeat(64)}.png`;
  const li = szabalyFindings({ ...ALAP, platform: 'linkedin', kep: webp, kepek: [A, webp] }, []);
  assert.deepEqual(li.map((f) => f.code), ['kep-formatum']);
  assert.match(li[0]!.message, /LinkedIn ezeket a képformátumokat fogadja: JPEG, PNG, GIF\. Ennek a posztnak 1 képe más formátumú \(WEBP\)/);
  const ig = szabalyFindings({ ...ALAP, kep: png, kepek: [png] }, []);
  assert.match(ig[0]!.message, /^A Instagram csak JPEG képet fogad/);
  assert.deepEqual(kodok({ ...ALAP, platform: 'facebook', kep: png, kepek: [png, A] }), []);
});

test('KA-06 an uploaded YouTube thumbnail: under 640 px warns yt-kep-meret, off 16:9 warns yt-kep-arany; Shorts measure the height', () => {
  const yt = (m: ReturnType<typeof meret>, fajta: 'video' | 'short' = 'video') =>
    kodok({
      ...ALAP,
      platform: 'youtube',
      kep: A,
      kepek: [A],
      kepMeretek: { [A]: m },
      youtube: { v: 1, cim: 'Cím', cimkek: [], fajta, lathatosag: 'private', kategoria: null, video: 'v.mp4' },
    });
  assert.deepEqual(yt(meret(1280, 720)), []);
  assert.deepEqual(yt(meret(480, 270)), ['yt-kep-meret:warn']);
  assert.deepEqual(yt(meret(1080, 1080)), ['yt-kep-arany:warn']);
  assert.deepEqual(yt(meret(1080, 1920), 'short'), []);
  assert.deepEqual(yt(meret(360, 640), 'short'), [], '640 high is enough');
  assert.deepEqual(yt(meret(300, 533), 'short'), ['yt-kep-meret:warn']);
});

test('KA-07 the sizes do not move the plan id, and a stored document with bad sizes reads tolerantly', async () => {
  const p = { ...ALAP, cel: null, kampany: null, kepek: [A, B] };
  const merettel = { ...p, kepMeretek: { [A]: meret(1, 1) } };
  assert.equal(tervAzonosito(p), tervAzonosito(merettel));
  const k = kornyezet({ [A]: KEP_A });
  const id = await poszt(k);
  await csendben(() => kepBeallitSocialPoszt(k.gep, id, [A]));
  const d = k.tar.json(id);
  k.tar.kulsoIras(`social-posztok/${id}.json`, { ...d, kepMeretek: { [A]: { szelesseg: 'x' }, [B]: meret(5, 5), masik: 7 } });
  const g = await csendben(() => olvasSocialPoszt(k.gep, id));
  assert.ok(g.ok, JSON.stringify(g));
  assert.equal(g.ok && g.poszt.kepMeretek, undefined, 'only well-formed entries of its own images survive');
});

/* ── D3: the photo behind a drawn slide ───────────────────────────────────── */

test('KA-08 render with photos: per slide and for the cover, stored on the slides, read once, counted in the plan id', async () => {
  const k = kornyezet({ [A]: KEP_A, [C]: KEP_C });
  const id = await poszt(k);
  const elotte = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { diak: [{ cim: 'Egy' }, { cim: 'Kettő' }] }));
  assert.ok(elotte.ok);
  const v = await csendben(() =>
    kepRajzolSocialPoszt(k.gep, id, { diak: [{ cim: 'Egy', hatterKep: `/api/assets/${A}` }, { cim: 'Kettő' }, { cim: 'Három', hatterKep: A }] }),
  );
  assert.ok(v.ok, JSON.stringify(v));
  const d = k.tar.json(id);
  assert.deepEqual(
    d.grafika.diak.map((x: { hatterKep?: string }) => x.hatterKep ?? null),
    [A, null, A],
  );
  const keres = k.rajzolt.at(-1)!;
  assert.equal(keres.hatterek?.length, 3);
  assert.equal(keres.hatterek?.[1], null);
  assert.equal(keres.hatterek?.[0], keres.hatterek?.[2], 'one photo read once, the same object for both slides');
  assert.deepEqual([...(keres.hatterek?.[0] as HatterKep).adat], [...KEP_A]);
  assert.equal((keres.hatterek?.[0] as HatterKep).tipus, 'image/jpeg');
  // the photo is approved with the slide: same text, new plan id
  const ujra = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { diak: [{ cim: 'Egy' }, { cim: 'Kettő' }] }));
  assert.ok(ujra.ok && v.ok && ujra.tervAzonosito === (elotte.ok && elotte.tervAzonosito) && v.tervAzonosito !== ujra.tervAzonosito);
  // the Studio's „Újrarajzolás” sends the stored slides again, the photos with them (the route's strict schema takes it)
  const ujraKeres = ujraRajzolasDiak(d.grafika);
  assert.deepEqual(ujraKeres, [{ cim: 'Egy', hatterKep: A }, { cim: 'Kettő' }, { cim: 'Három', hatterKep: A }]);
  assert.ok(z.object(RenderSocialPostImageSchema).strict().safeParse({ id, diak: ujraKeres }).success);
  // the cover photo without slides goes on the first-line cover
  const borito = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { hatterKep: C }));
  assert.ok(borito.ok);
  assert.deepEqual(k.tar.json(id).grafika.diak, [{ cim: 'Elkészült az új konyha.', szoveg: null, hatterKep: C }]);
  // a drawn image replaces an uploaded one's measurement
  await csendben(() => kepBeallitSocialPoszt(k.gep, id, [A]));
  assert.ok(k.tar.json(id).kepMeretek);
  await csendben(() => kepRajzolSocialPoszt(k.gep, id, {}));
  assert.equal(k.tar.json(id).kepMeretek, undefined);
});

test('KA-09 photo refusals draw and write nothing: WebP, not a name, not in the store; a small photo is named in the warnings', async () => {
  const kicsi = jpeg(480, 360);
  const k = kornyezet({ [A]: KEP_A, [nevE(kicsi, 'jpg')]: kicsi });
  const id = await poszt(k);
  const elotte = JSON.stringify(k.tar.json(id));
  const esetek: [string, string][] = [
    [`${'f'.repeat(64)}.webp`, 'hatterkep_formatum'],
    ['foto.jpg', 'ervenytelen_kep'],
    [C, 'kep_nem_talalhato'],
  ];
  for (const [hatterKep, kod] of esetek) {
    const v = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { diak: [{ cim: 'Egy' }, { cim: 'Kettő', hatterKep }] }));
    assert.equal(!v.ok && v.error, kod, JSON.stringify(v));
    assert.match(!v.ok ? v.message : '', /A 2\. dia háttérképe/);
  }
  assert.equal(JSON.stringify(k.tar.json(id)), elotte);
  assert.equal(k.rajzolt.length, 0, 'the renderer was never asked');
  const v = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { hatterKep: nevE(kicsi, 'jpg') }));
  assert.ok(v.ok);
  assert.match(v.ok ? v.figyelmeztetesek.join(' ') : '', /480 × 360 képpontos, a kép 1080 × 1350, ezért a fotó elmosódhat/);
  // a machine drew it, and may approve it with the current plan id after the editor's yes
  const terv = await csendben(() => jovahagySocialPoszt(k.gep, { id, tervAzonosito: v.ok ? v.tervAzonosito : 'x' }, ''));
  assert.equal(terv.ok && terv.fazis, 'alkalmazva');
});

const VILAGOS: KepTokenek = kepTokenek([
  "@theme { --color-bg-primary: #f6f1e9; --color-text-primary: #291c15; --color-text-secondary: #53443b; --color-text-muted: #615248; --color-accent: oklch(0.42 0.09 50); --font-sans: 'Geist'; }",
]).tokenek;

test('KA-10 the scrim: the computed alpha keeps 4.5:1 text and 3:1 counter/accent over black AND white; one step thinner fails', () => {
  for (const t of [VILAGOS, ALAP_TOKENEK as KepTokenek]) {
    const a = fatyolAlfa(t);
    assert.ok(a >= 0.55 && a <= 1, `alpha ${a}`);
    for (const p of ['#000000', '#ffffff']) {
      const h = keveres(t.hatter, p, a);
      assert.ok(kontraszt(t.szoveg, h) >= 4.5, `text over ${p} at ${a}`);
      assert.ok(kontraszt(t.szoveg2, h) >= 4.5, `body over ${p} at ${a}`);
      assert.ok(kontraszt(t.halvany, h) >= 3, `counter over ${p} at ${a}`);
    }
    if (a > 0.55) {
      const vekonyabb = Math.round((a - 0.01) * 100) / 100;
      const bukik = ['#000000', '#ffffff'].some((p) =>
        [
          [t.szoveg, 4.5],
          [t.szoveg2, 4.5],
          [t.halvany, 3],
          [t.akcentus, 3],
        ].some(([szin, min]) => kontraszt(szin as string, t.hatter) >= (min as number) && kontraszt(szin as string, keveres(t.hatter, p, vekonyabb)) < (min as number)),
      );
      assert.ok(bukik, `${a} is the thinnest that holds`);
    }
  }
  assert.equal(keveres('#ffffff', '#000000', 0.5), '#808080');
});

const OG = join(dirname(createRequire(import.meta.url).resolve('next/package.json')), 'dist/compiled/@vercel/og');
const GEIST = new Uint8Array(readFileSync(join(OG, 'Geist-Regular.ttf')));

test('KA-11 the layout over a photo: the photo first and covering, the scrim, the text set at the bottom; a plain slide is unchanged', () => {
  const m = betuMetrika(GEIST);
  const merok: KepMerok = { cim: m, torzs: m, marka: m };
  const dia = { cim: 'Forró edény, víz, kés', szoveg: 'Olajjal kezelt tölgyfa.' };
  const meretek = diaMeret(dia, 1, '4x5', merok);
  assert.ok(!('error' in meretek));
  if ('error' in meretek) return;
  const marka = { wordmark: { accent: 'Próba', rest: 'ív' }, logoSvg: null };
  const sima = diaElem(dia, meretek, 1, 2, '4x5', VILAGOS, marka, merok);
  const foto = diaElem(dia, meretek, 1, 2, '4x5', VILAGOS, marka, merok, null, 'data:image/jpeg;base64,AAAA');
  const gyerekek = (e: KepElem) => e.props.children as KepElem[];
  assert.equal(gyerekek(foto).length, gyerekek(sima).length + 2);
  const [kep, fatyol] = gyerekek(foto);
  assert.equal(kep!.type, 'img');
  assert.equal(kep!.props.src, 'data:image/jpeg;base64,AAAA');
  assert.equal(kep!.props.style?.objectFit, 'cover');
  assert.equal(fatyol!.props['data-fatyol'], fatyolAlfa(VILAGOS));
  assert.match(String(fatyol!.props.style?.backgroundImage), /^linear-gradient\(to bottom, rgba\(246, 241, 233, 0\.12\) 0%/);
  const doboz = (e: KepElem) => gyerekek(e).find((c) => c.props.style?.flexDirection === 'column' && c.props.style?.position === 'absolute')!;
  assert.equal(doboz(sima).props.style?.justifyContent, 'center');
  assert.equal(doboz(foto).props.style?.justifyContent, 'flex-end');
});

test('KA-12 a real render over a photo, offline: the photo shows at the top, the bottom is the computed blend, the PNG is 1080×1350', async () => {
  const eredeti = globalThis.fetch;
  globalThis.fetch = (() => Promise.reject(new Error('no network in the render'))) as typeof fetch;
  try {
    const css = "@theme { --color-bg-primary: #f6f1e9; --color-text-primary: #291c15; --color-text-secondary: #53443b; --color-text-muted: #615248; --color-accent: oklch(0.42 0.09 50); --font-sans: 'Geist', sans-serif; }";
    const r = await csendben(() =>
      socialKepRajzolo({
        cssek: async () => [css],
        betu: async () => GEIST,
        png: async (elem, o) =>
          new Uint8Array(
            await new ImageResponse(elem as never, { width: o.width, height: o.height, fonts: o.fonts.map((b) => ({ ...b, data: b.data.slice().buffer })) }).arrayBuffer(),
          ),
        marka: { wordmark: { accent: 'Próba', rest: 'ív' }, logoSvg: null },
      })({
        formatum: '4x5',
        diak: [{ cim: 'Elkészült', szoveg: null }],
        demoJel: 'Bemutató',
        // red on top, black below: the worst case for the dark text
        hatterek: [{ adat: jpeg(1080, 1350, [220, 30, 30], [0, 0, 0]), tipus: 'image/jpeg' }],
      }),
    );
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    const kep = pngDekodol(r.kepek[0]!);
    assert.deepEqual([kep.width, kep.height], [1080, 1350]);
    const px = (x: number, y: number) => [...kep.data.slice((y * kep.width + x) * 4, (y * kep.width + x) * 4 + 3)];
    const [pr, pg] = px(700, 300);
    assert.ok(pr! > 180 && pg! < 80, `the photo shows at the top: ${px(700, 300)}`);
    const vart = keveres(r.tokenek.hatter, '#000000', fatyolAlfa(r.tokenek));
    const lent = px(1060, 1340);
    const varRgb = [1, 3, 5].map((i) => parseInt(vart.slice(i, i + 2), 16));
    assert.ok(lent.every((c, i) => Math.abs(c - varRgb[i]!) <= 6), `bottom ${lent} vs ${varRgb}`);
    const lentHex = `#${lent.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    assert.ok(kontraszt(r.tokenek.szoveg, lentHex) >= 4.5, 'the measured pixel keeps the contrast');
  } finally {
    globalThis.fetch = eredeti;
  }
});

/* ── D4: the ZIP ──────────────────────────────────────────────────────────── */

/** A ZIP's entries, read through the central directory (stored entries only, as `zipIr` writes). */
function zipOlvas(z: Uint8Array): { nev: string; adat: Uint8Array }[] {
  const b = Buffer.from(z);
  const eocd = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const db = b.readUInt16LE(eocd + 10);
  let p = b.readUInt32LE(eocd + 16);
  const ki = [];
  for (let i = 0; i < db; i++) {
    assert.equal(b.readUInt32LE(p), 0x02014b50);
    const meret = b.readUInt32LE(p + 24);
    const nevH = b.readUInt16LE(p + 28);
    const helyi = b.readUInt32LE(p + 42);
    const nev = b.subarray(p + 46, p + 46 + nevH).toString('utf8');
    const kezd = helyi + 30 + b.readUInt16LE(helyi + 26) + b.readUInt16LE(helyi + 28);
    ki.push({ nev, adat: new Uint8Array(b.subarray(kezd, kezd + meret)) });
    p += 46 + nevH;
  }
  return ki;
}

test('KA-13 zipIr: stored entries round-trip with their CRC, UTF-8 names, and the same input gives the same bytes', async () => {
  const { crc32 } = await import('node:zlib');
  const be = [
    { nev: 'első-01.jpg', adat: KEP_A },
    { nev: 'b.png', adat: new Uint8Array([1, 2, 3]) },
  ];
  const z = zipIr(be);
  assert.deepEqual(zipIr(be), z);
  const ki = zipOlvas(z);
  assert.deepEqual(
    ki.map((e) => e.nev),
    ['első-01.jpg', 'b.png'],
  );
  assert.deepEqual([...ki[0]!.adat], [...KEP_A]);
  const b = Buffer.from(z);
  assert.equal(b.readUInt32LE(14), crc32(KEP_A), 'the local header carries the CRC');
  assert.equal(b.readUInt16LE(6) & 0x0800, 0x0800, 'UTF-8 name flag');
});

test('KA-14 the ZIP route: the gate first, then the id, approved only, every image in order; a missing image is named', async () => {
  const k = kornyezet({ [A]: KEP_A, [B]: KEP_B, [C]: KEP_C });
  const id = await poszt(k, 'instagram', { szoveg: 'Elkészült az új konyha.' });
  await csendben(() => kepBeallitSocialPoszt(k.gep, id, [C, A, B]));
  const f = (kapu: () => Promise<Subject>) => ({
    kapu,
    kapuHiba: () => Response.json({ ok: false, error: 'unauthorized' }, { status: 401 }),
    store: k.tar.store,
    assets: k.assets.tar,
  });
  const ember = f(async () => alany('human'));
  const keres = (i: string) => new Request(`http://localhost${socialKepCsomagUrl(i)}`);
  assert.equal((await socialKepCsomag(keres(id), f(() => Promise.reject(new Error('no session'))))).status, 401);
  const rossz = await csendben(() => socialKepCsomag(new Request('http://localhost/api/studio/social-kep-csomag?id=../x'), ember));
  assert.equal(rossz.status, 400);
  const draft = await csendben(() => socialKepCsomag(keres(id), ember));
  assert.equal(draft.status, 409);
  assert.equal(((await draft.json()) as { error: string }).error, 'nincs_jovahagyva');
  // the person approves it
  const terv = await jovahagySocialPoszt(k.ember, { id }, '');
  assert.ok(terv.ok);
  const jo = await csendben(() => jovahagySocialPoszt(k.ember, { id, tervAzonosito: terv.ok ? terv.tervAzonosito : '' }, ''));
  assert.ok(jo.ok, JSON.stringify(jo));
  const v = await csendben(() => socialKepCsomag(keres(id), ember));
  assert.equal(v.status, 200);
  assert.equal(v.headers.get('content-type'), 'application/zip');
  assert.equal(v.headers.get('content-disposition'), `attachment; filename="${id}-kepek.zip"`);
  assert.equal(v.headers.get('cache-control'), 'no-store');
  const ki = zipOlvas(new Uint8Array(await v.arrayBuffer()));
  assert.deepEqual(
    ki.map((e) => e.nev),
    [`${id}-01.jpg`, `${id}-02.jpg`, `${id}-03.jpg`],
  );
  assert.deepEqual([...ki[0]!.adat], [...KEP_C]);
  assert.deepEqual([...ki[2]!.adat], [...KEP_B]);
  k.assets.t.delete(A);
  const hiany = await csendben(() => socialKepCsomag(keres(id), ember));
  assert.equal(hiany.status, 404);
  assert.match(((await hiany.json()) as { message: string }).message, /2\. képe/);
});

/* ── principle 16: the catalogue says it ──────────────────────────────────── */

test('KA-15 the catalogue rows name the uploaded carousel and the photo behind a slide', () => {
  const sor = (n: string) => STUDIO_TOOLS.find((t) => t.name === n)!;
  const kep = sor('set_social_post_image');
  assert.match(kep.description, /körhintához/);
  assert.match(kep.description, /`kepek`/);
  const rajz = sor('render_social_post_image');
  assert.match(rajz.description, /hatterKep/);
});
