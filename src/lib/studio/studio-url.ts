import { storePathOf } from '../blocks/document-key.ts';
import { TAB_KULCS, type StudioTab } from './studio-tab.ts';

/**
 * Full Studio view links for tool answers: the Studio host is not the site host (`/studio/` on the
 * site is a 404), so an answer that names a Studio view carries its whole address, and the person's Claude can hand
 * it over as a link. `origin` is the MCP request's own origin (`feltoltesEredet`), which is the Studio's host.
 */
const base = (origin: string): string => `${origin.replace(/\/+$/, '')}/studio/`;

/** A Studio tab in the pane's agent mode (`indulas`, `keret`). */
export function studioTabUrl(origin: string, tab: StudioTab): string {
  return `${origin.replace(/\/+$/, '')}/studio?${TAB_KULCS}=${tab}&mod=agent`;
}

/** The Studio itself, where no view can be named. */
export function studioHomeUrl(origin: string): string {
  return base(origin);
}

/** The Studio's agent view, where no page or article is named. */
export function studioAgentUrl(origin: string): string {
  return `${base(origin)}?mod=agent`;
}

/** The article view in the pane's agent mode. */
export function articleViewUrl(origin: string, slug: string): string {
  return `${base(origin)}?cikk=${encodeURIComponent(slug)}&mod=agent`;
}

/** A page's view in the pane's agent mode; `path` is the public path (`/teli-faultetes`). */
export function pageViewUrl(origin: string, path: string): string {
  return `${base(origin)}?lap=${encodeURIComponent(storePathOf(path))}&mod=agent`;
}
