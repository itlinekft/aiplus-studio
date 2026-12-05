/**
 * A NYILVÁNOS LAPOK TAGSÁGA — `store-page-catch-all` D6: a TÁR a tárbeli lapok tagsága, a
 * `siteMap` a kódban élő lapoké és az indexelési jelzők táblája.
 *
 * A sitemap és az `llms.txt` EZT kérdezi, hogy a két gépi kimenet ugyanazt a halmazt hirdesse.
 *   · kódban élő lap: az `indexableStaticNodes` azon csomópontja, aminek NINCS tárbeli dokumentuma;
 *   · tárbeli lap: minden nyelven, ahol PUBLIKÁLT dokumentuma van — kódváltozás nélkül bekerül;
 *     ha a `siteMap`-ben van csomópontja és az nem indexelhető, kimarad (a mai jelző-szerep).
 * A sorrend a menüé (`sortByMenu`), mint eddig.
 */
import { routing, type Locale } from '../i18n/routing.ts';
import { indexableStaticNodes, nodeFor, nodeLocales, type SiteNode } from './site-map.ts';
import { sortByMenu } from './nav/nav-model.ts';
import { readNavDocument } from './nav/nav-read.ts';
import { readArchivedPagePaths, readPublishedPagePaths, readStorePagePaths } from './blocks/read.ts';
import { ROUTE_HOSTED, publicPathOf } from './blocks/document-key.ts';

/**
 * The public paths of the OPTIONAL route-hosted documents (`mcp` → `/mcp`): the person may withdraw or archive them, and
 * their route answers 404 without one. The home page's document is required (its route stops the build without it, and
 * the lifecycle refuses removing it), so its code-page fallback is left as it was.
 */
const OPTIONAL_ROUTE_PATHS: ReadonlySet<string> = new Set(
  Object.entries(ROUTE_HOSTED)
    .filter(([doc]) => doc !== 'landing')
    .map(([, pub]) => pub),
);

export type NyilvanosLap = {
  path: string;
  /** A `siteMap` csomópontja, ha van — `priority`, jelzők. */
  node: SiteNode | undefined;
  /** A nyelvek, amelyeken a lap a látogatónak elérhető. */
  locales: Locale[];
  tarbeli: boolean;
};

export async function nyilvanosLapok(menuNyelv: Locale = routing.defaultLocale): Promise<NyilvanosLap[]> {
  // `publicPathOf`: a főoldal tár-útja `landing`, a nyilvános útja `/` (`landing-page-blocks` 3.3).
  const tar = new Set((await readStorePagePaths()).map(publicPathOf));
  const publikalt = new Map<Locale, Set<string>>();
  for (const l of routing.locales) publikalt.set(l, new Set((await readPublishedPagePaths(l)).map(publicPathOf)));

  /*
   * ⚠⚠ AZ ARCHÍVUM KIZÁRÁSA A KÓDLAP-VISSZAESÉSBŐL — MÉRT hiba javítása, 2026-09-27.
   *
   * A kódban élő lap jelzése az, hogy a csomópontnak NINCS tár-dokumentuma. Archiválás után
   * pontosan ez áll elő — a `megoldasok/gyartoszoftver` archiválva KÓDLAPKÉNT jött vissza a
   * sitemapbe, holott a catch-all route 404-et ad rá (az a `readPublishedPagePaths`-t kérdezi).
   * Egy sitemap, ami 404-re mutató URL-t hirdet, rosszabb a hiányzó bejegyzésnél.
   *
   * ⚠ Ez az EGY olvasó, amire a D2 „az előtag magától kiejt" érve nem állt: a soroló olvasók a
   * `pages/`-t listázzák, ez viszont a HIÁNYBÓL következtet. A 2.7 selftest mérte, nem az érv.
   */
  const archivalt = new Set((await readArchivedPagePaths()).map(publicPathOf));

  return tagsagBol({ tar, publikalt, archivalt, nav: await readNavDocument(menuNyelv) });
}

/**
 * A TAGSÁG SZABÁLYA, tár-olvasás nélkül — `port-audits` 2.2.
 *
 * ⚠ KIEMELVE, NEM MÁSOLVA: az `audit_ai_readiness` ugyanezt a szabályt méri a saját (paraméter)
 * tárán. Egy második példány pontosan az a sodródás volna, ami ellen ez a modul létezik: a sitemap
 * egyet hirdetne, az audit mást mérne. A bemenet nyilvános utakban (`publicPathOf` után).
 */
export function tagsagBol(be: {
  tar: ReadonlySet<string>;
  publikalt: ReadonlyMap<Locale, ReadonlySet<string>>;
  archivalt: ReadonlySet<string>;
  nav: Parameters<typeof sortByMenu>[2];
  /** The indexable code pages; a test passes its own. */
  codeNodes?: readonly SiteNode[];
}): NyilvanosLap[] {
  const { tar, publikalt, archivalt } = be;
  const kod: NyilvanosLap[] = (be.codeNodes ?? indexableStaticNodes)
    // An optional route-hosted page (`/mcp`) is a page only while its document is published: with the document missing
    // it is no code page either (a store with no `mcp` document).
    .filter((n) => !tar.has(n.path) && !archivalt.has(n.path) && !OPTIONAL_ROUTE_PATHS.has(n.path))
    .map((n) => ({ path: n.path, node: n, locales: nodeLocales(n, routing.locales), tarbeli: false }));

  const tarbeli: NyilvanosLap[] = [...tar].flatMap((path) => {
    const node = nodeFor(path);
    if (node !== undefined && !node.index) return [];
    const locales = routing.locales.filter((l) => publikalt.get(l)?.has(path) === true);
    return locales.length === 0 ? [] : [{ path, node, locales, tarbeli: true }];
  });

  return sortByMenu([...kod, ...tarbeli], (l) => l.path, be.nav);
}
