/**
 * A LINK-AUDIT TÁR-OLDALA — `port-audits` 1.2.
 *
 * A referencia-Studio `futtat.ts`-ének szerepe, ennek a magnak a tárán: a `ContentStore` PARAMÉTERT
 * olvassa (nem a globális `contentStore()`-t — tesztelhető, és egy hívás egy tár-fejből dolgozik,
 * mint a `site-structure.ts` és az `elerhetoseg.ts`), felépíti a tiszta audit környezetét, szűr a
 * kért hatókörre, és visszaadja a leleteket meg a külső URL-eket.
 *
 * ⚠ KÖLTSÉG, hívásonként számolva (`hivasok`): nyelvenként egy nav-olvasás; egy-egy `list` a
 * `pages/`, `pages-draft/`, `pages-archive/`, `articles/` előtagra, és dokumentumonként egy `read`;
 * assetből KÜLÖNBÖZŐ nevenként egy `exists` (a tárnak nincs listája). Ezért fut kérésre (az MCP
 * tool), és soha nem egy látogatói lap kiszolgálása közben.
 *
 * ⚠ A HIBÁS ASSET-VÁLASZT KIMONDJUK, NEM NYELJÜK LE: az a név `nem-ellenorizheto` lesz, és a napló
 * DARABSZÁMOT ír (tartalmat nem — 8. elv). Minden más tár-hiba DOB: a hívó dönt.
 */
import type { AssetStore, ContentStore } from '../content-store/contract.ts';
import { isPublished, type PageDocument } from '../blocks/block-model.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';
import { PAGES_ARCHIVE_PREFIX, PAGES_DRAFT_PREFIX, PAGES_PREFIX, archiveDocumentKey, documentKey, draftDocumentKey, publicPathOf, storePathOf } from '../blocks/document-key.ts';
import kodbeliUtak from '../pages/statikus-utak.generated.json' with { type: 'json' };
import { isArticlePublished, type ArticleDocument } from '../cms/article-document.ts';
import { ASSET_URL_ELOTAG } from '../content-store/asset-nev.ts';
import { validateNavDocument } from '../nav/nav-model.ts';
import { siteMap } from '../site-map.ts';
import {
  linkAudit,
  linkekCikkbol,
  linkekKeretbol,
  linkekLapbol,
  linkekMenubol,
  type KodLap,
  type LinkForras,
  type LinkKornyezet,
  type LinkLelet,
  type NemItelt,
} from './audit.ts';

const CIMKE = '[link-audit.futtat]';
const dec = new TextDecoder();
const LAP_KULCS = /^pages\/(.+)\.([a-z]{2})\.json$/;
const DRAFT_KULCS = /^pages-draft\/(.+)\.([a-z]{2})\.json$/;
const ARCHIV_KULCS = /^pages-archive\/(.+)\.[a-z]{2}\.json$/;
const CIKK_KULCS = /^articles\/([^/]+)\.json$/;

export type AuditKeres = {
  /** Egy lap (tár-út vagy nyilvános út: `landing`, `/x`, `x`): csak annak a linkjei, minden nyelven. */
  readonly path?: string;
  /** Egy cikk szlugja: csak annak a törzse, bármely állapotban. */
  readonly slug?: string;
  /** Csak a menü (a nav-dokumentumok — a lábléc-szerepű pontokkal együtt). */
  readonly frame?: boolean;
  /** Csak ennek a nyelvnek a forrásai. */
  readonly locale?: string;
  /** `path`/`slug` mellett: a DRAFT, ahol van. A célokat a PUBLIKÁLT oldalhoz mérjük. */
  readonly draft?: boolean;
  readonly most?: Date;
  /**
   * Kódban rögzített célok (a fejléc gombja), a hívó adja — golive-dead-links D3. A teljes oldalhoz és a keret
   * hatóköréhez adódnak.
   */
  readonly kodForrasok?: readonly LinkForras[];
};

export type FuttatKornyezet = {
  readonly nyelvek: readonly string[];
  readonly alapNyelv: string;
  /** A saját hosztok — az abszolút saját-domain cím ezekre `sajat-domain-abszolut`. */
  readonly sajatHostok: readonly string[];
  /** A cikkek nyelve, ha a dokumentum nem mondja (`lang`). */
  readonly cikkNyelv?: string;
  /** Tesztvarrat; élesben a `siteMap`. */
  readonly kodLapok?: ReadonlyMap<string, KodLap>;
};

export type KulsoHely = Pick<LinkForras, 'fajta' | 'forras' | 'nyelv' | 'reteg' | 'hely'>;

export type AuditEredmeny = {
  readonly leletek: LinkLelet[];
  readonly nemItelt: NemItelt;
  /** A hatókör minden különböző külső URL-je, a használati helyekkel — a külső kör bemenete. */
  readonly kulsoUrlok: { url: string; helyek: KulsoHely[] }[];
  /** A lapok, cikkek és a menü, amiknek a linkjeit néztük. */
  readonly auditalt: { lapok: string[]; cikkek: string[]; menu: boolean; linkek: number };
  readonly hivasok: Record<string, number>;
};

/** The canonical store-facing target of an unprefixed site link (`/x/?a#b` → `/x`; `/` stays). */
export function celUt(ertek: string): string {
  const [ut] = ertek.trim().split(/[?#]/, 1);
  const tiszta = ut.replace(/\/+$/, '');
  return tiszta === '' ? '/' : tiszta;
}

/**
 * THE TARGETED ENVIRONMENT — `link-target-edit` D3. A page save judges only its changed links, so it reads only their
 * targets: per target path the published document in each locale (visibility), whether a draft exists, whether it is
 * archived; an article's document; an asset's existence. The result is a `LinkKornyezet` holding only those targets,
 * which `linkAudit` judges as before. A similar-page suggestion is not offered (the environment does not hold the
 * other pages).
 */
export async function linkKornyezetCelokra(
  tar: { store: ContentStore; assets: AssetStore | null },
  celok: readonly string[],
  kor: FuttatKornyezet & { readonly most?: Date },
): Promise<LinkKornyezet> {
  const most = kor.most ?? new Date();
  const { store, assets } = tar;
  const lapok: Record<string, Map<string, 'lathato' | 'rejtett'>> = {};
  for (const n of kor.nyelvek) lapok[n] = new Map();
  const csakDraft = new Set<string>();
  const archivalt = new Set<string>();
  const cikkek = new Set<string>();
  const rejtettCikkek = new Set<string>();
  const assetAllas = new Map<string, boolean | 'hiba'>();
  for (const ut of [...new Set(celok)].sort()) {
    if (ut.startsWith(ASSET_URL_ELOTAG)) {
      const nev = ut.slice(ASSET_URL_ELOTAG.length);
      if (assets === null || assetAllas.has(nev)) continue;
      try {
        assetAllas.set(nev, await assets.exists(nev));
      } catch {
        console.warn(`${CIMKE} WARNING the asset store did not answer for one name — nem-ellenorizheto`);
        assetAllas.set(nev, 'hiba');
      }
      continue;
    }
    const cikk = /^\/articles\/([^/]+?)(?:\.html)?$/.exec(ut);
    if (cikk) {
      const kulcs = `articles/${cikk[1]}.json`;
      const raw = await store.read(kulcs);
      const doc = raw === null ? null : json<ArticleDocument>(raw.bytes, kulcs);
      if (doc !== null) {
        let pub = false;
        try {
          pub = isArticlePublished(doc, most);
        } catch {
          pub = false;
        }
        (pub ? cikkek : rejtettCikkek).add(cikk[1]);
      }
      continue;
    }
    const tarUt = storePathOf(ut);
    let draft = false;
    let archiv = false;
    for (const n of kor.nyelvek) {
      const k = documentKey(tarUt, n);
      const raw = await store.read(k);
      const doc = raw === null ? null : jsonPage(raw.bytes, k);
      if (doc !== null) lapok[n].set(ut, lathato(doc, most, k) ? 'lathato' : 'rejtett');
      if (!draft && (await store.read(draftDocumentKey(tarUt, n))) !== null) draft = true;
      if (!archiv && (await store.read(archiveDocumentKey(tarUt, n))) !== null) archiv = true;
    }
    if (draft && !kor.nyelvek.some((n) => lapok[n].has(ut))) csakDraft.add(ut);
    if (archiv) archivalt.add(ut);
  }
  const kodLapok = new Map(kor.kodLapok ?? kodLapokSiteMapbol());
  for (const u of kodbeliUtak.statikus) if (!kodLapok.has(u)) kodLapok.set(u, {});
  console.debug(`${CIMKE} targeted environment: ${new Set(celok).size} target(s)`);
  return { nyelvek: kor.nyelvek, alapNyelv: kor.alapNyelv, lapok, csakDraft, archivalt, kodLapok, cikkek, rejtettCikkek, sajatHostok: kor.sajatHostok, assetek: assets === null ? null : assetAllas };
}

/** A `path` bemenet nyilvános alakja: `landing` → `/`, `x/` → `/x`. */
export function nyilvanosUt(path: string): string {
  const tiszta = path.trim().replace(/^\/+|\/+$/g, '');
  return tiszta === '' ? '/' : publicPathOf(tiszta);
}

/** A kódbeli lapok a `siteMap`-ből: a nem-dinamikus csomópontok. */
export function kodLapokSiteMapbol(): ReadonlyMap<string, KodLap> {
  return new Map(
    siteMap
      .filter((n) => !n.dynamic)
      .map((n) => [n.path, { ...(n.huOnly ? { huOnly: true } : {}), ...(n.redirectTo ? { redirectTo: n.redirectTo } : {}) }] as const),
  );
}

function json<T>(bytes: Uint8Array, kulcs: string): T | null {
  try {
    return JSON.parse(dec.decode(bytes)) as T;
  } catch (err) {
    console.warn(`${CIMKE} WARNING ${kulcs}: nem olvasható JSON (${err instanceof Error ? err.name : 'hiba'})`);
    return null;
  }
}

/** A stored page document through the one parse helper (the legacy tenant names arrive mapped). */
function jsonPage(bytes: Uint8Array, kulcs: string): PageDocument | null {
  try {
    return parsePageDocument(bytes);
  } catch (err) {
    console.warn(`${CIMKE} WARNING ${kulcs}: nem olvasható JSON (${err instanceof Error ? err.name : 'hiba'})`);
    return null;
  }
}

function lathato(doc: PageDocument, most: Date, kulcs: string): boolean {
  try {
    return isPublished(doc, most);
  } catch {
    console.warn(`${CIMKE} WARNING ${kulcs}: értelmezhetetlen publishAt — rejtettnek vesszük`);
    return false;
  }
}

/**
 * `assets: null`: az asset-neveket NEM kérdezzük (a go-live így hívja, golive-dead-links D1: egy kép nem élesítési
 * kérdés, és az élesítés ne függjön az asset-tártól). Ekkor az asset-link `nemItelt.asset`.
 */
export async function linkAuditFuttat(
  tar: { store: ContentStore; assets: AssetStore | null },
  keres: AuditKeres,
  kor: FuttatKornyezet,
): Promise<AuditEredmeny> {
  const most = keres.most ?? new Date();
  const hivasok: Record<string, number> = {};
  const szamol = <T>(nev: string, p: Promise<T>): Promise<T> => {
    hivasok[nev] = (hivasok[nev] ?? 0) + 1;
    return p;
  };
  const { store, assets } = tar;
  const kertUt = keres.path !== undefined ? nyilvanosUt(keres.path) : undefined;

  /* ── LAPOK ───────────────────────────────────────────────────────────────────────────────── */
  const lapok: Record<string, Map<string, 'lathato' | 'rejtett'>> = {};
  for (const n of kor.nyelvek) lapok[n] = new Map();
  const publikaltDok = new Map<string, PageDocument>(); // `${nyelv}\0${ut}`
  for (const k of await szamol('list', store.list(PAGES_PREFIX))) {
    const m = LAP_KULCS.exec(k);
    if (!m || !kor.nyelvek.includes(m[2])) continue;
    const raw = await szamol('read', store.read(k));
    const doc = raw === null ? null : jsonPage(raw.bytes, k);
    if (doc === null) continue;
    const ut = publicPathOf(m[1].replaceAll('__', '/'));
    lapok[m[2]].set(ut, lathato(doc, most, k) ? 'lathato' : 'rejtett');
    publikaltDok.set(`${m[2]}\u0000${ut}`, doc);
  }
  const draftDok = new Map<string, PageDocument>();
  const draftUtak = new Set<string>();
  for (const k of await szamol('list', store.list(PAGES_DRAFT_PREFIX))) {
    const m = DRAFT_KULCS.exec(k);
    if (!m || !kor.nyelvek.includes(m[2])) continue;
    const ut = publicPathOf(m[1].replaceAll('__', '/'));
    draftUtak.add(ut);
    // ⚠ A draftot CSAK akkor olvassuk, ha forrásként kérték — a teljes futás nem fizeti meg.
    if (keres.draft === true && kertUt === ut) {
      const raw = await szamol('read', store.read(k));
      const doc = raw === null ? null : jsonPage(raw.bytes, k);
      if (doc !== null) draftDok.set(`${m[2]}\u0000${ut}`, doc);
    }
  }
  const publikaltUtak = new Set(kor.nyelvek.flatMap((n) => [...lapok[n].keys()]));
  const csakDraft = new Set([...draftUtak].filter((u) => !publikaltUtak.has(u)));
  const archivalt = new Set<string>();
  for (const k of await szamol('list', store.list(PAGES_ARCHIVE_PREFIX))) {
    const m = ARCHIV_KULCS.exec(k);
    if (m) archivalt.add(publicPathOf(m[1].replaceAll('__', '/')));
  }

  /* ── CIKKEK ──────────────────────────────────────────────────────────────────────────────── */
  const cikkek = new Set<string>();
  const rejtettCikkek = new Set<string>();
  const cikkDok = new Map<string, ArticleDocument>();
  for (const k of await szamol('list', store.list('articles/'))) {
    const m = CIKK_KULCS.exec(k);
    if (!m) continue;
    const raw = await szamol('read', store.read(k));
    const doc = raw === null ? null : json<ArticleDocument>(raw.bytes, k);
    if (doc === null) continue;
    let pub = false;
    try {
      pub = isArticlePublished(doc, most);
    } catch {
      pub = false;
    }
    (pub ? cikkek : rejtettCikkek).add(m[1]);
    cikkDok.set(m[1], doc);
  }
  if (keres.slug !== undefined && keres.draft === true) {
    const raw = await szamol('read', store.read(`articles-draft/${keres.slug}.json`));
    const doc = raw === null ? null : json<ArticleDocument>(raw.bytes, `articles-draft/${keres.slug}.json`);
    if (doc !== null) cikkDok.set(`draft\u0000${keres.slug}`, doc);
  }

  /* ── FORRÁSOK, A HATÓKÖR SZERINT ─────────────────────────────────────────────────────────── */
  const forrasok: LinkForras[] = [];
  const atnezettLapok = new Set<string>();
  const atnezettCikkek = new Set<string>();
  const nyelvOk = (n: string) => keres.locale === undefined || keres.locale === n;
  const egeszOldal = kertUt === undefined && keres.slug === undefined && keres.frame !== true;

  if (keres.frame === true || egeszOldal) {
    for (const n of kor.nyelvek) {
      if (!nyelvOk(n)) continue;
      const raw = await szamol('read', store.read(`nav.${n}.json`));
      if (raw === null) continue;
      forrasok.push(...linkekMenubol(validateNavDocument(JSON.parse(dec.decode(raw.bytes)), `nav.${n}.json`, { tolerant: true }), n));
    }
    // A publikált oldalkeret saját linkjei (golive-dead-links D1): a renderelő `urlFor`-ral rakja ki őket.
    for (const n of kor.nyelvek) {
      if (!nyelvOk(n)) continue;
      const raw = await szamol('read', store.read(`oldal-keret.${n}.json`));
      const keret = raw === null ? null : json<Parameters<typeof linkekKeretbol>[0]>(raw.bytes, `oldal-keret.${n}.json`);
      if (keret !== null) forrasok.push(...linkekKeretbol(keret, n));
    }
    for (const f of keres.kodForrasok ?? []) if (nyelvOk(f.nyelv)) forrasok.push(f);
  }
  if (kertUt !== undefined || egeszOldal) {
    for (const n of kor.nyelvek) {
      if (!nyelvOk(n)) continue;
      for (const [ut, allas] of lapok[n]) {
        if (kertUt !== undefined ? ut !== kertUt : allas !== 'lathato') continue;
        const draft = draftDok.get(`${n}\u0000${ut}`);
        const doc = draft ?? publikaltDok.get(`${n}\u0000${ut}`)!;
        atnezettLapok.add(ut);
        forrasok.push(...linkekLapbol(doc, ut, n, draft ? 'draft' : 'publikalt'));
      }
      // Csak draftként létező lap, kifejezetten kérve.
      const draft = kertUt !== undefined && !lapok[n].has(kertUt) ? draftDok.get(`${n}\u0000${kertUt}`) : undefined;
      if (draft !== undefined) {
        atnezettLapok.add(kertUt!);
        forrasok.push(...linkekLapbol(draft, kertUt!, n, 'draft'));
      }
    }
  }
  if (keres.slug !== undefined || egeszOldal) {
    for (const [kulcs, doc] of cikkDok) {
      const draft = kulcs.startsWith('draft\u0000');
      const slug = draft ? kulcs.slice(6) : kulcs;
      if (keres.slug !== undefined) {
        if (slug !== keres.slug) continue;
        if (!draft && keres.draft === true && cikkDok.has(`draft\u0000${slug}`)) continue;
      } else if (draft || !cikkek.has(slug)) continue;
      const nyelv = (doc as { lang?: string }).lang ?? kor.cikkNyelv ?? kor.alapNyelv;
      if (!nyelvOk(nyelv)) continue;
      atnezettCikkek.add(slug);
      forrasok.push(...linkekCikkbol(doc.body ?? '', slug, nyelv, draft ? 'draft' : 'publikalt'));
    }
  }

  /* ── ASSETEK: különböző nevenként EGY kérdés ─────────────────────────────────────────────── */
  const assetNevek = new Set<string>();
  for (const f of forrasok) {
    const [ut] = f.ertek.trim().split(/[?#]/, 1);
    if (ut.startsWith(ASSET_URL_ELOTAG)) assetNevek.add(ut.slice(ASSET_URL_ELOTAG.length));
  }
  const assetAllas = new Map<string, boolean | 'hiba'>();
  let assetHibak = 0;
  for (const nev of [...assetNevek].sort()) {
    if (assets === null) break;
    try {
      assetAllas.set(nev, await szamol('assetExists', assets.exists(nev)));
    } catch {
      assetHibak++;
      assetAllas.set(nev, 'hiba');
    }
  }
  if (assetHibak > 0) console.warn(`${CIMKE} WARNING az asset-tár ${assetHibak} névre nem válaszolt — nem-ellenorizheto`);

  const kornyezet: LinkKornyezet = {
    nyelvek: kor.nyelvek,
    alapNyelv: kor.alapNyelv,
    lapok,
    csakDraft,
    archivalt,
    kodLapok: kor.kodLapok ?? kodLapokSiteMapbol(),
    cikkek,
    rejtettCikkek,
    sajatHostok: kor.sajatHostok,
    assetek: assets === null ? null : assetAllas,
  };
  const { leletek, nemItelt } = linkAudit(forrasok, kornyezet);

  /* ── KÜLSŐ URL-EK a hatókörből ───────────────────────────────────────────────────────────── */
  const sajat = new Set(kor.sajatHostok.map((h) => h.toLowerCase()));
  const kulso = new Map<string, KulsoHely[]>();
  for (const f of forrasok) {
    const e = f.ertek.trim();
    if (!/^https?:\/\//i.test(e)) continue;
    let host: string;
    try {
      host = new URL(e).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (sajat.has(host)) continue;
    const helyek = kulso.get(e) ?? [];
    helyek.push({ fajta: f.fajta, forras: f.forras, nyelv: f.nyelv, reteg: f.reteg, hely: f.hely });
    kulso.set(e, helyek);
  }

  const eredmeny: AuditEredmeny = {
    leletek,
    nemItelt,
    // ⚠ Kódpont-sorrend, nem `localeCompare`: a kimenet ne függjön a futtató gép locale-jától.
    kulsoUrlok: [...kulso].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([url, helyek]) => ({ url, helyek })),
    auditalt: {
      lapok: [...atnezettLapok].sort(),
      cikkek: [...atnezettCikkek].sort(),
      menu: forrasok.some((f) => f.fajta === 'menu') || keres.frame === true || egeszOldal,
      linkek: forrasok.length,
    },
    hivasok,
  };
  console.info(
    `${CIMKE} kész: ${forrasok.length} link, ${leletek.length} lelet, ${eredmeny.kulsoUrlok.length} külső URL, ` +
      `${assetNevek.size} asset-név`,
  );
  return eredmeny;
}

/** Létezik-e a lap a tárban bármely nyelven (publikált vagy draft) — a route `unknown_page` ága. */
export async function vanLap(store: ContentStore, path: string, nyelvek: readonly string[]): Promise<boolean> {
  const ut = nyilvanosUt(path);
  for (const [elotag, re] of [
    [PAGES_PREFIX, LAP_KULCS],
    [PAGES_DRAFT_PREFIX, DRAFT_KULCS],
  ] as const) {
    for (const k of await store.list(elotag)) {
      const m = re.exec(k);
      if (m && nyelvek.includes(m[2]) && publicPathOf(m[1].replaceAll('__', '/')) === ut) return true;
    }
  }
  return false;
}

/** Létezik-e a cikk a tárban (bármely állapotban) — a route `unknown_article` ága. */
export async function vanCikk(store: ContentStore, slug: string): Promise<boolean> {
  return (await store.read(`articles/${slug}.json`)) !== null || (await store.read(`articles-draft/${slug}.json`)) !== null;
}
