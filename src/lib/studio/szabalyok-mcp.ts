/**
 * A `szabalyok` STUDIO MCP-TOOL VÁLASZA — `hosted-tenants` 3.3 (design D6).
 *
 * A bérlő teljes szerkesztési szabálykészlete egy hívásban: hangnem (a mező-keretek `stilus`
 * kulcsaival), megnevezhető és figyelt nevek, puha tiltólista, márka-képstílus, és a mező-keret
 * tábla egy sablonra feloldva. Csak olvas.
 *
 * ⚠ A válasz-alak tiszta függvény (`szabalyokValasz`), a bemenet a szabálykészlet és a tábla: a
 * teszt semleges adaton méri. A bérlő adatára kötött változat a `berloSzabalyokValasz`, ami a
 * bérlő-belépőn (`src/tenant/index.ts`) át olvas, almodult nem importál.
 */
import { z } from 'zod';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { mcpParam } from './mcp-copy.ts';

import { berlo } from '../../tenant/index.ts';
import type { ContentStore } from '../content-store/contract.ts';
import type { MarkaHang } from '../marka/keszlet.ts';
import { markaAllas, type MarkaAllas } from '../marka/tar.ts';
import type { BerloAdat, BerloSzabalyok } from '../tenant-szerzodes.ts';
import { sablonIranymutatasai, type IranymutatasTabla } from '../tartalmi-iranymutatas.ts';
import { berloIranymutatasTabla } from '../tartalmi-iranymutatas-berlo.ts';
import type { SupplementsField } from './skill-supplements.ts';
import { SHARED_PLUGIN_MIN, kitVersion, type TenantKit } from './tenant-kit.ts';
import { DIRECTION_KEY } from './rule-lists.ts';

/**
 * `shared-studio-plugin` 3.3: the kit's new fields, and whether this caller may see names. Every MCP caller holds
 * `content.write` today (the transport's floor); the per-field check keeps the names gated if that floor is lowered.
 */
export type KitInput = { readonly tenant: TenantKit; readonly canSeeNames: boolean };

export const SzabalyokSchema = {
  template: z
    .string()
    .min(1)
    .optional()
    .describe(mcpParam('szabalyok', 'template')),
  // `skill-supplements` D2: the asked skill's supplement comes in `supplements.text`; a bad name costs only that field.
  skill: z.string().optional().describe(mcpParam('szabalyok', 'skill')),
};

/**
 * THE TENANT'S DIRECTION (`content/szabalyok/irany.json`, `hosted-tenants` D27), written at provisioning — read here at
 * last (`marka-keszlet` D9). Closed, as the provisioner's `iranyHibak` checks it; another shape is `null` with a warning.
 */
export type Irany = { readonly megszolitas: 'te' | 'on'; readonly hangnem: readonly string[]; readonly kepStilus: string };
export const IRANY_KULCS = DIRECTION_KEY;

export function iranyOlvas(x: unknown): Irany | null {
  const o = x !== null && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
  const jo =
    o !== null &&
    Object.keys(o).every((k) => ['schema', 'megszolitas', 'hangnem', 'kepStilus', 'forras'].includes(k)) &&
    o.schema === 1 &&
    (o.megszolitas === 'te' || o.megszolitas === 'on') &&
    Array.isArray(o.hangnem) &&
    o.hangnem.every((h) => typeof h === 'string' && h.trim() !== '') &&
    typeof o.kepStilus === 'string';
  if (!jo) {
    if (x !== null && x !== undefined) console.warn(`[szabalyok] ${IRANY_KULCS}: not the closed shape — treated as absent`);
    return null;
  }
  return { megszolitas: o.megszolitas as 'te' | 'on', hangnem: [...(o.hangnem as string[])], kepStilus: o.kepStilus as string };
}

export type HangBemenet = { readonly irany: Irany | null; readonly marka: Pick<MarkaAllas, 'aktualis' | 'forras'> | null };

/** One voice source (D9): the brand kit's voice, the direction, and the image style kit → direction → compiled rules. */
export function hangOsszefuz(szabalyok: BerloSzabalyok | undefined, be: HangBemenet, lang?: CopyLang): Record<string, unknown> {
  const k = be.marka?.aktualis ?? null;
  const marka: (MarkaHang & { forras: 'piszkozat' | 'elo' }) | null = k ? { ...k.hang, forras: be.marka!.forras ?? 'elo' } : null;
  const kepStilus = k?.kepStilus ?? be.irany?.kepStilus ?? szabalyok?.kepStilus.prompt ?? null;
  return {
    marka,
    irany: be.irany,
    kepStilus,
    sorrend: resolveCopy('mcp.szabalyok.sorrend', null, lang),
  };
}

export function szabalyokValasz(
  szabalyok: BerloSzabalyok | undefined,
  tabla: IranymutatasTabla,
  template?: string,
  hang: HangBemenet = { irany: null, marka: null },
  lang?: CopyLang,
  /** `skill-supplements` D2: absent (`undefined`) leaves the field out; `null` is a failed read. */
  supplements?: SupplementsField | null,
  /** `shared-studio-plugin` 3.3: absent leaves the kit fields out (an older caller); the route always passes it. */
  kit?: KitInput,
): Record<string, unknown> {
  const hangValasz = hangOsszefuz(szabalyok, hang, lang);
  // A caller without `content.write` gets neither the lists nor the compiled names (design D3, defence in depth).
  const nevekRejtve = kit !== undefined && !kit.canSeeNames;
  const rules = szabalyok ? (nevekRejtve ? { ...szabalyok, nevek: null } : szabalyok) : null;
  const lists = kit === undefined ? undefined : kit.canSeeNames ? kit.tenant.lists : null;
  const kitMezok =
    kit === undefined
      ? {}
      : {
          lists,
          // Over what THIS caller receives: without `content.write` the hash says nothing about the lists.
          kitVersion: kitVersion({ hang: hangValasz, rules, lists, supplements: supplements ?? null, path: kit.tenant.path }),
          minPlugin: SHARED_PLUGIN_MIN,
          path: kit.tenant.path,
          kitWarnings: kit.canSeeNames ? kit.tenant.warnings : kit.tenant.warnings.filter((w) => w.code === 'plugin_marker_malformed'),
          ...(nevekRejtve ? { namesNote: resolveCopy('mcp.szabalyok.namesNote', null, lang) } : {}),
        };
  return {
    ok: true,
    hang: hangValasz,
    // ⚠ Hiányzó szabálykészlet KIMONDVA `null`, nem üres objektum: egy üres lista azt
    // sugallná, hogy a bérlőnek nincs tiltott fordulata, pedig csak nem adott meg semmit.
    rules,
    ...(szabalyok ? {} : { rulesNote: resolveCopy('mcp.szabalyok.rulesNote', null, lang) }),
    ...kitMezok,
    guideline: {
      template: template ?? null,
      // A sablonok, amikre a táblában felülírás van — ezekre érdemes `template`-tel újrakérni.
      templatesWithOverrides: Object.keys(tabla.sablonFeluliras ?? {}).filter(
        (k) => Object.keys(tabla.sablonFeluliras?.[k] ?? {}).length > 0,
      ),
      blocks: sablonIranymutatasai(tabla, template),
    },
    note: resolveCopy('mcp.szabalyok.note', null, lang),
    ...(supplements !== undefined ? { supplements } : {}),
  };
}

/** The direction and the brand kit from the content store; a failed read costs only the voice, never the answer. */
export async function hangBemenet(store: ContentStore): Promise<HangBemenet> {
  let irany: Irany | null = null;
  try {
    const d = await store.read(IRANY_KULCS);
    irany = d ? iranyOlvas(JSON.parse(new TextDecoder().decode(d.bytes))) : null;
  } catch {
    console.warn(`[szabalyok] ${IRANY_KULCS}: unreadable — treated as absent`);
  }
  let marka: HangBemenet['marka'] = null;
  try {
    marka = await markaAllas(store);
  } catch (e) {
    console.warn(`[szabalyok] brand kit unreadable (${(e as Error).name}) — hang.marka is null`);
  }
  return { irany, marka };
}

/** A bérlő adatára kötve — amit a route hív. */
export function berloSzabalyokValasz(template?: string, hang?: HangBemenet, supplements?: SupplementsField | null, kit?: KitInput): Record<string, unknown> {
  return szabalyokValasz((berlo as BerloAdat).szabalyok, berloIranymutatasTabla(), template, hang, resultLang(aiSurfaceLanguage()), supplements, kit);
}
