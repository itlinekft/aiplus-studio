/**
 * A LAP-OLVASÁS ÉS -LÉTREHOZÁS MCP-OLDALA — `page-read-create` 5.1.
 *
 * ⚠ Külön modul, nem a `route.ts`-ben (a menü precedense, `menu-mcp.ts`): a route Next-függő, a
 * teszt-futtató nem tölti be; itt a bemeneti sémák és a válasz-alakok tesztelhetők.
 *
 * A mezőnevek a referencia `create_page` / `create_page_template` / `create_language_variant`
 * szerződéséé (angol MCP-nevek), a mag magyar kérésére leképezve.
 */
import { z } from 'zod';
import { mcpNext, mcpParam } from './mcp-copy.ts';

import type { LapLetrehozasEredmeny, LapLetrehozasKeres } from './lap-letrehozas.ts';
import { letrehozasKovetkezoLepes } from './lap-letrehozas.ts';
import type { NyelviValtozatEredmeny } from './nyelvi-valtozat.ts';
import { nyelviValtozatKovetkezoLepes } from './nyelvi-valtozat.ts';
import type { SablonEredmeny, SablonKeres } from './sablon-muvelet.ts';

const Felirat = z.union([z.string().min(1).max(120), z.record(z.string(), z.string().min(1).max(120))]);
const MezoErtek = z.union([z.string().max(4000), z.record(z.string(), z.string().max(4000))]);

export const GetPageLayoutSchema = {
  path: z.string().min(1).optional().describe(mcpParam('get_page_layout', 'path')),
  locale: z.string().optional().describe(mcpParam('get_page_layout', 'locale')),
  include: z.literal('elements').optional().describe(mcpParam('get_page_layout', 'include')),
};

export const CreatePageSchema = {
  sourcePath: z.string().min(1).describe(mcpParam('create_page', 'sourcePath')),
  path: z.string().min(1).max(120).describe(mcpParam('create_page', 'path')),
  keepText: z.boolean().optional().describe(mcpParam('create_page', 'keepText')),
  fields: z
    .record(z.string(), MezoErtek)
    .optional()
    .describe(mcpParam('create_page', 'fields')),
  addToMenu: z.boolean().optional().describe(mcpParam('create_page', 'addToMenu')),
  menuParent: z.string().min(1).nullable().optional().describe(mcpParam('create_page', 'menuParent')),
  menuLabel: Felirat.optional().describe(mcpParam('create_page', 'menuLabel')),
  menuPosition: z.number().int().min(0).optional(),
};

export const CreateLanguageVariantSchema = {
  utak: z.array(z.string().min(1)).min(1).describe(mcpParam('create_language_variant', 'utak')),
  nyelvek: z.array(z.string().min(1)).min(1).describe(mcpParam('create_language_variant', 'nyelvek')),
  tervAzonosito: z.string().min(1).optional().describe(mcpParam('create_language_variant', 'tervAzonosito')),
};

const Felvetel = z.object({
  type: z.string().min(1),
  id: z.string().min(1),
  utana: z.string().min(1).optional(),
  mintaUt: z.string().min(1).optional(),
  mintaBlokkId: z.string().min(1).optional(),
});

export const CreatePageTemplateSchema = {
  forrasUt: z.string().min(1),
  ujUt: z.string().min(1).max(120),
  sablon: z.string().min(1).describe(mcpParam('create_page_template', 'sablon')),
  uresSzovegekkel: z.boolean().optional().describe(mcpParam('create_page_template', 'uresSzovegekkel')),
  eltres: z
    .object({
      elhagy: z.array(z.string().min(1)).max(60).optional(),
      sorrend: z.array(z.string().min(1)).max(60).optional(),
      felvesz: z.array(Felvetel).max(20).optional(),
    })
    .optional(),
};

type CreatePageBemenet = {
  sourcePath: string;
  path: string;
  keepText?: boolean;
  fields?: Record<string, string | Record<string, string>>;
  addToMenu?: boolean;
  menuParent?: string | null;
  menuLabel?: string | Record<string, string>;
  menuPosition?: number;
};

/** Az MCP-bemenet → a mag kérése. `addToMenu` alapból `true` (a referencia alapértéke). */
export function createPageKeres(b: CreatePageBemenet): LapLetrehozasKeres {
  const menuvel = b.addToMenu ?? true;
  return {
    forras: b.sourcePath,
    ujUt: b.path,
    uresSzovegekkel: !(b.keepText ?? false),
    ...(b.fields ? { mezok: b.fields } : {}),
    ...(menuvel
      ? {
          menu: {
            ...(b.menuParent !== undefined ? { szulo: b.menuParent } : {}),
            ...(b.menuLabel !== undefined ? { felirat: b.menuLabel } : {}),
            ...(b.menuPosition !== undefined ? { pozicio: b.menuPosition } : {}),
          },
        }
      : {}),
  };
}

/** A `create_page` válasza — a referencia alakja (`page` · `content` · `menu` · `published` · `live` · `nextStep`). */
export function createPageValasz(e: LapLetrehozasEredmeny): Record<string, unknown> {
  if (!e.ok) {
    return {
      ok: false,
      error: 'page_create_failed',
      kod: e.hiba,
      message: e.uzenet,
      nextStep:
        e.hiba === 'nincs_jogosultsag' ? mcpNext('page.createNoPermission') : mcpNext('page.createFix'),
    };
  }
  return {
    ok: true,
    page: { path: e.ut, url: e.url, languages: e.nyelvek, textEmptied: e.szovegUritve },
    content: { written: e.irtMezok, rejected: e.elutasitottMezok },
    seoMissing: e.seoHianyzik,
    ...(e.menu ? { menu: e.menu } : { menu: { entry: null, note: 'Menüpont nem kérve (addToMenu: false).' } }),
    published: false,
    live: false,
    uzenet: e.uzenet,
    nextStep: letrehozasKovetkezoLepes(e) + (e.menu?.ok && e.menu.fazis === 'terv' ? ` ${mcpNext('page.menuStep', { step: e.menu.kovetkezoLepes })}` : ''),
  };
}

export function createLanguageVariantValasz(e: NyelviValtozatEredmeny): Record<string, unknown> {
  return e.ok ? { ...e, kovetkezoLepes: nyelviValtozatKovetkezoLepes(e) } : { ...e, error: e.kod, message: e.hiba, nextStep: nyelviValtozatKovetkezoLepes(e) };
}

type CreatePageTemplateBemenet = {
  forrasUt: string;
  ujUt: string;
  sablon: string;
  uresSzovegekkel?: boolean;
  eltres?: SablonKeres['eltres'];
};

export const createPageTemplateKeres = (b: CreatePageTemplateBemenet): SablonKeres => ({ ...b });

export function createPageTemplateValasz(e: SablonEredmeny): Record<string, unknown> {
  if (!e.ok) {
    return {
      ...e,
      nextStep: e.missingBlockTypes
        ? mcpNext('page.templateMissingBlocks')
        : mcpNext('page.templateFix'),
    };
  }
  return {
    ...e,
    published: false,
    nextStep: mcpNext('page.templateHidden'),
  };
}
