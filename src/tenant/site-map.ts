/**
 * A bérlő lap-táblája (renderelve: `berlo:init`). A kód-route-ok node-jai; a tár lapjait
 * (`[...rest]`) a mag a tárból sorolja, a menüt a tár nav-dokumentuma adja.
 */
import type { SiteNode } from '../lib/site-map.ts';

export const siteMap: SiteNode[] = [
  { path: '/', role: 'nav', contentPaths: [], index: true, priority: 1 },
  { path: '/mcp', role: 'fanout', index: true, priority: 0.5 },
  { path: '/articles/[slug]', role: 'fanout', index: true, dynamic: true, localeless: true },
];

/** A fejléc-sáv plafonja. */
export const NAV_SEAT_LIMIT = 6;
