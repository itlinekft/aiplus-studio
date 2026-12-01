/**
 * THE SITE FRAME ON MCP — `design-import-complete` 2.4, design D3: `get_site_frame` reads both layers,
 * `set_site_frame_field` writes ONE field of one locale's DRAFT. There is no publish tool: the person publishes in the
 * Studio, on the „Keret" tab (spec: the MCP SHALL NOT publish; principle 9). The rule itself is `keret-mentes.ts`, which
 * the Studio's own save uses too.
 *
 * ⚠ Imports are RELATIVE with extensions (Node tests load this module).
 */
import { z } from 'zod';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { COPY_LANGS, resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { mcpNext, mcpParam } from './mcp-copy.ts';

import type { ContentStore } from '../content-store/contract.ts';
import { KERET_KORLAT, KERET_UTAK, linkKulcs, type OldalKeret } from '../oldal-keret/keret.ts';
import { keretOlvas } from '../oldal-keret/read.ts';

import { keretMezoMentes, publishedPagePaths, type KeretFuggosegek, type KeretValasz } from './keret-mentes.ts';
import { redirectsShadowed } from './redirect-surface.ts';
import { TAB_KULCS } from './studio-tab.ts';
import { uiLabelVars } from './tool-katalogus.ts';

export function studioKeretUrl(eredet: string): string {
  return `${eredet.replace(/\/+$/, '')}/studio?${TAB_KULCS}=keret&mod=agent`;
}

export const GetSiteFrameSchema = {
  locale: z.string().optional().describe(mcpParam('get_site_frame', 'locale')),
};

const link = z.object({ cimke: z.string(), href: z.string() });
/** One redirect row (`page-redirects` D4): the whole list goes in one call. */
const redirectRow = z.object({ from: z.string(), to: z.string() });

export const SetSiteFrameFieldSchema = {
  field: z.string().describe(mcpParam('set_site_frame_field', 'field', aiSurfaceLanguage(), { fields: KERET_UTAK.join(', ') })),
  value: z
    .union([z.string(), link, z.array(link.extend({ key: z.string().optional() })), z.array(redirectRow), z.null()])
    .describe(mcpParam('set_site_frame_field', 'value')),
  locale: z.string().optional().describe(mcpParam('set_site_frame_field', 'locale')),
};

type NyelvAllapot = {
  readonly piszkozat: OldalKeret | null;
  readonly publikalt: OldalKeret | null;
  /** Redirect rows (either layer) whose old address is a published page now: they never fire (`page-redirects` D3). */
  readonly redirectsShadowed?: readonly { from: string; to: string }[];
  /**
   * `editable-404` proof 4.2: what the 404 page shows where `notFound` sets nothing (the site's catalogue words, and the
   * home button that always stays), so Claude can answer „what does a visitor see now” without guessing.
   */
  readonly notFoundDefault?: { readonly title: string; readonly text: string; readonly homeButton: string };
};

function nyelvHiba(locale: string, nyelvek: readonly string[]): Record<string, unknown> | null {
  if (nyelvek.includes(locale)) return null;
  return {
    ok: false,
    hiba: 'rossz_argumentum',
    uzenet: `Az oldal nyelvei: ${nyelvek.join(', ')}.`,
    nextStep: mcpNext('frame.unknownLocale'),
  };
}

/** Both layers of each asked locale, the writable fields and their limits. Read-only. */
export async function getSiteFrame(
  store: ContentStore,
  input: { readonly locale?: string },
  nyelvek: readonly string[],
  eredet: string,
): Promise<Record<string, unknown>> {
  if (input.locale !== undefined) {
    const h = nyelvHiba(input.locale, nyelvek);
    if (h) return h;
  }
  const kert = input.locale !== undefined ? [input.locale] : nyelvek;
  const allapot: Record<string, NyelvAllapot> = {};
  for (const l of kert) {
    const piszkozat = await keretOlvas(store, l, 'draft');
    const publikalt = await keretOlvas(store, l, 'publikalt');
    const rows = [...(publikalt?.redirects?.list ?? []), ...(piszkozat?.redirects?.list ?? [])];
    const shadowed = rows.length === 0 ? [] : redirectsShadowed(rows, await publishedPagePaths(store, l));
    const unique = [...new Map(shadowed.map((r) => [`${r.from}\u0000${r.to}`, r])).values()];
    const lang = (COPY_LANGS as readonly string[]).includes(l) ? (l as CopyLang) : null;
    allapot[l] = {
      piszkozat,
      publikalt,
      ...(unique.length > 0 ? { redirectsShadowed: unique } : {}),
      ...(lang !== null
        ? {
            notFoundDefault: {
              title: resolveCopy('notFound.title', null, lang),
              text: resolveCopy('notFound.description', null, lang),
              homeButton: resolveCopy('notFound.home', null, lang),
            },
          }
        : {}),
    };
  }
  const vanPiszkozat = kert.some((l) => allapot[l]!.piszkozat !== null);
  return {
    ok: true,
    nyelvek: allapot,
    mezok: KERET_UTAK,
    korlat: KERET_KORLAT,
    studioUrl: studioKeretUrl(eredet),
    nextStep: mcpNext(vanPiszkozat ? 'frame.draftPending' : 'frame.noDraft', uiLabelVars(resultLang(aiSurfaceLanguage()))),
  };
}

/** A footer link list as the agent sent it, with a key derived from the label where it left one out. */
function kulcsokkal(ertek: unknown): unknown {
  if (!Array.isArray(ertek)) return ertek;
  const foglalt = new Set(ertek.map((l) => (l && typeof l === 'object' && typeof l.key === 'string' ? l.key : '')).filter(Boolean));
  return ertek.map((l) => {
    if (!l || typeof l !== 'object' || (typeof l.key === 'string' && l.key !== '')) return l;
    const key = linkKulcs(typeof l.cimke === 'string' ? l.cimke : '', foglalt);
    foglalt.add(key);
    return { ...l, key };
  });
}

/** The answer of `set_site_frame_field`: the result plus the next step, never the value echoed back on a refusal. */
export function setSiteFrameFieldValasz(e: KeretValasz, studioUrl: string): Record<string, unknown> {
  if (e.ok) {
    return {
      ...e,
      studioUrl,
      nextStep: e.irva ? mcpNext('frame.saved', uiLabelVars(resultLang(aiSurfaceLanguage()))) : mcpNext('frame.unchanged'),
    };
  }
  if (e.hiba === 'konfliktus') return { ...e, nextStep: mcpNext('frame.conflict') };
  if (e.hiba === 'rossz_argumentum') return { ...e, nextStep: mcpNext('frame.fixField') };
  if (e.hiba === 'redirect_from_unservable') return { ...e, nextStep: mcpNext('frame.redirectUnservable') };
  return { ...e, nextStep: mcpNext('frame.tellEditor') };
}

/** Write ONE field of one locale's draft, on the current head. `nyelvek[0]` is the default locale. */
export async function setSiteFrameField(
  f: KeretFuggosegek,
  input: { readonly field: string; readonly value: unknown; readonly locale?: string },
  nyelvek: readonly string[],
  eredet: string,
): Promise<Record<string, unknown>> {
  const locale = input.locale ?? nyelvek[0] ?? 'hu';
  const h = nyelvHiba(locale, nyelvek);
  if (h) return h;
  const ertek = input.field === 'lablec.linkek' || input.field === 'notFound.links' ? kulcsokkal(input.value) : input.value;
  const e = await keretMezoMentes({ ...f, lang: f.lang ?? resultLang(aiSurfaceLanguage()) }, { locale, ut: input.field, ertek, expectedVersion: await f.store.head() });
  return setSiteFrameFieldValasz(e, studioKeretUrl(eredet));
}
