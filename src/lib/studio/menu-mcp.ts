/**
 * A MENÜ ÉS A SZERKEZET MCP-OLDALA — `site-structure-and-menu` 3.1–3.2.
 *
 * ⚠ Külön modul, nem a `route.ts`-ben: a route Next-függő és a teszt-futtató nem tölti be; itt a
 * bemeneti séma, a következő lépés és a szerver-leírás tesztelhető (a leírás TILTOTT állítását is
 * teszt méri — l. `menu-mcp.test.ts`).
 */
import { resolveCopy } from '../copy-resolver.ts';
import { routing } from '../../i18n/routing.ts';
import { descriptionLangs, resultLang, type AiSurfaceLanguage } from './ai-surface-language.ts';
import { z } from 'zod';
import { mcpParam } from './mcp-copy.ts';
import { uiLabelVars } from './tool-katalogus.ts';

import type { MenuElutasitasKod, MenuEredmeny } from './menu-muvelet.ts';

const MenuCelSchema = z
  .union([z.string().min(1), z.object({ id: z.string() }), z.record(z.string(), z.string().min(1))])
  .describe(mcpParam('edit_menu', 'muveletek_cel'));

const MenuFeliratSchema = z
  .union([z.string().min(1), z.record(z.string(), z.string().min(1))])
  .describe(mcpParam('edit_menu', 'muveletek_label'));

export const MenuMuveletSchema = z.discriminatedUnion('fajta', [
  z.object({
    fajta: z.literal('beszur'),
    szulo: MenuCelSchema.nullable().describe(mcpParam('edit_menu', 'muveletek_szulo')),
    label: MenuFeliratSchema,
    href: z.string().min(1).optional().describe(mcpParam('edit_menu', 'muveletek_href')),
    pozicio: z.number().int().min(0).optional().describe(mcpParam('edit_menu', 'muveletek_pozicio')),
    planned: z.boolean().optional().describe(mcpParam('edit_menu', 'muveletek_planned')),
  }),
  z.object({
    fajta: z.literal('atnevez'),
    cel: MenuCelSchema,
    // At least one of `label` and `allLabel` (`menu-muvelet.ts` refuses neither): the rename, and/or the drop-down's first row.
    label: MenuFeliratSchema.optional(),
    // The first row of a parent's drop-down, under the label's language rule; `null` deletes it (the header uses the label).
    allLabel: z
      .union([z.string().min(1), z.record(z.string(), z.string().min(1))])
      .nullable()
      .optional()
      .describe(mcpParam('edit_menu', 'muveletek_allLabel')),
  }),
  z.object({
    fajta: z.literal('mozgat'),
    cel: MenuCelSchema,
    szulo: MenuCelSchema.nullable(),
    pozicio: z.number().int().min(0).optional(),
  }),
  z.object({
    fajta: z.literal('torol'),
    cel: MenuCelSchema,
    // `true` lifts a parent's children up into its place before the delete; a bare delete of a parent is refused.
    liftChildren: z.boolean().optional().describe(mcpParam('edit_menu', 'muveletek_liftChildren', undefined, (l) => uiLabelVars(l))),
  }),
]);

/** Maps each rejection code to its `mcp.menuMcp.*` catalogue key. A new code that is not listed here fails the build. */
const KIUT_KULCS: Record<MenuElutasitasKod, string> = {
  'ervenytelen-keres': 'invalidRequest',
  'nincs-cel': 'noTarget',
  'ketertelmu-cel': 'ambiguousTarget',
  'gyerekes-torles': 'deleteWithChildren',
  ciklus: 'cycle',
  melyseg: 'tooDeep',
  'sav-plafon': 'headerFull',
  'nincs-lap': 'noPage',
  'nincs-blokk': 'noBlock',
  // The Menü tab's own refusals (indent, outdent, first row): a plan from `edit_menu` reaches only `no-children`.
  'no-entry-above': 'invalidRequest',
  'planned-parent': 'invalidRequest',
  'no-children': 'invalidRequest',
  'hianyzo-felirat': 'missingLabel',
  'nincs-jog': 'noPermission',
  'elavult-terv': 'stalePlan',
  utkozes: 'storeConflict',
};

/**
 * The next step after a menu answer. An applied answer with no version wrote nothing and says so. A plan names the agent-view link that opens it pre-filled (`agent-view-person-steps`):
 * since door 1.18.0 the person saves the menu, so there is no second call and no yes to ask (measured on a Windows test machine 2026-11-10:
 * the old „ask an explicit yes, then call again” sentence sent Claude round in a circle).
 */
export function menuKovetkezoLepes(e: MenuEredmeny, tervLink?: string, lang: AiSurfaceLanguage = 'hu', muveletek?: readonly unknown[]): string {
  const l = resultLang(lang);
  if (!e.ok) {
    // A full header bar after a lift has its own way out: send some of the sub-items under another top entry.
    const op = e.kod === 'sav-plafon' && e.index !== undefined ? muveletek?.[e.index] : undefined;
    const lift = typeof op === 'object' && op !== null && (op as { fajta?: unknown }).fajta === 'torol' && (op as { liftChildren?: unknown }).liftChildren === true;
    return resolveCopy(`mcp.menuMcp.${lift ? 'liftHeaderFull' : KIUT_KULCS[e.kod]}`, uiLabelVars(l), l);
  }
  if (e.fazis === 'terv') {
    const link = tervLink ?? '/studio/?tab=menu&mod=agent';
    return resolveCopy('mcp.menuMcp.planPhase', { ...uiLabelVars(l), link }, l);
  }
  return resolveCopy(`mcp.menuMcp.${e.verzio === null ? 'unchanged' : 'saved'}`, uiLabelVars(l), l);
}

/**
 * A Studio MCP szerver-leírása (`initialize` `instructions`) — `site-structure-and-menu` D8.
 *
 * ⚠ AZ IGAZSÁGOT mondja, mert ez az EGYETLEN csatorna, amin a hívó agent az első tool-hívás ELŐTT
 * megtudja a szerződést. A korábbi szöveg („gép-alany a feloldásban sem kap publikálási jogot")
 * 2026-09-28-ra hamis volt: az ajtó 1.6.0 óta tervvel és igennel élesít.
 *
 * `locales` is the site's language list (`site-second-language` D2): with two or more the write-tool list names
 * `create_language_variant`, as before; with one, where that tool is not registered, a short rule not to switch a
 * language on in code stands in its place. The default is the tenant's own list.
 */
export function studioMcpLeiras(
  azNev: string,
  lang: AiSurfaceLanguage = 'hu',
  nev: string = azNev,
  siteUrl?: string,
  locales: readonly string[] = routing.locales,
): string {
  // The text lives in `messages/mag/{hu,en}.json` `mcp.instructions` (`studio-i18n-en` D6); `both` is Hungarian first.
  // The public address follows: no tool answer carries it, while every URL a tool hands back is on the Studio host, so
  // Claude once offered the Studio address as the site's.
  const variantKey = locales.length > 1 ? 'mcp.instructionsVariant.multi' : 'mcp.instructionsVariant.single';
  return descriptionLangs(lang)
    .map((x) => {
      const variantLine = resolveCopy(variantKey, {}, x);
      const base = resolveCopy('mcp.instructions', { siteName: x === 'hu' ? azNev : nev, variantLine }, x);
      return siteUrl ? `${base} ${resolveCopy('mcp.siteAddress', { siteUrl }, x)}` : base;
    })
    .join('\n\n');
}
