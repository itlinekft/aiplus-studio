/**
 * THE SOCIAL IMAGE LAYOUT — `kozossegi-kep` D3, D4. Slides in, Satori element trees out; no I/O.
 *
 * The text on a slide is the post's own (its first line, or the slide texts the client's Claude wrote); this module
 * only sets it. It breaks every line itself with the tenant font's real advance widths (`betu-metrika.ts`) and hands
 * Satori one `nowrap` element per line, so what was measured is what is drawn: a text that does not fit at the
 * smallest size is REFUSED (`szoveg_nem_fer`), never cut or shrunk past legibility, and a character the font lacks is
 * refused (`hianyzo_betu`) before Satori could fall back to a fetched font.
 *
 * The elements are plain `{ type, props }` objects (what Satori reads), so the Node tests run without JSX.
 *
 * ⚠ PURE. Imports are RELATIVE.
 */
import type { BetuMetrika } from './betu-metrika.ts';
import { SOCIAL_DIA_CIM_MAX, SOCIAL_KEP_FORMATUMOK, type SocialDia, type SocialKepFormatum } from './social-poszt-platformok.ts';
import { kontraszt, type KepTokenek } from './social-kep-tokenek.ts';

/** A Satori element: what `ImageResponse` renders. */
export type KepElem = { readonly type: string; readonly props: Record<string, unknown> & { readonly style?: Record<string, unknown> } };

export type KepMerok = { readonly cim: BetuMetrika; readonly torzs: BetuMetrika; readonly marka: BetuMetrika };

/** The site's mark: its SVG logo when the frame has one, else the two-part wordmark (`src/tenant/szomarka.ts`). */
export type KepMarka = { readonly wordmark: { readonly accent: string; readonly rest: string }; readonly logoSvg: string | null };

/* ══════════════════════════════════════════════════════════════════════════
   THE COVER TITLE FROM THE POST
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * The cover's title when the agent gave no slides: the post's first line; when that is longer than a title, its first
 * sentence; `null` when even that is too long (the agent must then name the title from the post itself).
 */
export function elsoSorCim(szoveg: string): string | null {
  const sor = szoveg.split('\n').map((s) => s.trim()).find((s) => s.length > 0) ?? '';
  if (sor === '') return null;
  if ([...sor].length <= SOCIAL_DIA_CIM_MAX) return sor;
  const mondat = /^(.+?[.!?…])(\s|$)/u.exec(sor)?.[1];
  return mondat !== undefined && [...mondat].length <= SOCIAL_DIA_CIM_MAX ? mondat : null;
}

/* ══════════════════════════════════════════════════════════════════════════
   LINE BREAKING AND FITTING
   ══════════════════════════════════════════════════════════════════════════ */

/** The Hungarian article and conjunctions that typesetting keeps with the next word (never alone at a line's end). */
const TAPAD = new Set(['a', 'az', 's', 'és', 'e']);

/** Words, with an article or conjunction glued to the word after it („a műhelyből" breaks as one unit). */
function egysegek(bekezdes: string): string[] {
  const szavak = bekezdes.trim().split(/\s+/u).filter(Boolean);
  const ki: string[] = [];
  for (let i = 0; i < szavak.length; i++) {
    let e = szavak[i]!;
    while (TAPAD.has(e.split(' ').at(-1)!.toLowerCase()) && i + 1 < szavak.length) e = `${e} ${szavak[++i]}`;
    ki.push(e);
  }
  return ki;
}

/**
 * Greedy word wrap at `szel` px; explicit newlines kept; an article stays with its word; `null` when one unit alone is
 * wider than the box (the fit then tries a smaller size).
 */
export function tordel(szoveg: string, px: number, szel: number, mero: BetuMetrika): string[] | null {
  const ki: string[] = [];
  for (const bekezdes of szoveg.split('\n')) {
    const szavak = egysegek(bekezdes);
    let sor = '';
    for (const szo of szavak) {
      if (mero.szelesseg(szo, px) > szel) return null;
      const jelolt = sor === '' ? szo : `${sor} ${szo}`;
      if (mero.szelesseg(jelolt, px) <= szel) sor = jelolt;
      else {
        ki.push(sor);
        sor = szo;
      }
    }
    if (sor !== '') ki.push(sor);
  }
  return ki;
}

export type Illesztes = { readonly px: number; readonly sorok: readonly string[]; readonly magassag: number };
export type IllesztesKeret = { readonly szel: number; readonly mag: number; readonly max: number; readonly min: number; readonly sorkoz: number };

/** The largest size from `max` down to `min` (2 px steps) at which the text fits the box; `null` when none does. */
export function illeszt(szoveg: string, k: IllesztesKeret, mero: BetuMetrika): Illesztes | null {
  for (let px = k.max; px >= k.min; px -= 2) {
    const sorok = tordel(szoveg, px, k.szel, mero);
    if (sorok === null) continue;
    const magassag = Math.ceil(sorok.length * px * k.sorkoz);
    if (magassag <= k.mag) return { px, sorok, magassag };
  }
  return null;
}

/* ══════════════════════════════════════════════════════════════════════════
   THE GEOMETRY (px, on the 1080-wide canvas)
   ══════════════════════════════════════════════════════════════════════════ */

export const GEOMETRIA = {
  margo: 88,
  vonal: { szel: 96, mag: 12 },
  /** The accent band on the cover's left edge. */
  sav: 18,
  lab: 56,
  /** Gap above the content box (under the rule) and below it (over the footer). */
  felso: 64,
  also: 48,
  koz: 36,
  /** Measure at 98 % of the box: Satori places glyphs with fractional advances; kerning only narrows. */
  biztonsag: 0.98,
  // `youtube-platform` D4: the 16:9 thumbnail's box is 364 px high, so its title starts smaller; the 9:16 cover is the tall one.
  cim: { sorkoz: 1.12, min: 44, boritoMax: { '4x5': 124, '1x1': 108, '16x9': 100, '9x16': 124 }, belsoMax: { '4x5': 88, '1x1': 80, '16x9': 80, '9x16': 88 } },
  torzs: { sorkoz: 1.38, max: 58, min: 28 },
  /** With a text under it, the title takes at most this share of the box. */
  cimArany: 0.62,
  marka: { px: 40, min: 24, maxSzel: 600 },
  szamlalo: 30,
  /** `kozossegi-poszt-2` D4: the demo mark in the footer, framed, beside the counter. */
  demo: { px: 26, keret: 2, sarok: 6, fuggoleges: 4, vizszintes: 14, koz: 24 },
  /**
   * `kozossegi-anyagok` D3: a slide with a photo. The scrim is the background colour over the photo: `felso` at the
   * top (the photo shows), rising over `atmenet` px to the computed `fatyolAlfa` `res` px above the text, which sits at
   * the bottom of the box; the footer is under it too. `minAlfa`: never thinner than this behind text.
   */
  foto: { felso: 0.12, atmenet: 260, res: 40, minAlfa: 0.55 },
} as const;

/* ══════════════════════════════════════════════════════════════════════════
   THE SCRIM OVER A PHOTO — `kozossegi-anyagok` D3
   ══════════════════════════════════════════════════════════════════════════ */

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: readonly number[]) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;

/** The colour `alfa` of `fatyol` over `alatta`, per sRGB channel, as `#rrggbb` (what the eye gets from a scrim). */
export function keveres(fatyol: string, alatta: string, alfa: number): string {
  const [f, a] = [rgb(fatyol), rgb(alatta)];
  return hex(f.map((x, i) => alfa * x + (1 - alfa) * a[i]!));
}

/**
 * The thinnest scrim of the background colour under which every text colour keeps its contrast over ANY photo: the
 * title and body text 4.5:1, the counter and the wordmark's accent 3:1 (large text). A blend's luminance rises with
 * each channel of the photo, so the worst photo pixel is black or white; checking both bounds every pixel. The tokens
 * already pass against the plain background (`kepTokenek`), so alpha 1 always holds; the search returns at least
 * `GEOMETRIA.foto.minAlfa`.
 */
export function fatyolAlfa(t: Pick<KepTokenek, 'hatter' | 'szoveg' | 'szoveg2' | 'halvany' | 'akcentus'>): number {
  const parok: Array<[string, number]> = [
    [t.szoveg, 4.5],
    [t.szoveg2, 4.5],
    [t.halvany, 3],
    [t.akcentus, 3],
  ];
  // only what already holds on the plain background can be asked of the scrim
  const kell = parok.filter(([szin, min]) => kontraszt(szin, t.hatter) >= min);
  for (let szazad = Math.round(GEOMETRIA.foto.minAlfa * 100); szazad < 100; szazad++) {
    const a = szazad / 100;
    const ok = ['#000000', '#ffffff'].every((p) => kell.every(([szin, min]) => kontraszt(szin, keveres(t.hatter, p, a)) >= min));
    if (ok) return a;
  }
  return 1;
}

const rgba = (h: string, a: number) => `rgba(${rgb(h).join(', ')}, ${a})`;

export function tartalomDoboz(formatum: SocialKepFormatum): { x: number; y: number; szel: number; mag: number } {
  const { szelesseg, magassag } = SOCIAL_KEP_FORMATUMOK[formatum];
  const g = GEOMETRIA;
  const y = g.margo + g.vonal.mag + g.felso;
  return { x: g.margo, y, szel: szelesseg - 2 * g.margo, mag: magassag - g.margo - g.lab - g.also - y };
}

/* ══════════════════════════════════════════════════════════════════════════
   ONE SLIDE
   ══════════════════════════════════════════════════════════════════════════ */

export type DiaMeret = { readonly cim: Illesztes; readonly szoveg: Illesztes | null };

export type DiaHiba =
  | { readonly error: 'szoveg_nem_fer'; readonly dia: number; readonly resz: 'cim' | 'szoveg' }
  | { readonly error: 'hianyzo_betu'; readonly dia: number; readonly karakterek: readonly string[] };

/** The title and the text sizes of slide `index` (0-based), or why it cannot be drawn. */
export function diaMeret(dia: SocialDia, index: number, formatum: SocialKepFormatum, m: KepMerok): DiaMeret | DiaHiba {
  const hiany = [...new Set([...m.cim.hianyzik(dia.cim), ...(dia.szoveg ? m.torzs.hianyzik(dia.szoveg) : [])])];
  if (hiany.length > 0) return { error: 'hianyzo_betu', dia: index + 1, karakterek: hiany };
  const g = GEOMETRIA;
  const d = tartalomDoboz(formatum);
  const szel = d.szel * g.biztonsag;
  const cimMax = index === 0 ? g.cim.boritoMax[formatum] : g.cim.belsoMax[formatum];
  if (!dia.szoveg) {
    const cim = illeszt(dia.cim, { szel, mag: d.mag, max: cimMax, min: g.cim.min, sorkoz: g.cim.sorkoz }, m.cim);
    return cim ? { cim, szoveg: null } : { error: 'szoveg_nem_fer', dia: index + 1, resz: 'cim' };
  }
  // The largest title for which the text under it still fits at some legible size.
  let cimFer = false;
  for (let px = cimMax; px >= g.cim.min; px -= 2) {
    const sorok = tordel(dia.cim, px, szel, m.cim);
    if (sorok === null) continue;
    const magassag = Math.ceil(sorok.length * px * g.cim.sorkoz);
    if (magassag > d.mag * g.cimArany) continue;
    cimFer = true;
    const szoveg = illeszt(dia.szoveg, { szel, mag: d.mag - magassag - g.koz, max: g.torzs.max, min: g.torzs.min, sorkoz: g.torzs.sorkoz }, m.torzs);
    if (szoveg) return { cim: { px, sorok, magassag }, szoveg };
  }
  return { error: 'szoveg_nem_fer', dia: index + 1, resz: cimFer ? 'szoveg' : 'cim' };
}

const el = (type: string, style: Record<string, unknown>, children?: unknown, extra: Record<string, unknown> = {}): KepElem => ({
  type,
  props: { style, ...extra, ...(children === undefined ? {} : { children }) },
});

function sorElemek(il: Illesztes, csalad: string, suly: number, szin: string, sorkoz: number): KepElem[] {
  const sorMag = il.px * sorkoz;
  return il.sorok.map((s) =>
    el('div', { display: 'flex', height: sorMag, fontSize: il.px, lineHeight: `${sorMag}px`, whiteSpace: 'nowrap', fontFamily: csalad, fontWeight: suly, color: szin }, s),
  );
}

/** UTF-8 → base64 without `Buffer` (the module stays runtime-neutral). */
function base64(s: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Bytes → base64 in chunks (a 4 MB photo would overflow one `String.fromCharCode` call). */
export function bajtBase64(b: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** The logo's aspect ratio from its `viewBox` (or width/height); 4:1 when it states neither. */
export function logoArany(svg: string): number {
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i.exec(svg);
  const w = vb ? Number(vb[1]) : Number(/\swidth\s*=\s*["']([\d.]+)/i.exec(svg)?.[1]);
  const h = vb ? Number(vb[2]) : Number(/\sheight\s*=\s*["']([\d.]+)/i.exec(svg)?.[1]);
  return w > 0 && h > 0 ? w / h : 4;
}

function markaElem(marka: KepMarka, t: KepTokenek, m: KepMerok): KepElem {
  const g = GEOMETRIA;
  if (marka.logoSvg) {
    const mag = g.lab;
    const szel = Math.min(g.marka.maxSzel, Math.round(mag * logoArany(marka.logoSvg)));
    return el('img', { width: szel, height: mag, objectFit: 'contain' }, undefined, {
      src: `data:image/svg+xml;base64,${base64(marka.logoSvg)}`,
      width: szel,
      height: mag,
    });
  }
  const { accent, rest } = marka.wordmark;
  const szo = `${accent}${rest}`;
  // The mark font may lack a glyph of the name (a mono font without „ő"): then the heading font sets it.
  const sajat = m.marka.hianyzik(szo).length === 0;
  const mero = sajat ? m.marka : m.cim;
  let px: number = g.marka.px;
  while (px > g.marka.min && mero.szelesseg(szo, px) > g.marka.maxSzel) px -= 2;
  return el(
    'div',
    { display: 'flex', alignItems: 'center', height: g.lab, fontSize: px, fontFamily: sajat ? t.betuMarka : t.betuCim, fontWeight: 700, whiteSpace: 'nowrap', letterSpacing: '-0.02em' },
    [el('span', { color: t.akcentus }, accent), el('span', { color: t.szoveg }, rest)],
  );
}

/** One slide's element tree. `index` is 0-based; `osszes` is the slide count (a counter shows when it is over 1). */
export function diaElem(
  dia: SocialDia,
  meret: DiaMeret,
  index: number,
  osszes: number,
  formatum: SocialKepFormatum,
  t: KepTokenek,
  marka: KepMarka,
  m: KepMerok,
  demoJel: string | null = null,
  hatter: string | null = null,
): KepElem {
  const g = GEOMETRIA;
  const { szelesseg, magassag } = SOCIAL_KEP_FORMATUMOK[formatum];
  const d = tartalomDoboz(formatum);
  const borito = index === 0;
  const szoveg: KepElem[] = [el('div', { display: 'flex', flexDirection: 'column' }, sorElemek(meret.cim, t.betuCim, 700, t.szoveg, g.cim.sorkoz))];
  if (meret.szoveg && dia.szoveg) {
    szoveg.push(el('div', { display: 'flex', flexDirection: 'column', marginTop: g.koz }, sorElemek(meret.szoveg, t.betuTorzs, 400, t.szoveg2, g.torzs.sorkoz)));
  }
  const gyerekek: KepElem[] = [
    el('div', { position: 'absolute', left: g.margo, top: g.margo, width: g.vonal.szel, height: g.vonal.mag, background: t.akcentus }),
    // `kozossegi-anyagok` D3: over a photo the text sits at the bottom of the box, so the photo shows above it
    el(
      'div',
      { position: 'absolute', left: d.x, top: d.y, width: d.szel, height: d.mag, display: 'flex', flexDirection: 'column', justifyContent: hatter ? 'flex-end' : 'center' },
      szoveg,
    ),
    el(
      'div',
      { position: 'absolute', left: g.margo, top: magassag - g.margo - g.lab, width: d.szel, height: g.lab, display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
      [
        markaElem(marka, t, m),
        el('div', { display: 'flex', alignItems: 'center', gap: g.demo.koz }, [
          // `kozossegi-poszt-2` D4: a demo tenant's mark, small and framed, on every slide.
          ...(demoJel
            ? [
                el(
                  'div',
                  {
                    display: 'flex',
                    fontFamily: t.betuTorzs,
                    fontWeight: 400,
                    fontSize: g.demo.px,
                    color: t.szoveg2,
                    border: `${g.demo.keret}px solid ${t.szoveg2}`,
                    borderRadius: g.demo.sarok,
                    padding: `${g.demo.fuggoleges}px ${g.demo.vizszintes}px`,
                    whiteSpace: 'nowrap',
                  },
                  demoJel,
                  { 'data-demo-jel': true },
                ),
              ]
            : []),
          ...(osszes > 1
            ? [el('div', { display: 'flex', fontFamily: t.betuTorzs, fontWeight: 400, fontSize: g.szamlalo, color: t.halvany, whiteSpace: 'nowrap' }, `${index + 1} / ${osszes}`)]
            : []),
        ]),
      ],
    ),
  ];
  if (borito) gyerekek.unshift(el('div', { position: 'absolute', left: 0, top: 0, width: g.sav, height: magassag, background: t.akcentus }));
  if (hatter) gyerekek.unshift(...fotoRetegek(hatter, meret, formatum, t));
  return el('div', { width: szelesseg, height: magassag, display: 'flex', position: 'relative', background: t.hatter }, gyerekek);
}

/**
 * The photo, cropped to cover the slide, and the scrim over it (`kozossegi-anyagok` D3): thin at the top, at
 * `fatyolAlfa` from just above the text block down through the footer.
 */
export function fotoRetegek(src: string, meret: DiaMeret, formatum: SocialKepFormatum, t: KepTokenek): KepElem[] {
  const g = GEOMETRIA;
  const { szelesseg, magassag } = SOCIAL_KEP_FORMATUMOK[formatum];
  const d = tartalomDoboz(formatum);
  const blokk = meret.cim.magassag + (meret.szoveg ? g.koz + meret.szoveg.magassag : 0);
  const szovegTeteje = d.y + d.mag - blokk;
  const teli = Math.max(0, szovegTeteje - g.foto.res);
  const kezd = Math.max(0, teli - g.foto.atmenet);
  const alfa = fatyolAlfa(t);
  const szazalek = (px: number) => `${((px / magassag) * 100).toFixed(2)}%`;
  return [
    el('img', { position: 'absolute', left: 0, top: 0, width: szelesseg, height: magassag, objectFit: 'cover' }, undefined, { src, width: szelesseg, height: magassag }),
    el(
      'div',
      {
        position: 'absolute',
        left: 0,
        top: 0,
        width: szelesseg,
        height: magassag,
        backgroundImage: `linear-gradient(to bottom, ${rgba(t.hatter, g.foto.felso)} 0%, ${rgba(t.hatter, g.foto.felso)} ${szazalek(kezd)}, ${rgba(t.hatter, alfa)} ${szazalek(teli)}, ${rgba(t.hatter, alfa)} 100%)`,
      },
      undefined,
      { 'data-fatyol': alfa },
    ),
  ];
}

/* ══════════════════════════════════════════════════════════════════════════
   EVERY SLIDE
   ══════════════════════════════════════════════════════════════════════════ */

export type Elrendezes =
  | { readonly ok: true; readonly elemek: readonly KepElem[]; readonly meretek: readonly DiaMeret[] }
  | ({ readonly ok: false } & DiaHiba);

/**
 * The element trees of every slide, or the first slide's reason it cannot be drawn. `demoJel`: the demo mark every
 * slide's footer carries (`kozossegi-poszt-2` D4), or `null` for a real company.
 */
export function elrendez(
  diak: readonly SocialDia[],
  formatum: SocialKepFormatum,
  t: KepTokenek,
  marka: KepMarka,
  m: KepMerok,
  demoJel: string | null = null,
  /** `kozossegi-anyagok` D3: each slide's background photo as a data URL, or `null` (aligned with `diak`). */
  hatterek: readonly (string | null)[] = [],
): Elrendezes {
  const meretek: DiaMeret[] = [];
  for (const [i, dia] of diak.entries()) {
    const r = diaMeret(dia, i, formatum, m);
    if ('error' in r) return { ok: false, ...r };
    meretek.push(r);
  }
  const counter = m.torzs.hianyzik('0123456789 /');
  if (diak.length > 1 && counter.length > 0) return { ok: false, error: 'hianyzo_betu', dia: 1, karakterek: counter };
  const demoHiany = demoJel ? m.torzs.hianyzik(demoJel) : [];
  if (demoHiany.length > 0) return { ok: false, error: 'hianyzo_betu', dia: 1, karakterek: demoHiany };
  return { ok: true, meretek, elemek: diak.map((d, i) => diaElem(d, meretek[i]!, i, diak.length, formatum, t, marka, m, demoJel, hatterek[i] ?? null)) };
}

/**
 * The numbers on the slides that the post's text does not carry („30", „2010"). Not a block: the agent may have
 * written a true number in the slide only, but the person should look at it before approving (no invented facts).
 */
export function idegenSzamok(diak: readonly SocialDia[], posztSzoveg: string): string[] {
  // „12 000", „12.000" and „12000" are one number; „2010, 2015" are two.
  const szamok = (s: string) =>
    [...s.replace(/(\d)[   .](?=\d{3}(?!\d))/gu, '$1').matchAll(/\d+(?:,\d+)?/gu)].map((x) => x[0]);
  const van = new Set(szamok(posztSzoveg));
  const ki = new Set<string>();
  for (const d of diak) for (const n of szamok(`${d.cim}\n${d.szoveg ?? ''}`)) if (!van.has(n)) ki.add(n);
  return [...ki];
}
