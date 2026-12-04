/**
 * THE SOCIAL POST DRAFT — the model (`social-drafts` D1–D4). Ported from the partner Studio's `social-poszt.ts`,
 * reduced to this Studio's P1: a stored draft that the client's Claude writes, a person approves in the Studio, and
 * the person then copies by hand. Nothing here posts, and nothing in this change sends anything to a platform.
 *
 * ⚠ PURE (no store, no `next/*`): the unit tests import it directly, and the Studio tab renders from the same
 * functions the MCP tools answer with. The text the preview shows, the text „Szöveg másolása" puts on the clipboard
 * and the text the length rule measures are ONE string, from `posztKommentar`.
 *
 * ⚠ Imports are RELATIVE (Node tests load the studio modules with type stripping).
 */
import { createHash } from 'node:crypto';

import { idegenSzamok } from './social-kep.ts';
import { mcpNext } from './mcp-copy.ts';
import {
  budapestIdo,
  DEMO_SZO,
  demoJelolt,
  JOVAHAGYAST_BLOKKOLO,
  SOCIAL_KEP_FORMATUMOK,
  SOCIAL_POSZT_PLATFORMOK,
  TERV_IDOZONA,
  utf8Bajt,
  YOUTUBE_CIM_MAX,
  YOUTUBE_CIMKE_OSSZ_MAX,
  YOUTUBE_FAJTA_CIMKE,
  YOUTUBE_KATEGORIAK,
  YOUTUBE_LATHATOSAG_CIMKE,
  YOUTUBE_TILTOTT_JEL_RE,
  youtubeCimkeHossz,
  youtubeCimkeSor,
  YOUTUBE_BELYEGKEP_MIN_OLDAL,
  type FeltoltottKepMeret,
  type SocialGrafika,
  type SocialKepFormatum,
  type SocialKikuldes,
  type SocialVisszavontKikuldes,
  type SocialPosztAllapot,
  type SocialPosztPlatform,
  type YoutubeAdatok,
  type YoutubeFajta,
  type YoutubeLathatosag,
} from './social-poszt-platformok.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';

export * from './social-poszt-platformok.ts';

/* ══════════════════════════════════════════════════════════════════════════
   THE DOCUMENT (D1)
   ══════════════════════════════════════════════════════════════════════════ */

/** The content-store folder: one JSON per post, `social-posztok/<id>.json`. */
export const SOCIAL_POSZT_MAPPA = 'social-posztok/';

export type SocialPosztDraft = {
  readonly v: 1;
  readonly id: string;
  readonly platform: SocialPosztPlatform;
  /** A site locale (`routing.locales`). */
  readonly nyelv: string;
  /** The site path the post points to (`/szolgaltatasok`, `/articles/x.html`), or `null` for a post with no link. */
  readonly cel: string | null;
  readonly szoveg: string;
  /** Bare names, without `#`. */
  readonly hashtagek: readonly string[];
  /** The public URL of `cel` with the UTM tags, or `null` when there is no `cel`. Derived at write time. */
  readonly link: string | null;
  /** `utm_campaign`, when the post belongs to a named campaign. */
  readonly kampany: string | null;
  /** An uploaded Studio asset's name (`<sha256>.<ext>`), or `null`. Instagram needs one. Always `kepek[0] ?? null`. */
  readonly kep: string | null;
  /**
   * Every image of the post in order (`kozossegi-kep` D1): one for a single image, 2 up to the platform's `kepMax` for a carousel, `[]` for none.
   * `kep` stays on disk as the first of them, so a reader that predates the list still sees the cover.
   */
  readonly kepek: readonly string[];
  /** What the Studio drew when it rendered the images (`render_social_post_image`), or `null` for an uploaded image. */
  readonly grafika: SocialGrafika | null;
  /**
   * The measured size of each uploaded image, by asset name (`kozossegi-anyagok` D2): what the ratio and size findings
   * read. Absent on a drawn image (its size is `grafika.formatum`) and on a document that predates it.
   */
  readonly kepMeretek?: Readonly<Record<string, FeltoltottKepMeret>>;
  /**
   * When the person plans to post it (`kozossegi-poszt-2` D3), as a UTC ISO string, or `null`. Only a plan: nothing in
   * the Studio schedules or posts. Shown in Budapest time.
   */
  readonly tervezettIdo: string | null;
  /**
   * A YouTube draft's title, tags, kind, visibility, category and video note (`youtube-platform` D1), or `null` on the
   * other platforms. Its description is `szoveg` + link + hashtags, assembled like every post's text.
   */
  readonly youtube: YoutubeAdatok | null;
  readonly allapot: SocialPosztAllapot;
  readonly letrehozta: string;
  readonly letrehozva: string;
  readonly modositotta: string;
  readonly modositva: string;
  readonly jovahagyta: string | null;
  readonly jovahagyva: string | null;
  /**
   * The sends the client's gateway reported (`meta-kapu` D5), oldest first. Absent until the first one; its presence
   * goes with the `kikuldve` state.
   */
  readonly kikuldesek?: readonly SocialKikuldes[];
  /**
   * `meta-kapu` 4.4: send records an admin took back with „Kiküldés visszavonása”, oldest first. Absent until the first.
   */
  readonly visszavontKikuldesek?: readonly SocialVisszavontKikuldes[];
  /**
   * `kozossegi-kezi-ut` D2: the person's rework request for this one post, written only by the Studio's server action.
   * Content, never an instruction to the store; removed by the approval. Absent when there is none.
   */
  readonly visszajelzes?: SocialVisszajelzes;
  /**
   * `kozossegi-kezi-ut` D5: an alt text per image, by asset name; only images of the post, only non-empty values.
   * Absent on a post without one.
   */
  readonly altok?: Readonly<Record<string, string>>;
};

/** `kozossegi-kezi-ut` D2: who asked for a rework, when, and in their own words. */
export type SocialVisszajelzes = { readonly szoveg: string; readonly ki: string; readonly mikor: string };

import { ALT_MAX, LEJART_PERC, VISSZAJELZES_MAX } from './social-poszt-platformok.ts';
import type { ApiHibaKod } from './error-codes.ts';
export { ALT_MAX, LEJART_PERC, VISSZAJELZES_MAX };

/** Length as Instagram and the editor count it: code points, not UTF-16 units. */
export const karakterSzam = (s: string) => Array.from(s).length;

/**
 * `kozossegi-kezi-ut` D3: an approved, unsent post more than 15 minutes past its planned time. Computed at read from
 * the caller's clock, never stored.
 */
export function lejartE(p: Pick<SocialPosztDraft, 'allapot' | 'tervezettIdo'> & Partial<Pick<SocialPosztDraft, 'kikuldesek'>>, most: Date): boolean {
  if (p.allapot !== 'jovahagyva' || !p.tervezettIdo || (p.kikuldesek?.length ?? 0) > 0) return false;
  const ido = Date.parse(p.tervezettIdo);
  return Number.isFinite(ido) && most.getTime() - ido > LEJART_PERC * 60_000;
}

/** `kozossegi-kezi-ut` D5: the post's images in order (the same list the preview shows). */
export const posztKepei = (p: Pick<SocialPosztDraft, 'kep'> & Partial<Pick<SocialPosztDraft, 'kepek'>>): readonly string[] =>
  (p.kepek?.length ?? 0) > 0 ? p.kepek! : p.kep ? [p.kep] : [];

/** `kozossegi-kezi-ut` D5: each image's alt in image order, `''` where it has none. */
export const kepAltok = (p: Pick<SocialPosztDraft, 'kep'> & Partial<Pick<SocialPosztDraft, 'kepek' | 'altok'>>): string[] =>
  posztKepei(p).map((k) => p.altok?.[k] ?? '');

/** `<platform>-<yyyymmdd>-<6 base36>` — validated at EVERY entry point before a store path is built. */
export const SOCIAL_POSZT_ID_RE = /^(facebook|instagram|linkedin|youtube)-\d{8}-[a-z0-9]{6}$/;

export function idPlatform(id: string): SocialPosztPlatform {
  return id.slice(0, id.indexOf('-')) as SocialPosztPlatform;
}

export function posztKulcs(id: string): string {
  return `${SOCIAL_POSZT_MAPPA}${id}.json`;
}

/** A new id. `veletlen` is injectable so a test can name it. */
export function ujSocialPosztId(platform: SocialPosztPlatform, most: Date, veletlen: () => number = Math.random): string {
  const nap = most.toISOString().slice(0, 10).replace(/-/g, '');
  let farok = '';
  while (farok.length < 6) farok += Math.floor(veletlen() * 36).toString(36);
  return `${platform}-${nap}-${farok}`;
}

/** `#Studio`, ` studio ` → `Studio` / `studio`; empty after trim → dropped. */
export function normalHashtagek(hashtagek: readonly string[]): string[] {
  return hashtagek.map((h) => h.normalize('NFC').trim().replace(/^#+/, '')).filter((h) => h.length > 0);
}

/** A hashtag the platforms link: letters, digits, underscore — no space, no punctuation. */
export const HASHTAG_RE = /^[\p{L}\p{N}_]+$/u;

/**
 * A site path: starts with one `/`, no scheme, no `..`, no whitespace. A fragment (`#ajanlat`) is allowed; a query
 * is not (the UTM tags are the only query the link carries).
 */
export const CEL_RE = /^\/(?!\/)[A-Za-z0-9\-._~%/]*(#[A-Za-z0-9\-_]+)?$/;
export function ervenyesCel(cel: string): boolean {
  return CEL_RE.test(cel) && !cel.includes('..');
}

/** `utm_campaign`: lower-case letters, digits, `-` and `_`. */
export const KAMPANY_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** The public link of a target with the UTM convention: `utm_source=<platform>&utm_medium=social[&utm_campaign=…]`. */
export function utmLink(siteUrl: string, cel: string, platform: SocialPosztPlatform, kampany: string | null): string {
  const [ut, toredek] = cel.split('#') as [string, string | undefined];
  const u = new URL(ut, siteUrl.replace(/\/+$/, '') + '/');
  u.searchParams.set('utm_source', platform);
  u.searchParams.set('utm_medium', 'social');
  if (kampany) u.searchParams.set('utm_campaign', kampany);
  return `${u.toString()}${toredek ? `#${toredek}` : ''}`;
}

/* ══════════════════════════════════════════════════════════════════════════
   THE PLANNED TIME — `kozossegi-poszt-2` D3
   ══════════════════════════════════════════════════════════════════════════ */

/** `2026-11-10T09:00`, with optional seconds and fraction, and an optional `Z` or `±hh:mm` offset. */
const IDO_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})?$/;

const FALIORA = new Intl.DateTimeFormat('en-GB', {
  timeZone: TERV_IDOZONA,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** The Budapest wall-clock time of an instant, as if it were UTC (ms). */
function falioraMs(ms: number): number {
  const r = Object.fromEntries(FALIORA.formatToParts(new Date(ms)).map((p) => [p.type, Number(p.value)])) as Record<string, number>;
  return Date.UTC(r.year!, r.month! - 1, r.day!, r.hour!, r.minute!, r.second!);
}

export type IdoErtelmezes = { readonly utc: string } | { readonly hiba: 'formatum' | 'nem_letezo' };

/**
 * A planned time from the agent: ISO with an offset (`Z`, `+01:00`), or without one, read as Budapest time. A local time
 * the clock skips (the spring change, e.g. 2027-03-28 02:30) is `nem_letezo`; an hour the autumn change repeats takes
 * one of its two instants. Stored as UTC.
 */
export function tervezettIdoErtelmez(bemenet: string): IdoErtelmezes {
  const m = IDO_RE.exec(bemenet.trim());
  if (!m) return { hiba: 'formatum' };
  const [ev, ho, nap, ora, perc, mp] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number) as [number, number, number, number, number, number];
  const helyi = Date.UTC(ev, ho - 1, nap, ora, perc, mp);
  const d = new Date(helyi);
  // A date that does not exist (02-30, 25:00) rolls over in Date.UTC: compare the fields back.
  const ugyanaz = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()];
  if (ugyanaz.some((x, i) => x !== [ev, ho, nap, ora, perc, mp][i])) return { hiba: 'formatum' };
  const zona = m[7];
  if (zona !== undefined) {
    if (zona === 'Z') return { utc: d.toISOString() };
    const z = /^([+-])(\d{2}):?(\d{2})$/.exec(zona)!;
    if (Number(z[2]) > 14 || Number(z[3]) > 59) return { hiba: 'formatum' };
    const eltolas = (Number(z[2]) * 60 + Number(z[3])) * (z[1] === '-' ? -1 : 1);
    return { utc: new Date(helyi - eltolas * 60_000).toISOString() };
  }
  // Budapest: guess with the offset at the wall time, correct once across a change, then check the clock shows it.
  let t = helyi - (falioraMs(helyi) - helyi);
  const e2 = falioraMs(t) - t;
  t = helyi - e2;
  if (falioraMs(t) !== helyi) return { hiba: 'nem_letezo' };
  return { utc: new Date(t).toISOString() };
}

/* ══════════════════════════════════════════════════════════════════════════
   THE ONE TEXT (D2) — preview, copy and the length rule read this
   ══════════════════════════════════════════════════════════════════════════ */

/** What an image post carries instead of the URL: Instagram does not link a URL in the caption. */
export function bioLinkSor(nyelv: string): string {
  const lang: CopyLang = nyelv === 'hu' ? 'hu' : 'en';
  return resolveCopy('studio.socialPostView.bioLink', {}, lang);
}

/**
 * The text as it goes on the platform: the text, a blank line, the link, a blank line, the hashtags. On an image post
 * the link's place holds the bio-link line. Empty parts are left out.
 */
export function posztKommentar(p: Pick<SocialPosztDraft, 'szoveg' | 'hashtagek' | 'link' | 'platform' | 'nyelv'>): string {
  const tagek = normalHashtagek(p.hashtagek)
    .map((h) => `#${h}`)
    .join(' ');
  const kepPoszt = SOCIAL_POSZT_PLATFORMOK[p.platform].tipus === 'kep';
  const linkResz = p.link === null ? '' : kepPoszt ? bioLinkSor(p.nyelv) : p.link.trim();
  return [p.szoveg.trim(), linkResz, tagek].filter((s) => s.length > 0).join('\n\n');
}

/** Every `#tag` in a text — the list's AND the inline ones. */
export function hashtagSzam(kommentar: string): number {
  return [...kommentar.matchAll(/(^|\s)#[\p{L}\p{N}_]+/gu)].length;
}

/** The feed cut: the first `karakter` characters or `sor` lines, whichever is shorter. */
export function feedVagas(kommentar: string, platform: SocialPosztPlatform): { lathato: string; vagott: boolean } {
  const { karakter, sor } = SOCIAL_POSZT_PLATFORMOK[platform].vagas;
  let lathato = kommentar.split('\n').slice(0, sor).join('\n');
  if ([...lathato].length > karakter) lathato = [...lathato].slice(0, karakter).join('');
  const vagott = lathato.length < kommentar.length;
  return { lathato: vagott ? lathato.trimEnd() : kommentar, vagott };
}

/* ══════════════════════════════════════════════════════════════════════════
   THE FINDINGS (D3)
   ══════════════════════════════════════════════════════════════════════════ */

export type SocialFinding = {
  /** Registered in `error-codes.ts`: a blocking finding's code is the refusal's `error`. */
  readonly code: ApiHibaKod;
  readonly severity: 'error' | 'warn';
  /** For the person: shown in the Studio and passed on by the agent unchanged. */
  readonly message: string;
  readonly nextStep: string;
};

/** A copy-rule hit, as the engine (`copy-rules/engine.ts`) returns it. */
export type SzovegHiba = { readonly id: string; readonly msg: string };

/**
 * What the findings read besides the post (`kozossegi-poszt-2`): whether the tenant is an invented demo company
 * (`demoCeg`), and the time the planned-time warnings are measured from. The store fills both; absent, the pure
 * functions read a real company and the current time.
 */
export type NezetKornyezet = {
  readonly demo?: boolean;
  readonly most?: Date;
  /** `kozossegi-kezi-ut` D5: the copy-rule hits of each image's alt text, by 1-based image position. */
  readonly altHibak?: ReadonlyArray<{ readonly sorszam: number; readonly hibak: readonly SzovegHiba[] }>;
  readonly lang?: CopyLang;
  /**
   * `shared-studio-plugin` D4: the rules-list findings the store computed (an unapproved named client; unreadable lists
   * on a shared site). Both block approval; the draft is still written.
   */
  readonly listaFindings?: readonly SocialFinding[];
};

const NAP_MS = 86_400_000;

const nv = (k: NezetKornyezet): CopyLang => k.lang ?? resultLang(aiSurfaceLanguage());
const t = (key: string, vars: Record<string, string | number> = {}, lang: CopyLang = 'hu') =>
  resolveCopy(`studio.socialPostView.${key}`, vars, lang);
const tv = (key: string, lang: CopyLang = 'hu') => resolveCopy(key, {}, lang);
const resolveLabel = (val: string, lang: CopyLang): string =>
  val.startsWith('studio.') ? resolveCopy(val, {}, lang) : val;
const tervIdoStr = (iso: string, lang: CopyLang): string =>
  lang === 'en'
    ? new Date(iso).toLocaleString('en-US', { timeZone: TERV_IDOZONA, dateStyle: 'long', timeStyle: 'short' })
    : budapestIdo(iso);

/** How far an uploaded image's width:height may stray from a stated ratio before it is named (1 %: rounding of pixel sizes). */
const ARANY_TURES = 0.01;

/** An asset name's extension (`<sha256>.jpg` → `jpg`). */
const kiterjesztes = (nev: string) => nev.slice(nev.lastIndexOf('.') + 1);

/** „4:5”-style reading of a width:height ratio, two decimals, Hungarian decimal comma. */
const aranySzoveg = (w: number, h: number) => `${(w / h).toFixed(2).replace('.', ',')}:1`;

/** The thumbnail size that fits a video kind (`youtube-platform` D4). */
export const YOUTUBE_KEP_FORMATUM: Readonly<Record<YoutubeFajta, SocialKepFormatum>> = { video: '16x9', short: '9x16' };

/**
 * The text the copy rules and the demo label read (`youtube-platform` D5, D6): the assembled text, and on YouTube the
 * title and the tags before it, since they go out under the company's name too.
 */
export function ellenorzottSzoveg(p: Pick<SocialPosztDraft, 'szoveg' | 'hashtagek' | 'link' | 'platform' | 'nyelv'> & Partial<Pick<SocialPosztDraft, 'youtube'>>): string {
  const kommentar = posztKommentar(p);
  const yt = p.youtube ?? null;
  return yt ? [yt.cim, kommentar, yt.cimkek.join(', ')].filter((s) => s.trim() !== '').join('\n\n') : kommentar;
}

/** YouTube's own rules on a video draft (`youtube-platform` D2, D3, D4). */
function youtubeFindings(
  p: Partial<Pick<SocialPosztDraft, 'tervezettIdo' | 'youtube' | 'grafika' | 'kepek' | 'kepMeretek'>>,
  kommentar: string,
  lang: CopyLang = 'hu',
): SocialFinding[] {
  const out: SocialFinding[] = [];
  const yt = p.youtube ?? null;
  const cim = yt?.cim.trim() ?? '';
  if (cim === '') {
    out.push({
      code: 'yt-cim-hianyzik',
      severity: 'error',
      message: t('ytTitleMissing', {}, lang),
      nextStep: mcpNext('socialCheck.ytTitleMissing', { max: YOUTUBE_CIM_MAX }),
    });
  } else if ([...cim].length > YOUTUBE_CIM_MAX) {
    const n = [...cim].length;
    out.push({
      code: 'yt-cim-hossz',
      severity: 'error',
      message: t('ytTitleLong', { n, max: YOUTUBE_CIM_MAX }, lang),
      nextStep: mcpNext('socialCheck.ytTitleLong', { excess: n - YOUTUBE_CIM_MAX }),
    });
  }
  if (YOUTUBE_TILTOTT_JEL_RE.test(cim) || YOUTUBE_TILTOTT_JEL_RE.test(kommentar)) {
    out.push({
      code: 'yt-tiltott-jel',
      severity: 'error',
      message: t('ytForbiddenChar', {}, lang),
      nextStep: mcpNext('socialCheck.ytForbiddenChar'),
    });
  }
  if (!yt) return out;
  const cimkeHossz = youtubeCimkeHossz(yt.cimkek);
  if (cimkeHossz > YOUTUBE_CIMKE_OSSZ_MAX) {
    out.push({
      code: 'yt-cimke-hossz',
      severity: 'error',
      message: t('ytTagsLong', { len: cimkeHossz, max: YOUTUBE_CIMKE_OSSZ_MAX }, lang),
      nextStep: mcpNext('socialCheck.ytTagsLong'),
    });
  }
  if (yt.video === null) {
    out.push({
      code: 'yt-video-hianyzik',
      severity: 'warn',
      message: t('ytVideoMissing', {}, lang),
      nextStep: mcpNext('socialCheck.ytVideoMissing'),
    });
  }
  const elvart = YOUTUBE_KEP_FORMATUM[yt.fajta];
  if (p.grafika && p.grafika.formatum !== elvart) {
    out.push({
      code: 'yt-kep-arany',
      severity: 'warn',
      message: t('ytThumbFormat', { current: tv(SOCIAL_KEP_FORMATUMOK[p.grafika.formatum].cimke, lang), kind: tv(YOUTUBE_FAJTA_CIMKE[yt.fajta], lang), expected: tv(SOCIAL_KEP_FORMATUMOK[elvart].cimke, lang) }, lang),
      nextStep: mcpNext('socialCheck.ytThumbFormat', { format: elvart }),
    });
  }
  // `kozossegi-anyagok` D2: an uploaded thumbnail, by its measured size.
  const feltoltott = !p.grafika && p.kepek?.[0] ? p.kepMeretek?.[p.kepek[0]] : undefined;
  if (feltoltott) {
    const { szelesseg: w, magassag: h } = feltoltott;
    const { szelesseg: ew, magassag: eh } = SOCIAL_KEP_FORMATUMOK[elvart];
    if (Math.abs(w / h - ew / eh) / (ew / eh) > ARANY_TURES) {
      const ratioLabel = elvart === '16x9' ? t('ytThumbRatioLandscape', {}, lang) : t('ytThumbRatioPortrait', {}, lang);
      out.push({
        code: 'yt-kep-arany',
        severity: 'warn',
        message: t('ytThumbRatio', { w, h, kind: tv(YOUTUBE_FAJTA_CIMKE[yt.fajta], lang), ratio: ratioLabel }, lang),
        nextStep: mcpNext('socialCheck.ytThumbRatio', { ratio: elvart === '16x9' ? '16:9' : '9:16' }),
      });
    }
    const oldal = yt.fajta === 'short' ? h : w;
    if (oldal < YOUTUBE_BELYEGKEP_MIN_OLDAL) {
      out.push({
        code: 'yt-kep-meret',
        severity: 'warn',
        message: yt.fajta === 'short'
          ? t('ytThumbSizeShort', { px: oldal, min: YOUTUBE_BELYEGKEP_MIN_OLDAL }, lang)
          : t('ytThumbSizeVideo', { px: oldal, min: YOUTUBE_BELYEGKEP_MIN_OLDAL }, lang),
        nextStep: mcpNext('socialCheck.ytThumbSize'),
      });
    }
  }
  if (p.tervezettIdo && yt.lathatosag !== 'public') {
    out.push({
      code: 'yt-ido-lathatosag',
      severity: 'warn',
      message: t('ytTimeVisibility', { visibility: tv(YOUTUBE_LATHATOSAG_CIMKE[yt.lathatosag], lang) }, lang),
      nextStep: mcpNext('socialCheck.ytTimeVisibility'),
    });
  }
  return out;
}

/**
 * The rule findings of a post: the platform's hard length, the hashtag ceiling, Instagram without an image, and the
 * tenant's copy rules (`szovegHibak`, from the engine's social profile). Every one of these blocks approval; on
 * create and update they are returned as warnings and the draft is still written. `kozossegi-poszt-2` adds the
 * platform's image count, the demo label of a demo tenant (blocks) and the planned time's checks (warn only).
 */
export function szabalyFindings(
  p: Pick<SocialPosztDraft, 'platform' | 'nyelv' | 'szoveg' | 'hashtagek' | 'link' | 'kep'> &
    Partial<Pick<SocialPosztDraft, 'grafika' | 'kepek' | 'tervezettIdo' | 'youtube' | 'kepMeretek' | 'visszajelzes'>>,
  szovegHibak: readonly SzovegHiba[],
  kepSzovegHibak: readonly SzovegHiba[] = [],
  k: NezetKornyezet = {},
): SocialFinding[] {
  const lang = nv(k);
  const szabaly = SOCIAL_POSZT_PLATFORMOK[p.platform];
  const kommentar = posztKommentar(p);
  const out: SocialFinding[] = [];
  const yt = p.platform === 'youtube' ? (p.youtube ?? null) : null;
  // `youtube-platform` D2: YouTube counts the description in UTF-8 bytes; an accented letter is two.
  const bajt = szabaly.szovegEgyseg === 'bajt';
  const hossz = bajt ? utf8Bajt(kommentar) : [...kommentar].length;
  if (hossz > szabaly.szovegMax.ertek) {
    out.push(
      bajt
        ? {
            code: 'szoveg-hossz',
            severity: 'error',
            message: t('textLongBytes', { len: hossz, platform: szabaly.label, max: szabaly.szovegMax.ertek }, lang),
            nextStep: mcpNext('socialCheck.textLongBytes', { excess: hossz - szabaly.szovegMax.ertek }),
          }
        : {
            code: 'szoveg-hossz',
            severity: 'error',
            message: t('textLongChars', { len: hossz, platform: szabaly.label, max: szabaly.szovegMax.ertek }, lang),
            nextStep: mcpNext('socialCheck.textLongChars', { excess: hossz - szabaly.szovegMax.ertek }),
          },
    );
  }
  // On YouTube the title's hashtags count too: they link like the description's.
  const tagek = hashtagSzam(kommentar) + (yt ? hashtagSzam(yt.cim) : 0);
  if (tagek > szabaly.hashtagMax.ertek) {
    out.push({
      code: 'hashtag-szam',
      severity: 'error',
      message: t('hashtagCount', { count: tagek, max: szabaly.hashtagMax.ertek }, lang),
      nextStep: mcpNext('socialCheck.hashtagCount', { max: szabaly.hashtagMax.ertek }),
    });
  }
  if (szabaly.tipus === 'kep' && p.kep === null) {
    out.push({
      code: 'kep-hianyzik',
      severity: 'error',
      message: t('imageMissing', {}, lang),
      nextStep: mcpNext('socialCheck.imageMissing'),
    });
  }
  for (const h of szovegHibak) {
    out.push({
      code: 'szovegszabaly',
      severity: 'error',
      message: t('copyRule', { rule: h.msg }, lang),
      nextStep: mcpNext('socialCheck.copyRule'),
    });
  }
  // `kozossegi-kep` D6: the text ON the Studio-drawn image is held to the same rules.
  for (const h of kepSzovegHibak) {
    out.push({
      code: 'szovegszabaly',
      severity: 'error',
      message: t('copyRuleImage', { rule: h.msg }, lang),
      nextStep: mcpNext('socialCheck.copyRuleImage'),
    });
  }
  // `shared-studio-plugin` D4: the named client and the unreadable lists, from the store's rules lists.
  out.push(...(k.listaFindings ?? []));
  // `kozossegi-kezi-ut` D5: each alt text goes out to the platform, so the claim rules hold it like the post text.
  for (const { sorszam, hibak } of k.altHibak ?? []) {
    for (const h of hibak) {
      out.push({
        code: 'szovegszabaly',
        severity: 'error',
        message: t('copyRuleAlt', { sorszam, rule: h.msg }, lang),
        nextStep: mcpNext('socialCheck.copyRuleAlt'),
      });
    }
  }
  // `kozossegi-kezi-ut` D2: the person's open rework request. It warns and never blocks; its text is content only, the
  // nextStep is fixed and never repeats it (foreign-text rule 6).
  if (p.visszajelzes) {
    out.push({
      code: 'atiras-kert',
      severity: 'warn',
      message: t('reworkAsked', { text: p.visszajelzes.szoveg }, lang),
      nextStep: mcpNext('socialCheck.rework'),
    });
  }
  if (p.platform === 'youtube') out.push(...youtubeFindings(p, kommentar, lang));
  const idegen = p.grafika ? idegenSzamok(p.grafika.diak, yt ? `${yt.cim}\n${p.szoveg}` : p.szoveg) : [];
  if (idegen.length > 0) {
    out.push({
      code: 'kep-szam',
      severity: 'warn',
      message: t('imageNumber', { count: idegen.length, list: idegen.join(', ') }, lang),
      nextStep: mcpNext('socialCheck.imageNumber'),
    });
  }
  // `kozossegi-poszt-2` D2: more images than the platform takes in one post.
  const kepDb = p.kepek?.length ?? (p.kep ? 1 : 0);
  if (kepDb > szabaly.kepMax.ertek) {
    out.push({
      code: 'kep-darab',
      severity: 'error',
      message: t('tooManyImages', { count: kepDb, platform: szabaly.label, max: szabaly.kepMax.ertek }, lang),
      nextStep: mcpNext('socialCheck.imageCount', { max: szabaly.kepMax.ertek }),
    });
  }
  // `kozossegi-poszt-2` D1: Instagram's API takes JPEG only. A warning: posted by hand, the app takes a PNG too.
  // `kozossegi-anyagok` D2: every platform's own list (`kepTipusok`), for an uploaded carousel as for one image.
  const kepNevek = p.kepek ?? (p.kep ? [p.kep] : []);
  const idegenTipus = kepNevek.filter((n) => !(szabaly.kepTipusok.ertek as readonly string[]).includes(kiterjesztes(n)));
  if (idegenTipus.length > 0) {
    const tipusok = szabaly.kepTipusok.ertek.map((tp) => (tp === 'jpg' ? 'JPEG' : tp.toUpperCase())).join(', ');
    const foundStr = [...new Set(idegenTipus.map((n) => kiterjesztes(n).toUpperCase()))].join(', ');
    out.push({
      code: 'kep-formatum',
      severity: 'warn',
      message:
        szabaly.kepKimenet.ertek === 'jpeg'
          ? t('imageFormatJpeg', { platform: szabaly.label }, lang)
          : t('imageFormatList', { platform: szabaly.label, types: tipusok, count: idegenTipus.length, found: foundStr }, lang),
      nextStep: p.grafika
        ? mcpNext('socialCheck.imageFormatRedraw')
        : szabaly.kepKimenet.ertek === 'jpeg'
          ? mcpNext('socialCheck.imageFormatJpeg')
          : mcpNext('socialCheck.imageFormatList', { types: tipusok }),
    });
  }
  // `kozossegi-anyagok` D2: an uploaded image's width:height against the platform's feed range (Instagram 4:5 – 1.91:1).
  if (szabaly.kepArany && !p.grafika && p.kepMeretek) {
    const { min, max, cimke } = szabaly.kepArany;
    const kepCimkeLabel = (i: number) => lang === 'en' ? `Image ${i + 1} ` : `${i + 1}. kép `;
    const kivul = kepNevek
      .map((n, i) => ({ i, m: p.kepMeretek?.[n] }))
      .filter((x): x is { i: number; m: FeltoltottKepMeret } => !!x.m && (x.m.szelesseg / x.m.magassag < min * (1 - ARANY_TURES) || x.m.szelesseg / x.m.magassag > max * (1 + ARANY_TURES)));
    if (kivul.length > 0) {
      const ratioLabel = resolveLabel(cimke, lang);
      const melyik = kivul.map(({ i, m }) => `${kepNevek.length > 1 ? kepCimkeLabel(i) : ''}${m.szelesseg} × ${m.magassag} (${aranySzoveg(m.szelesseg, m.magassag)})`).join(', ');
      out.push({
        code: 'kep-arany',
        severity: 'warn',
        message: kivul.length === 1
          ? t('imageRatioSingle', { platform: szabaly.label, ratio: ratioLabel, images: melyik }, lang)
          : t('imageRatioMultiple', { platform: szabaly.label, ratio: ratioLabel, images: melyik }, lang),
        nextStep: mcpNext('socialCheck.imageRatio'),
      });
    }
  }
  // `kozossegi-poszt-2` D4: an invented company's post goes out only with a visible demo label.
  if (k.demo) {
    // `youtube-platform` D6: on YouTube the title or the description carries it.
    if (!demoJelolt(yt ? `${yt.cim}\n${kommentar}` : kommentar, p.nyelv)) {
      out.push(
        yt
          ? {
              code: 'demo-jeloles',
              severity: 'error',
              message: t('demoLabelVideo', { word: DEMO_SZO }, lang),
              nextStep: mcpNext('socialCheck.demoLabelVideo'),
            }
          : {
              code: 'demo-jeloles',
              severity: 'error',
              message: t('demoLabelPost', { word: DEMO_SZO }, lang),
              nextStep: mcpNext('socialCheck.demoLabelPost'),
            },
      );
    }
    if (p.grafika && !p.grafika.demoJel) {
      out.push({
        code: 'demo-kep',
        severity: 'error',
        message: t('demoImage', {}, lang),
        nextStep: mcpNext('socialCheck.demoImage'),
      });
    } else if (!p.grafika && kepDb > 0) {
      out.push({
        code: 'demo-kep-feltoltott',
        severity: 'warn',
        message: t('demoImageUploaded', {}, lang),
        nextStep: mcpNext('socialCheck.demoImageUploaded'),
      });
    }
  }
  // `kozossegi-poszt-2` D3: the planned time is a plan; these warn and never block.
  if (p.tervezettIdo) {
    const most = (k.most ?? new Date()).getTime();
    const ido = Date.parse(p.tervezettIdo);
    const helyi = tervIdoStr(p.tervezettIdo, lang);
    if (ido <= most) {
      out.push({
        code: 'ido-elmult',
        severity: 'warn',
        message: t('timePast', { time: helyi }, lang),
        nextStep: mcpNext('socialCheck.timePast'),
      });
    } else if (szabaly.utemezes && (ido - most < szabaly.utemezes.minPerc * 60_000 || ido - most > szabaly.utemezes.maxNap * NAP_MS)) {
      out.push({
        code: 'ido-ablak',
        severity: 'warn',
        message: t('timeWindow', { time: helyi, platform: szabaly.label, min: szabaly.utemezes.minPerc, max: szabaly.utemezes.maxNap }, lang),
        nextStep: mcpNext('socialCheck.timeWindow', { platform: szabaly.label }),
      });
    }
  }
  return out;
}

/** The slides' text in one string, for the copy check (`kozossegi-kep` D6). */
export function grafikaSzoveg(g: SocialGrafika | null): string {
  return g === null ? '' : g.diak.map((d) => [d.cim, d.szoveg ?? ''].join('\n')).join('\n\n').trim();
}

export function blokkolja(findings: readonly SocialFinding[]): SocialFinding[] {
  return findings.filter((f) => JOVAHAGYAST_BLOKKOLO.has(f.code));
}

/* ══════════════════════════════════════════════════════════════════════════
   THE PLAN ID (D4)
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * sha256 over EVERY approvable field: platform, language, target, text, hashtags, link, campaign, images. NOT the
 * author, the time or the state: an untouched post gives the same id twice, and any edit gives a new one, so a plan
 * shown before the edit is stale (`terv_elavult`).
 */
export function tervAzonosito(
  p: Pick<SocialPosztDraft, 'platform' | 'nyelv' | 'cel' | 'szoveg' | 'hashtagek' | 'link' | 'kampany' | 'kep'> &
    Partial<Pick<SocialPosztDraft, 'kepek' | 'grafika' | 'tervezettIdo' | 'youtube' | 'altok'>>,
): string {
  const yt = p.youtube ?? null;
  const altok = kepAltok(p);
  const mag = {
    platform: p.platform,
    nyelv: p.nyelv,
    cel: p.cel,
    szoveg: p.szoveg,
    hashtagek: normalHashtagek(p.hashtagek),
    link: p.link,
    kampany: p.kampany,
    kep: p.kep,
    // `kozossegi-kep` D1: a carousel's other images and the drawn text count too. Left out when absent, so a post with
    // one uploaded image keeps the plan id it had before the list existed.
    ...((p.kepek?.length ?? 0) > 1 ? { kepek: p.kepek } : {}),
    ...(p.grafika ? { grafika: p.grafika } : {}),
    // `kozossegi-poszt-2` D3: the person approves the post for its planned time. Left out when unset, so every post
    // without one keeps its plan id.
    ...(p.tervezettIdo ? { tervezettIdo: p.tervezettIdo } : {}),
    // `youtube-platform` D1: the title, tags, kind, visibility, category and video note are approved too. In a fixed key
    // order, so the same fields give the same id whatever order they were stored in. Absent on the other platforms.
    ...(yt
      ? {
          youtube: { cim: yt.cim, cimkek: yt.cimkek, fajta: yt.fajta, lathatosag: yt.lathatosag, kategoria: yt.kategoria, video: yt.video },
        }
      : {}),
    // `kozossegi-kezi-ut` D5: the alt texts go out with the images, in image order. Left out unless one is set, so every
    // post without an alt keeps its plan id (the `kepek` / `grafika` precedent).
    ...(altok.some((a) => a !== '') ? { altok } : {}),
  };
  return createHash('sha256').update(JSON.stringify(mag), 'utf8').digest('hex');
}

/* ══════════════════════════════════════════════════════════════════════════
   THE VIEW — what every tool answer and the Studio tab show
   ══════════════════════════════════════════════════════════════════════════ */

export type SocialPosztElonezet = {
  readonly kommentar: string;
  readonly vagott: { readonly lathato: string; readonly vagott: boolean; readonly megjegyzes: string };
  /** `kozossegi-kezi-ut` D5: each image's alt text, parallel to `kepUrlek`; `''` where an image has none. */
  readonly kepAltok: readonly string[];
  /** The (first) image's site path (`/api/assets/<name>`), or `null`. */
  readonly kepUrl: string | null;
  /** Every image's site path in order (`kozossegi-kep`): one, a carousel's 2 or more, or none. */
  readonly kepUrlek: readonly string[];
  /** When the Studio drew the images: their size and label, and the slide count. */
  readonly grafika: { readonly formatum: SocialGrafika['formatum']; readonly cimke: string; readonly diak: number } | null;
  /** On an image post: the UTM link that goes into the profile's bio. */
  readonly bioLink: string | null;
  /** `kozossegi-poszt-2` D3: the planned time, stored (UTC) and as the person reads it (Budapest), or `null`. */
  readonly tervezettIdo: { readonly utc: string; readonly helyi: string } | null;
  /** `kozossegi-poszt-2` D4: the tenant is an invented demo company, so the post must carry the demo label. */
  readonly bemutato: boolean;
  /** `youtube-platform` D7: what the YouTube preview and the copy buttons show, or `null` on the other platforms. */
  readonly youtube: YoutubeElonezet | null;
};

export type YoutubeElonezet = {
  readonly cim: string;
  /** The tags as pasted into YouTube Studio („a, b, c"), and their length as YouTube counts it. */
  readonly cimkek: string;
  readonly cimkeHossz: number;
  /** The description's UTF-8 bytes (the limit's unit). */
  readonly leirasBajt: number;
  readonly fajta: YoutubeFajta;
  readonly fajtaCimke: string;
  readonly lathatosag: YoutubeLathatosag;
  readonly lathatosagCimke: string;
  readonly kategoria: string | null;
  readonly kategoriaCimke: string | null;
  readonly video: string | null;
  /** The first three hashtags of the description: YouTube shows up to three by the title. */
  readonly cimMelletti: readonly string[];
};

function youtubeElonezet(yt: YoutubeAdatok, kommentar: string, lang: CopyLang = 'hu'): YoutubeElonezet {
  return {
    cim: yt.cim,
    cimkek: youtubeCimkeSor(yt.cimkek),
    cimkeHossz: youtubeCimkeHossz(yt.cimkek),
    leirasBajt: utf8Bajt(kommentar),
    fajta: yt.fajta,
    fajtaCimke: tv(YOUTUBE_FAJTA_CIMKE[yt.fajta], lang),
    lathatosag: yt.lathatosag,
    lathatosagCimke: tv(YOUTUBE_LATHATOSAG_CIMKE[yt.lathatosag], lang),
    kategoria: yt.kategoria,
    kategoriaCimke: yt.kategoria === null ? null : resolveLabel(YOUTUBE_KATEGORIAK[yt.kategoria] ?? '', lang) || null,
    video: yt.video,
    cimMelletti: [...kommentar.matchAll(/(?:^|\s)(#[\p{L}\p{N}_]+)/gu)].slice(0, 3).map((m) => m[1]!),
  };
}

export type SocialPosztNezet = {
  readonly poszt: SocialPosztDraft;
  readonly elonezet: SocialPosztElonezet;
  readonly findings: readonly SocialFinding[];
  readonly blokkolo: readonly SocialFinding[];
  readonly tervAzonosito: string;
  /** `kozossegi-kezi-ut` D3: approved, unsent, more than 15 minutes past its planned time. Computed, never stored. */
  readonly lejart: boolean;
};

export function elonezet(p: SocialPosztDraft, k: NezetKornyezet = {}): SocialPosztElonezet {
  const lang = nv(k);
  const kommentar = posztKommentar(p);
  const kepPoszt = SOCIAL_POSZT_PLATFORMOK[p.platform].tipus === 'kep';
  return {
    kommentar,
    vagott: { ...feedVagas(kommentar, p.platform), megjegyzes: tv(SOCIAL_POSZT_PLATFORMOK[p.platform].vagas.megjegyzes, lang) },
    kepUrl: p.kep === null ? null : `/api/assets/${p.kep}`,
    kepUrlek: posztKepei(p).map((k) => `/api/assets/${k}`),
    kepAltok: kepAltok(p),
    grafika: p.grafika ? { formatum: p.grafika.formatum, cimke: tv(SOCIAL_KEP_FORMATUMOK[p.grafika.formatum].cimke, lang), diak: p.grafika.diak.length } : null,
    bioLink: kepPoszt ? p.link : null,
    tervezettIdo: p.tervezettIdo ? { utc: p.tervezettIdo, helyi: budapestIdo(p.tervezettIdo) } : null,
    bemutato: k.demo === true,
    youtube: p.platform === 'youtube' && p.youtube ? youtubeElonezet(p.youtube, kommentar, lang) : null,
  };
}

export function nezet(
  p: SocialPosztDraft,
  szovegHibak: readonly SzovegHiba[],
  kepSzovegHibak: readonly SzovegHiba[] = [],
  k: NezetKornyezet = {},
): SocialPosztNezet {
  const findings = szabalyFindings(p, szovegHibak, kepSzovegHibak, k);
  return {
    poszt: p,
    elonezet: elonezet(p, k),
    findings,
    blokkolo: blokkolja(findings),
    tervAzonosito: tervAzonosito(p),
    lejart: lejartE(p, k.most ?? new Date()),
  };
}

/** The Studio tab's key and value (`studio-tab.ts` `kozossegi`). Kept here so the URL builder needs no client module. */
export const KOZOSSEGI_TAB = 'kozossegi';

/**
 * Where the person sees the post: the request's origin (the Studio host the agent reached), the „Közösségi" panel in the
 * agent view (`agent-view-person-steps`: the Cowork pane stays in the agent view, which renders this panel), and the post's
 * id as the fragment.
 */
export function socialPosztStudioUrl(eredet: string, id?: string): string {
  // The id rides in the query too: the sign-in's return path keeps the query, while the `#` anchor is
  // lost on the way through the sign-in page, so a signed-out editor landed on the empty Piszkozat list.
  return `${eredet.replace(/\/+$/, '')}/studio?tab=${KOZOSSEGI_TAB}&mod=agent${id ? `&poszt=${encodeURIComponent(id)}#${id}` : ''}`;
}
