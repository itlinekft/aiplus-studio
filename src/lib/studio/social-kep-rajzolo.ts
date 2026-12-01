/**
 * THE SOCIAL IMAGE RENDERER — `kozossegi-kep` D3, D5. Tokens + fonts + slides → image bytes, one per slide: PNG, or
 * JPEG when the platform needs it or it is smaller (`kozossegi-poszt-2` D1).
 *
 * Every outside thing is injected: the site's CSS files, the font loader and the PNG step (`next/og`'s
 * `ImageResponse` in the Studio, the same module under `next/og.js` in the tests). So the tests run the real Satori +
 * resvg render on the font next/og ships, offline, and `social-kep-szerver.ts` only binds the three to the tenant.
 *
 * Rendering stores nothing and posts nothing: the store (`kepRajzolSocialPoszt`) keeps the bytes as Studio assets
 * on the draft, and the person still approves the post in the Studio.
 *
 * ⚠ Imports are RELATIVE (Node tests load this module).
 */
import { betuMetrika, type BetuMetrika } from './betu-metrika.ts';
import { bajtBase64, elrendez, type KepElem, type KepMarka } from './social-kep.ts';
import { kepTokenek, type KepTokenek } from './social-kep-tokenek.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { SOCIAL_KEP_FORMATUMOK, type SocialDia, type SocialKepFormatum } from './social-poszt-platformok.ts';

export type BetuSuly = 400 | 700;
export type BetuBejegyzes = { readonly name: string; readonly data: Uint8Array; readonly weight: BetuSuly; readonly style: 'normal' };

export type RajzoloFuggosegek = {
  /** The site's CSS files in cascade order (missing files left out). */
  readonly cssek: () => Promise<readonly string[]>;
  /** The font file of a family at a weight, or `null` when it cannot be had. */
  readonly betu: (csalad: string, suly: BetuSuly) => Promise<Uint8Array | null>;
  readonly png: (elem: KepElem, o: { readonly width: number; readonly height: number; readonly fonts: readonly BetuBejegyzes[] }) => Promise<Uint8Array>;
  readonly marka: KepMarka;
  /**
   * PNG → JPEG (`kozossegi-poszt-2` D1, `social-kep-jpeg.ts`). Absent: only PNG can be drawn, and a request that
   * needs JPEG is refused (`rajzolas_sikertelen`), never answered with a PNG.
   */
  readonly jpeg?: (png: Uint8Array) => Uint8Array;
};

/**
 * Which file the slides are stored as (`kozossegi-poszt-2` D1): `png`; `jpeg` (Instagram); `kisebb`: PNG unless the
 * JPEG of all the slides is smaller in total. One type for every slide of a carousel.
 */
export type KepKimenet = 'png' | 'jpeg' | 'kisebb';
export type KepTipus = 'image/png' | 'image/jpeg';

/** A slide's background photo (`kozossegi-anyagok` D3): the uploaded file's bytes and its type (JPEG or PNG only). */
export type HatterKep = { readonly adat: Uint8Array; readonly tipus: KepTipus };

export type SocialKepKeres = {
  readonly formatum: SocialKepFormatum;
  readonly diak: readonly SocialDia[];
  /** Default `png`. */
  readonly kimenet?: KepKimenet;
  /** The demo mark for every slide's footer (`kozossegi-poszt-2` D4), or none. */
  readonly demoJel?: string | null;
  /** Each slide's background photo, aligned with `diak`, `null` for a plain slide (`kozossegi-anyagok` D3). */
  readonly hatterek?: readonly (HatterKep | null)[];
};

export type RajzolasHiba =
  | { readonly ok: false; readonly error: 'szoveg_nem_fer'; readonly dia: number; readonly resz: 'cim' | 'szoveg' }
  | { readonly ok: false; readonly error: 'hianyzo_betu'; readonly dia: number; readonly karakterek: readonly string[] }
  | { readonly ok: false; readonly error: 'betu_nem_toltheto'; readonly csalad: string }
  | { readonly ok: false; readonly error: 'rajzolas_sikertelen' };

export type RajzolasEredmeny =
  | {
      readonly ok: true;
      readonly kepek: readonly Uint8Array[];
      /** The type of every image in `kepek`. */
      readonly tipus: KepTipus;
      readonly figyelmeztetesek: readonly string[];
      readonly tokenek: KepTokenek;
    }
  | RajzolasHiba;

export type SocialKepRajzolo = (k: SocialKepKeres) => Promise<RajzolasEredmeny>;

const CIMKE = '[social-kep]';

export function socialKepRajzolo(f: RajzoloFuggosegek): SocialKepRajzolo {
  return async (k) => {
    const { tokenek: t, figyelmeztetesek } = kepTokenek(await f.cssek(), resultLang(aiSurfaceLanguage()));
    const figy = [...figyelmeztetesek];

    const cimBetu = await f.betu(t.betuCim, 700);
    if (cimBetu === null) return { ok: false, error: 'betu_nem_toltheto', csalad: t.betuCim };
    const torzsBetu = await f.betu(t.betuTorzs, 400);
    if (torzsBetu === null) return { ok: false, error: 'betu_nem_toltheto', csalad: t.betuTorzs };
    // The mark font is optional: without it the heading font sets the wordmark.
    let markaCsalad = t.betuMarka;
    let markaBetu = markaCsalad === t.betuCim ? cimBetu : await f.betu(markaCsalad, 700);
    if (markaBetu === null) {
      figy.push(`A szómárka ${markaCsalad} betűjét nem sikerült betölteni, ezért a képen a címsor betűjével áll.`);
      markaCsalad = t.betuCim;
      markaBetu = cimBetu;
    }
    const tokenekKi: KepTokenek = { ...t, betuMarka: markaCsalad };

    let merok: { cim: BetuMetrika; torzs: BetuMetrika; marka: BetuMetrika };
    try {
      merok = { cim: betuMetrika(cimBetu), torzs: betuMetrika(torzsBetu), marka: betuMetrika(markaBetu) };
    } catch (err) {
      console.warn(`${CIMKE} WARNING a font file is not readable (${err instanceof Error ? err.message : 'unknown'})`);
      return { ok: false, error: 'betu_nem_toltheto', csalad: t.betuCim };
    }

    // one data URL per distinct photo: a carousel that repeats a photo encodes it once
    const urlek = new Map<HatterKep, string>();
    const hatterek = (k.hatterek ?? []).map((h) => {
      if (!h) return null;
      if (!urlek.has(h)) urlek.set(h, `data:${h.tipus};base64,${bajtBase64(h.adat)}`);
      return urlek.get(h)!;
    });
    const r = elrendez(k.diak, k.formatum, tokenekKi, f.marka, merok, k.demoJel ?? null, hatterek);
    if (!r.ok) {
      console.info(`${CIMKE} layout refused: ${r.error} on slide ${r.dia} (${k.diak.length} slides, ${k.formatum})`);
      return r.error === 'hianyzo_betu'
        ? { ok: false, error: 'hianyzo_betu', dia: r.dia, karakterek: r.karakterek }
        : { ok: false, error: 'szoveg_nem_fer', dia: r.dia, resz: r.resz };
    }

    // One entry per family and weight: Satori picks by the element's family and weight.
    const betuk = new Map<string, BetuBejegyzes>();
    const ad = (name: string, data: Uint8Array, weight: BetuSuly) => betuk.set(`${name}:${weight}`, { name, data, weight, style: 'normal' });
    ad(tokenekKi.betuCim, cimBetu, 700);
    ad(tokenekKi.betuTorzs, torzsBetu, 400);
    ad(markaCsalad, markaBetu, 700);

    const { szelesseg, magassag } = SOCIAL_KEP_FORMATUMOK[k.formatum];
    try {
      const pngek: Uint8Array[] = [];
      for (const elem of r.elemek) pngek.push(await f.png(elem, { width: szelesseg, height: magassag, fonts: [...betuk.values()] }));
      const osszeg = (l: readonly Uint8Array[]) => l.reduce((s, b) => s + b.length, 0);
      const kimenet = k.kimenet ?? 'png';
      let kepek: readonly Uint8Array[] = pngek;
      let tipus: KepTipus = 'image/png';
      if (kimenet !== 'png') {
        if (!f.jpeg) {
          if (kimenet === 'jpeg') {
            console.error(`${CIMKE} ERROR JPEG asked for, but no encoder is bound`);
            return { ok: false, error: 'rajzolas_sikertelen' };
          }
        } else {
          let jpegek: Uint8Array[] | null = null;
          try {
            jpegek = pngek.map((b) => f.jpeg!(b));
          } catch (err) {
            // Instagram needs the JPEG: refuse (the catch below). Elsewhere the PNG is a good answer.
            if (kimenet === 'jpeg') throw err;
            console.warn(`${CIMKE} WARNING the JPEG step failed, the PNG is kept (${err instanceof Error ? err.message : 'unknown'})`);
          }
          if (jpegek !== null && (kimenet === 'jpeg' || osszeg(jpegek) < osszeg(pngek))) {
            kepek = jpegek;
            tipus = 'image/jpeg';
          }
          console.info(`${CIMKE} ${kimenet}: png ${osszeg(pngek)} bytes, jpeg ${jpegek ? osszeg(jpegek) : '-'} bytes -> ${tipus}`);
        }
      }
      const fotoDb = hatterek.filter((h) => h !== null).length;
      console.info(
        `${CIMKE} rendered ${kepek.length} slide(s) ${k.formatum} as ${tipus}, ${osszeg(kepek)} bytes${k.demoJel ? ' (demo mark)' : ''}${fotoDb > 0 ? ` (${fotoDb} with a photo)` : ''}`,
      );
      return { ok: true, kepek, tipus, figyelmeztetesek: figy, tokenek: tokenekKi };
    } catch (err) {
      console.error(`${CIMKE} ERROR the render failed (${err instanceof Error ? err.name : 'unknown'})`);
      return { ok: false, error: 'rajzolas_sikertelen' };
    }
  };
}
