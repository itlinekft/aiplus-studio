/**
 * A `get_site_structure` SZEMCSÉZÉSE — `site-structure-and-menu` 2.1, a referencia-Studio
 * `site-structure-parts.ts`-ének (`agentic-studio-nezet` D4) alakjában. TISZTA FÜGGVÉNY, csak típust importál.
 *
 * ⚠ A HÁROM KÖTELEM (a referencia-Studióé, változatlanul):
 * 1. `parts` HIÁNYÁBAN ugyanazt az objektumot adja vissza.
 * 2. A `notes` NEM része az értékkészletnek, és MINDIG megy: az mondja meg, amit a hívónak
 *    tudnia kell, mielőtt módosítani próbálna.
 * 3. Ismeretlen (vagy üres) `parts` HANGOS hiba, ami megnevezi az érvényes értékeket.
 *
 * A `menu.tree` azért külön érték, mert az `insertTargets` ÍRÁS-támogató mező (az `edit_menu`
 * `szulo`-ja): az olvasó kérdéshez („mi van a menüben") a fa elég.
 */
import type { SiteStructure } from './site-structure.ts';

export const SITE_STRUCTURE_PARTS = ['menu', 'menu.tree', 'pages', 'templates', 'articles', 'drift'] as const;

export type SiteStructurePart = (typeof SITE_STRUCTURE_PARTS)[number];

/** A felső szintű szakaszok a `SiteStructure` SAJÁT sorrendjében — a `notes` nincs köztük. */
const SZAKASZOK = ['menu', 'pages', 'templates', 'articles', 'drift'] as const;

export type SzukitettSiteStructure = Partial<Omit<SiteStructure, 'menu' | 'notes'>> & {
  menu?: SiteStructure['menu'] | Omit<SiteStructure['menu'], 'insertTargets'>;
  /** A kért részek, normalizálva — a hívó lássa, hogy szűkített választ kapott. */
  parts: SiteStructurePart[];
  /** Ami KIMARADT — a szűkítés nem néma. */
  omitted: string[];
  notes: string[];
};

export type SzukitesEredmeny =
  | { ok: true; value: SiteStructure | SzukitettSiteStructure }
  | { ok: false; unknown: string[]; message: string };

export function szukitsdSiteStructure(s: SiteStructure, parts: readonly string[] | undefined): SzukitesEredmeny {
  if (parts === undefined) return { ok: true, value: s };

  const ervenyes = SITE_STRUCTURE_PARTS as readonly string[];
  const ismeretlen = [...new Set(parts.filter((p) => !ervenyes.includes(p)))];
  if (parts.length === 0 || ismeretlen.length) {
    return {
      ok: false,
      unknown: ismeretlen,
      message:
        (parts.length === 0
          ? '`parts` is empty — name at least one part, or omit `parts` for the full structure.'
          : `Unknown \`parts\` value(s): ${ismeretlen.map((p) => `"${p}"`).join(', ')}.`) +
        ` Valid values: ${SITE_STRUCTURE_PARTS.join(', ')}. \`notes\` is not a part — it is always included.`,
    };
  }

  const kert = SITE_STRUCTURE_PARTS.filter((p) => parts.includes(p));
  const out: Record<string, unknown> = {};
  const kimaradt: string[] = [];
  for (const szakasz of SZAKASZOK) {
    if (szakasz === 'menu') {
      if (kert.includes('menu')) {
        out.menu = s.menu;
      } else if (kert.includes('menu.tree')) {
        const { insertTargets: _kimarad, ...fa } = s.menu;
        out.menu = fa;
        kimaradt.push('menu.insertTargets');
      } else {
        kimaradt.push('menu');
      }
    } else if (kert.includes(szakasz)) {
      out[szakasz] = s[szakasz];
      if (szakasz === 'pages' && s.lastChangeOmitted !== undefined) out.lastChangeOmitted = s.lastChangeOmitted;
    } else {
      kimaradt.push(szakasz);
    }
  }

  return {
    ok: true,
    value: {
      ...(out as Omit<SzukitettSiteStructure, 'parts' | 'omitted' | 'notes'>),
      parts: kert,
      omitted: kimaradt,
      notes: s.notes,
    },
  };
}
