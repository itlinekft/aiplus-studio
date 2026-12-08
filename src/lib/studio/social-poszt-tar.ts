/**
 * THE SOCIAL POST STORE — `social-drafts` D1, D4, D6. One JSON per post under `social-posztok/` in the tenant's
 * content repo, through the injected `ContentStore` (version-checked commits, like `cikk-mentes.ts`). The MCP tools and
 * the Studio's server actions both call this module; the rules live here once.
 *
 * ## APPROVAL IS THE PERSON'S DECISION — the agent may apply it after an explicit yes in the chat
 *
 * Until 2026-11-10 a machine-origin caller could never apply an approval (the client's rule „AI elkészíti → szakmai
 * kontroll → JÓVÁHAGYVA" read as „a person's click"). The rule now: the
 * decision stays the person's, the click need not be. So `jovahagySocialPoszt`:
 * - without a plan id returns the plan to anybody (read-only, the agent shows it with a named question);
 * - with a plan id applies it for a subject with `content.publish`, after the plan id is re-checked against the stored
 *   post (an edit since the plan makes it stale), whatever the origin. The audit record keeps the origin.
 * The server cannot tell that the yes was given: that is the agent's obligation (`MEGEROSITES_MENETE`), not a
 * mechanism (STB-101 / C18). The Studio's „Jóváhagyom" button stays.
 *
 * ## Every edit puts the post back to draft
 *
 * Any change (text, hashtags, target, campaign, image) resets `allapot` to `draft` and clears the approval: the person
 * approved other content. The plan id covers every approvable field, so a plan shown before the edit is stale.
 *
 * ⚠ Imports are RELATIVE (Node tests load the studio modules).
 */
import { ContentStoreConflictError, type AssetStore, type ContentStore, type ContentVersion } from '../content-store/contract.ts';
import { ASSET_NAME_RE } from '../content-store/asset-nev.ts';
import { checkSocial } from '../copy-rules/engine.ts';
import { demoCegAktiv } from '../demo-ceg.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

import { kepMeret } from './kep-meret.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { MissingCapabilityError, requireCapability } from './authz.ts';
import { withAudit, type AuditContext } from './audit/index.ts';
import { assertContentWriteScope } from './content-scope.ts';
import {
  ALT_MAX,
  ellenorzottSzoveg,
  grafikaSzoveg,
  kepAltok,
  karakterSzam,
  posztKepei,
  VISSZAJELZES_MAX,
  HASHTAG_RE,
  KAMPANY_RE,
  SOCIAL_POSZT_ALLAPOTOK,
  SOCIAL_POSZT_ID_RE,
  SOCIAL_POSZT_MAPPA,
  SOCIAL_POSZT_PLATFORM_IDK,
  ervenyesCel,
  ervenyesPlatform,
  idPlatform,
  nezet,
  normalHashtagek,
  posztKommentar,
  posztKulcs,
  socialPosztStudioUrl,
  tervezettIdoErtelmez,
  ujSocialPosztId,
  utmLink,
  YOUTUBE_KEP_FORMATUM,
  type SocialPosztAllapot,
  type SocialPosztDraft,
  type SocialPosztNezet,
  type SocialPosztPlatform,
  type SocialVisszajelzes,
  type SzovegHiba,
} from './social-poszt.ts';
import {
  budapestIdo,
  demoKepJel,
  ervenyesPermalink,
  HATTERKEP_TIPUSOK,
  KIKULDES_POST_ID_RE,
  KIKULDHETO_PLATFORMOK,
  SOCIAL_DIA_CIM_MAX,
  SOCIAL_DIA_SZOVEG_MAX,
  SOCIAL_KEP_FORMATUM_IDK,
  SOCIAL_KEP_FORMATUMOK,
  SOCIAL_POSZT_PLATFORMOK,
  YOUTUBE_ALAP_LATHATOSAG,
  YOUTUBE_FAJTA_IDK,
  YOUTUBE_KATEGORIA_IDK,
  YOUTUBE_LATHATOSAG_IDK,
  YOUTUBE_VIDEO_JEGYZET_MAX,
  type FeltoltottKepMeret,
  type SocialDia,
  type SocialGrafika,
  type SocialKepFormatum,
  type SocialKikuldes,
  type SocialVisszavontKikuldes,
  type YoutubeAdatok,
  type YoutubeFajta,
  type YoutubeLathatosag,
} from './social-poszt-platformok.ts';
import { elsoSorCim } from './social-kep.ts';
import type { HatterKep, RajzolasHiba, SocialKepRajzolo } from './social-kep-rajzolo.ts';
import { mcpNext } from './mcp-copy.ts';
import type { Subject } from './types.ts';
import type { ApiHibaKod } from './error-codes.ts';
import { vonalSzoveg } from './sajat-vonal.ts';
import { readGateLists, unapprovedNameCount, type GateField, type GateLists } from './article-gate.ts';
import type { SocialFinding } from './social-poszt.ts';

/* ══════════════════════════════════════════════════════════════════════════
   DEPENDENCIES AND ANSWERS
   ══════════════════════════════════════════════════════════════════════════ */

export type SocialOlvasoFuggosegek = {
  readonly store: ContentStore;
  /** The tenant's copy check (default: the engine's social profile, `checkSocial`). Injectable for tests. */
  readonly szovegEllenor?: (szoveg: string) => readonly SzovegHiba[];
  /**
   * Whether the tenant is an invented demo company (`kozossegi-poszt-2` D4). Default: the tenant's own `demoCeg`
   * (`demo-ceg.ts`), so a caller that forgets it still gets the label rule. Tests set it explicitly, so they hold in
   * any tenant's tree.
   */
  readonly demo?: boolean;
  /** The clock (the planned-time checks, the timestamps). Injectable for tests. */
  readonly most?: () => Date;
  /**
   * The language of the answers' `message` sentences: the pane passes the editor's UI language; absent, the
   * AI-surface result language (`studio-i18n-en` D6).
   */
  readonly lang?: CopyLang;
  /** `shared-studio-plugin` D4: the own line, for the plugin path's fallback. Absent, `sajatVonalon()` decides. */
  readonly selfHosted?: boolean;
};

export type SocialFuggosegek = SocialOlvasoFuggosegek & {
  readonly subject: Subject;
  readonly audit: AuditContext;
  /**
   * `set_social_post_image` checks the asset exists; with `read` it also measures each image (`kozossegi-anyagok` D2),
   * and `render_social_post_image` reads a slide's background photo through it (D3).
   */
  readonly assets?: Pick<AssetStore, 'exists'> & Partial<Pick<AssetStore, 'read'>>;
  /** The public site's origin — the UTM link is built on it. */
  readonly siteUrl: string;
  /** The site's locales (`routing.locales`). */
  readonly nyelvek: readonly string[];
  readonly veletlen?: () => number;
};

export type SocialHiba = {
  readonly ok: false;
  readonly error: ApiHibaKod;
  readonly message: string;
  readonly nextStep: string;
  /** With `terv_elavult` and `szemely_teszi_elesre`: the current plan, to show the person unchanged. */
  readonly terv?: SocialPosztNezet;
  /** With `szemely_teszi_elesre`: where the person approves it. */
  readonly studioUrl?: string;
};

export type SocialValasz<T> = ({ readonly ok: true } & T) | SocialHiba;

const hiba = (error: SocialHiba['error'], message: string, nextStep: string, extra: Partial<Pick<SocialHiba, 'terv' | 'studioUrl'>> = {}): SocialHiba => ({
  ok: false,
  error,
  message,
  nextStep,
  ...extra,
});

/** The language for `message` sentences: the deps' explicit choice, else the AI-surface result language. */
const nyelv = (f: SocialOlvasoFuggosegek): CopyLang => f.lang ?? resultLang(aiSurfaceLanguage());

/** One `studio.socialStore.*` message. */
const t = (key: string, vars: Record<string, string | number> = {}, lang: CopyLang = 'hu') =>
  resolveCopy(`studio.socialStore.${key}`, vars, lang);

/** „Az 1. kép" / „A 2. kép" in Hungarian; „Image 1" etc. in English (the catalogue's `imageN`). */
const kepCimke = (i: number, lang: CopyLang): string => t('imageN', { i }, lang);

/** „Az 1. dia" / „A 2. dia" in Hungarian; „Slide 1" etc. in English (the catalogue's `slideN`). */
const diaCimke = (i: number, lang: CopyLang): string => t('slideN', { i }, lang);

function hibaHibabol(err: unknown, lang: CopyLang = 'hu'): SocialHiba {
  if (err instanceof MissingCapabilityError) {
    return hiba(
      'nincs_jogosultsag',
      err.message,
      mcpNext('socialStore.missingCapability', { capability: err.capability }),
    );
  }
  if (err instanceof ContentStoreConflictError) {
    return hiba('konfliktus', t('conflict', {}, lang), mcpNext('socialStore.conflict'));
  }
  throw err;
}

const sorosit = (p: SocialPosztDraft): Uint8Array => new TextEncoder().encode(`${JSON.stringify(p, null, 2)}\n`);

const ellenor = (f: SocialOlvasoFuggosegek) => f.szovegEllenor ?? checkSocial;

const ido = (f: SocialOlvasoFuggosegek) => (f.most ?? (() => new Date()))();

/** The tenant is a demo company: the injected answer, else the tenant's own setting (fail closed: never assumed off). */
const demoE = (f: SocialOlvasoFuggosegek) => f.demo ?? demoCegAktiv();

/**
 * `shared-studio-plugin` D4: the rules lists, read once per call (per deps object) and shared by every view it builds.
 * Every exported function that builds a view reads them first; a view built without them throws, so no path can skip
 * the named-client check silently (principle 2).
 */
const ruleGates = new WeakMap<SocialOlvasoFuggosegek, GateLists>();

async function readRuleGate(f: SocialOlvasoFuggosegek): Promise<void> {
  if (!ruleGates.has(f)) ruleGates.set(f, await readGateLists(f.store, f.selfHosted));
}

/**
 * The rules-list findings of a post: each text that names an unapproved client, and on a shared site unreadable lists.
 * Neither carries the name (the person's data stays in the post). On a `shared` site both block approval. On a
 * `per-tenant` site the named client is `named_client_warning`, which does not block: D4 adds no new stop for a
 * per-tenant tenant in this release (merge review 4.6).
 */
function listaFindings(f: SocialOlvasoFuggosegek, p: SocialPosztDraft): SocialFinding[] {
  const g = ruleGates.get(f);
  if (g === undefined) throw new Error('[social-poszt-tar] the rules lists were not read for this call (readRuleGate)');
  const lang = nyelv(f);
  if (g.lists === null) {
    return g.path === 'shared'
      ? [{ code: 'rule_lists_unreadable', severity: 'error', message: resolveCopy('studio.socialPostView.ruleListsUnreadable', {}, lang), nextStep: mcpNext('socialCheck.ruleListsUnreadable') }]
      : [];
  }
  const lists = g.lists;
  const yt = p.platform === 'youtube' ? (p.youtube ?? null) : null;
  const texts: { field: GateField; text: string }[] = [
    { field: 'postText', text: posztKommentar(p) },
    { field: 'imageText', text: grafikaSzoveg(p.grafika) },
    // The alt texts go out to the platform with the images.
    { field: 'imageAlt', text: kepAltok(p).join('\n') },
    ...(yt ? [{ field: 'youtubeTitle' as const, text: yt.cim }, { field: 'youtubeTags' as const, text: yt.cimkek.join('\n') }] : []),
  ];
  const shared = g.path === 'shared';
  return texts
    .filter((x) => x.text.trim() !== '' && unapprovedNameCount(x.text, lists) > 0)
    .map((x) => {
      const field = resolveCopy(`mcp.articleGate.field.${x.field}`, {}, lang);
      return shared
        ? { code: 'named_client' as const, severity: 'error' as const, message: resolveCopy('studio.socialPostView.namedClient', { field }, lang), nextStep: mcpNext('socialCheck.namedClient') }
        : { code: 'named_client_warning' as const, severity: 'warn' as const, message: resolveCopy('studio.socialPostView.namedClientWarning', { field }, lang), nextStep: mcpNext('socialCheck.namedClient') };
    });
}

function nezetE(f: SocialOlvasoFuggosegek, p: SocialPosztDraft): SocialPosztNezet {
  const kepSzoveg = grafikaSzoveg(p.grafika);
  // `youtube-platform` D5: on YouTube the title and the tags are checked with the description.
  // `kozossegi-kezi-ut` D5: each alt text is checked on its own, claim rules only (the post-only rules do not apply).
  const altHibak = kepAltok(p)
    .map((a, i) => ({ sorszam: i + 1, hibak: a === '' ? [] : ellenor(f)(a) }))
    .filter((x) => x.hibak.length > 0);
  return nezet(p, ellenor(f)(ellenorzottSzoveg(p)), kepSzoveg === '' ? [] : ellenor(f)(kepSzoveg), {
    demo: demoE(f),
    most: ido(f),
    altHibak,
    lang: nyelv(f),
    listaFindings: listaFindings(f, p),
  });
}

/* ══════════════════════════════════════════════════════════════════════════
   INPUT CHECKS — the store's own, behind the tools' zod
   ══════════════════════════════════════════════════════════════════════════ */

function idHiba(id: string, lang: CopyLang = 'hu'): SocialHiba | null {
  return SOCIAL_POSZT_ID_RE.test(id) ? null : hiba('ervenytelen_id', t('invalidId', {}, lang), mcpNext('socialStore.invalidId'));
}

function szovegHiba(szoveg: string | undefined, hashtagek: readonly string[] | undefined, lang: CopyLang = 'hu'): SocialHiba | null {
  if (szoveg !== undefined && szoveg.trim() === '') {
    return hiba('ures_szoveg', t('emptyText', {}, lang), mcpNext('socialStore.emptyText'));
  }
  const rossz = normalHashtagek(hashtagek ?? []).filter((h) => !HASHTAG_RE.test(h));
  if (rossz.length > 0) {
    return hiba('ervenytelen_hashtag', t('invalidHashtag', { count: rossz.length }, lang), mcpNext('socialStore.invalidHashtag'));
  }
  return null;
}

function celHiba(cel: string | null | undefined, lang: CopyLang = 'hu'): SocialHiba | null {
  if (cel === null || cel === undefined) return null;
  return ervenyesCel(cel) ? null : hiba('ervenytelen_cel', t('invalidTarget', {}, lang), mcpNext('socialStore.invalidTarget'));
}

function kampanyHiba(kampany: string | null | undefined, lang: CopyLang = 'hu'): SocialHiba | null {
  if (kampany === null || kampany === undefined) return null;
  return KAMPANY_RE.test(kampany) ? null : hiba('ervenytelen_kampany', t('invalidCampaign', {}, lang), mcpNext('socialStore.invalidCampaign'));
}

/**
 * A YouTube draft's own input (`youtube-platform` D1): every field optional here; create needs the title. `null`
 * removes the category or the video note.
 */
export type YoutubeBemenet = {
  readonly cim?: string;
  readonly cimkek?: readonly string[];
  readonly fajta?: string;
  readonly lathatosag?: string;
  readonly kategoria?: string | null;
  readonly video?: string | null;
};

/** `#tag` or ` tag ` → `tag`; empty after trim → dropped. YouTube's tags carry no `#`. */
function normalCimkek(cimkek: readonly string[]): string[] {
  return cimkek.map((c) => c.normalize('NFC').trim().replace(/^#+/, '').replace(/\s+/gu, ' ')).filter((c) => c.length > 0);
}

/** The YouTube fields' own checks; the title's length and its `<` `>` are findings (the draft is kept), not refusals. */
function youtubeHiba(b: YoutubeBemenet | undefined, platform: string, letrehozas: boolean, lang: CopyLang = 'hu'): SocialHiba | null {
  if (platform !== 'youtube') {
    return b === undefined ? null : hiba('csak_youtube', t('youtubeOnly', {}, lang), mcpNext('socialStore.youtubeOnly'));
  }
  if ((letrehozas && (b?.cim === undefined || b.cim.trim() === '')) || (b?.cim !== undefined && b.cim.trim() === '')) {
    return hiba('yt_cim_kell', t('youtubeTitleRequired', {}, lang), mcpNext('socialStore.youtubeTitleRequired'));
  }
  if (b === undefined) return null;
  if (b.fajta !== undefined && !(YOUTUBE_FAJTA_IDK as readonly string[]).includes(b.fajta)) {
    return hiba('ervenytelen_fajta', t('invalidKind', {}, lang), mcpNext('socialStore.invalidKind'));
  }
  if (b.lathatosag !== undefined && !(YOUTUBE_LATHATOSAG_IDK as readonly string[]).includes(b.lathatosag)) {
    return hiba('ervenytelen_lathatosag', t('invalidVisibility', {}, lang), mcpNext('socialStore.invalidVisibility'));
  }
  if (b.kategoria !== undefined && b.kategoria !== null && !YOUTUBE_KATEGORIA_IDK.includes(b.kategoria)) {
    return hiba('ervenytelen_kategoria', t('invalidCategory', {}, lang), mcpNext('socialStore.invalidCategory', { categories: YOUTUBE_KATEGORIA_IDK.join(', ') }));
  }
  if (b.video !== undefined && b.video !== null && (b.video.trim() === '' || [...b.video].length > YOUTUBE_VIDEO_JEGYZET_MAX || /[\r\n]/.test(b.video))) {
    return hiba('ervenytelen_video', t('invalidVideoNote', { max: YOUTUBE_VIDEO_JEGYZET_MAX }, lang), mcpNext('socialStore.invalidVideoNote'));
  }
  const rossz = normalCimkek(b.cimkek ?? []).filter((c) => /[,<>]/.test(c) || [...c].length > 100);
  if (rossz.length > 0) {
    return hiba('ervenytelen_cimke', t('invalidTag', { count: rossz.length }, lang), mcpNext('socialStore.invalidTag'));
  }
  return null;
}

/** The stored YouTube fields: the old ones, the new input over them. Defaults: a video, `private`, no category, no note. */
function youtubeAdatok(regi: YoutubeAdatok | null, b: YoutubeBemenet): YoutubeAdatok {
  return {
    v: 1,
    cim: b.cim !== undefined ? b.cim.normalize('NFC').trim() : (regi?.cim ?? ''),
    cimkek: b.cimkek !== undefined ? normalCimkek(b.cimkek) : (regi?.cimkek ?? []),
    fajta: (b.fajta ?? regi?.fajta ?? 'video') as YoutubeFajta,
    // `youtube-platform` D3: private unless the person says otherwise (principle 2; the API's own default is public).
    lathatosag: (b.lathatosag ?? regi?.lathatosag ?? YOUTUBE_ALAP_LATHATOSAG) as YoutubeLathatosag,
    kategoria: b.kategoria !== undefined ? b.kategoria : (regi?.kategoria ?? null),
    video: b.video !== undefined ? (b.video === null ? null : b.video.normalize('NFC').trim()) : (regi?.video ?? null),
  };
}

/**
 * The planned time of a create or update (`kozossegi-poszt-2` D3): `undefined` → unchanged, `null` → none, a string →
 * its UTC form, or the refusal: not a time, a local time the clock skips, or a time not in the future.
 */
function tervezettIdoBemenet(f: SocialOlvasoFuggosegek, ertek: string | null | undefined, lang: CopyLang = 'hu'): { readonly utc: string | null | undefined } | SocialHiba {
  if (ertek === undefined || ertek === null) return { utc: ertek };
  const r = tervezettIdoErtelmez(ertek);
  if ('hiba' in r) {
    return r.hiba === 'nem_letezo'
      ? hiba('ervenytelen_ido', t('timeNotExistent', {}, lang), mcpNext('socialStore.timeNotExistent'))
      : hiba('ervenytelen_ido', t('timeUnreadable', {}, lang), mcpNext('socialStore.timeUnreadable'));
  }
  if (Date.parse(r.utc) <= ido(f).getTime()) {
    return hiba('ido_mult', t('timePast', { time: budapestIdo(r.utc) }, lang), mcpNext('socialStore.timePast'));
  }
  return { utc: r.utc };
}

/* ══════════════════════════════════════════════════════════════════════════
   READ
   ══════════════════════════════════════════════════════════════════════════ */

type Nyers = { readonly poszt: SocialPosztDraft; readonly version: ContentVersion };

function ervenyesDokumentum(id: string, x: unknown): x is SocialPosztDraft {
  const p = x as Partial<SocialPosztDraft> | null;
  return (
    p !== null &&
    typeof p === 'object' &&
    p.id === id &&
    p.platform === idPlatform(id) &&
    typeof p.szoveg === 'string' &&
    Array.isArray(p.hashtagek) &&
    (SOCIAL_POSZT_ALLAPOTOK as readonly string[]).includes(String(p.allapot))
  );
}

/** A stored `youtube` with the shape it must have; a field that is not readable takes its safe default (`youtube-platform` D1). */
function ertekYoutube(x: unknown): YoutubeAdatok {
  const y = (x && typeof x === 'object' ? x : {}) as Partial<Record<keyof YoutubeAdatok, unknown>>;
  const szoveg = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    v: 1,
    cim: szoveg(y.cim) ?? '',
    cimkek: Array.isArray(y.cimkek) ? y.cimkek.filter((c): c is string => typeof c === 'string') : [],
    fajta: (YOUTUBE_FAJTA_IDK as readonly unknown[]).includes(y.fajta) ? (y.fajta as YoutubeFajta) : 'video',
    lathatosag: (YOUTUBE_LATHATOSAG_IDK as readonly unknown[]).includes(y.lathatosag) ? (y.lathatosag as YoutubeLathatosag) : YOUTUBE_ALAP_LATHATOSAG,
    kategoria: typeof y.kategoria === 'string' && YOUTUBE_KATEGORIA_IDK.includes(y.kategoria) ? y.kategoria : null,
    video: szoveg(y.video),
  };
}

/** A stored `grafika` with the shape it must have, else `null` (the images stay; only the drawn-text note is lost). */
function ertekGrafika(x: unknown): SocialGrafika | null {
  const g = x as Partial<SocialGrafika> | null | undefined;
  if (!g || typeof g !== 'object' || !(SOCIAL_KEP_FORMATUM_IDK as readonly string[]).includes(String(g.formatum)) || !Array.isArray(g.diak)) return null;
  const diak = g.diak.filter(
    (d): d is SocialDia =>
      !!d &&
      typeof d.cim === 'string' &&
      (d.szoveg === null || typeof d.szoveg === 'string') &&
      // `kozossegi-anyagok` D3: a background photo is an asset name, or absent
      (d.hatterKep === undefined || (typeof d.hatterKep === 'string' && ASSET_NAME_RE.test(d.hatterKep))),
  );
  if (diak.length !== g.diak.length || diak.length === 0) return null;
  return { v: 1, formatum: g.formatum!, diak, ...(typeof g.demoJel === 'string' && g.demoJel !== '' ? { demoJel: g.demoJel } : {}) };
}

/** The stored send log (`meta-kapu` D5): only entries with the shape a record writes; anything else is dropped. */
/** One send record rebuilt from its whitelisted fields only, so a hand-added key never travels on (principle 12). */
function kikuldesMezok(k: SocialKikuldes): SocialKikuldes {
  return {
    platform: k.platform,
    postId: k.postId,
    ...(k.kezi === true ? { kezi: true as const } : {}),
    permalink: k.permalink,
    ido: k.ido,
    idozitve: k.idozitve,
    rogzitette: k.rogzitette,
    rogzitve: k.rogzitve,
  };
}

function ertekKikuldesek(x: unknown): SocialKikuldes[] {
  if (!Array.isArray(x)) return [];
  return kikuldesSzures(x).map(kikuldesMezok);
}

function kikuldesSzures(x: unknown): SocialKikuldes[] {
  if (!Array.isArray(x)) return [];
  return x.filter(
    (k): k is SocialKikuldes =>
      !!k &&
      typeof k === 'object' &&
      (SOCIAL_POSZT_PLATFORM_IDK as readonly unknown[]).includes(k.platform) &&
      // a gateway send has the platform's id; a post put out by hand has none and says so
      ((typeof k.postId === 'string' && KIKULDES_POST_ID_RE.test(k.postId) && k.kezi === undefined) || (k.postId === null && k.kezi === true)) &&
      (k.permalink === null || (typeof k.permalink === 'string' && ervenyesPermalink(k.platform, k.permalink))) &&
      typeof k.ido === 'string' &&
      Number.isFinite(Date.parse(k.ido)) &&
      typeof k.idozitve === 'boolean' &&
      typeof k.rogzitette === 'string' &&
      typeof k.rogzitve === 'string',
  );
}

/** `meta-kapu` 4.4: a taken-back send record counts only as a whole send record plus who took it back and when. */
function ertekVisszavontKikuldesek(x: unknown): SocialVisszavontKikuldes[] {
  if (!Array.isArray(x)) return [];
  return x
    .filter(
      (k): k is SocialVisszavontKikuldes =>
        kikuldesSzures([k]).length === 1 && typeof (k as Record<string, unknown>).visszavonta === 'string' && typeof (k as Record<string, unknown>).visszavonva === 'string',
    )
    .map((k) => ({ ...kikuldesMezok(k), visszavonta: k.visszavonta, visszavonva: k.visszavonva }));
}

/** The stored sizes of the post's uploaded images (`kozossegi-anyagok` D2): only well-formed entries of its own images. */
function ertekKepMeretek(x: unknown, kepek: readonly string[]): Record<string, FeltoltottKepMeret> | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const ki: Record<string, FeltoltottKepMeret> = {};
  const egesz = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v > 0;
  for (const nev of kepek) {
    const m = (x as Record<string, Partial<FeltoltottKepMeret> | undefined>)[nev];
    if (m && egesz(m.szelesseg) && egesz(m.magassag) && egesz(m.bajt)) ki[nev] = { szelesseg: m.szelesseg!, magassag: m.magassag!, bajt: m.bajt! };
  }
  return Object.keys(ki).length > 0 ? ki : undefined;
}

/** `kozossegi-kezi-ut` D2: a stored rework note counts only in its exact shape; anything else reads as absent. */
function ertekVisszajelzes(x: unknown): SocialVisszajelzes | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const { szoveg, ki, mikor } = x as Record<string, unknown>;
  if (typeof szoveg !== 'string' || szoveg.trim() === '' || karakterSzam(szoveg) > VISSZAJELZES_MAX) return undefined;
  if (typeof ki !== 'string' || typeof mikor !== 'string') return undefined;
  return { szoveg, ki, mikor };
}

/** `kozossegi-kezi-ut` D5: stored alt texts — only the post's own images, only non-empty strings within the ceiling. */
function ertekAltok(x: unknown, kepek: readonly string[]): Record<string, string> | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const ki: Record<string, string> = {};
  for (const nev of kepek) {
    const a = (x as Record<string, unknown>)[nev];
    if (typeof a === 'string' && a.trim() !== '' && karakterSzam(a) <= ALT_MAX) ki[nev] = a;
  }
  return Object.keys(ki).length > 0 ? ki : undefined;
}

async function olvasNyers(store: ContentStore, id: string): Promise<Nyers | null> {
  const doc = await store.read(posztKulcs(id));
  if (doc === null) return null;
  let ertek: unknown;
  try {
    ertek = JSON.parse(new TextDecoder().decode(doc.bytes));
  } catch {
    console.warn(`[social-poszt] ${id}: the stored document is not JSON — treated as absent`);
    return null;
  }
  if (!ervenyesDokumentum(id, ertek)) {
    console.warn(`[social-poszt] ${id}: the stored document does not match its id or shape — treated as absent`);
    return null;
  }
  // Fields added later read tolerantly. `kepek` (`kozossegi-kep`) is derived from `kep` on a document that predates it.
  const kep = ertek.kep ?? null;
  const kepek = Array.isArray(ertek.kepek) ? ertek.kepek.filter((k): k is string => typeof k === 'string' && ASSET_NAME_RE.test(k)) : kep ? [kep] : [];
  const {
    kepMeretek: nyersMeretek,
    kikuldesek: nyersKikuldesek,
    visszavontKikuldesek: nyersVisszavont,
    visszajelzes: nyersVj,
    altok: nyersAltok,
    ...tobbi
  } = ertek as typeof ertek & {
    visszajelzes?: unknown;
    altok?: unknown;
    visszavontKikuldesek?: unknown;
  };
  const visszavontKikuldesek = ertekVisszavontKikuldesek(nyersVisszavont);
  if (Array.isArray(nyersVisszavont) && visszavontKikuldesek.length !== nyersVisszavont.length) {
    console.warn(`[social-poszt] ${id}: ${nyersVisszavont.length - visszavontKikuldesek.length} stored taken-back send record(s) unreadable — left out`);
  }
  const kepMeretek = ertekKepMeretek(nyersMeretek, kepek);
  const visszajelzes = ertekVisszajelzes(nyersVj);
  const altok = ertekAltok(nyersAltok, kepek);
  if (nyersVj !== undefined && !visszajelzes) console.warn(`[social-poszt] ${id}: the stored rework note is malformed — read as absent`);
  const kikuldesek = ertekKikuldesek(nyersKikuldesek);
  if (Array.isArray(nyersKikuldesek) && kikuldesek.length !== nyersKikuldesek.length) {
    console.warn(`[social-poszt] ${id}: ${nyersKikuldesek.length - kikuldesek.length} stored send record(s) unreadable — left out`);
  }
  const poszt: SocialPosztDraft = {
    ...tobbi,
    ...(kepMeretek ? { kepMeretek } : {}),
    ...(kikuldesek.length > 0 ? { kikuldesek } : {}),
    ...(visszavontKikuldesek.length > 0 ? { visszavontKikuldesek } : {}),
    ...(visszajelzes ? { visszajelzes } : {}),
    ...(altok ? { altok } : {}),
    cel: ertek.cel ?? null,
    link: ertek.link ?? null,
    kampany: ertek.kampany ?? null,
    kep: kepek[0] ?? kep,
    kepek,
    grafika: ertekGrafika(ertek.grafika),
    // `kozossegi-poszt-2` D3: absent on older documents; anything but a readable time reads as none.
    tervezettIdo: typeof ertek.tervezettIdo === 'string' && Number.isFinite(Date.parse(ertek.tervezettIdo)) ? ertek.tervezettIdo : null,
    // `youtube-platform` D1: only a YouTube post has the fields; an unreadable title reads empty and blocks approval.
    youtube: ertek.platform === 'youtube' ? ertekYoutube(ertek.youtube) : null,
  };
  return { poszt, version: doc.version };
}

/**
 * A discarded or a sent post takes no change (`meta-kapu` D5: a sent post is out on the platform; an edit would put a
 * different text beside the published one and lose the log). `null` when the post is open.
 */
function lezartHiba(p: SocialPosztDraft, mit: 'modosit' | 'jovahagy' | 'elvet', lang: CopyLang = 'hu'): SocialHiba | null {
  if (p.allapot === 'elvetett' && mit !== 'elvet') {
    return mit === 'jovahagy'
      ? hiba('elvetett', t('rejectedApprove', {}, lang), mcpNext('socialStore.rejectedWriteNew'))
      : hiba('elvetett', t('rejectedModify', {}, lang), mcpNext('socialStore.rejectedWriteNew'));
  }
  if (p.allapot === 'kikuldve') {
    return hiba('kikuldve', t('sentLocked', {}, lang), mcpNext('socialStore.sentLocked'));
  }
  return null;
}

const nincsIlyen = (lang: CopyLang = 'hu'): SocialHiba =>
  hiba('not_found', t('notFound', {}, lang), mcpNext('socialStore.notFound'));

export async function olvasSocialPoszt(f: SocialOlvasoFuggosegek, id: string): Promise<SocialValasz<SocialPosztNezet>> {
  await readRuleGate(f);
  const lang = nyelv(f);
  const rossz = idHiba(id, lang);
  if (rossz) return rossz;
  const regi = await olvasNyers(f.store, id);
  if (!regi) return nincsIlyen(lang);
  return { ok: true, ...nezetE(f, regi.poszt) };
}

export type SocialSzuro = { readonly allapot?: SocialPosztAllapot; readonly platform?: SocialPosztPlatform; readonly nyelv?: string };

/** Newest first. Discarded posts are hidden unless asked for by state. */
export async function listaSocialPoszt(f: SocialOlvasoFuggosegek, szuro: SocialSzuro = {}): Promise<SocialPosztNezet[]> {
  await readRuleGate(f);
  const ki: SocialPosztNezet[] = [];
  for (const kulcs of await f.store.list(SOCIAL_POSZT_MAPPA)) {
    const id = /^social-posztok\/([^/]+)\.json$/.exec(kulcs)?.[1];
    if (id === undefined || !SOCIAL_POSZT_ID_RE.test(id)) continue;
    if (szuro.platform && idPlatform(id) !== szuro.platform) continue;
    const regi = await olvasNyers(f.store, id);
    if (!regi) continue;
    const p = regi.poszt;
    if (szuro.allapot ? p.allapot !== szuro.allapot : p.allapot === 'elvetett') continue;
    if (szuro.nyelv && p.nyelv !== szuro.nyelv) continue;
    ki.push(nezetE(f, p));
  }
  return ki.sort((a, b) => b.poszt.modositva.localeCompare(a.poszt.modositva));
}

/** Every post, discarded ones too — the Studio tab filters by state itself. */
export async function mindenSocialPoszt(f: SocialOlvasoFuggosegek): Promise<SocialPosztNezet[]> {
  await readRuleGate(f);
  const elo = await listaSocialPoszt(f);
  const elvetett = await listaSocialPoszt(f, { allapot: 'elvetett' });
  return [...elo, ...elvetett].sort((a, b) => b.poszt.modositva.localeCompare(a.poszt.modositva));
}

/* ══════════════════════════════════════════════════════════════════════════
   WRITE
   ══════════════════════════════════════════════════════════════════════════ */

async function ir(f: SocialFuggosegek, poszt: SocialPosztDraft, uzenet: string, expectedVersion: Nyers['version']): Promise<void> {
  const kulcs = posztKulcs(poszt.id);
  assertContentWriteScope([kulcs]);
  await f.store.commit([{ op: 'put', path: kulcs, bytes: sorosit(poszt) }], { message: uzenet, expectedVersion });
}

export type SocialLetrehozas = {
  readonly platform: string;
  readonly nyelv: string;
  readonly szoveg: string;
  readonly hashtagek?: readonly string[];
  readonly cel?: string | null;
  readonly kampany?: string | null;
  /** `kozossegi-poszt-2` D3: when the person plans to post it (ISO; without an offset, Budapest time). */
  readonly tervezettIdo?: string | null;
  /** `youtube-platform` D1: a YouTube post's title (required), tags, kind, visibility, category and video note. */
  readonly youtube?: YoutubeBemenet;
};

export async function letrehozSocialPoszt(f: SocialFuggosegek, b: SocialLetrehozas): Promise<SocialValasz<SocialPosztNezet>> {
  await readRuleGate(f);
  const lang = nyelv(f);
  try {
    requireCapability(f.subject, 'content.write');
    if (!ervenyesPlatform(b.platform)) {
      return hiba(
        'ismeretlen_platform',
        t('unknownPlatform', { platforms: SOCIAL_POSZT_PLATFORM_IDK.join(', ') }, lang),
        mcpNext('socialStore.unknownPlatform', { platforms: SOCIAL_POSZT_PLATFORM_IDK.join(', ') }),
      );
    }
    if (!f.nyelvek.includes(b.nyelv)) {
      return hiba(
        'ismeretlen_nyelv',
        t('unknownLanguage', { languages: f.nyelvek.join(', ') }, lang),
        mcpNext('socialStore.unknownLanguage', { languages: f.nyelvek.join(', ') }),
      );
    }
    const bemenet = szovegHiba(b.szoveg, b.hashtagek, lang) ?? celHiba(b.cel, lang) ?? kampanyHiba(b.kampany, lang) ?? youtubeHiba(b.youtube, b.platform, true, lang);
    if (bemenet) return bemenet;
    const terv = tervezettIdoBemenet(f, b.tervezettIdo, lang);
    if ('ok' in terv) return terv;

    const most = ido(f);
    const id = ujSocialPosztId(b.platform, most, f.veletlen);
    const cel = b.cel ?? null;
    const kampany = b.kampany ?? null;
    const poszt: SocialPosztDraft = {
      v: 1,
      id,
      platform: b.platform,
      nyelv: b.nyelv,
      cel,
      szoveg: b.szoveg.normalize('NFC').trim(),
      hashtagek: normalHashtagek(b.hashtagek ?? []),
      link: cel === null ? null : utmLink(f.siteUrl, cel, b.platform, kampany),
      kampany,
      kep: null,
      kepek: [],
      grafika: null,
      tervezettIdo: terv.utc ?? null,
      youtube: b.platform === 'youtube' ? youtubeAdatok(null, b.youtube ?? {}) : null,
      allapot: 'draft',
      letrehozta: f.subject.editor.id,
      letrehozva: most.toISOString(),
      modositotta: f.subject.editor.id,
      modositva: most.toISOString(),
      jovahagyta: null,
      jovahagyva: null,
    };
    const v = await ujPosztIr(f, poszt, 'social.letrehozas', `studio: ${id} közösségi poszt létrehozva (piszkozat)`, lang);
    if (v.ok) console.info(`[social-poszt] created ${id} (${poszt.platform}, ${poszt.nyelv}) by ${f.subject.editor.id}`);
    return v;
  } catch (err) {
    return hibaHibabol(err, lang);
  }
}

/** The one write of a NEW post (create and duplicate): a fresh id that must still be free, then the commit. */
async function ujPosztIr(f: SocialFuggosegek, poszt: SocialPosztDraft, akcio: string, uzenet: string, lang: CopyLang = 'hu'): Promise<SocialValasz<SocialPosztNezet>> {
  return withAudit(f.subject, { action: akcio, resource: posztKulcs(poszt.id) }, f.audit, async () => {
    const fej = await f.store.head();
    if ((await f.store.read(posztKulcs(poszt.id))) !== null) {
      return hiba('mar_letezik', t('alreadyExists', {}, lang), mcpNext('socialStore.alreadyExists'));
    }
    await ir(f, poszt, uzenet, fej);
    return { ok: true as const, ...nezetE(f, poszt) };
  });
}

export type SocialValtozas = {
  readonly szoveg?: string;
  readonly hashtagek?: readonly string[];
  /** `null` removes the target and the link. */
  readonly cel?: string | null;
  /** `null` removes the campaign. */
  readonly kampany?: string | null;
  /** `null` removes the planned time (`kozossegi-poszt-2` D3). */
  readonly tervezettIdo?: string | null;
  /** `youtube-platform` D1: the YouTube fields to change; the ones left out stay. */
  readonly youtube?: YoutubeBemenet;
  /** `kozossegi-kezi-ut` D5: alt texts by image name (or `/api/assets/` URL); `null` or `''` clears one. */
  readonly altok?: AltValtozas;
};

/** `kozossegi-kezi-ut` D5: alt texts to set (or clear with `null` / `''`), keyed by asset name or `/api/assets/` URL. */
export type AltValtozas = Readonly<Record<string, string | null>>;

/**
 * `kozossegi-kezi-ut` D5: the alt input, keys normalised (`assetNev`), values NFC-trimmed (`''` → `null`), every key one
 * of `kepek`, every value within the ceiling. A refusal writes nothing.
 */
function altBemenet(altok: AltValtozas | undefined, kepek: readonly string[], lang: CopyLang = 'hu'): Map<string, string | null> | SocialHiba {
  const ki = new Map<string, string | null>();
  if (altok === undefined) return ki;
  if (altok === null || typeof altok !== 'object' || Array.isArray(altok)) {
    return hiba('ervenytelen_alt', t('altShape', {}, lang), mcpNext('socialStore.altShape'));
  }
  for (const [kulcs, ertek] of Object.entries(altok)) {
    const nev = assetNev(kulcs);
    const i = kepek.indexOf(nev);
    if (i < 0) {
      return hiba('alt_ismeretlen_kep', t('altUnknownImage', {}, lang), mcpNext('socialStore.altUnknownImage'));
    }
    if (ertek !== null && typeof ertek !== 'string') {
      return hiba('ervenytelen_alt', t('altNotText', { slot: kepCimke(i + 1, lang) }, lang), mcpNext('socialStore.altNotText'));
    }
    const szoveg = ertek === null ? '' : ertek.normalize('NFC').trim();
    if (karakterSzam(szoveg) > ALT_MAX) {
      return hiba('alt_hossz', t('altTooLong', { slot: kepCimke(i + 1, lang), count: karakterSzam(szoveg), max: ALT_MAX }, lang), mcpNext('socialStore.altTooLong', { max: ALT_MAX }));
    }
    ki.set(nev, szoveg === '' ? null : szoveg);
  }
  return ki;
}

/** The alts after a write: the kept images' old alts, the changes applied, empties dropped; `undefined` when none is left. */
function altokUtan(regi: Readonly<Record<string, string>> | undefined, valtozas: ReadonlyMap<string, string | null>, kepek: readonly string[]) {
  const ki: Record<string, string> = {};
  for (const nev of kepek) {
    const a = valtozas.has(nev) ? valtozas.get(nev) : regi?.[nev];
    if (a) ki[nev] = a;
  }
  return Object.keys(ki).length > 0 ? ki : undefined;
}

/** One read-modify-write of a post; ANY change resets it to draft. */
async function modosit(
  f: SocialFuggosegek,
  id: string,
  akcio: string,
  valtoztat: (p: SocialPosztDraft) => SocialPosztDraft | SocialHiba,
  lang: CopyLang = 'hu',
): Promise<SocialValasz<SocialPosztNezet & { readonly visszaallitva: boolean }>> {
  try {
    requireCapability(f.subject, 'content.write');
    const rossz = idHiba(id, lang);
    if (rossz) return rossz;
    return await withAudit(f.subject, { action: akcio, resource: posztKulcs(id) }, f.audit, async () => {
      const regi = await olvasNyers(f.store, id);
      if (!regi) return nincsIlyen(lang);
      const zart = lezartHiba(regi.poszt, 'modosit', lang);
      if (zart) return zart;
      const uj = valtoztat(regi.poszt);
      if ('ok' in uj) return uj;
      const visszaallitva = regi.poszt.allapot === 'jovahagyva';
      const most = ido(f).toISOString();
      const poszt: SocialPosztDraft = {
        ...uj,
        allapot: 'draft',
        modositotta: f.subject.editor.id,
        modositva: most,
        jovahagyta: null,
        jovahagyva: null,
      };
      await ir(f, poszt, `studio: ${id} közösségi poszt módosítva${visszaallitva ? ', vissza piszkozatba' : ''}`, regi.version);
      console.info(`[social-poszt] ${akcio} ${id}${visszaallitva ? ' (approval cleared: jovahagyva -> draft)' : ''}`);
      return { ok: true as const, visszaallitva, ...nezetE(f, poszt) };
    });
  } catch (err) {
    return hibaHibabol(err, lang);
  }
}

export async function frissitSocialPoszt(
  f: SocialFuggosegek,
  id: string,
  v: SocialValtozas,
): Promise<SocialValasz<SocialPosztNezet & { readonly visszaallitva: boolean }>> {
  await readRuleGate(f);
  const lang = nyelv(f);
  const bemenet = szovegHiba(v.szoveg, v.hashtagek, lang) ?? celHiba(v.cel, lang) ?? kampanyHiba(v.kampany, lang);
  if (bemenet) return bemenet;
  const ytUres = v.youtube === undefined || Object.values(v.youtube).every((x) => x === undefined);
  const altUres = v.altok === undefined || (typeof v.altok === 'object' && v.altok !== null && Object.keys(v.altok).length === 0);
  if (v.szoveg === undefined && v.hashtagek === undefined && v.cel === undefined && v.kampany === undefined && v.tervezettIdo === undefined && ytUres && altUres) {
    return hiba('ures_valtozas', t('emptyChange', {}, lang), mcpNext('socialStore.emptyChange'));
  }
  const terv = tervezettIdoBemenet(f, v.tervezettIdo, lang);
  if ('ok' in terv) return terv;
  return modosit(f, id, 'social.modositas', (p) => {
    const yt = youtubeHiba(ytUres ? undefined : v.youtube, p.platform, false, lang);
    if (yt) return yt;
    const kepek = posztKepei(p);
    const alt = altBemenet(altUres ? undefined : v.altok, kepek, lang);
    if (!(alt instanceof Map)) return alt;
    const { altok: regiAltok, ...alap } = p;
    const altok = altokUtan(regiAltok, alt, kepek);
    p = { ...alap, ...(altok ? { altok } : {}) };
    const cel = v.cel !== undefined ? v.cel : p.cel;
    const kampany = v.kampany !== undefined ? v.kampany : p.kampany;
    return {
      ...p,
      ...(v.szoveg !== undefined ? { szoveg: v.szoveg.normalize('NFC').trim() } : {}),
      ...(v.hashtagek !== undefined ? { hashtagek: normalHashtagek(v.hashtagek) } : {}),
      cel,
      kampany,
      link: cel === null ? null : utmLink(f.siteUrl, cel, p.platform, kampany),
      ...(terv.utc !== undefined ? { tervezettIdo: terv.utc } : {}),
      ...(p.platform === 'youtube' && !ytUres ? { youtube: youtubeAdatok(p.youtube, v.youtube!) } : {}),
    };
  }, lang);
}

/** An agent may pass the upload answer's `asset.url`: the name is what follows `/api/assets/`. */
const assetNev = (k: string) => (k.startsWith('/api/assets/') ? k.slice('/api/assets/'.length) : k);

/**
 * The image(s) of a post (`kozossegi-anyagok` D1): one uploaded Studio asset's name, an ordered list of them (an
 * uploaded carousel, up to the platform's `kepMax`), or `null` to remove every image. The list replaces the post's
 * images and the drawn-text note: the Studio did not draw these. With `assets.read` each image is measured and its size
 * stored (`kepMeretek`), so the ratio and size findings can read it.
 */
export async function kepBeallitSocialPoszt(
  f: SocialFuggosegek,
  id: string,
  kep: string | null | readonly string[],
  altValtozas?: AltValtozas,
): Promise<SocialValasz<SocialPosztNezet & { readonly visszaallitva: boolean }>> {
  await readRuleGate(f);
  const lang = nyelv(f);
  const rossz = idHiba(id, lang);
  if (rossz) return rossz;
  const lista = kep === null ? [] : typeof kep === 'string' ? [kep] : [...kep];
  const egy = typeof kep === 'string';
  if (kep !== null && lista.length === 0) {
    return hiba('ures_kepek', t('emptyImages', {}, lang), mcpNext('socialStore.emptyImages'));
  }
  const nevek = lista.map(assetNev);
  for (const [i, nev] of nevek.entries()) {
    if (!ASSET_NAME_RE.test(nev)) {
      return hiba(
        'ervenytelen_kep',
        egy ? t('invalidImageSingle', {}, lang) : t('invalidImageN', { slot: kepCimke(i + 1, lang) }, lang),
        mcpNext('socialStore.invalidImage'),
      );
    }
  }
  const ketszer = nevek.findIndex((n, i) => nevek.indexOf(n) !== i);
  if (ketszer >= 0) {
    const slot1 = kepCimke(ketszer + 1, lang);
    const slot2 = lang === 'en' ? kepCimke(nevek.indexOf(nevek[ketszer]!) + 1, lang) : kepCimke(nevek.indexOf(nevek[ketszer]!) + 1, lang).toLocaleLowerCase('hu');
    return hiba('ismetlodo_kep', t('duplicateImage', { slot1, slot2 }, lang), mcpNext('socialStore.duplicateImage'));
  }
  // `kozossegi-anyagok` D1: the platform's own ceiling, like the drawn slides' (`tul_sok_dia`).
  const { kepMax, label } = SOCIAL_POSZT_PLATFORMOK[idPlatform(id)];
  if (nevek.length > kepMax.ertek) {
    return kepMax.ertek === 1
      ? hiba('tul_sok_kep', t('tooManyImagesVideo', { label, count: nevek.length }, lang), mcpNext('socialStore.tooManyImagesVideo'))
      : hiba('tul_sok_kep', t('tooManyImages', { label, max: kepMax.ertek, count: nevek.length }, lang), mcpNext('socialStore.tooManyImages', { max: kepMax.ertek }));
  }
  // `kozossegi-kezi-ut` D5: an alt may be given only for an image this call sets.
  const alt = altBemenet(altValtozas, nevek, lang);
  if (!(alt instanceof Map)) return alt;
  const kepMeretek: Record<string, FeltoltottKepMeret> = {};
  if (f.assets) {
    for (const [i, nev] of nevek.entries()) {
      const bajtok = f.assets.read ? await f.assets.read(nev) : (await f.assets.exists(nev)) ? undefined : null;
      if (bajtok === null) {
        return hiba(
          'kep_nem_talalhato',
          egy ? t('imageNotFoundSingle', {}, lang) : t('imageNotFoundN', { slot: kepCimke(i + 1, lang) }, lang),
          mcpNext('socialStore.imageNotFound'),
        );
      }
      // a size the reader cannot tell is left out: the ratio findings then stay silent rather than guess
      const m = bajtok ? kepMeret(bajtok) : null;
      if (m && bajtok) kepMeretek[nev] = { szelesseg: m.szelesseg, magassag: m.magassag, bajt: bajtok.byteLength };
    }
  }
  const meretek = Object.keys(kepMeretek).length > 0 ? kepMeretek : undefined;
  if (nevek.length > 1) console.info(`[social-poszt] ${id}: ${nevek.length} uploaded images set, ${Object.keys(kepMeretek).length} measured`);
  return modosit(f, id, 'social.kep', (p) => {
    // an image set again keeps its alt unless the call gives one; an image no longer set loses it (D5)
    const { kepMeretek: _regi, altok: regiAltok, ...tobbi } = p;
    const altok = altokUtan(regiAltok, alt, nevek);
    return { ...tobbi, kep: nevek[0] ?? null, kepek: nevek, grafika: null, ...(meretek ? { kepMeretek: meretek } : {}), ...(altok ? { altok } : {}) };
  }, lang);
}

/* ══════════════════════════════════════════════════════════════════════════
   THE STUDIO-DRAWN IMAGE — `kozossegi-kep` D1, D4, D6
   ══════════════════════════════════════════════════════════════════════════ */

export type SocialKepFuggosegek = SocialFuggosegek & {
  /** Where the PNGs go: the Studio's asset store (content-hash names, `/api/assets/<name>`). */
  readonly kepTar: Pick<AssetStore, 'put'>;
  readonly rajzolo: SocialKepRajzolo;
};

export type SocialKepKeres = {
  readonly formatum?: string;
  /**
   * The slides. Absent: one cover slide titled with the post's first line. `hatterKep` (`kozossegi-anyagok` D3): an
   * uploaded photo's asset name (or `asset.url`) drawn behind that slide's text.
   */
  readonly diak?: ReadonlyArray<{ readonly cim: string; readonly szoveg?: string | null; readonly hatterKep?: string | null }>;
  /** The cover's (first slide's) photo, when that slide names none itself — the way to put a photo behind the default cover. */
  readonly hatterKep?: string | null;
};

function rajzolasHiba(r: RajzolasHiba, egyDia: boolean, lang: CopyLang = 'hu'): SocialHiba {
  const melyik = (n: number) => (egyDia ? t('theImage', {}, lang) : diaCimke(n, lang));
  switch (r.error) {
    case 'szoveg_nem_fer':
      return hiba(
        'szoveg_nem_fer',
        t(r.resz === 'cim' ? 'textDoesNotFitTitle' : 'textDoesNotFitBody', { slot: melyik(r.dia) }, lang),
        r.resz === 'cim'
          ? mcpNext('socialStore.textDoesNotFitTitle')
          : mcpNext('socialStore.textDoesNotFitBody'),
      );
    case 'hianyzo_betu':
      return hiba(
        'hianyzo_betu',
        t('missingGlyph', { slot: melyik(r.dia), chars: r.karakterek.map((k) => `„${k}”`).join(', ') }, lang),
        mcpNext('socialStore.missingGlyph'),
      );
    case 'betu_nem_toltheto':
      return hiba(
        'betu_nem_toltheto',
        t('fontUnavailable', { family: r.csalad }, lang),
        vonalSzoveg(mcpNext('socialStore.fontUnavailable'), 'retryLogOwn'),
      );
    case 'rajzolas_sikertelen':
      return hiba('rajzolas_sikertelen', t('drawFailed', {}, lang), vonalSzoveg(mcpNext('socialStore.drawFailed'), 'retryLogOwn'));
  }
}

/** The slides of a request, checked: 1 to the platform's `kepMax`, a title on each, within the lengths. Absent → the post's first line. */
function diakKeresbol(k: SocialKepKeres, poszt: SocialPosztDraft, lang: CopyLang = 'hu'): { diak: SocialDia[] } | SocialHiba {
  if (k.diak === undefined || k.diak.length === 0) {
    // `youtube-platform` D4: a thumbnail's title is the video's title.
    const cim = elsoSorCim(poszt.youtube?.cim || poszt.szoveg);
    if (cim === null) {
      return hiba('cim_kell', t('titleNeeded', { max: SOCIAL_DIA_CIM_MAX }, lang), mcpNext('socialStore.titleNeeded'));
    }
    return hatterRa([{ cim, szoveg: null }], k.hatterKep, lang);
  }
  // `kozossegi-poszt-2` D2: the platform's own ceiling (Facebook 10, Instagram 20, LinkedIn 20).
  const { kepMax, label } = SOCIAL_POSZT_PLATFORMOK[poszt.platform];
  if (k.diak.length > kepMax.ertek && kepMax.ertek === 1) {
    return hiba('tul_sok_dia', t('tooManySlidesVideo', { label, count: k.diak.length }, lang), mcpNext('socialStore.tooManySlidesVideo'));
  }
  if (k.diak.length > kepMax.ertek) {
    return hiba('tul_sok_dia', t('tooManySlides', { label, max: kepMax.ertek, count: k.diak.length }, lang), mcpNext('socialStore.tooManySlides', { max: kepMax.ertek }));
  }
  const diak: SocialDia[] = [];
  for (const [i, d] of k.diak.entries()) {
    const cim = (d.cim ?? '').normalize('NFC').trim();
    const szoveg = d.szoveg ? d.szoveg.normalize('NFC').trim() || null : null;
    if (cim === '') return hiba('ures_cim', t('emptySlideTitle', { slot: diaCimke(i + 1, lang) }, lang), mcpNext('socialStore.emptySlideTitle'));
    if ([...cim].length > SOCIAL_DIA_CIM_MAX || (szoveg !== null && [...szoveg].length > SOCIAL_DIA_SZOVEG_MAX)) {
      return hiba('szoveg_nem_fer', t('slideTooLong', { slot: diaCimke(i + 1, lang), titleMax: SOCIAL_DIA_CIM_MAX, bodyMax: SOCIAL_DIA_SZOVEG_MAX }, lang), mcpNext('socialStore.slideTooLong'));
    }
    const hatter = d.hatterKep ? assetNev(d.hatterKep.trim()) : null;
    diak.push({ cim, szoveg, ...(hatter ? { hatterKep: hatter } : {}) });
  }
  return hatterRa(diak, k.hatterKep, lang);
}

/**
 * The slides with the request's cover photo on the first one when it names none (`kozossegi-anyagok` D3), every photo
 * checked: an asset name, of a type the renderer draws for certain (JPEG, PNG).
 */
function hatterRa(diak: SocialDia[], borito: string | null | undefined, lang: CopyLang = 'hu'): { diak: SocialDia[] } | SocialHiba {
  if (borito && diak[0] && !diak[0].hatterKep) diak[0] = { ...diak[0], hatterKep: assetNev(borito.trim()) };
  for (const [i, d] of diak.entries()) {
    if (d.hatterKep === undefined) continue;
    const slot = diak.length === 1 ? t('theImage', {}, lang) : diaCimke(i + 1, lang);
    if (!ASSET_NAME_RE.test(d.hatterKep)) {
      return hiba('ervenytelen_kep', t('backgroundInvalid', { slot }, lang), mcpNext('socialStore.backgroundInvalid'));
    }
    if (!(HATTERKEP_TIPUSOK as readonly string[]).includes(d.hatterKep.slice(d.hatterKep.lastIndexOf('.') + 1))) {
      return hiba('hatterkep_formatum', t('backgroundFormat', { slot }, lang), mcpNext('socialStore.backgroundFormat'));
    }
  }
  return { diak };
}

/**
 * The Studio draws the post's image(s) from its own text and the site's look, stores them as Studio assets and puts
 * them on the draft, which goes back to draft like any edit. It never approves and never posts: a machine may ask for
 * it, and the approval stays the person's (`jovahagySocialPoszt`).
 *
 * Order: input → the slides' copy check (a hit writes nothing) → render (a refusal writes nothing) → the assets → the
 * draft. Re-rendering the same text gives the same bytes and so the same asset names.
 */
export async function kepRajzolSocialPoszt(
  f: SocialKepFuggosegek,
  id: string,
  k: SocialKepKeres,
): Promise<SocialValasz<SocialPosztNezet & { readonly visszaallitva: boolean; readonly figyelmeztetesek: readonly string[] }>> {
  await readRuleGate(f);
  const lang = nyelv(f);
  try {
    requireCapability(f.subject, 'content.write');
    const rossz = idHiba(id, lang);
    if (rossz) return rossz;
    if (k.formatum !== undefined && !(SOCIAL_KEP_FORMATUM_IDK as readonly string[]).includes(k.formatum)) {
      return hiba('ervenytelen_formatum', t('invalidFormat', {}, lang), mcpNext('socialStore.invalidFormat'));
    }
    const regi = await olvasNyers(f.store, id);
    if (!regi) return nincsIlyen(lang);
    const zart = lezartHiba(regi.poszt, 'modosit', lang);
    if (zart) return zart;
    // `youtube-platform` D4: each platform draws its own sizes; YouTube's default follows the video's kind.
    const szabaly = SOCIAL_POSZT_PLATFORMOK[regi.poszt.platform];
    const alap = regi.poszt.youtube ? YOUTUBE_KEP_FORMATUM[regi.poszt.youtube.fajta] : szabaly.kepFormatumok[0]!;
    const formatum = (k.formatum ?? alap) as SocialKepFormatum;
    if (!szabaly.kepFormatumok.includes(formatum)) {
      return hiba(
        'ervenytelen_formatum',
        t('formatNotForPlatform', { label: szabaly.label, format: resolveCopy(SOCIAL_KEP_FORMATUMOK[formatum].cimke, {}, lang) }, lang),
        mcpNext('socialStore.formatNotForPlatform', { formats: szabaly.kepFormatumok.map((x) => `${x} (${resolveCopy(SOCIAL_KEP_FORMATUMOK[x].cimke, {}, resultLang(aiSurfaceLanguage()))})`).join(', ') }),
      );
    }
    const d = diakKeresbol(k, regi.poszt, lang);
    if ('ok' in d) return d;
    // `kozossegi-anyagok` D3: the background photos, read once each; a missing one draws and writes nothing.
    const fotok = new Map<string, HatterKep>();
    const fotoFigy: string[] = [];
    const { szelesseg: kepSzel, magassag: kepMag } = SOCIAL_KEP_FORMATUMOK[formatum];
    for (const [i, dia] of d.diak.entries()) {
      if (!dia.hatterKep || fotok.has(dia.hatterKep)) continue;
      const adat = f.assets?.read ? await f.assets.read(dia.hatterKep) : null;
      if (!adat) {
        const slot = d.diak.length === 1 ? t('theImage', {}, lang) : diaCimke(i + 1, lang);
        return hiba('kep_nem_talalhato', t('backgroundNotFound', { slot }, lang), mcpNext('socialStore.backgroundNotFound'));
      }
      const m = kepMeret(adat);
      // the photo is drawn to cover the slide: one under ~2/3 of the slide's side is upscaled past sharpness
      const lepes = m ? Math.max(kepSzel / m.szelesseg, kepMag / m.magassag) : 0;
      if (m && lepes > 1.5) {
        const slot = d.diak.length === 1 ? t('theImage', {}, lang) : diaCimke(i + 1, lang);
        fotoFigy.push(t('blurWarning', { slot, w: m.szelesseg, h: m.magassag, kw: kepSzel, kh: kepMag }, lang));
      }
      fotok.set(dia.hatterKep, { adat, tipus: dia.hatterKep.endsWith('.png') ? 'image/png' : 'image/jpeg' });
    }
    // `kozossegi-poszt-2` D4: a demo tenant's slides carry the demo mark in the footer.
    const demoJel = demoE(f) ? demoKepJel(regi.poszt.nyelv) : null;
    const grafika: SocialGrafika = { v: 1, formatum, diak: d.diak, ...(demoJel ? { demoJel } : {}) };

    // The copy rules hold for the text on the image as for the post's text: a hit draws nothing.
    const talalat = ellenor(f)(grafikaSzoveg(grafika));
    if (talalat.length > 0) {
      return hiba('szovegszabaly', t('textRule', { rules: talalat.map((h) => h.msg).join(' ') }, lang), mcpNext('socialStore.textRule'));
    }

    // `kozossegi-poszt-2` D1: Instagram gets JPEG; the others PNG unless the JPEG is smaller.
    const kimenet = SOCIAL_POSZT_PLATFORMOK[regi.poszt.platform].kepKimenet.ertek;
    const hatterek = fotok.size > 0 ? d.diak.map((dia) => (dia.hatterKep ? fotok.get(dia.hatterKep)! : null)) : undefined;
    const r = await f.rajzolo({ formatum, diak: d.diak, kimenet, demoJel, ...(hatterek ? { hatterek } : {}) });
    if (!r.ok) return rajzolasHiba(r, d.diak.length === 1, lang);
    const nevek: string[] = [];
    for (const b of r.kepek) nevek.push(await f.kepTar.put(b, r.tipus));
    console.info(
      `[social-poszt] ${id}: ${nevek.length} image(s) drawn (${SOCIAL_KEP_FORMATUMOK[formatum].cimke}, ${r.tipus}${demoJel ? ', demo mark' : ''}${fotok.size > 0 ? `, ${fotok.size} photo(s)` : ''})`,
    );

    const v = await modosit(f, id, 'social.kep-rajzolas', (p) => {
      // drawn images have the size of `grafika.formatum`: an uploaded image's measurement no longer applies
      // the drawn images are new assets: every earlier alt belonged to another image (`kozossegi-kezi-ut` D5)
      const { kepMeretek: _regi, altok: _altok, ...tobbi } = p;
      return { ...tobbi, kep: nevek[0] ?? null, kepek: nevek, grafika };
    }, lang);
    return v.ok ? { ...v, figyelmeztetesek: [...r.figyelmeztetesek, ...fotoFigy] } : v;
  } catch (err) {
    return hibaHibabol(err, lang);
  }
}

/* ── `kozossegi-kezi-ut`: the manual path — back to draft, a rework request, a duplicate ─────────────────────────── */

/**
 * D1 — the person's „Vissza piszkozatba” on an approved post: state `draft`, approval cleared, content kept. Wired ONLY
 * to the Studio's server action: the agent holds `content.publish` too , so the MCP route never imports this.
 */
export async function visszaPiszkozatbaSocialPoszt(
  f: SocialFuggosegek,
  id: string,
): Promise<SocialValasz<SocialPosztNezet & { readonly visszaallitva: boolean }>> {
  await readRuleGate(f);
  const lang = nyelv(f);
  try {
    requireCapability(f.subject, 'content.publish');
  } catch (err) {
    return hibaHibabol(err, lang);
  }
  return modosit(
    f, id, 'social.vissza-piszkozatba',
    (p) => p.allapot === 'draft' ? hiba('mar_piszkozat', t('alreadyDraft', {}, lang), mcpNext('socialStore.alreadyDraft')) : p,
    lang,
  );
}

/**
 * D2 — the person's „Átírást kérek”: the note goes on the post and the post is a draft again (an approval is cleared
 * like on any edit). Server action only, like D1. The note is content: never logged, never in the audit or the commit
 * message, and no field of it steers anything.
 */
export async function atirasKerSocialPoszt(
  f: SocialFuggosegek,
  id: string,
  szoveg: string,
): Promise<SocialValasz<SocialPosztNezet & { readonly visszaallitva: boolean }>> {
  await readRuleGate(f);
  const lang = nyelv(f);
  const tiszta = typeof szoveg === 'string' ? szoveg.normalize('NFC').trim() : '';
  if (tiszta === '' || karakterSzam(tiszta) > VISSZAJELZES_MAX) {
    return hiba(
      'ervenytelen_visszajelzes',
      tiszta === '' ? t('invalidFeedbackEmpty', {}, lang) : t('invalidFeedbackTooLong', { max: VISSZAJELZES_MAX }, lang),
      mcpNext('socialStore.invalidFeedback', { max: VISSZAJELZES_MAX }),
    );
  }
  try {
    requireCapability(f.subject, 'content.publish');
  } catch (err) {
    return hibaHibabol(err, lang);
  }
  return modosit(f, id, 'social.atiras-keres', (p) => ({
    ...p,
    visszajelzes: { szoveg: tiszta, ki: f.subject.editor.id, mikor: ido(f).toISOString() },
  }), lang);
}

/**
 * D4 — a copy of any post as a new draft (re-run a sent or a discarded one). Through the create path; the planned time,
 * the approval, the send log and the rework note are not copied. An image the asset store no longer holds is left out
 * with its alt and size, and named in `kimaradt` (1-based positions).
 */
export async function masolSocialPoszt(
  f: SocialFuggosegek,
  id: string,
): Promise<SocialValasz<SocialPosztNezet & { readonly forras: string; readonly kimaradt: readonly number[] }>> {
  await readRuleGate(f);
  const lang = nyelv(f);
  try {
    requireCapability(f.subject, 'content.write');
    const rossz = idHiba(id, lang);
    if (rossz) return rossz;
    const regi = await olvasNyers(f.store, id);
    if (!regi) return nincsIlyen(lang);
    const p = regi.poszt;
    const megvan: string[] = [];
    const kimaradt: number[] = [];
    for (const [i, nev] of posztKepei(p).entries()) {
      if (!f.assets || (await f.assets.exists(nev))) megvan.push(nev);
      else kimaradt.push(i + 1);
    }
    const sajat = <T,>(m: Readonly<Record<string, T>> | undefined) => {
      const ki = Object.fromEntries(megvan.filter((n) => m?.[n] !== undefined).map((n) => [n, m![n]!]));
      return Object.keys(ki).length > 0 ? ki : undefined;
    };
    const kepMeretek = sajat(p.kepMeretek);
    const altok = sajat(p.altok);
    const most = ido(f);
    const ujId = ujSocialPosztId(p.platform, most, f.veletlen);
    const uj: SocialPosztDraft = {
      v: 1,
      id: ujId,
      platform: p.platform,
      nyelv: p.nyelv,
      cel: p.cel,
      szoveg: p.szoveg,
      hashtagek: p.hashtagek,
      link: p.cel === null ? null : utmLink(f.siteUrl, p.cel, p.platform, p.kampany),
      kampany: p.kampany,
      kep: megvan[0] ?? null,
      kepek: megvan,
      grafika: kimaradt.length === 0 ? p.grafika : null,
      ...(kepMeretek ? { kepMeretek } : {}),
      ...(altok ? { altok } : {}),
      tervezettIdo: null,
      youtube: p.youtube,
      allapot: 'draft',
      letrehozta: f.subject.editor.id,
      letrehozva: most.toISOString(),
      modositotta: f.subject.editor.id,
      modositva: most.toISOString(),
      jovahagyta: null,
      jovahagyva: null,
    };
    const v = await ujPosztIr(f, uj, 'social.masolas', `studio: ${ujId} közösségi poszt másolva (${id})`, lang);
    if (!v.ok) return v;
    console.info(`[social-poszt] duplicated ${id} -> ${ujId} by ${f.subject.editor.id}${kimaradt.length > 0 ? `, ${kimaradt.length} missing image(s) left out` : ''}`);
    return { ...v, forras: id, kimaradt };
  } catch (err) {
    return hibaHibabol(err, lang);
  }
}

export async function elvetSocialPoszt(f: SocialFuggosegek, id: string): Promise<SocialValasz<{ readonly poszt: SocialPosztDraft; readonly changed?: false }>> {
  const lang = nyelv(f);
  try {
    requireCapability(f.subject, 'content.write');
    const rossz = idHiba(id, lang);
    if (rossz) return rossz;
    return await withAudit(f.subject, { action: 'social.elvetes', resource: posztKulcs(id) }, f.audit, async () => {
      const regi = await olvasNyers(f.store, id);
      if (!regi) return nincsIlyen(lang);
      if (regi.poszt.allapot === 'elvetett') return { ok: true as const, poszt: regi.poszt, changed: false as const };
      const zart = lezartHiba(regi.poszt, 'elvet', lang);
      if (zart) return zart;
      const poszt: SocialPosztDraft = { ...regi.poszt, allapot: 'elvetett', modositotta: f.subject.editor.id, modositva: ido(f).toISOString() };
      await ir(f, poszt, `studio: ${id} közösségi poszt elvetve`, regi.version);
      console.info(`[social-poszt] discarded ${id} (${regi.poszt.allapot} -> elvetett)`);
      return { ok: true as const, poszt };
    });
  } catch (err) {
    return hibaHibabol(err, lang);
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   APPROVE — two phases, a person only (D4)
   ══════════════════════════════════════════════════════════════════════════ */

export type SocialJovahagyas =
  | ({ readonly ok: true; readonly fazis: 'terv'; readonly jovahagyhato: boolean; readonly studioUrl: string } & SocialPosztNezet)
  | ({ readonly ok: true; readonly fazis: 'alkalmazva'; readonly changed?: false } & SocialPosztNezet)
  | SocialHiba;

/**
 * `eredet`: the Studio origin the caller reached (MCP: the request's host; the Studio: '' — the person is already
 * there). See the module header for who may apply.
 */
export async function jovahagySocialPoszt(
  f: SocialFuggosegek,
  keres: { readonly id: string; readonly tervAzonosito?: string },
  eredet: string,
): Promise<SocialJovahagyas> {
  await readRuleGate(f);
  const lang = nyelv(f);
  try {
    const rossz = idHiba(keres.id, lang);
    if (rossz) return rossz;
    const regi = await olvasNyers(f.store, keres.id);
    if (!regi) return nincsIlyen(lang);
    const zart = lezartHiba(regi.poszt, 'jovahagy', lang);
    if (zart) return zart;
    const friss = nezetE(f, regi.poszt);
    const studioUrl = socialPosztStudioUrl(eredet, keres.id);

    // PHASE 1 — the plan. Read-only; anybody who can read the post gets it.
    if (!keres.tervAzonosito) {
      return { ok: true, fazis: 'terv', jovahagyhato: friss.blokkolo.length === 0, studioUrl, ...friss };
    }

    // the agent applies after the editor's explicit yes in the chat; the capability is the gate, not the origin.
    console.info(`[social-poszt] approve apply on ${keres.id} by a ${f.subject.origin}-origin caller`);
    requireCapability(f.subject, 'content.publish');

    return await withAudit(
      f.subject,
      { action: 'social.jovahagyas', resource: posztKulcs(keres.id), tervAzonosito: keres.tervAzonosito },
      f.audit,
      async () => {
        if (keres.tervAzonosito !== friss.tervAzonosito) {
          return hiba('terv_elavult', t('planStale', {}, lang), mcpNext('socialStore.planStale'), { terv: friss });
        }
        if (friss.blokkolo.length > 0) {
          return hiba(
            friss.blokkolo[0]!.code,
            `${friss.blokkolo.map((b) => b.message).join(' ')} ${t('nothingApproved', {}, lang)}`,
            friss.blokkolo[0]!.nextStep,
            { terv: friss },
          );
        }
        if (regi.poszt.allapot === 'jovahagyva') return { ok: true as const, fazis: 'alkalmazva' as const, ...friss, changed: false as const };
        // `kozossegi-kezi-ut` D2: the approval closes the person's rework request; the spread alone would keep it.
        const { visszajelzes: _vj, ...alap } = regi.poszt;
        const poszt: SocialPosztDraft = {
          ...alap,
          allapot: 'jovahagyva',
          jovahagyta: f.subject.editor.id,
          jovahagyva: ido(f).toISOString(),
        };
        try {
          await ir(f, poszt, `studio: ${keres.id} közösségi poszt jóváhagyva`, regi.version);
        } catch (err) {
          if (!(err instanceof ContentStoreConflictError)) throw err;
          const ujra = await olvasNyers(f.store, keres.id);
          return hiba(
            'terv_elavult',
            t('planStaleConflict', {}, lang),
            mcpNext('socialStore.planStale'),
            ujra ? { terv: nezetE(f, ujra.poszt) } : {},
          );
        }
        console.info(`[social-poszt] approved ${keres.id} by ${f.subject.editor.id} (draft -> jovahagyva)`);
        return { ok: true as const, fazis: 'alkalmazva' as const, ...nezetE(f, poszt) };
      },
    );
  } catch (err) {
    return hibaHibabol(err, lang);
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   THE SEND RECORD — `meta-kapu` D5
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * What the client's gateway reports after a send, or the person's word that they put the post out by hand (`kezi`);
 * every field is checked against a closed shape here.
 */
export type SocialKikuldesJelentes = {
  readonly id: string;
  readonly platform: string;
  /** Required for a gateway send; absent or `null` for a post put out by hand. */
  readonly postId?: string | null;
  readonly permalink?: string | null;
  /** Required for a gateway send; a post put out by hand defaults to now. */
  readonly ido?: string;
  readonly idozitve?: boolean;
  /** The person put it out by hand (the manual path), on any platform. */
  readonly kezi?: boolean;
};

/**
 * Records a send and moves the post to `kikuldve`. The Studio sends nothing: this stores a fact — what the client's own
 * gateway reported, or the person's word that they put it out by hand (`kezi`) — so a machine-origin caller with
 * `content.write` may call it. It refuses a post that is not approved, a platform other than the post's own, and a
 * second, different send of a post already sent. The same send reported twice is answered as recorded, without a write.
 */
export async function kikuldesRogzit(
  f: SocialFuggosegek,
  j: SocialKikuldesJelentes,
): Promise<SocialValasz<SocialPosztNezet & { readonly marRogzitve: boolean; readonly linkPotolva?: true }>> {
  await readRuleGate(f);
  const lang = nyelv(f);
  try {
    requireCapability(f.subject, 'content.write');
    const rossz = idHiba(j.id, lang);
    if (rossz) return rossz;
    const platform = idPlatform(j.id);
    const kezi = j.kezi === true;
    if (!kezi && !(KIKULDHETO_PLATFORMOK as readonly string[]).includes(platform)) {
      return hiba('nem_kikuldheto', t('notSendable', {}, lang), mcpNext('socialStore.notSendable'));
    }
    if (j.platform !== platform) {
      return hiba('mas_platform', t('otherPlatform', {}, lang), mcpNext('socialStore.otherPlatform'));
    }
    const kp = platform;
    const postId = j.postId ?? null;
    if (kezi ? postId !== null : postId === null || !KIKULDES_POST_ID_RE.test(postId)) {
      return kezi
        ? hiba('ervenytelen_post_id', t('manualNoPostId', {}, lang), mcpNext('socialStore.manualNoPostId'))
        : hiba('ervenytelen_post_id', t('invalidPostId', {}, lang), mcpNext('socialStore.invalidPostId'));
    }
    const permalink = j.permalink ?? null;
    if (permalink !== null && !ervenyesPermalink(kp, permalink)) {
      return hiba('ervenytelen_permalink', t('invalidPermalink', {}, lang), mcpNext('socialStore.invalidPermalink'));
    }
    const idoSzoveg = j.ido ?? (kezi ? ido(f).toISOString() : '');
    const idoMs = Date.parse(idoSzoveg);
    if (!/^\d{4}-\d{2}-\d{2}T/.test(idoSzoveg) || !Number.isFinite(idoMs)) {
      return hiba('ervenytelen_ido', t('invalidSentTime', {}, lang), mcpNext('socialStore.invalidSentTime'));
    }
    return await withAudit(f.subject, { action: 'social.kikuldes', resource: posztKulcs(j.id) }, f.audit, async () => {
      const regi = await olvasNyers(f.store, j.id);
      if (!regi) return nincsIlyen(lang);
      const p = regi.poszt;
      if (p.allapot === 'kikuldve') {
        const naplo = p.kikuldesek ?? [];
        const i = naplo.findIndex((k) => k.platform === kp && (kezi ? k.kezi === true : k.postId === postId));
        if (i >= 0) {
          // The editor often presses „Kitettem" before the post's link is at hand. A link given later
          // fills that manual entry's empty link, and nothing else; a link already there is never replaced.
          if (kezi && naplo[i]!.permalink === null && permalink !== null) {
            const most = ido(f).toISOString();
            const poszt: SocialPosztDraft = {
              ...p,
              kikuldesek: naplo.map((k, n) => (n === i ? { ...k, permalink } : k)),
              modositotta: f.subject.editor.id,
              modositva: most,
            };
            await ir(f, poszt, `studio: ${j.id} kézi kitétel linkje pótolva (${kp})`, regi.version);
            console.info(`[social-poszt] link added to the manual send record on ${j.id}: ${kp} by a ${f.subject.origin}-origin caller (permalink null -> set)`);
            return { ok: true as const, marRogzitve: true, linkPotolva: true, ...nezetE(f, poszt) };
          }
          return { ok: true as const, marRogzitve: true, ...nezetE(f, p) };
        }
        return hiba('mar_kikuldve', t('alreadySent', {}, lang), mcpNext('socialStore.alreadySent'));
      }
      if (p.allapot !== 'jovahagyva') {
        return hiba(
          p.allapot === 'elvetett' ? 'elvetett' : 'nincs_jovahagyva',
          p.allapot === 'elvetett' ? t('discardedForSent', {}, lang) : t('notApproved', {}, lang),
          mcpNext('socialStore.notApprovedForSent'),
        );
      }
      const most = ido(f).toISOString();
      const kikuldes: SocialKikuldes = {
        platform: kp,
        postId,
        ...(kezi ? { kezi: true as const } : {}),
        permalink,
        ido: new Date(idoMs).toISOString(),
        idozitve: !kezi && j.idozitve === true,
        rogzitette: f.subject.editor.id,
        rogzitve: most,
      };
      const poszt: SocialPosztDraft = {
        ...p,
        allapot: 'kikuldve',
        kikuldesek: [...(p.kikuldesek ?? []), kikuldes],
        modositotta: f.subject.editor.id,
        modositva: most,
      };
      await ir(f, poszt, `studio: ${j.id} közösségi poszt ${kezi ? 'kézzel kitéve' : 'kiküldve'} (${kp})`, regi.version);
      console.info(
        `[social-poszt] send recorded on ${j.id}: ${kp} ${kezi ? 'by hand' : postId}${kikuldes.idozitve ? ' (scheduled)' : ''} by a ${f.subject.origin}-origin caller (jovahagyva -> kikuldve)`,
      );
      return { ok: true as const, marRogzitve: false, ...nezetE(f, poszt) };
    });
  } catch (err) {
    return hibaHibabol(err, lang);
  }
}

/**
 * `meta-kapu` 4.4 — an admin's „Kiküldés visszavonása”: a post recorded as sent goes back to approved, and its send
 * records move to `visszavontKikuldesek` with who took them back and when. Nothing is deleted, nothing is sent or
 * removed on the platform. For a record that was forged or pressed by mistake (meta-kapu security pass, finding 5).
 *
 * Only a person with `editors.manage` (the admin), and only through the Studio's server action: a machine-origin
 * caller is refused even with that capability, and the MCP route never imports this (KU-17).
 */
export async function kikuldesVisszavonSocialPoszt(
  f: SocialFuggosegek,
  id: string,
): Promise<SocialValasz<SocialPosztNezet & { readonly visszavont: number }>> {
  await readRuleGate(f);
  const lang = nyelv(f);
  try {
    const rossz = idHiba(id, lang);
    if (rossz) return rossz;
    // the refusals run inside the audit, so a refused attempt leaves its record too (security review of 4.4, finding 2)
    return await withAudit(f.subject, { action: 'social.kikuldes-visszavonas', resource: posztKulcs(id) }, f.audit, async () => {
      requireCapability(f.subject, 'editors.manage');
      if (f.subject.origin !== 'human') {
        return hiba('csak_ember', t('onlyHuman', {}, lang), mcpNext('socialStore.onlyHuman'));
      }
      const regi = await olvasNyers(f.store, id);
      if (!regi) return nincsIlyen(lang);
      const p = regi.poszt;
      if (p.allapot !== 'kikuldve') {
        return hiba('nincs_kikuldve', t('notSent', {}, lang), mcpNext('socialStore.notSent'));
      }
      const most = ido(f).toISOString();
      const visszavont: SocialVisszavontKikuldes[] = (p.kikuldesek ?? []).map((k) => ({ ...k, visszavonta: f.subject.editor.id, visszavonva: most }));
      const { kikuldesek: _kikuldesek, ...tobbi } = p;
      const poszt: SocialPosztDraft = {
        ...tobbi,
        allapot: 'jovahagyva',
        visszavontKikuldesek: [...(p.visszavontKikuldesek ?? []), ...visszavont],
        modositotta: f.subject.editor.id,
        modositva: most,
      };
      await ir(f, poszt, `studio: ${id} kiküldés visszavonva (${visszavont.length} bejegyzés)`, regi.version);
      console.info(`[social-poszt] send record(s) taken back on ${id}: ${visszavont.length} by a ${f.subject.origin}-origin admin (kikuldve -> jovahagyva)`);
      return { ok: true as const, visszavont: visszavont.length, ...nezetE(f, poszt) };
    });
  } catch (err) {
    return hibaHibabol(err, lang);
  }
}

/** The counts by state — the Studio tab's header. */
export function allapotSzamok(nezetek: readonly SocialPosztNezet[]): Record<SocialPosztAllapot, number> {
  const d: Record<SocialPosztAllapot, number> = { draft: 0, jovahagyva: 0, kikuldve: 0, elvetett: 0 };
  for (const n of nezetek) d[n.poszt.allapot] += 1;
  return d;
}
