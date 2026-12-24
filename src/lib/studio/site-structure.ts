/**
 * AZ OLDAL SZERKEZETE GÉPEN OLVASVA — `site-structure-and-menu` 2.1 (design D7).
 *
 * A referencia-Studio `getSiteStructure`-jének ALAKJA (a referencia-repó `src/lib/studio/site-structure.ts`): menü
 * (fa, statisztika, `insertTargets`), lapok állapottal, layout-családok minta-lappal, cikkek, `drift`,
 * `notes`. A `get_site_structure` MCP-tool ezt adja; a referencia-Studio `studio-navigacio` skillje szerint
 * „mutasd a menüt" → ez, NEM navigáció (a szerkesztő nézete nem mozdul).
 *
 * ⚠ ELTÉRÉSEK A REFERENCIA-STUDIÓTÓL, és miért:
 * - `drift` „oldal-elerhetetlen": a referencia-Studio minden MENÜN KÍVÜLI lapot jelez; itt sok lap
 *   szándékosan legördülőből, kártyából, linkből érhető el. Itt az a sodródás, amire SEMMI nem mutat
 *   (menü, élő lap, lap-tábla) — ugyanaz a mérce, mint az élesítés figyelmeztetéséé (`elerhetoseg.ts`).
 * - a cikkeknek nincs menü-célpontja (`menuTarget`) — a referencia-Studio funkciója, itt nem létezik.
 * - a lapoknál `forras`: `tar` (dokumentum) vagy `kod` (a lap-tábla renderelt lapja, dokumentum nélkül).
 *
 * ⚠ A számítás a PARAMÉTER tárat olvassa (nem a globális `contentStore()`-t) — tesztelhető, és egy
 * kérésen belül egy fej-képből dolgozik.
 */
import type { ContentStore } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { isPublished, type PageDocument } from '../blocks/block-model.ts';
import { PAGES_DRAFT_PREFIX, PAGES_PREFIX, documentKey, draftDocumentKey, publicPathOf } from '../blocks/document-key.ts';
import { isArticlePublished, type ArticleDocument } from '../cms/article-document.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { LOCALES, keyOf, type Locale } from '../nav/menu-ops.ts';
import { MENU_DEPTH_LIMIT, validateNavDocument, type NavDocument, type NavEntry } from '../nav/nav-document.ts';
import { navDocumentKey } from '../nav/nav-read.ts';
import { demoCegAktiv } from '../demo-ceg.ts';
import { siteMap, type NodeRole } from '../site-map.ts';
import { PUBLIC_CODE_ROUTES } from '../nav/public-code-routes.ts';
import { eloLapok, kanonikus, footerLinks } from './elerhetoseg.ts';
import { formatScheduleTimeNeutral } from '../pages/schedule-time.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';
import { allowForBerlo, osszesSablonKulcs } from '../blocks/berlo-tipusok.ts';
import { SKELETON_BLOCK_TYPES } from '../blocks/default-block-props.ts';

/** A referencia-Studio `LapAllapot`-ja: `draft` = nem látható (`publishAt: null`), `utemezett` = jövőbeli dátum. */
export type LapAllapot = 'publikalt' | 'draft' | 'utemezett';

/** Egy menüpont a válaszban. */
export type NavCsomopont = {
  label: string;
  /** A másik nyelv felirata — a menü kétnyelvű, a szerkezete közös. */
  labelEn: string | null;
  href: string | null;
  /** Tervezett, de meg nem épült oldal. NEM törött link — jelölt hiány. */
  planned: boolean;
  childCount: number;
  children?: NavCsomopont[];
  /** Planned entries only: with `order`, what addresses an entry that has no `href` (`studio_prepare_site_language`). */
  parent?: string | null;
  order?: number;
};

export type SiteStructure = {
  menu: {
    /** A gyökér-szintű menüpontok — a „hány főpont" kérdés válasza. */
    rootCount: number;
    maxDepth: number;
    liveLinks: number;
    plannedLinks: number;
    tree: NavCsomopont[];
    /** A CÍMEZHETŐ SZÜLŐK — ide lehet új menüpontot tenni (`edit_menu` `beszur` `szulo`-ja). */
    insertTargets: { labelPath: string; label: string; href?: string; depth: number; childCount: number }[];
  };
  pages: {
    slug: string;
    path: string;
    sablon: string | null;
    blockCount: number;
    /** A menüben szereplő (magyar) felirat, ha van. */
    menuLabel: string | null;
    allapot: LapAllapot;
    /** A nyelvek, amelyeken a lapnak dokumentuma van. */
    nyelvek: string[];
    /** Van-e mentett, még nem publikált draft (`pages-draft/`). */
    mentettDraft: boolean;
    forras: 'tar' | 'kod';
    /** `scheduled-publish` 2.3: only on an `utemezett` page — the go-live time (UTC) and the same in Budapest time. */
    scheduledFor?: string;
    scheduledForLocal?: string;
    /**
     * page-last-change: only on a `draft` page from the store — the newest commit that touched the page's published or
     * draft documents, as a FACT (a closed kind and the time), so Claude does not invent why the page is not live.
     */
    lastChange?: PageLastChange;
  }[];
  /** page-last-change: how many `draft` pages carry no `lastChange` because of the per-call cap. Absent when 0. */
  lastChangeOmitted?: number;
  templates: {
    sablon: string;
    pageCount: number;
    /** A legtöbb blokkot vivő PUBLIKÁLT lap — a jó minta. `null`, ha a családban nincs publikált lap. */
    suggestedSource: string | null;
    note?: string;
    blockTypes: string[];
    /** Block types allowed on this template (core + tenant extensions), even when no page uses them yet. */
    allowedBlockTypes?: string[];
    /** Allowed block types with built-in empty skeletons for `create_page_template` `eltres.felvesz` (no sample page needed). */
    skeletonBlockTypes?: string[];
    pages: string[];
  }[];
  articles: {
    slug: string;
    title: string;
    status: 'draft' | 'utemezett' | 'published';
    /**
     * Whether an unpublished draft waits (`articles-draft/`). `false`: no draft waits for „Publikálás…”. Separate from
     * `status`, whose `draft` means the article is not visible.
     */
    pendingDraft: boolean;
    path: string;
    /** `scheduled-publish` 2.3: only on an `utemezett` article — the go-live time (UTC) and the same in Budapest time. */
    scheduledFor?: string;
    scheduledForLocal?: string;
    /** `article-tags` D5: the stored article's tags (absent without tags), so Claude sees the site's vocabulary. */
    tags?: string[];
    /** `article-tags` D5: the draft's tags, only when a draft exists and its list differs from `tags`. */
    draftTags?: string[];
  }[];
  /** A menü és a tényleges oldalak eltérései. ÜRES TÖMB = szinkronban van. */
  drift: { kind: string; detail: string }[];
  /** Amit a hívónak tudnia kell, mielőtt módosítani PRÓBÁLNA. */
  notes: string[];
};

const dec = new TextDecoder();

/** The closed set of what the newest commit on a page did (page-last-change). Never the commit's free text. */
export type PageLastChangeKind =
  | 'scheduled'
  | 'hidden'
  | 'published'
  | 'draftPublished'
  | 'discarded'
  | 'savedDraft'
  | 'created'
  | 'restored'
  | 'other';

export type PageLastChange = {
  kind: PageLastChangeKind;
  /** Commit time, ISO 8601 UTC. */
  at: string;
  /** The same in Budapest local time, to the second (`YYYY-MM-DD HH:MM:SS`). */
  atLocal: string;
  /** The change before it, when the trail has one (a schedule followed by a hide is the case that misled Claude). */
  previous?: { kind: PageLastChangeKind; at: string; atLocal: string };
  /** One catalogue sentence saying what happened, in the result language. */
  summary: string;
};

/** The git store's ceiling of keys per `versionsOf` call (`HISTORY_MAX_KEYS`, not imported: it pulls the git store in). */
const HISTORY_KEYS_PER_CALL = 4;

/** At most this many `draft` pages get a `lastChange` per call: each costs one history call. */
export const LAST_CHANGE_MAX_PAGES = 10;

/**
 * The Studio's own commit messages (`pages/lifecycle.ts`, `studio/lap-mentes.ts`) mapped to a closed kind. Matched on the
 * fixed operation words only; anything else — a foreign commit, an import, a future operation — is `other`.
 */
const LAST_CHANGE_RULES: readonly [RegExp, PageLastChangeKind][] = [
  [/^studio: lap IDŐZÍTVE /u, 'scheduled'],
  [/^studio: lap VISSZAVONVA /u, 'hidden'],
  [/^studio: KÖTEGES visszavonas /u, 'hidden'],
  [/^studio: lap KÖZZÉTÉVE /u, 'published'],
  [/^studio: draft KÖZZÉTÉVE és ÉLESÍTVE /u, 'published'],
  [/^studio: KÖTEGES (lathatova|kozzetetel-elesites) /u, 'published'],
  [/^studio: draft KÖZZÉTÉVE /u, 'draftPublished'],
  [/^studio: KÖTEGES kozzetetel /u, 'draftPublished'],
  [/^studio: draft ELVETVE /u, 'discarded'],
  [/^studio: \S+ \([a-z]{2}\) (mentve a draftba|korábbi változat [0-9a-f]+ a draftba)(;|$)/u, 'savedDraft'],
  [/^studio: lap VISSZAÁLLÍTVA /u, 'restored'],
  [/^studio: (új lap|nyelvi változat) /u, 'created'],
];

export function lastChangeKind(message: string): PageLastChangeKind {
  for (const [re, kind] of LAST_CHANGE_RULES) if (re.test(message)) return kind;
  return 'other';
}

const budapestSeconds = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Budapest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function atLocalOf(iso: string): string {
  const p = Object.fromEntries(budapestSeconds.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/**
 * The newest change of one page's documents (all its languages, published and draft). `undefined` when the store has
 * no history, the trail is empty, or the history call fails: a read is never broken by a diagnostic (principle 8).
 */
async function readLastChange(store: ContentStore, ut: string, lang: CopyLang): Promise<PageLastChange | undefined> {
  if (store.history === undefined) return undefined;
  // Every site language, published and draft: a language that exists only as a draft counts too. The git store takes at
  // most 4 keys per call (`HISTORY_MAX_KEYS`, store-git.ts); the slice keeps a third language from failing every call.
  const keys = LOCALES.flatMap((l) => [documentKey(ut, l), draftDocumentKey(ut, l)]).slice(0, HISTORY_KEYS_PER_CALL);
  let entries: readonly { at: string; message: string }[];
  try {
    entries = (await store.history.versionsOf(keys, 2)).entries;
  } catch (err) {
    console.warn(`[site-structure] WARNING: history of ${ut} not readable: ${err instanceof Error ? err.name : 'error'}`);
    return undefined;
  }
  const [last, prev] = entries;
  // A malformed commit time leaves the field out; it must not fail the whole structure (principle 8).
  if (last === undefined || Number.isNaN(Date.parse(last.at)) || (prev !== undefined && Number.isNaN(Date.parse(prev.at)))) return undefined;
  const kind = lastChangeKind(last.message);
  const atLocal = atLocalOf(last.at);
  const previous = prev === undefined ? undefined : { kind: lastChangeKind(prev.message), at: new Date(prev.at).toISOString(), atLocal: atLocalOf(prev.at) };
  const summaryKey = kind === 'hidden' && previous?.kind === 'scheduled' ? 'hiddenAfterSchedule' : kind;
  return {
    kind,
    at: new Date(last.at).toISOString(),
    atLocal,
    ...(previous !== undefined ? { previous } : {}),
    summary: resolveCopy(`studio.siteStructure.lastChange.${summaryKey}`, { at: atLocal, previousAt: previous?.atLocal ?? '' }, lang),
  };
}

/** A string list, or `undefined` for anything else (a read is never gated: a malformed list is just not shown). */
function stringList(v: unknown): string[] | undefined {
  return Array.isArray(v) && v.every((t) => typeof t === 'string') && v.length > 0 ? (v as string[]) : undefined;
}

/** The draft's tags (`articles-draft/<slug>.json`), `null` when there is no readable draft. */
async function readDraftTags(store: ContentStore, slug: string): Promise<string[] | null> {
  const raw = await store.read(`articles-draft/${slug}.json`);
  if (raw === null) return null;
  const d = olvasJson<{ tags?: unknown }>(raw.bytes, `articles-draft/${slug}.json`);
  return d === null ? null : (stringList(d.tags) ?? []);
}

function tagFields(doc: { tags?: unknown }, draft: string[] | null): { tags?: string[]; draftTags?: string[] } {
  const tags = stringList(doc.tags);
  const stored = tags ?? [];
  const differs = draft !== null && (draft.length !== stored.length || draft.some((t, i) => t !== stored[i]));
  return { ...(tags ? { tags } : {}), ...(differs ? { draftTags: draft } : {}) };
}
const LAP_KULCS = /^pages\/(.+)\.([a-z]{2})\.json$/;
const CIKK_KULCS = /^articles\/([^/]+)\.json$/;
// ⚠ A lap-tábla SZEREPE — halmazon át (a `check:authz` a literál `role`-hasonlítást jogosultságnak olvassa).
const BEKOTETLEN: ReadonlySet<NodeRole> = new Set<NodeRole>(['unlisted']);

/** The time of a scheduled item, for the person's Claude to answer „mi van időzítve?" (`scheduled-publish` 2.3). */
function idozites(publishAt: string): { scheduledFor: string; scheduledForLocal: string } {
  return { scheduledFor: new Date(publishAt).toISOString(), scheduledForLocal: formatScheduleTimeNeutral(publishAt) };
}

/** A stored page document through the one parse helper (the legacy tenant names arrive mapped). */
function olvasPage(bytes: Uint8Array, kulcs: string): PageDocument | null {
  try {
    return parsePageDocument(bytes);
  } catch (err) {
    console.warn(`[site-structure] WARNING: ${kulcs} nem olvasható: ${String(err)}`);
    return null;
  }
}

function olvasJson<T>(bytes: Uint8Array, kulcs: string): T | null {
  try {
    return JSON.parse(dec.decode(bytes)) as T;
  } catch (err) {
    console.warn(`[site-structure] WARNING: ${kulcs} nem olvasható: ${String(err)}`);
    return null;
  }
}

async function olvasMenut(store: ContentStore): Promise<Record<Locale, NavDocument>> {
  const egy = async (l: Locale): Promise<NavDocument> => {
    const raw = await store.read(navDocumentKey(l));
    return raw === null ? { entries: [] } : validateNavDocument(JSON.parse(dec.decode(raw.bytes)), `nav.${l}.json`, { tolerant: true });
  };
  return { hu: await egy('hu'), en: await egy('en') };
}

const sorrend = (a: NavEntry, b: NavEntry) => a.order - b.order;

export async function getSiteStructure(store: ContentStore, most: Date = new Date(), lang: CopyLang = resultLang(aiSurfaceLanguage()), demo: boolean = demoCegAktiv()): Promise<SiteStructure> {
  /* ── MENÜ ──────────────────────────────────────────────────────────────────────────────── */
  const nav = await olvasMenut(store);
  const enFelirat = new Map(nav.en.entries.map((e) => [keyOf(e), e.label]));
  const stat = { maxDepth: 0, live: 0, planned: 0 };
  const insertTargets: SiteStructure['menu']['insertTargets'] = [];
  const epit = (szulo: string | undefined, melyseg: number, ut: string[]): NavCsomopont[] => {
    return nav.hu.entries
      .filter((e) => e.parent === szulo)
      .sort(sorrend)
      .map((e) => {
        // Real entries only: an empty level below a leaf is not a level.
        stat.maxDepth = Math.max(stat.maxDepth, melyseg);
        const kulcs = keyOf(e);
        const labelPath = [...ut, e.label];
        const gyerekek = epit(kulcs, melyseg + 1, labelPath);
        if (e.href !== undefined) stat.live++;
        else if (e.planned) stat.planned++;
        // Only an entry with room below it can take a child (the writers refuse a level past `MENU_DEPTH_LIMIT`).
        if (!e.planned && melyseg < MENU_DEPTH_LIMIT) {
          insertTargets.push({
            labelPath: labelPath.join(' > '),
            label: e.label,
            ...(e.href !== undefined ? { href: e.href } : {}),
            depth: melyseg,
            childCount: gyerekek.length,
          });
        }
        return {
          label: e.label,
          labelEn: enFelirat.get(kulcs) ?? null,
          href: e.href ?? null,
          planned: e.planned === true,
          ...(e.planned ? { parent: e.parent ?? null, order: e.order } : {}),
          childCount: gyerekek.length,
          ...(gyerekek.length > 0 ? { children: gyerekek } : {}),
        };
      });
  };
  const tree = epit(undefined, 1, []);
  const menuFelirat = new Map(nav.hu.entries.filter((e) => e.href !== undefined).map((e) => [e.href!, e.label]));

  /* ── LAPOK ─────────────────────────────────────────────────────────────────────────────── */
  type Gyujto = { docs: Map<string, PageDocument>; draft: boolean };
  const tarLapok = new Map<string, Gyujto>();
  for (const k of await store.list(PAGES_PREFIX)) {
    const m = LAP_KULCS.exec(k);
    if (!m) continue;
    const raw = await store.read(k);
    const doc = raw === null ? null : olvasPage(raw.bytes, k);
    if (doc === null) continue;
    const ut = m[1].replaceAll('__', '/');
    const g = tarLapok.get(ut) ?? { docs: new Map(), draft: false };
    g.docs.set(m[2], doc);
    tarLapok.set(ut, g);
  }
  for (const k of await store.list(PAGES_DRAFT_PREFIX)) {
    const m = /^pages-draft\/(.+)\.[a-z]{2}\.json$/.exec(k);
    const g = m ? tarLapok.get(m[1].replaceAll('__', '/')) : undefined;
    if (g) g.draft = true;
  }

  const allapotja = (doc: PageDocument): LapAllapot => {
    if (doc.publishAt === null) return 'draft';
    try {
      return isPublished(doc, most) ? 'publikalt' : 'utemezett';
    } catch {
      return 'draft';
    }
  };

  const pages: SiteStructure['pages'] = [];
  for (const [ut, g] of [...tarLapok].sort(([a], [b]) => a.localeCompare(b))) {
    const fo = g.docs.get('hu') ?? [...g.docs.values()][0];
    const path = publicPathOf(ut);
    // Ha BÁRMELY nyelv publikált, a lap él; különben a fő-dokumentum állapota.
    const allapot: LapAllapot = [...g.docs.values()].some((d) => allapotja(d) === 'publikalt') ? 'publikalt' : allapotja(fo);
    pages.push({
      slug: ut.split('/').at(-1) ?? ut,
      path,
      sablon: fo.template ?? null,
      blockCount: fo.blocks?.length ?? 0,
      menuLabel: menuFelirat.get(path) ?? null,
      allapot,
      nyelvek: [...g.docs.keys()].sort(),
      mentettDraft: g.draft,
      forras: 'tar',
      ...(allapot === 'utemezett' && typeof fo.publishAt === 'string' ? idozites(fo.publishAt) : {}),
    });
  }
  // page-last-change: a `draft` page carries its last change as a fact; bounded to LAST_CHANGE_MAX_PAGES history calls.
  const rejtettek = pages.filter((p) => p.allapot === 'draft');
  let lastChangeOmitted = 0;
  if (store.history !== undefined && rejtettek.length > 0) {
    const sorra = rejtettek.slice(0, LAST_CHANGE_MAX_PAGES);
    lastChangeOmitted = rejtettek.length - sorra.length;
    const utak = new Map([...tarLapok].map(([ut]) => [publicPathOf(ut), ut]));
    const valtozasok = await Promise.all(
      sorra.map((p) => {
        const ut = utak.get(p.path);
        return ut === undefined ? Promise.resolve(undefined) : readLastChange(store, ut, lang);
      }),
    );
    sorra.forEach((p, i) => {
      const v = valtozasok[i];
      if (v !== undefined) p.lastChange = v;
    });
  }
  const tarUtak = new Set(pages.map((p) => p.path));
  for (const n of siteMap) {
    if (n.dynamic || BEKOTETLEN.has(n.role) || tarUtak.has(n.path)) continue;
    pages.push({
      slug: n.path.split('/').at(-1) || '/',
      path: n.path,
      sablon: null,
      blockCount: 0,
      menuLabel: menuFelirat.get(n.path) ?? null,
      allapot: 'publikalt',
      nyelvek: [...LOCALES],
      mentettDraft: false,
      forras: 'kod',
    });
  }

  /* ── LAYOUT-CSALÁDOK ───────────────────────────────────────────────────────────────────── */
  const csaladok = new Map<string, { path: string; blocks: number; publikalt: boolean; tipusok: Set<string> }[]>();
  for (const [ut, g] of tarLapok) {
    const fo = g.docs.get('hu') ?? [...g.docs.values()][0];
    if (!fo.template) continue;
    const lista = csaladok.get(fo.template) ?? [];
    lista.push({
      path: publicPathOf(ut),
      blocks: fo.blocks?.length ?? 0,
      publikalt: [...g.docs.values()].some((d) => allapotja(d) === 'publikalt'),
      tipusok: new Set((fo.blocks ?? []).map((b) => b.type)),
    });
    csaladok.set(fo.template, lista);
  }
  const ismertSablonok = new Set(osszesSablonKulcs());
  for (const sablon of ismertSablonok) {
    if (!csaladok.has(sablon)) csaladok.set(sablon, []);
  }
  const templates: SiteStructure['templates'] = [...csaladok]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([sablon, lista]) => {
      const publikaltak = lista.filter((l) => l.publikalt).sort((a, b) => b.blocks - a.blocks || a.path.localeCompare(b.path));
      const allowed = ismertSablonok.has(sablon) ? [...allowForBerlo(sablon)].sort() : undefined;
      const skeletons = allowed ? allowed.filter((t) => SKELETON_BLOCK_TYPES.includes(t)) : undefined;
      return {
        sablon,
        pageCount: lista.length,
        suggestedSource: publikaltak[0]?.path ?? null,
        // ⚠ A referencia-Studio szabálya (2026-09-11): DRAFT lap nem ajánlódik minta-lapnak — nem ment át emberi review-n.
        ...(lista.length > 0 && publikaltak.length === 0
          ? { note: resolveCopy('studio.siteStructure.noPublishedTemplate', {}, lang) }
          : {}),
        blockTypes: [...new Set(lista.flatMap((l) => [...l.tipusok]))].sort(),
        ...(allowed ? { allowedBlockTypes: allowed } : {}),
        ...(skeletons && skeletons.length > 0 ? { skeletonBlockTypes: skeletons } : {}),
        pages: lista.map((l) => l.path).sort(),
      };
    });

  /* ── CIKKEK ────────────────────────────────────────────────────────────────────────────── */
  const articles: SiteStructure['articles'] = [];
  const articleDrafts = new Set(await store.list('articles-draft/'));
  for (const k of await store.list('articles/')) {
    const m = CIKK_KULCS.exec(k);
    if (!m) continue;
    const raw = await store.read(k);
    const doc = raw === null ? null : olvasJson<ArticleDocument>(raw.bytes, k);
    if (doc === null) continue;
    const status = isArticlePublished(doc, most) ? 'published' : doc.publishAt === null ? 'draft' : 'utemezett';
    articles.push({
      slug: m[1],
      title: doc.title,
      status,
      pendingDraft: articleDrafts.has(`articles-draft/${m[1]}.json`),
      path: `/articles/${m[1]}.html`,
      ...(status === 'utemezett' && typeof doc.publishAt === 'string' ? idozites(doc.publishAt) : {}),
      ...tagFields(doc, await readDraftTags(store, m[1])),
    });
  }
  articles.sort((a, b) => a.slug.localeCompare(b.slug));

  /* ── SODRÓDÁS ──────────────────────────────────────────────────────────────────────────── */
  const drift: SiteStructure['drift'] = [];
  const kodUtak = new Set(siteMap.map((n) => n.path));
  const bekotott = new Set(siteMap.filter((n) => !n.dynamic && !BEKOTETLEN.has(n.role)).map((n) => n.path));
  const navCelok = new Set(nav.hu.entries.flatMap((e) => (e.href !== undefined ? [e.href] : [])));
  const hivatkozott = new Set<string>();
  for (const lap of await eloLapok(store, most)) for (const h of lap.linkek) if (h !== lap.ut) hivatkozott.add(h);
  for (const x of await footerLinks(store)) hivatkozott.add(x.href);

  // (a) Élő lap, amire SEMMI nem mutat — a `reachability-notice` mércéje.
  for (const p of pages) {
    if (p.allapot !== 'publikalt' || p.path === '/') continue;
    if (navCelok.has(p.path) || bekotott.has(p.path) || hivatkozott.has(p.path)) continue;
    drift.push({
      kind: 'oldal-elerhetetlen',
      detail: resolveCopy('studio.siteStructure.unreachablePage', { path: p.path }, lang),
    });
  }
  // (b) Menüpont nem létező lapra, (c) menüpont nem látható lapra (link nélkül renderel).
  const lapAllapot = new Map(pages.map((p) => [p.path, p.allapot]));
  for (const href of navCelok) {
    const k = kanonikus(href) ?? href;
    // `site-search` 5.4: a menu item to a public code route (the search page) is not broken.
    if (!kodUtak.has(k) && !PUBLIC_CODE_ROUTES.has(k) && !lapAllapot.has(k)) {
      drift.push({ kind: 'menupont-torott', detail: resolveCopy('studio.siteStructure.brokenMenuTarget', { href }, lang) });
    } else if (lapAllapot.get(k) !== undefined && lapAllapot.get(k) !== 'publikalt') {
      drift.push({ kind: 'menupont-rejtett-lapra', detail: resolveCopy('studio.siteStructure.hiddenPageTarget', { href }, lang) });
    }
  }
  // (d) Tervezett pontok — gépi kapcsolat nincs a megépült lappal.
  const tervezettek = nav.hu.entries.filter((e) => e.planned);
  if (tervezettek.length > 0) {
    drift.push({
      kind: 'tervezett-tetelek',
      detail: resolveCopy('studio.siteStructure.plannedMenuLinks', { count: String(tervezettek.length), labels: tervezettek.map((e) => `„${e.label}"`).join(', ') }, lang),
    });
  }

  return {
    menu: {
      rootCount: tree.length,
      maxDepth: stat.maxDepth,
      liveLinks: stat.live,
      plannedLinks: stat.planned,
      tree,
      insertTargets,
    },
    pages,
    ...(lastChangeOmitted > 0 ? { lastChangeOmitted } : {}),
    templates,
    articles,
    drift,
    notes: [
      resolveCopy('studio.siteStructure.menuStorageNote', {}, lang),
      // The demo banner is added by the site's layout, never stored in a page, so reading the pages cannot show it.
      ...(demo ? [resolveCopy('studio.siteStructure.demoBannerNote', {}, lang)] : []),
      resolveCopy('studio.siteStructure.menuPlanNote', {}, lang),
      // `site-search` 5.4: asked for a search, Claude read the structure and offered development; the page exists.
      ...(PUBLIC_CODE_ROUTES.has('/kereses') && !navCelok.has('/kereses') ? [resolveCopy('studio.siteStructure.searchPageNote', { path: '/kereses' }, lang)] : []),
      resolveCopy('studio.siteStructure.insertTargetNote', {}, lang),
      resolveCopy('studio.siteStructure.publishingNote', {}, lang),
      resolveCopy('studio.siteStructure.articleNote', {}, lang),
      resolveCopy('studio.siteStructure.hiddenMenuNote', {}, lang),
      // A Cowork run: the person scheduled, hid and archived a page in the pane, and Claude invented the reason
      // („you did not press Időzítve…”) three times. The structure cannot show an archived page, so it says so; a
      // hidden page's own `lastChange` row (page-last-change) carries what happened to it.
      resolveCopy('studio.siteStructure.scheduleNote', {}, lang),
      ...(lastChangeOmitted > 0 ? [resolveCopy('studio.siteStructure.lastChangeCapNote', { count: String(lastChangeOmitted), max: String(LAST_CHANGE_MAX_PAGES) }, lang)] : []),
    ],
  };
}
