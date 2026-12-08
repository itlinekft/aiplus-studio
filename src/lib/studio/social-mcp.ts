/**
 * THE SOCIAL POST TOOLS' MCP SIDE — `social-drafts` D6. A module apart from `route.ts` (the `kep-mcp.ts` precedent):
 * the route depends on Next, the input schemas and answer shapes here are testable.
 *
 * Every answer carries the Studio link where the person sees and approves the post (`studioUrl`) and one
 * `kovetkezoLepes` sentence. No answer claims the post went anywhere: nothing posts (P1).
 */
import { z } from 'zod';
import { berlo } from '../../tenant/index.ts';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

import {
  ALT_MAX,
  SOCIAL_DIA_CIM_MAX,
  SOCIAL_DIA_MAX,
  SOCIAL_DIA_SZOVEG_MAX,
  SOCIAL_KEP_FORMATUM_IDK,
  SOCIAL_POSZT_ALLAPOTOK,
  SOCIAL_POSZT_PLATFORM_IDK,
  socialPosztStudioUrl,
  YOUTUBE_CIM_MAX,
  YOUTUBE_FAJTA_IDK,
  YOUTUBE_KATEGORIA_IDK,
  YOUTUBE_LATHATOSAG_IDK,
  YOUTUBE_VIDEO_JEGYZET_MAX,
  type SocialPosztNezet,
} from './social-poszt.ts';
import type { SocialHiba, SocialJovahagyas, SocialKikuldesJelentes } from './social-poszt-tar.ts';
import { siteRef } from './site-identity.ts';

const ID = z.string().min(1).max(40).describe(mcpParam('update_social_post', 'id'));
const SZOVEG = z.string().min(1).max(70000).describe(mcpParam('update_social_post', 'szoveg'));
const HASHTAGEK = z
  .array(z.string().min(1).max(100))
  .max(30)
  .describe(mcpParam('create_social_post', 'hashtagek'));
const CEL = z
  .string()
  .min(1)
  .max(300)
  .describe(mcpParam('create_social_post', 'cel'));
const KAMPANY = z.string().min(1).max(64).describe(mcpParam('create_social_post', 'kampany'));
const TERVEZETT_IDO = z
  .string()
  .min(1)
  .max(40)
  .describe(mcpParam('create_social_post', 'tervezettIdo'));

/** `youtube-platform` D1, D8: a YouTube post's own fields, one object; on create the title is required. */
const YT_CIM = z
  .string()
  .min(1)
  // the store measures the 100 characters and keeps an over-long draft with a blocker, like an over-long post text
  .max(300)
  .describe(mcpParam('create_social_post', 'youtube_cim', aiSurfaceLanguage(), { max: YOUTUBE_CIM_MAX }));
const YT_MEZOK = {
  cimkek: z
    .array(z.string().min(1).max(100))
    .max(60)
    .optional()
    .describe(mcpParam('create_social_post', 'youtube_cimkek')),
  fajta: z.enum(YOUTUBE_FAJTA_IDK).optional().describe(mcpParam('create_social_post', 'youtube_fajta')),
  lathatosag: z
    .enum(YOUTUBE_LATHATOSAG_IDK)
    .optional()
    .describe(mcpParam('create_social_post', 'youtube_lathatosag')),
  kategoria: z
    .enum(YOUTUBE_KATEGORIA_IDK as [string, ...string[]])
    .nullable()
    .optional()
    .describe(mcpParam('create_social_post', 'youtube_kategoria')),
  video: z
    .string()
    .min(1)
    .max(YOUTUBE_VIDEO_JEGYZET_MAX)
    .nullable()
    .optional()
    .describe(mcpParam('create_social_post', 'youtube_video')),
};

export const CreateSocialPostSchema = {
  platform: z.enum(SOCIAL_POSZT_PLATFORM_IDK).describe(mcpParam('create_social_post', 'platform')),
  nyelv: z.string().min(2).max(5).optional().describe(mcpParam('create_social_post', 'nyelv')),
  szoveg: SZOVEG.describe(mcpParam('create_social_post', 'szoveg')),
  hashtagek: HASHTAGEK.optional(),
  cel: CEL.optional(),
  kampany: KAMPANY.optional(),
  tervezettIdo: TERVEZETT_IDO.optional(),
  youtube: z
    .object({ cim: YT_CIM, ...YT_MEZOK })
    .strict()
    .optional()
    .describe(mcpParam('create_social_post', 'youtube')),
};

/**
 * `kozossegi-kezi-ut` D5: alt texts by image. The store counts the ceiling in code points; the schema only bounds the
 * UTF-16 length (a code point is at most two units).
 */
const ALTOK = z
  .record(z.string().min(1).max(200), z.string().max(ALT_MAX * 2).nullable())
  .describe(mcpParam('update_social_post', 'altok', aiSurfaceLanguage(), { max: ALT_MAX }));

export const UpdateSocialPostSchema = {
  id: ID,
  szoveg: SZOVEG.optional(),
  hashtagek: HASHTAGEK.optional(),
  cel: CEL.nullable().optional().describe(mcpParam('update_social_post', 'cel')),
  kampany: KAMPANY.nullable().optional().describe(mcpParam('update_social_post', 'kampany')),
  tervezettIdo: TERVEZETT_IDO.nullable().optional().describe(mcpParam('update_social_post', 'tervezettIdo')),
  youtube: z
    .object({ cim: YT_CIM.optional(), ...YT_MEZOK })
    .strict()
    .optional()
    .describe(mcpParam('update_social_post', 'youtube')),
  altok: ALTOK.optional(),
};

export const GetSocialPostSchema = { id: ID };

export const ListSocialPostsSchema = {
  allapot: z.enum(SOCIAL_POSZT_ALLAPOTOK).optional().describe(mcpParam('list_social_posts', 'allapot')),
  platform: z.enum(SOCIAL_POSZT_PLATFORM_IDK).optional(),
  nyelv: z.string().min(2).max(5).optional(),
};

export const DiscardSocialPostSchema = { id: ID };

/** `kozossegi-kezi-ut` D4: a copy of any post as a new draft. */
export const DuplicateSocialPostSchema = { id: ID };

const ASSET = z.string().min(1).max(200);

export const SetSocialPostImageSchema = {
  id: ID,
  kep: ASSET.nullable()
    .optional()
    .describe(mcpParam('set_social_post_image', 'kep')),
  kepek: z
    .array(ASSET)
    .min(1)
    .max(SOCIAL_DIA_MAX)
    .optional()
    .describe(mcpParam('set_social_post_image', 'kepek')),
  altok: ALTOK.optional(),
};

/**
 * `kozossegi-anyagok` D1: exactly one of `kep` (one image, or `null` to remove) and `kepek` (an uploaded carousel).
 * Both or neither is refused here, before the store is asked.
 */
export function kepValasztas(b: { readonly kep?: string | null; readonly kepek?: readonly string[] }, lang: CopyLang = resultLang(aiSurfaceLanguage())): { readonly kep: string | null | readonly string[] } | SocialHiba {
  if (b.kepek !== undefined && b.kep !== undefined) {
    return {
      ok: false,
      error: 'kep_vagy_kepek',
      message: resolveCopy('mcp.socialMcp.eitherOr', {}, lang),
      nextStep: mcpNext('socialMcp.imageEitherOr'),
    };
  }
  if (b.kepek === undefined && b.kep === undefined) {
    return {
      ok: false,
      error: 'kep_kell',
      message: resolveCopy('mcp.socialMcp.noImage', {}, lang),
      nextStep: mcpNext('socialMcp.imageRequired'),
    };
  }
  return { kep: b.kepek ?? b.kep ?? null };
}

export const ApproveSocialPostSchema = {
  id: ID,
  tervAzonosito: z
    .string()
    .min(1)
    .max(128)
    .optional()
    .describe(mcpParam('approve_social_post', 'tervAzonosito')),
};

/**
 * `meta-kapu` D5 — a send the client's own gateway reports (its `kikuld` answer, passed on unchanged), or, with
 * `kezi: true`, the editor's word that they put the post out by hand. The store checks every field
 * against a closed shape. The Studio posts nothing.
 */
export const RecordSocialPostSentSchema = {
  id: ID,
  platform: z.enum(SOCIAL_POSZT_PLATFORM_IDK).describe(mcpParam('record_social_post_sent', 'platform')),
  postId: z.string().min(1).max(80).optional().describe(mcpParam('record_social_post_sent', 'postId')),
  permalink: z
    .string()
    .min(1)
    .max(500)
    .nullable()
    .optional()
    .describe(mcpParam('record_social_post_sent', 'permalink')),
  ido: z.string().min(1).max(40).optional().describe(mcpParam('record_social_post_sent', 'ido')),
  idozitve: z.boolean().optional().describe(mcpParam('record_social_post_sent', 'idozitve')),
  kezi: z.boolean().optional().describe(mcpParam('record_social_post_sent', 'kezi')),
};

export function kikuldesKeres(b: {
  id: string;
  platform: string;
  postId?: string | undefined;
  permalink?: string | null | undefined;
  ido?: string | undefined;
  idozitve?: boolean | undefined;
  kezi?: boolean | undefined;
}): SocialKikuldesJelentes {
  return {
    id: b.id,
    platform: b.platform,
    ...(b.postId !== undefined ? { postId: b.postId } : {}),
    ...(b.ido !== undefined ? { ido: b.ido } : {}),
    ...(b.permalink !== undefined ? { permalink: b.permalink } : {}),
    ...(b.idozitve !== undefined ? { idozitve: b.idozitve } : {}),
    ...(b.kezi !== undefined ? { kezi: b.kezi } : {}),
  };
}

/** The view as the tools answer it: the post, its preview text, the findings and the Studio link. */
/** `youtube-platform` D8: what the agent shows the person unchanged: on YouTube the title as well as the description. */
function mitMutass(n: SocialPosztNezet): string {
  return mcpNext(n.elonezet.youtube ? 'socialMcp.showYoutube' : 'socialMcp.showComment');
}

function nezetKi(n: SocialPosztNezet, eredet: string): Record<string, unknown> {
  return {
    poszt: n.poszt,
    elonezet: n.elonezet,
    findings: n.findings,
    blokkolo: n.blokkolo,
    jovahagyhato: n.blokkolo.length === 0,
    tervAzonosito: n.tervAzonosito,
    lejart: n.lejart,
    studioUrl: socialPosztStudioUrl(eredet, n.poszt.id),
    // `shared-studio-plugin` 3.6 (D5): the site this post belongs to, from the same sources as `studio_allapot`, so
    // a local helper (the Meta door) can refuse a post that is not the site it is pinned to.
    site: siteRef(eredet, berlo.azonossag.id),
  };
}

/**
 * `kozossegi-kezi-ut` D2: the step while the person's rework request stands. A FIXED sentence: the request's own text is
 * only in `poszt.visszajelzes` (foreign-text rule 6), and it cannot approve or send anything.
 */
export const ATIRAS_LEPES = mcpNext('socialMcp.reworkRequested');

/**
 * `kozossegi-kezi-ut` D6, measured on a Windows test machine (2026-11-13): with the step only in the skill, the agent approved a
 * hand-posted post with a planned time and closed its answer without offering the reminder, twice. The approval's own
 * answer now says it. A FIXED sentence around the time and the link: it names no approve, record or send tool, and the
 * Studio still schedules and sends nothing (the reminder is the person's Cowork task, created only on their yes).
 */
export function emlekeztetoIdo(ido: { readonly utc: string; readonly helyi: string }, lang: CopyLang = resultLang(aiSurfaceLanguage())): string {
  const nap = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'hu-HU', { weekday: 'long', timeZone: 'Europe/Budapest' }).format(new Date(ido.utc));
  const i = ido.helyi.lastIndexOf(' ');
  return resolveCopy('mcp.socialMcp.budapestTime', { prefix: ido.helyi.slice(0, i), day: nap, suffix: ido.helyi.slice(i + 1) }, lang);
}

export function emlekeztetoLepes(ido: { readonly utc: string; readonly helyi: string }, url: string, lang: CopyLang = resultLang(aiSurfaceLanguage())): string {
  return mcpNext('socialMcp.reminder', { when: emlekeztetoIdo(ido, lang), url }, lang);
}

/** `kozossegi-poszt-2` D3: a planned time is named with its Budapest reading, and as a plan only. */
function idoMondat(n: SocialPosztNezet): string {
  const t = n.elonezet.tervezettIdo;
  return t ? ` ${mcpNext('socialMcp.plannedTime', { time: t.helyi })}` : '';
}

function iroLepes(n: SocialPosztNezet, eredet: string, visszaallitva: boolean): string {
  const url = socialPosztStudioUrl(eredet, n.poszt.id);
  const elozo = visszaallitva ? `${mcpNext('socialMcp.approvalClearedPost')} ` : '';
  if (n.blokkolo.length > 0) {
    return `${elozo}${mcpNext('socialMcp.savedBlocked', { blockers: n.blokkolo.map((b) => b.message).join(' ') })}`;
  }
  const video = n.elonezet.youtube ? ` ${mcpNext('socialMcp.youtubeUpload')}` : '';
  return `${elozo}${mcpNext('socialMcp.draftReady', { url })}${idoMondat(n)}${video}`;
}

export function hibaKi(h: SocialHiba, eredet: string): Record<string, unknown> {
  return { ...h, ...(h.terv ? { terv: nezetKi(h.terv, eredet) } : {}) };
}

/** create / update / set image. */
export function iroValaszKi(v: ({ ok: true; visszaallitva?: boolean } & SocialPosztNezet) | SocialHiba, eredet: string): Record<string, unknown> {
  if (!v.ok) return hibaKi(v, eredet);
  return { ok: true, ...nezetKi(v, eredet), visszaallitva: v.visszaallitva ?? false, kovetkezoLepes: iroLepes(v, eredet, v.visszaallitva ?? false) };
}

export function olvasoValaszKi(v: ({ ok: true } & SocialPosztNezet) | SocialHiba, eredet: string): Record<string, unknown> {
  if (!v.ok) return hibaKi(v, eredet);
  return { ok: true, ...nezetKi(v, eredet), ...(v.poszt.visszajelzes ? { kovetkezoLepes: ATIRAS_LEPES } : {}) };
}

/** `duplicate_social_post` (`kozossegi-kezi-ut` D4): the new draft, its source, and any image left out. */
export function masolasValaszKi(
  v: ({ ok: true; forras: string; kimaradt: readonly number[] } & SocialPosztNezet) | SocialHiba,
  eredet: string,
  lang: CopyLang = resultLang(aiSurfaceLanguage()),
): Record<string, unknown> {
  if (!v.ok) return hibaKi(v, eredet);
  const figyelmeztetesek = v.kimaradt.map((n) => ({
    code: 'kep_kimaradt',
    message: resolveCopy('mcp.socialMcp.imageDropped', { n }, lang),
    nextStep: mcpNext('socialMcp.imageDropped', null, lang),
  }));
  return {
    ok: true,
    ...nezetKi(v, eredet),
    forras: v.forras,
    figyelmeztetesek,
    kovetkezoLepes: mcpNext('socialMcp.copyDraft', { url: socialPosztStudioUrl(eredet, v.poszt.id) }, lang),
  };
}

export function listaValaszKi(nezetek: readonly SocialPosztNezet[], eredet: string): Record<string, unknown> {
  return {
    ok: true,
    posztok: nezetek.map((n) => ({
      id: n.poszt.id,
      platform: n.poszt.platform,
      nyelv: n.poszt.nyelv,
      allapot: n.poszt.allapot,
      modositva: n.poszt.modositva,
      eleje: n.elonezet.vagott.lathato,
      // `youtube-platform`: the video's title, or `null` on the other platforms
      cim: n.elonezet.youtube?.cim ?? null,
      kep: n.poszt.kep !== null,
      kepek: n.poszt.kepek.length,
      tervezettIdo: n.elonezet.tervezettIdo,
      jovahagyhato: n.blokkolo.length === 0,
      // `meta-kapu` D5: where a sent post is, or `null`
      permalink: n.poszt.kikuldesek?.at(-1)?.permalink ?? null,
      // `kozossegi-kezi-ut` D3, D2: overdue (computed), and the person's open rework request (content only)
      lejart: n.lejart,
      visszajelzes: n.poszt.visszajelzes ?? null,
    })),
    studioUrl: socialPosztStudioUrl(eredet),
    ...(nezetek.some((n) => n.poszt.visszajelzes) ? { kovetkezoLepes: ATIRAS_LEPES } : {}),
  };
}

export function jovahagyasValaszKi(v: SocialJovahagyas, eredet: string): Record<string, unknown> {
  if (!v.ok) return hibaKi(v, eredet);
  if (v.fazis === 'alkalmazva') {
    const ido = v.elonezet.tervezettIdo;
    return {
      ok: true,
      fazis: 'alkalmazva',
      ...nezetKi(v, eredet),
      ...(v.changed === false ? { changed: false } : {}),
      ...(ido && v.poszt.platform !== 'youtube' ? { kovetkezoLepes: emlekeztetoLepes(ido, socialPosztStudioUrl(eredet, v.poszt.id)) } : {}),
    };
  }
  return {
    ok: true,
    fazis: 'terv',
    ...nezetKi(v, eredet),
    kovetkezoLepes: v.jovahagyhato
      ? mcpNext('socialMcp.planOk', { what: mitMutass(v), url: v.studioUrl })
      : mcpNext('socialMcp.planBlocked', { blockers: v.blokkolo.map((b) => b.message).join(' ') }),
  };
}

/** `record_social_post_sent`: the post as recorded, with the address the agent gives the person. */
export function kikuldesValaszKi(v: ({ ok: true; marRogzitve: boolean; linkPotolva?: true } & SocialPosztNezet) | SocialHiba, eredet: string): Record<string, unknown> {
  if (!v.ok) return hibaKi(v, eredet);
  const utolso = v.poszt.kikuldesek?.at(-1);
  const hol = utolso?.permalink
    ? mcpNext('socialMcp.whereLink', { link: utolso.permalink })
    : utolso?.kezi
      ? mcpNext('socialMcp.whereManualNoLink')
      : mcpNext('socialMcp.whereNone');
  const mikor = utolso?.idozitve ? ` ${mcpNext('socialMcp.whenScheduled')}` : '';
  const mit = mcpNext(utolso?.kezi ? 'socialMcp.sentManual' : 'socialMcp.sentGate');
  return {
    ok: true,
    ...nezetKi(v, eredet),
    marRogzitve: v.marRogzitve,
    ...(v.linkPotolva ? { linkPotolva: true } : {}),
    kovetkezoLepes: `${v.linkPotolva ? mcpNext('socialMcp.sentLinkAdded') : v.marRogzitve ? mcpNext('socialMcp.sentAlreadyRecorded') : mit} ${hol}${mikor} ${mcpNext('socialMcp.sentStudioTab', { url: socialPosztStudioUrl(eredet, v.poszt.id) })}`,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   THE STUDIO-DRAWN IMAGE — `kozossegi-kep` D7
   ══════════════════════════════════════════════════════════════════════════ */

export const RenderSocialPostImageSchema = {
  id: ID,
  formatum: z
    .enum(SOCIAL_KEP_FORMATUM_IDK)
    .optional()
    .describe(mcpParam('render_social_post_image', 'formatum')),
  diak: z
    .array(
      z.object({
        cim: z.string().min(1).max(SOCIAL_DIA_CIM_MAX).describe(mcpParam('render_social_post_image', 'diak_cim')),
        szoveg: z.string().min(1).max(SOCIAL_DIA_SZOVEG_MAX).optional().describe(mcpParam('render_social_post_image', 'diak_szoveg')),
        hatterKep: ASSET.optional().describe(mcpParam('render_social_post_image', 'diak_hatterKep')),
      })
        // `kozossegi-anyagok`: a closed slide (principle 12): a mistyped field (`foto`) is refused, not silently dropped
        .strict(),
    )
    .min(1)
    .max(SOCIAL_DIA_MAX)
    .optional()
    .describe(mcpParam('render_social_post_image', 'diak')),
  hatterKep: ASSET.optional().describe(mcpParam('render_social_post_image', 'hatterKep')),
};

/** render_social_post_image: the view, the renderer's warnings, and the next step (show it; the person approves). */
export function rajzolasValaszKi(
  v: ({ ok: true; visszaallitva: boolean; figyelmeztetesek: readonly string[] } & SocialPosztNezet) | SocialHiba,
  eredet: string,
): Record<string, unknown> {
  if (!v.ok) return hibaKi(v, eredet);
  const url = socialPosztStudioUrl(eredet, v.poszt.id);
  const g = v.elonezet.grafika;
  // „a 3 képből”, „az 5 képből”: the Hungarian article follows the number as it is said (a plural select in the message)
  const mit = g
    ? mcpNext('socialMcp.drawnSized', {
        what: g.diak === 1 ? mcpNext('socialMcp.drawnImage') : mcpNext('socialMcp.drawnCarousel', { count: g.diak }),
        format: g.cimke,
      })
    : mcpNext('socialMcp.drawnImage');
  const elozo = v.visszaallitva ? `${mcpNext('socialMcp.approvalClearedImage')} ` : '';
  const kovetkezoLepes =
    v.blokkolo.length > 0
      ? `${elozo}${mcpNext('socialMcp.renderedBlocked', { what: mit, blockers: v.blokkolo.map((b) => b.message).join(' ') })}`
      : `${elozo}${mcpNext('socialMcp.renderedOk', { what: mit, url })}${idoMondat(v)}`;
  return { ok: true, ...nezetKi(v, eredet), visszaallitva: v.visszaallitva, figyelmeztetesek: v.figyelmeztetesek, kovetkezoLepes };
}
