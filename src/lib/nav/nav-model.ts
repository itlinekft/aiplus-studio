import { HORGONY_RE } from '../oldal-keret/keret.ts';
import { siteMap, type SiteNode } from '../site-map.ts';

// A NAV-MODELL — a nav-dokumentum típusai, validátora és a menü-származtatás, `node:fs` NÉLKÜL
// (`studio-menu-structure` 3.2). ⚠ Azért külön fájl: a Studio menü-szerkesztője kliens-komponens,
// és a `menu-ops` → `nav-document` import a `node:fs`-t a böngésző-csomagba húzta (mérve: 500 a
// /studio/-n). A fájl-olvasó `loadNavDocument` a `nav-document.ts`-ben marad, ami ezt re-exportálja.

export type NavEntry = {
  /**
   * Kanonikus, nyelv-független útvonal — ugyanaz az alak, mint a `SiteNode.path`
   * (záró per-jel nélkül, a gyökér `'/'`). Az URL-alakot az `urlFor()` állítja elő.
   *
   * ⚠ HIÁNYZIK, ha az entry `planned` — a tervezett menüpontnak nincs lapja, és
   * épp ez a lényege (D2). Egy `href`-fel bíró tervezett entry ellentmondás.
   */
  href?: string;
  /** A felirat EBBEN a nyelvben. A nyelvet a fájlnév mondja meg, nem egy mező. */
  label: string;
  /**
   * A lenyíló fejében álló „összes" elem felirata. Csak ott van, ahol az entry-nek
   * gyereke van. A régi `nav.<navKey>All` üzenetkulcs helyett — az is menü-felirat.
   */
  allLabel?: string;
  /**
   * A MENÜBELI szülő útvonala, nem az URL-szülőé. A `/kinek-nem-valo` a
   * `/hogyan-dolgozunk` lenyílójában ül, miközben az útvonala a gyökérben marad.
   */
  parent?: string;
  /** Sorrend a testvérek között. Kisebb előbb. */
  order: number;
  /** Nincs még lapja: látható jelöléssel jelenik meg, `<a>` NÉLKÜL (D2). */
  planned?: true;
};

export type NavDocument = { entries: NavEntry[] };

/**
 * How many levels the live menu shows: a top entry and its child. One constant of the menu module, like
 * `NAV_SEAT_LIMIT` in `site-map.ts`: a deeper menu needs a new header design, so it is not a per-firm setting.
 */
export const MENU_DEPTH_LIMIT = 2;

/**
 * A menu target split at `#` — `design-import-complete` 3.1, D4. `/#kalkulator` → `{ ut: '/', blokk: 'kalkulator' }`;
 * a plain path has `blokk: null`. A section target points to a block of a page document.
 */
export function horgonyBontas(href: string): { readonly ut: string; readonly blokk: string | null } {
  const i = href.indexOf('#');
  return i < 0 ? { ut: href, blokk: null } : { ut: href.slice(0, i) || '/', blokk: href.slice(i + 1) };
}

/** Egy kész menütétel: a dokumentum alakja + a kódból jövő csomópont. */
export type MenuItem = {
  /** `undefined` a tervezett tételnél — nincs hova mutatnia. */
  href?: string;
  label: string;
  allLabel?: string;
  /** A kanonikus útvonal, amin az aktív-állapot illeszkedik. Tervezettnél nincs. */
  match?: string;
  planned: boolean;
  children: MenuItem[];
};



/**
 * VALIDÁL — és DOB, ha a dokumentum törött.
 *
 * Nem „elnéző olvasás": egy hiányzó `label` vagy egy `href`-fel bíró tervezett entry
 * programozói hiba, és némán rossz menüt adna. A kapu a FÁT méri, ez a FUTÁST —
 * ugyanaz a kettősség, amit a `validatePage` fejléce indokol.
 *
 * `{ tolerant: true }` is the READ path (the header, the sitemap, the Studio's readers): the depth limit and the parent
 * cycle are checked only on the write paths, so a document stored before the limit existed (or hand-edited) still
 * renders — `menuFor`/`menuRank` stop at `MENU_DEPTH_LIMIT` and never reach a cycle.
 */
export function validateNavDocument(doc: unknown, where: string, opts: { tolerant?: true } = {}): NavDocument {
  if (!doc || typeof doc !== 'object' || !Array.isArray((doc as NavDocument).entries)) {
    throw new Error(`[nav] ${where}: a dokumentumnak 'entries' tömböt kell vinnie.`);
  }
  const entries = (doc as NavDocument).entries;
  const seen = new Set<string>();

  for (const [i, e] of entries.entries()) {
    const at = `${where} #${i}`;
    if (typeof e.label !== 'string' || e.label.trim() === '') {
      throw new Error(`[nav] ${at}: hiányzó vagy üres 'label'.`);
    }
    if (typeof e.order !== 'number' || !Number.isFinite(e.order)) {
      throw new Error(`[nav] ${at} (${e.label}): az 'order' szám kell legyen.`);
    }
    if (e.planned === true) {
      if (e.href !== undefined) {
        throw new Error(
          `[nav] ${at} (${e.label}): tervezett menüpontnak NEM lehet 'href'-je — ` +
            `épp az a lényege, hogy nincs még lapja (D2).`,
        );
      }
    } else if (typeof e.href !== 'string' || !e.href.startsWith('/')) {
      throw new Error(`[nav] ${at} (${e.label}): a 'href' '/'-rel kezdődő útvonal kell legyen.`);
    } else if (e.href.includes('#') && !HORGONY_RE.test(horgonyBontas(e.href).blokk ?? '')) {
      throw new Error(`[nav] ${at} (${e.label}): a(z) ${e.href} célban a „#” után egy blokk azonosítója kell (betű, szám, - és _).`);
    }
    if (e.href !== undefined) {
      if (seen.has(e.href)) throw new Error(`[nav] ${at}: duplikált 'href' — ${e.href}`);
      seen.add(e.href);
    }
  }

  // A szülőnek léteznie kell a dokumentumban. Enélkül egy elgépelt `parent` némán
  // eltüntetné a menüpontot: nem lenne se legfelső szintű, se gyerek.
  for (const e of entries) {
    if (e.parent !== undefined && !seen.has(e.parent)) {
      throw new Error(
        `[nav] ${where}: a(z) '${e.label}' szülője '${e.parent}', ami nincs a dokumentumban.`,
      );
    }
  }

  if (opts.tolerant !== true) checkMenuDepth(entries, where);
  return { entries };
}

/** A parent cycle or a too-deep entry in a nav document; the writers turn it into a person-facing refusal. */
export class MenuDepthError extends Error {
  readonly label: string;
  /** `cycle`: the entry is its own ancestor; `depth`: it sits below `MENU_DEPTH_LIMIT`. */
  readonly kind: 'cycle' | 'depth';
  constructor(message: string, label: string, kind: 'cycle' | 'depth' = 'depth') {
    super(message);
    this.label = label;
    this.kind = kind;
  }
}

/**
 * A parent chain must end at a top entry (no cycle) and stay within the depth limit — a WRITE-path check. Parents are
 * hrefs, so a planned entry (no href) is never a parent. The cycle check runs first: it also bounds the walk.
 */
export function checkMenuDepth(entries: readonly NavEntry[], where: string, only?: (e: NavEntry) => boolean): void {
  const byHref = new Map<string, NavEntry>();
  for (const e of entries) if (e.href !== undefined) byHref.set(e.href, e);
  for (const e of entries) {
    if (only !== undefined && !only(e)) continue;
    const chain = new Set<string>(e.href !== undefined ? [e.href] : []);
    let depth = 1;
    for (let cur: NavEntry | undefined = e; cur?.parent !== undefined; cur = byHref.get(cur.parent)) {
      if (chain.has(cur.parent)) {
        throw new MenuDepthError(`[nav] ${where}: '${e.label}' is its own ancestor (parent cycle at '${cur.parent}').`, e.label, 'cycle');
      }
      chain.add(cur.parent);
      depth += 1;
    }
    if (depth > MENU_DEPTH_LIMIT) {
      throw new MenuDepthError(`[nav] ${where}: '${e.label}' is at level ${depth}; the menu has at most ${MENU_DEPTH_LIMIT} levels.`, e.label);
    }
  }
}

/** Beolvassa és validálja EGY nyelv nav-dokumentumát. */
/**
 * A nav-dokumentum a LEMEZRŐL.
 *
 * ⚠⚠ **EZ MÁR NEM A PRODUKCIÓS ÚT — 2026-09-24 óta.** A `Header`, a `Footer`, a
 * `sitemap` és az `llms.txt` a TÁR-SZERZŐDÉSEN olvas (`nav-read.ts`
 * `readNavDocument()`), ahogy a `content-store-activation` 3.3 előírja. Ennek a
 * függvénynek MA EGYETLEN produkciós hívója sincs.
 *
 * Miért maradt mégis, szemben a `blocks/load.ts`-szel, ami kiesett: a nav SELFTESTJEI
 * (`nav-document.test.ts`, `menu-ops.test.ts` — 11 hívás) SZINKRON módon a REPÓBELI
 * fát mérik a `siteMap` ellen, és épp a repóbeli fáról szólnak. A 0.3 döntés óta az a
 * fa KARBANTARTOTT TÜKÖR, amit a `check:content-mirror` hash-szinten a tárhoz köt —
 * tehát amit ezek a tesztek olvasnak, az bizonyítottan a tár tartalma.
 *
 * ⚠ Aki produkciós kódból hívná: NE. A `readNavDocument()` a szerződéses út, és a
 * követelmény („a produkciós kód MUST NOT olvasson dokumentumot közvetlen
 * fájlrendszer-hívással") rá is vonatkozik.
 */

const byOrder = (a: NavEntry, b: NavEntry) => a.order - b.order;

/** A csomópont szerepe a KÓDBÓL. `undefined`, ha az entry tervezett. */
const nodeOf = (e: NavEntry): SiteNode | undefined =>
  e.href === undefined ? undefined : siteMap.find((n) => n.path === e.href);

/**
 * A menü egy felszínre (`nav` = fejléc-sáv, `footer` = lábléc), kész alakban.
 *
 * A szűrés a KÓDBELI `role`-ra megy, a sorrend és a felirat a DOKUMENTUMBÓL — ez a
 * D1 szétválasztása, működés közben. A tervezett tételek a fejléc-sávban jelennek
 * meg (nincs csomópontjuk, tehát nincs role-juk), a láblécben nem.
 */
export type MenuOpciok = {
  /**
   * ÉL-E egy TÁR-LAP (`studio-page-create` D4). A lap-táblában nem szereplő, csak a tárban
   * létező lapra mutató menüpont csak akkor kap linket, ha a lap publikált — különben
   * „tervezett"-ként, link nélkül jelenik meg (nem 404-re mutat). Nélküle (selftestek, kapuk)
   * minden tár-lapot élőnek veszünk.
   */
  elo?: (href: string) => boolean;
};

export function menuFor(doc: NavDocument, surface: 'nav' | 'footer', opciok: MenuOpciok = {}): MenuItem[] {
  const tops = doc.entries.filter((e) => e.parent === undefined).sort(byOrder);
  /** Tár-lap: van `href`-je, de nincs lap-tábla-csomópontja. */
  const tarLap = (e: NavEntry) => e.href !== undefined && nodeOf(e) === undefined;
  /** Tervezett-e — a dokumentum szerint, VAGY mert egy nem publikált tár-lapra mutat. */
  const tervezett = (e: NavEntry) =>
    e.planned === true || (tarLap(e) && opciok.elo !== undefined && !opciok.elo(e.href!));
  /**
   * A section entry whose page is not published, or whose block is gone from the published document, is LEFT OUT
   * (`design-import-complete` 3.2): a „planned" look would promise a section that does not exist.
   */
  const rejtettHorgony = (e: NavEntry) => e.href !== undefined && e.href.includes('#') && opciok.elo !== undefined && !opciok.elo(e.href);

  /**
   * One entry with its children, recursively down to `MENU_DEPTH_LIMIT` levels. The planned and hidden-anchor rules
   * apply at every level. A planned entry without an `href` cannot be a parent (parents are hrefs), so it has no
   * children — the old filter on `c.parent === undefined` would have handed it every top entry.
   */
  const build = (e: NavEntry, depth: number): MenuItem => {
    const planned = tervezett(e);
    const children: MenuItem[] =
      depth >= MENU_DEPTH_LIMIT || e.href === undefined
        ? []
        : doc.entries
            .filter((c) => c.parent === e.href && !rejtettHorgony(c))
            .sort(byOrder)
            .map((c) => build(c, depth + 1));
    return {
      href: planned ? undefined : e.href,
      label: e.label,
      // The drop-down's first row links to the parent page. It reads the entry's own name unless an `allLabel` is stored
      // (box 55: no writer copies the label into it), so the row is never empty and follows a rename.
      allLabel: children.length > 0 ? (e.allLabel ?? e.label) : undefined,
      match: planned ? undefined : e.href,
      planned,
      children,
    };
  };

  const items: MenuItem[] = [];
  for (const e of tops) {
    if (rejtettHorgony(e)) continue;
    const node = nodeOf(e);
    const planned = tervezett(e);
    // ⚠ A tár-lap szerepe a FEJLÉC: a szerkesztő kifejezetten a menübe tette, és a lap-táblában
    // nincs `role`-ja, ami mást mondana. Enélkül a Studióban létrehozott lap menüpontja némán
    // eltűnne a fejlécből.
    const role = node?.role ?? (tarLap(e) ? 'nav' : undefined);
    // A tervezett tétel csak a fejlécbe kerül: a láblécnek nincs „majd lesz" alakja.
    if (planned ? surface !== 'nav' : role !== surface) continue;

    items.push(build(e, 1));
  }
  return items;
}

/**
 * A menü sorrendje RANGKÉNT: útvonal → sorszám, mélységi bejárásban
 * (legfelső szintű tétel, majd rögtön a gyerekei, majd a következő tétel).
 *
 * Ez az, amivel a GÉPI felszínek (sitemap, llms.txt) a menü sorrendjét követik —
 * `menu-and-page-lifecycle` 1.7, `seo-metadata` „Complete sitemap coverage".
 *
 * ⚠ A RANG NEM DÖNT TAGSÁGRÓL. Hogy egy lap BENNE van-e a sitemapben, azt az
 * `index` mező dönti el, ami KÓDBAN marad (D1). Ez a függvény csak SORRENDEZ.
 * A követelmény pont ezt mondja ki: „a sitemap tartalma ugyanaz marad, csak a
 * sorrend követi a dokumentumot" — a menü átrendezése tehát nem tud lapot
 * kirakni vagy behozni.
 *
 * A tervezett tételek nem kapnak rangot: nincs `href`-jük, és nincs csomópontjuk.
 */
export function menuRank(doc: NavDocument): Map<string, number> {
  const rank = new Map<string, number>();
  let i = 0;
  // Depth-first down to `MENU_DEPTH_LIMIT` levels: an entry, then at once its children, each with its own.
  const walk = (e: NavEntry, depth: number): void => {
    if (e.href === undefined) return;
    rank.set(e.href, i++);
    if (depth >= MENU_DEPTH_LIMIT) return;
    for (const child of doc.entries.filter((c) => c.parent === e.href).sort(byOrder)) walk(child, depth + 1);
  };
  for (const top of doc.entries.filter((e) => e.parent === undefined).sort(byOrder)) walk(top, 1);
  return rank;
}

/**
 * Egy lista a MENÜ sorrendjében.
 *
 * ⚠ A menüben NEM szereplő elemek a végére kerülnek, EGYMÁS KÖZÖTT az eredeti
 * sorrendben. Ez nem részletkérdés: az indexelhető csomópontok jóval többen vannak,
 * mint a menüpontok (mérve: 31 csomópont, 21 menüpont), tehát a többség sorsa épp
 * ez a szabály. A rendezés STABIL — azonos rangú elemek nem cserélnek helyet.
 */
export function sortByMenu<T>(
  items: readonly T[],
  pathOf: (item: T) => string,
  doc: NavDocument,
): T[] {
  const rank = menuRank(doc);
  return items
    .map((item, i) => ({ item, i, r: rank.get(pathOf(item)) ?? Number.POSITIVE_INFINITY }))
    .sort((a, b) => (a.r === b.r ? a.i - b.i : a.r - b.r))
    .map((x) => x.item);
}
