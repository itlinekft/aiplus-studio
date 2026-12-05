// The site map — the SINGLE source of route knowledge. MECHANISM half.
//
// WHY THIS FILE EXISTS. Until 2026-08-25 the route list lived in two places that
// had to be kept in step by hand: `src/app/sitemap.ts` (a literal array) and
// `src/tenant/layout/components/Header.tsx` (hardcoded hrefs). They drifted, and the drift was
// invisible. Measured: when the two-axis header landed, it added three menu
// entries — /megoldasok, /szolgaltatasok, /set — and the sitemap did not move
// with them. THREE OF THE FIVE MENU DESTINATIONS APPEARED IN NO SITEMAP AT ALL,
// for four months. Nothing failed; nothing warned.
//
// So: nav, sitemap.xml, JSON-LD and the coverage gate all read from here. Adding
// a route means adding a node — and `scripts/check-sitemap.mjs` fails the build
// if a `page.tsx` exists with no node, or a node exists with no `page.tsx`.
//
// See openspec/changes/site-rebuild/specs/site-architecture/spec.md (D1).

// ⚠ `tenant-seams` 3.2: ez a fájl a MECHANIZMUS (a csomópont-típus és a lekérdezők); a
// lap-tábla ADATA a bérlő-rétegben él (`src/tenant/site-map.ts`) — ⚠ közvetlenül onnan, nem a
// `berlo`-n át: ez a modul kliens-komponensekbe is kerül (a menü-szerkesztő), és a teljes
// `berlo` a cégadatot is behúzná. A `siteMap` és a `NAV_SEAT_LIMIT` itt re-export — az importálók
// egy helyről olvasnak, a tábla egy helyen áll.
//
// ⚠ Az import RELATÍV és KITERJESZTÉSES: a `check:sitemap`, `check:seo`, `lastmod` és a
// `nav:generate` Node-ból (`--experimental-strip-types`) tölti ezt a modult, ami a `@/`-t
// nem oldja fel.

import { NAV_SEAT_LIMIT as PLAFON, siteMap as TABLA } from '../tenant/site-map.ts';

/** How a node participates in the site. Encodes intent, not just flags. */
export type NodeRole =
  /** Reachable from the main nav bar. */
  | 'nav'
  /** Indexed and linked, but not a top-level nav entry (the fan-out layer). */
  | 'fanout'
  /** A child of a nav entry — reached through a dropdown or its parent page. */
  | 'deep'
  /**
   * Linked from the footer only. Egy külön role, nem `fanout`, mert a kettő NEM
   * ugyanaz a döntés: a fanout azt mondja, „indexelt, de nincs menüben", a footer
   * azt, hogy „hol van rá link". A 2026-08-27-i átterv négy tételt vett ki a
   * fejlécből, és ha ezek `fanout`-ra váltanak, egy hét múlva senki nem tudja
   * megmondani, hogy szándékosan a láblécben vannak-e, vagy egyszerűen lelinkeletlenek.
   */
  | 'footer'
  /** Deliberately unlisted: no nav link, no sitemap entry, noindex. */
  | 'unlisted';

export type SiteNode = {
  /**
   * Canonical, locale-agnostic path WITHOUT a trailing slash ('/' for the home
   * page). This matches what next-intl's `usePathname()` returns, so nav
   * highlighting can compare against it directly. The trailing-slash URL form
   * (the project runs `trailingSlash: true`) is produced by `urlFor()`.
   */
  path: string;
  role: NodeRole;
  /** Key under `nav.*` in messages/*.json. Required for 'nav' and 'deep'. */
  navKey?: string;
  /** May crawlers index it. */
  index: boolean;
  /** Sitemap priority. Omitted nodes get the Next default. */
  priority?: number;
  /** Parent node path, for 'deep' nodes. */
  parent?: string;
  /**
   * Why this node is not indexed. REQUIRED when `index` is false — an
   * unexplained exclusion and a forgotten route look identical from outside,
   * and the next round re-derives the same question.
   */
  unindexedReason?: string;
  /**
   * The route has a dynamic segment; its concrete URLs are enumerated in
   * `sitemap.xml/route.ts` from the underlying collection, not from this file.
   */
  dynamic?: boolean;
  /** The route lives outside the `[locale]` segment (no /en counterpart). */
  localeless?: boolean;
  /**
   * Hungarian only — the EN URL genuinely 404s, so the sitemap must not
   * advertise it. (The kamara route emits `generateStaticParams` for `hu`
   * alone, with `dynamicParams` off, because no EN campaign page ever existed.)
   */
  huOnly?: boolean;
  /**
   * Extra files whose git history counts as this route's content history, on
   * top of its own `page.tsx` — data modules, mostly. Feeds the sitemap's
   * `lastmod`; see src/lib/lastModified.ts for what is deliberately NOT here.
   */
  contentPaths?: string[];
  /**
   * A route that answers this one at a new address. A 308 permanent redirect
   * lives in `next.config.ts` for every node that carries this field, and the
   * old `page.tsx` stays on disk until its content has been migrated — the
   * redirect is what makes it unreachable, not a deletion.
   */
  redirectTo?: string;
  /**
   * The redirect target exists in Hungarian only (`tenant-extension-gaps` D3): the `/en/` source then goes
   * to the Hungarian target instead of an `/en/` address that 404s. Only with `redirectTo`; the build stops otherwise.
   */
  redirectHuOnly?: true;
  /**
   * A KNOWN, DATED violation of a site-architecture rule, with the task that
   * resolves it. The gate reports these as warnings rather than failures — but
   * it does report them, every run, by name. A waiver with no `task` is not a
   * waiver, it is a hidden bug.
   */
  waiver?: { rule: string; task: string; since: string; why: string };
};

export const siteMap: SiteNode[] = TABLA;

/** A fejléc-sáv plafonja — a bérlő döntése (l. `src/tenant/site-map.ts`). */
export const NAV_SEAT_LIMIT: number = PLAFON;

/** The locales a node exists in: a `huOnly` node in Hungarian only, every other path in all of them. */
export function nodeLocales<L extends string>(node: SiteNode | undefined, locales: readonly L[]): L[] {
  return node?.huOnly ? locales.filter((l) => l === 'hu') : [...locales];
}

/**
 * The `huOnly` pages with no published document in the other language: from them the header's language switch leads to
 * that language's home page. A `dynamic` node is listed by its pattern (`/x/[slug]`): match with `isSingleLanguage`.
 */
export function huOnlyPaths(publishedElsewhere: ReadonlySet<string>, nodes: readonly SiteNode[] = siteMap): string[] {
  return nodes.filter((n) => n.huOnly && !publishedElsewhere.has(n.path)).map((n) => n.path);
}

/** Does a concrete path fit a route pattern: `[x]` one segment, `[...x]` one or more, `[[...x]]` any number. */
function fitsPattern(pattern: string, path: string): boolean {
  const want = pattern.split('/');
  const have = path.split('/');
  for (const [i, seg] of want.entries()) {
    if (seg.startsWith('[[...')) return true;
    if (seg.startsWith('[...')) return have.length > i;
    if (seg.startsWith('[') ? !have[i] : seg !== have[i]) return false;
  }
  return have.length === want.length;
}

/**
 * Is the current path in the header's single-language list (`huOnlyPaths` and the store pages)? A pattern entry covers
 * the dynamic node's concrete pages; a path with a node of its own is decided by that node alone, as its route wins.
 */
export function isSingleLanguage(path: string, singles: readonly string[], nodes: readonly SiteNode[] = siteMap): boolean {
  if (singles.includes(path)) return true;
  if (nodes.some((n) => n.path === path)) return false;
  return singles.some((p) => p.includes('[') && fitsPattern(p, path));
}

/** `nodeLocales` for a concrete path: a page of a `dynamic` `huOnly` node is in Hungarian only too. */
export function pathLocales<L extends string>(path: string, locales: readonly L[], nodes: readonly SiteNode[] = siteMap): L[] {
  const huOnly = isSingleLanguage(path, huOnlyPaths(new Set(), nodes), nodes);
  return huOnly ? locales.filter((l) => l === 'hu') : [...locales];
}

export function nodeFor(path: string): SiteNode | undefined {
  return siteMap.find((n) => n.path === path);
}

/**
 * URL form for a node path in a locale. The project runs `trailingSlash: true`
 * and the default locale (hu) is served at the root, so:
 *   ('/megoldasok', 'hu') → '/megoldasok/'
 *   ('/megoldasok', 'en') → '/en/megoldasok/'
 *   ('/', 'en')           → '/en/'
 */
export function urlFor(path: string, locale: 'hu' | 'en'): string {
  // design-import-complete 3.2: a section target (`/#kalkulator`, `/rolunk#ar`) keeps its anchor AFTER the page's URL.
  const hash = path.indexOf('#');
  if (hash !== -1) return urlFor(path.slice(0, hash) || '/', locale) + path.slice(hash);
  // A `hu` az előtag nélküli alapnyelv (a `berlo.json` leírója az első nyelvnek `hu`-t ír elő).
  const prefix = locale === 'hu' ? '' : `/${locale}`;
  if (path === '/') return prefix === '' ? '/' : `${prefix}/`;
  return `${prefix}${path}/`;
}

/** Every indexable static node — the sitemap's backbone. */
export const indexableStaticNodes = siteMap.filter((n) => n.index && !n.dynamic);

/**
 * A régi útvonalak és az őket felváltó lap. A `next.config.ts` ebből építi a 308
 * permanent redirect listát, tehát az átirányítás és az indoklása EGY helyen áll:
 * a node mondja meg, hova megy és miért, a config csak legenerálja.
 */
export const redirectedNodes = siteMap.filter(
  (n): n is SiteNode & { redirectTo: string } => typeof n.redirectTo === 'string',
);

/** Waivers currently in force. The gate prints these on every run. */
export const activeWaivers = siteMap.filter((n) => n.waiver);
