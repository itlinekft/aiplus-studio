/**
 * THE AGENT VIEW'S „+ Új lap” FORM, AS PURE FUNCTIONS — `studio-ui-gaps` D9, D10.
 *
 * The component (`new-page-form.tsx`) is a client file, so this module imports only types and the dependency-free
 * `studio-tab.ts`: it is unit tested without React and never reaches a server module.
 *
 * The two starts go through the doors the MCP tools use:
 *   - from a layout: `create_page` (`lapLetrehozAjtonAction`) with an empty-texts copy and the title as the header title;
 *   - empty: `create_page_template` (`sablonLetrehozAjtonAction`) on `l4-content` with every source block dropped and
 *     one empty `content-section`, so the page validates and has one place to write into.
 * Both need a source page; with no page on the site neither start is possible (`newPageRequest` gives `null`).
 */
import type { MenuMuvelet } from './menu-muvelet.ts';
import { menuTervUrl } from './studio-tab.ts';

/** The template of an empty page, and the one block it starts with. */
export const EMPTY_PAGE_TEMPLATE = 'l4-content';
export const EMPTY_PAGE_SECTION_ID = 'section-1';

export type NewPageStart = 'layout' | 'empty';

/** Where the new page goes in the menu: nowhere, the top level, or under a top-level entry (by its href). */
export type NewPageMenuPlace = { kind: 'none' } | { kind: 'top' } | { kind: 'under'; parentHref: string };

export type NewPageForm = {
  title: string;
  /** The page path as the person typed or accepted it (no leading slash needed). */
  path: string;
  start: NewPageStart;
  /** The page whose layout is taken (the select); empty / unknown → the first page of `pages`. */
  sourcePath: string;
  /** The site's page paths. */
  pages: readonly string[];
  menu: NewPageMenuPlace;
};

/** One address segment from a title: lower-case, accents folded, anything else a hyphen. */
export function pathFromTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const cleanPath = (path: string): string => path.trim().replace(/^\/+|\/+$/g, '');

/** The source page of both starts: the chosen one if the site has it, else the first page; `null` with no page. */
export function sourcePage(form: Pick<NewPageForm, 'sourcePath' | 'pages'>): string | null {
  if (form.pages.length === 0) return null;
  return form.pages.includes(form.sourcePath) ? form.sourcePath : form.pages[0]!;
}

export type NewPageRequest =
  | {
      start: 'layout';
      source: string;
      path: string;
      /** The `lapLetrehozAjtonAction` options. */
      options: { uresSzovegekkel: true; mezok: { 'header/title': string } };
    }
  | {
      start: 'empty';
      source: string;
      path: string;
      template: typeof EMPTY_PAGE_TEMPLATE;
      /** The `sablonLetrehozAjtonAction` options. */
      options: {
        uresSzovegekkel: true;
        eltres: { elhagy: string[]; felvesz: { type: 'content-section'; id: typeof EMPTY_PAGE_SECTION_ID }[] };
        fields: { 'header/title': string };
      };
    };

/**
 * The door call for the form, or `null` when the site has no page to start from.
 * For the empty start `sourceBlockIds` are the source page's block ids (from `lapSzerkezetAjtonAction`): all are dropped.
 */
export function newPageRequest(form: NewPageForm, sourceBlockIds: readonly string[] = []): NewPageRequest | null {
  const source = sourcePage(form);
  if (source === null) return null;
  const title = form.title.trim();
  const path = cleanPath(form.path);
  if (form.start === 'layout') {
    return { start: 'layout', source, path, options: { uresSzovegekkel: true, mezok: { 'header/title': title } } };
  }
  return {
    start: 'empty',
    source,
    path,
    template: EMPTY_PAGE_TEMPLATE,
    options: {
      uresSzovegekkel: true,
      eltres: { elhagy: [...sourceBlockIds], felvesz: [{ type: 'content-section', id: EMPTY_PAGE_SECTION_ID }] },
      fields: { 'header/title': title },
    },
  };
}

/** What the menu needs of an entry to offer it as a parent. */
export type MenuParentCandidate = { href?: string; label: string; parent?: string; planned?: boolean };

/** The places under which a page can go: top-level entries that have an address (a planned entry has none). */
export function menuParentOptions(entries: readonly MenuParentCandidate[]): { href: string; label: string }[] {
  return entries
    .filter((e) => e.parent === undefined && e.planned !== true && typeof e.href === 'string' && e.href !== '')
    .map((e) => ({ href: e.href!, label: e.label }));
}

/** The one `beszur` of the chosen menu place, or none; the title is the label (`edit_menu` sets it in every locale). */
export function menuPlanOps(form: Pick<NewPageForm, 'title' | 'path' | 'menu'>): MenuMuvelet[] {
  if (form.menu.kind === 'none') return [];
  return [
    {
      fajta: 'beszur',
      szulo: form.menu.kind === 'under' ? form.menu.parentHref : null,
      label: form.title.trim(),
      href: `/${cleanPath(form.path)}`,
    },
  ];
}

/** The agent-view link that opens a page, under the Studio's locale prefix (`''` or `/en`). */
export function studioPathFor(localePrefix: string, path: string): string {
  const prefix = localePrefix.replace(/\/+$/, '');
  return `${prefix}/studio/?lap=${encodeURIComponent(cleanPath(path))}&mod=agent`;
}

/** Where the browser goes after the page exists: the pre-filled menu plan with a menu place, else the page. */
export function afterCreateUrl(localePrefix: string, form: Pick<NewPageForm, 'title' | 'path' | 'menu'>): string {
  const ops = menuPlanOps(form);
  return ops.length > 0 ? menuTervUrl(localePrefix, ops) : studioPathFor(localePrefix, form.path);
}

/** A page and the locales it lacks (the page passes them, as the full view's `lapNyelvei` does). */
export type PageLocales = { path: string; missing: readonly string[] };

/** The pages that lack at least one of `locales` (the non-base locales), each with only those missing ones. */
export function pagesMissingLocale(pages: readonly PageLocales[], locales: readonly string[]): { path: string; missing: string[] }[] {
  return pages
    .map((p) => ({ path: p.path, missing: p.missing.filter((l) => locales.includes(l)) }))
    .filter((p) => p.missing.length > 0);
}
