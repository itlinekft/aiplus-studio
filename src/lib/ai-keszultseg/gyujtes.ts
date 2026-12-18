/**
 * AZ AI-KÉSZÜLTSÉG PILLANATKÉPE — `port-audits` 2.2.
 *
 * A pontozó (`pontozas.ts`) bemenetét állítja össze. Két forrásból:
 *   · a `ContentStore` PARAMÉTERBŐL (lapok, menü, archívum, cikkek) — tesztelhető, és egy hívás egy
 *     tár-fejből dolgozik, mint a `site-structure.ts`;
 *   · a HÍVÓTÓL kapott, csak Next-ben élő bemenetekből: az Organization JSON-LD, a `robots()`, a
 *     kódlapok `pageMeta`-ja és a bérlő `llms.txt`-bevezetője. Ezeket a route adja át — így a pontozó
 *     PONTOSAN azt méri, ami kimegy, és a teszt Next nélkül hajtja.
 *
 * ⚠ A sitemap/`llms.txt` tagságát NEM számoljuk újra: a `tagsagBol` ugyanaz a függvény, amit a
 * `nyilvanosLapok` hív (`page-membership.ts`). Egy második szabály-példány épp az a sodródás volna,
 * amit mérni akarunk.
 */
import type { ContentStore } from '../content-store/contract.ts';
import { isPublished, type PageDocument } from '../blocks/block-model.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';
import { PAGES_ARCHIVE_PREFIX, PAGES_PREFIX, publicPathOf } from '../blocks/document-key.ts';
import { isArticlePublished, type ArticleDocument } from '../cms/article-document.ts';
import { validateNavDocument, type NavDocument } from '../nav/nav-model.ts';
import { faqDokumentumbol } from '../jsonld-tiszta.ts';
import { tagsagBol } from '../page-membership.ts';
import { nodeFor } from '../site-map.ts';
import type { Locale } from '../../i18n/routing.ts';
import type { AiBemenet } from './pontozas.ts';

const CIMKE = '[ai-keszultseg.gyujtes]';
const dec = new TextDecoder();
const LAP_KULCS = /^pages\/(.+)\.([a-z]{2})\.json$/;
const ARCHIV_KULCS = /^pages-archive\/(.+)\.[a-z]{2}\.json$/;
const CIKK_KULCS = /^articles\/([^/]+)\.json$/;
const kp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export type GyujtesOpciok = {
  readonly nyelvek: readonly string[];
  readonly alapNyelv: string;
  readonly most?: Date;
  /** A kódlap `<head>`-adata (élesben `pageMeta`). Dobás → `null`, WARNING-gal. */
  readonly kodMeta: (ut: string, nyelv: string) => Promise<{ title: string; description: string } | null>;
  readonly szervezet: AiBemenet['szervezet'];
  readonly robots: AiBemenet['robots'];
  readonly llmsBevezeto: string | null;
  /** `kereshetoseg-skill` D3: a cégnézet minta-sort hordó mezői (a NYERS nézetből; demó bérlőn üres). */
  readonly mintaMezok?: readonly string[];
  /** `kereso-konzol` D9: the layout's WebSite node (`websiteJsonLd`), `null` when the layout emits none. */
  readonly webhely?: Readonly<Record<string, unknown>> | null;
};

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

/** Egy fa string-levelei, úttal (`a/0/b`). */
function levelek(ertek: unknown, ut: string[] = [], ki: { mezo: string; ertek: string }[] = []) {
  if (typeof ertek === 'string') ki.push({ mezo: ut.join('/'), ertek });
  else if (Array.isArray(ertek)) ertek.forEach((e, i) => levelek(e, [...ut, String(i)], ki));
  else if (ertek !== null && typeof ertek === 'object') for (const [k, v] of Object.entries(ertek)) levelek(v, [...ut, k], ki);
  return ki;
}

/** Az első prózai szöveg a blokkokban: szóközös, nem link, legalább 40 karakter. */
function elsoProza(doc: PageDocument): string | null {
  for (const b of doc.blocks ?? []) {
    for (const l of levelek(b.props)) {
      const s = l.ertek.trim();
      if (s.length >= 40 && /\s/.test(s) && !/^(\/|https?:\/\/)/.test(s)) return s;
    }
  }
  return null;
}

export async function aiBemenetGyujt(store: ContentStore, o: GyujtesOpciok): Promise<AiBemenet> {
  const most = o.most ?? new Date();

  /* ── LAPOK ───────────────────────────────────────────────────────────────────────────────── */
  const lapok: AiBemenet['lapok'][number][] = [];
  // `kereso-konzol` D9: each visible page's FAQPage, as the page route emits it (`faqDokumentumbol`)
  const faqok: { hol: string; node: unknown }[] = [];
  const tar = new Set<string>();
  const publikalt = new Map<Locale, Set<string>>();
  for (const n of o.nyelvek) publikalt.set(n as Locale, new Set());
  for (const k of await store.list(PAGES_PREFIX)) {
    const m = LAP_KULCS.exec(k);
    if (!m) continue;
    const ut = publicPathOf(m[1].replaceAll('__', '/'));
    tar.add(ut);
    if (!o.nyelvek.includes(m[2])) continue;
    const raw = await store.read(k);
    const doc = raw === null ? null : jsonPage(raw.bytes, k);
    if (doc === null) continue;
    let lathato = false;
    try {
      lathato = isPublished(doc, most);
    } catch {
      console.warn(`${CIMKE} WARNING ${k}: értelmezhetetlen publishAt — nem láthatónak vesszük`);
    }
    if (!lathato) continue;
    publikalt.get(m[2] as Locale)!.add(ut);
    const faq = faqDokumentumbol(doc);
    if (faq !== null) faqok.push({ hol: `${ut} (${m[2]})`, node: faq });
    lapok.push({
      ut,
      nyelv: m[2],
      seo: {
        ...(typeof doc.seo?.title === 'string' ? { title: doc.seo.title } : {}),
        ...(typeof doc.seo?.description === 'string' ? { description: doc.seo.description } : {}),
      },
      fej: levelek(doc.header),
      elsoSzoveg: elsoProza(doc),
    });
  }
  lapok.sort((a, b) => kp(a.ut, b.ut) || kp(a.nyelv, b.nyelv));
  const archivalt = new Set<string>();
  for (const k of await store.list(PAGES_ARCHIVE_PREFIX)) {
    const m = ARCHIV_KULCS.exec(k);
    if (m) archivalt.add(publicPathOf(m[1].replaceAll('__', '/')));
  }

  /* ── MENÜ ────────────────────────────────────────────────────────────────────────────────── */
  const navok = new Map<string, NavDocument>();
  for (const n of o.nyelvek) {
    const raw = await store.read(`nav.${n}.json`);
    navok.set(n, raw === null ? { entries: [] } : validateNavDocument(JSON.parse(dec.decode(raw.bytes)), `nav.${n}.json`, { tolerant: true }));
  }
  const menu = o.nyelvek.flatMap((n) =>
    navok
      .get(n)!
      .entries.filter((e) => e.href !== undefined && e.planned !== true)
      .map((e) => ({ nyelv: n, felirat: e.label, href: e.href! })),
  );

  /* ── TAGSÁG — a sitemap és az llms.txt EGY szabálya ──────────────────────────────────────── */
  const tagok = tagsagBol({ tar, publikalt, archivalt, nav: navok.get(o.alapNyelv) ?? { entries: [] } });
  const tagsag = tagok.map((t) => ({ ut: t.path, nyelvek: t.locales.filter((l) => o.nyelvek.includes(l)), tarbeli: t.tarbeli }));
  const nemIndexelt = [...new Set(lapok.map((p) => p.ut))]
    .map((ut) => ({ ut, node: nodeFor(ut) }))
    .filter((x) => x.node !== undefined && !x.node.index)
    .map((x) => ({ ut: x.ut, indok: x.node!.unindexedReason ?? '(a lap-tábla nem ad indokot)' }));

  const kodMeta: AiBemenet['kodMeta'][number][] = [];
  for (const t of tagsag.filter((x) => !x.tarbeli)) {
    for (const n of t.nyelvek) {
      let meta: { title: string; description: string } | null = null;
      try {
        meta = await o.kodMeta(t.ut, n);
      } catch (err) {
        console.warn(`${CIMKE} WARNING ${t.ut} (${n}): a kódlap metaadata nem olvasható (${err instanceof Error ? err.name : 'hiba'})`);
      }
      kodMeta.push({ ut: t.ut, nyelv: n, meta });
    }
  }

  /* ── CIKKEK ──────────────────────────────────────────────────────────────────────────────── */
  const cikkek: AiBemenet['cikkek'][number][] = [];
  for (const k of await store.list('articles/')) {
    const m = CIKK_KULCS.exec(k);
    if (!m) continue;
    const raw = await store.read(k);
    const doc = raw === null ? null : json<ArticleDocument>(raw.bytes, k);
    if (doc === null) continue;
    let pub = false;
    try {
      pub = isArticlePublished(doc, most);
    } catch {
      pub = false;
    }
    if (pub) cikkek.push({ slug: m[1], cim: doc.title ?? '', osszefoglalo: doc.summary ?? '' });
  }
  cikkek.sort((a, b) => kp(a.slug, b.slug));

  console.info(`${CIMKE} kész: ${lapok.length} lap-nyelv, ${tagsag.length} tag, ${menu.length} menüpont, ${cikkek.length} cikk`);
  return {
    nyelvek: o.nyelvek,
    lapok,
    tagsag,
    nemIndexelt,
    kodMeta,
    menu,
    cikkek,
    szervezet: o.szervezet,
    robots: o.robots,
    llmsBevezeto: o.llmsBevezeto,
    ...(o.mintaMezok !== undefined ? { mintaMezok: o.mintaMezok } : {}),
    jsonLd: [
      ...(o.szervezet ? [{ hol: 'oldal', node: o.szervezet }] : []),
      ...(o.webhely ? [{ hol: 'oldal', node: o.webhely }] : []),
      ...faqok.sort((a, b) => kp(a.hol, b.hol)),
    ],
  };
}
