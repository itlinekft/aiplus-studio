// A blokk-modell tiszta típusai és a `tx` feloldó. Eredetileg a `src/data/types.ts`
// (az Astro-katalógusokból kivonatolva, task 3.4, design D3) és a
// `src/data/solutionTypes.ts` (seo-geo-visibility D4) — `tenant-seams` 2.1 óta egy
// mag-modul, mert a mag blokkjai is ezekre épülnek, nem a márka adatára.
// Localised fields are { hu, en } (see Localized).

import type { Locale } from '@/i18n/routing';
// ⚠ Relatív, kiterjesztéses ÉRTÉK-import: a modult Node-ból futó tesztek is töltik (alias nélkül).
import { locales } from '../../tenant/nyelvek.ts';

export type { Locale };

/** A string translated into every locale of the TENANT (`src/tenant/nyelvek.ts`). */
export type Localized = Record<Locale, string>;

/**
 * A nyelvek, amiken a MAG beszélni tud — `hosted-tenants` 1.6 (D12: a csak-magyar bérlő működjön).
 * A bérlő nyelvei ennek RÉSZHALMAZA (l. lent a fordítási idejű állítást).
 */
export type MagNyelv = 'hu' | 'en';

/**
 * A mag SAJÁT, kódban írt szövege (sablon-név, SEO-alapérték, minta-szöveg): minden támogatott
 * nyelven megvan, a bérlő ebből a sajátjait olvassa. A bérlő tartalma ezzel szemben `Localized`:
 * pontosan a bérlő nyelvein. A kettő azért külön típus, mert egy csak-magyar bérlőn a `{ hu, en }`
 * alak `Localized`-ként fölös kulcs — a mag szövege viszont nem tudhatja, ki melyik nyelvet kéri.
 */
export type MagSzoveg = Record<MagNyelv, string>;

// Fordítási idejű állítás: a bérlő minden nyelve a mag által támogatott nyelv.
const _berloNyelvTamogatott: readonly MagNyelv[] = locales;
void _berloNyelvTamogatott;

/** A mag szövegéből a bérlő nyelveire szűkített `Localized`. */
export function szukit(value: MagSzoveg): Localized {
  return Object.fromEntries(locales.map((l) => [l, value[l]])) as Localized;
}

/** Resolve a field that is either a shared literal, a tenant Localized or a core MagSzoveg. */
export function tx(value: string | Localized | MagSzoveg, locale: Locale): string {
  return typeof value === 'string' ? value : (value as Record<string, string>)[locale];
}

/**
 * One screenshot in a product-page gallery. Lived in the first product page's module until a second
 * product page needed it; the shape is identical, so it moved here rather than
 * being duplicated.
 *
 * `width`/`height` are the file's OWN pixel dimensions, not a target size —
 * they reserve the box so the page does not shift while images load. Read them
 * off the file; do not assume a house size. The two galleries already differ
 * (one is 1600×900, another 1470×336 and 1847×926).
 */
export interface Shot {
  /** Filename, resolved against the gallery's basePath. */
  file: string;
  width: number;
  height: number;
  caption: Localized;
  orientation: 'desktop' | 'mobile';
  /** Renders full-width across the grid. Used for the flagship screen. */
  feature?: boolean;
}

/**
 * The solution pages' before/after figure (src/tenant/layout/components/figures/BeforeAfter.tsx),
 * with every label localized. Glyph names are the keys of
 * src/components/glyphs/Glyphs.tsx.
 */
export type BranchFigureNode = {
  glyph: string | string[];
  label: Localized;
  struck?: boolean;
  strong?: boolean;
};
export type BranchFigureLink = { none?: boolean; manual?: boolean; by?: string; label?: Localized };
export type BranchFigureRow = { name: Localized; nodes: BranchFigureNode[]; links: BranchFigureLink[] };
export type BranchFigure = {
  alt: Localized;
  caption?: Localized;
  rows: BranchFigureRow[];
};

// Shared shapes for the search-facing blocks of the solution pages
// (seo-geo-visibility D4). The prose itself lives in each branch module
// (src/data/megoldasok/*.ts), next to the rest of that page's copy.


/**
 * One visible question and answer. The answer may contain internal links in the
 * form `[link text](/path)` — a locale-agnostic siteMap path, resolved per
 * locale when rendered. Nothing else is markup: the same string, links reduced
 * to their text, is what goes into the FAQPage JSON-LD, so the machine copy can
 * never say more than the page.
 */
export interface FaqEntry {
  q: Localized;
  a: Localized;
}

/** A measured figure with its basis. `value` is language-neutral. */
export interface ProofFigure {
  value: string;
  label: Localized;
}

export interface ProofBlock {
  heading: Localized;
  figures: ProofFigure[];
  /** What was measured, where and when — rendered under the figures, never omitted. */
  basis: Localized;
  /** Optional closing sentence; may carry a `[link](/path)`. */
  note?: Localized;
}

/** The definition block under a solution page's H1, and its Service schema name. */
export interface SolutionDefinition {
  /** The category phrase a buyer searches for — the Service schema `name`. */
  serviceName: Localized;
  /** Two to three sentences: what, for whom, how. Names the company. */
  text: Localized;
}
