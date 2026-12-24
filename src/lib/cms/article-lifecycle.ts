/**
 * A CIKK ÉLETCIKLUSA — `article-lifecycle` D2.
 *
 * Ugyanaz a hat művelet, mint a lapé — Publikálás, Élesítés, Elrejtés, Archiválás, Visszaállítás
 * és az egyesített Publikálás + Élesítés —, a lap TERV-alakjában (`ConfirmablePlan`), tehát
 * ugyanaz a `confirm()` írja, ugyanazzal a hatókör-zárással és CAS-horgonnyal.
 *
 * ## ⚠⚠ A `publishAt` A CIKKNÉL ELLENTÉTES IRÁNYÚ
 *
 * A lapnál a HIÁNYZÓ mező „publikált" (`block-model.ts`), és az Élesítés a mezőt TÖRLI. A cikknél
 * a hiány ÉRVÉNYTELEN (`article-document.ts`: egy elfelejtett mező ne publikáljon). Az Élesítés
 * ezért a mezőt a pillanatnyi időpontra ÁLLÍTJA — a lap-kód átvétele érvénytelen cikket írna.
 * Minden keletkező dokumentum `validateArticle`-n megy át írás előtt.
 *
 * ## A draft és az archívum KÜLÖN előtag (D3)
 *
 * `articles-draft/<szlug>.json` és `articles-archive/<szlug>.json` — a nyilvános olvasók az
 * `articles/`-t sorolják, tehát egyik sem kerülhet ki egy elfelejtett szűrő miatt.
 */
import { createHash } from 'node:crypto';

import type { ContentStore, ContentVersion, ContentWrite } from '../content-store/contract.ts';
import { DRAFT_WAITS_KEY, PageOpError, type ConfirmablePlan } from '../pages/lifecycle.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { articlePlaceholderRefusal } from '../studio/placeholder-gate.ts';
import {
  isArticlePublished,
  validateArticle,
  type ArticleDocument,
} from './article-document.ts';
import { articleArchiveDraftKey, articleArchiveKey, articleDraftKey, articleKey } from './article-read.ts';
import { CIKK_NYELV } from './cikk-nyelv.ts';

export type ArticleOpKind = 'publish' | 'show' | 'hide' | 'archive' | 'restore' | 'publishAndShow';

export type ArticlePlan = ConfirmablePlan & {
  readonly op: ArticleOpKind;
  readonly slug: string;
  /** Az érintett tár-kulcsok (írt vagy törölt). */
  readonly paths: readonly string[];
  /** A cikk nyelve — egynyelvű dokumentum (`lang`, alapérték a bérlő cikk-nyelve, `CIKK_NYELV`, D16). */
  readonly nyelvek: readonly string[];
};

const enc = new TextEncoder();
const sorosit = (doc: ArticleDocument): Uint8Array => enc.encode(`${JSON.stringify(doc, null, 2)}\n`);

async function olvas(store: ContentStore, kulcs: string): Promise<ArticleDocument | null> {
  const d = await store.read(kulcs);
  return d === null ? null : validateArticle(JSON.parse(new TextDecoder().decode(d.bytes)) as ArticleDocument);
}

/**
 * AZ ÉLESÍTÉS KAPUJA — D6. A lap SEO-kapujának megfelelője: a cikk `<title>`-je és leírása a
 * `title`-ből és a `summary`-ből épül, és üresen kimenő cikk üres találatot adna a keresőben.
 * ⚠ A `cikk_audit` megállapításai NEM kapu — tanácsok, nem hibák.
 */
export function lathatosagHiany(doc: ArticleDocument): 'title' | 'summary' | null {
  if (doc.title.trim() === '') return 'title';
  if (doc.summary.trim() === '') return 'summary';
  return null;
}

const HIANY_NEV = { title: 'a címe (`title`)', summary: 'az összefoglalója (`summary`)' } as const;

function kapu(doc: ArticleDocument, slug: string, lang?: CopyLang): void {
  const h = lathatosagHiany(doc);
  if (h !== null) {
    throw new PageOpError(
      `[page] a(z) ${slug} cikk nem élesíthető: üres ${HIANY_NEV[h]}. Írd meg, majd kérj új tervet.`,
    );
  }
  const placeholderError = articlePlaceholderRefusal(doc, slug, lang);
  if (placeholderError !== null) {
    throw new PageOpError(`[page] ${placeholderError}`);
  }
}

async function alap(store: ContentStore, slug: string) {
  // the head FIRST: a write that lands after it makes the confirm conflict instead of slipping past the plan
  const head = await store.head();
  const [elo, draft] = await Promise.all([olvas(store, articleKey(slug)), olvas(store, articleDraftKey(slug))]);
  return { elo, draft, head };
}

function terv(
  op: ArticleOpKind,
  slug: string,
  expectedVersion: ContentVersion,
  writes: ContentWrite[],
  doc: ArticleDocument,
  message: string,
): ArticlePlan {
  return {
    op,
    slug,
    paths: writes.map((w) => w.path),
    nyelvek: [doc.lang ?? CIKK_NYELV],
    expectedVersion,
    writes,
    dependentPaths: [],
    message,
  };
}

const nincs = (slug: string) => new PageOpError(`[page] nincs ilyen cikk: ${slug}`);

/** PUBLIKÁLÁS — a draft lép az élő helyére, a láthatóság (`publishAt`) MARAD. */
export async function planArticlePublish(store: ContentStore, slug: string, lang?: CopyLang): Promise<ArticlePlan> {
  const { elo, draft, head } = await alap(store, slug);
  if (elo === null) throw nincs(slug);
  if (draft === null) throw new PageOpError(`[page] a(z) ${slug} cikknek nincs publikálható draftja.`);
  const uj = validateArticle({ ...draft, publishAt: elo.publishAt });
  const placeholderError = articlePlaceholderRefusal(uj, slug, lang);
  if (placeholderError !== null) throw new PageOpError(`[page] ${placeholderError}`);
  if (isArticlePublished(uj)) kapu(uj, slug, lang);
  return terv(
    'publish',
    slug,
    head,
    [
      { op: 'put', path: articleKey(slug), bytes: sorosit(uj) },
      { op: 'delete', path: articleDraftKey(slug) },
    ],
    uj,
    `studio: cikk draft KÖZZÉTÉVE — ${slug}`,
  );
}

/**
 * ÉLESÍTÉS — `publishAt` := most. ⚠ Soha nem törlés (l. a fejlécet).
 *
 * `scheduled-publish` D1: with `at` (a UTC ISO time already checked by `normaliseScheduleTime`) the field is set to
 * that later time, and the article is live from then on. A scheduled article is not live yet, so it may be scheduled
 * again (a new time) or shown now.
 */
export async function planArticleShow(
  store: ContentStore,
  slug: string,
  most: Date = new Date(),
  at?: string,
  lang?: CopyLang,
): Promise<ArticlePlan> {
  const { elo, draft, head } = await alap(store, slug);
  if (elo === null) throw nincs(slug);
  if (isArticlePublished(elo, most)) throw new PageOpError(`[page] a(z) ${slug} cikk már élő.`);
  // `golive-waits-for-draft`: Élesítés shows the published article, so a waiting draft would be left behind unseen.
  if (draft !== null) throw new PageOpError(`[page] ${resolveCopy(DRAFT_WAITS_KEY, {}, lang)}`);
  const uj = validateArticle({ ...elo, publishAt: at ?? most.toISOString() });
  kapu(uj, slug, lang);
  const message = at === undefined ? `studio: cikk ÉLESÍTVE — ${slug}` : `studio: cikk IDŐZÍTVE ${at}-re — ${slug}`;
  // the draft key is a dependent path: a draft written between this plan and its confirm makes the confirm conflict
  return { ...terv('show', slug, head, [{ op: 'put', path: articleKey(slug), bytes: sorosit(uj) }], uj, message), dependentPaths: [articleDraftKey(slug)] };
}

/** ELREJTÉS — `publishAt` := `null`. Nem kapuzott: a hibás cikket mindig le lehessen venni. */
export async function planArticleHide(store: ContentStore, slug: string): Promise<ArticlePlan> {
  const { elo, head } = await alap(store, slug);
  if (elo === null) throw nincs(slug);
  if (elo.publishAt === null) throw new PageOpError(`[page] a(z) ${slug} cikk már rejtett.`);
  const uj = validateArticle({ ...elo, publishAt: null });
  return terv('hide', slug, head, [{ op: 'put', path: articleKey(slug), bytes: sorosit(uj) }], uj, `studio: cikk ELREJTVE — ${slug}`);
}

/** A short content fingerprint, for the name of a copy that is kept aside in the archive. */
const fingerprint = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex').slice(0, 12);

/**
 * ARCHIVÁLÁS — az élő és a draft az `articles-archive/` alá, EGY commitban.
 *
 * Nothing in the archive is written over: an earlier article or draft of this slug is moved aside under its content's
 * fingerprint. The plain keys stay the last archived article and draft, which a restore brings back.
 */
export async function planArticleArchive(store: ContentStore, slug: string): Promise<ArticlePlan> {
  const { elo, draft, head } = await alap(store, slug);
  if (elo === null) throw nincs(slug);
  const target = articleArchiveKey(slug);
  const archived = articleArchiveDraftKey(slug);
  const [previous, earlierDraft] = await Promise.all([store.read(target), store.read(archived)]);
  const writes: ContentWrite[] = [];
  if (previous !== null) {
    writes.push({ op: 'put', path: target.replace(/\.json$/, `.earlier-${fingerprint(previous.bytes)}.json`), bytes: previous.bytes });
  }
  writes.push({ op: 'put', path: target, bytes: sorosit(elo) }, { op: 'delete', path: articleKey(slug) });
  if (earlierDraft !== null) {
    const aside = archived.replace(/\.saved-draft\.json$/, `.earlier-${fingerprint(earlierDraft.bytes)}.draft.json`);
    writes.push({ op: 'put', path: aside, bytes: earlierDraft.bytes });
    // without a draft now, the older one must leave the key a restore reads
    if (draft === null) writes.push({ op: 'delete', path: archived });
  }
  if (draft !== null) {
    writes.push({ op: 'put', path: archived, bytes: sorosit(draft) });
    writes.push({ op: 'delete', path: articleDraftKey(slug) });
  }
  return terv('archive', slug, head, writes, elo, `studio: cikk ARCHIVÁLVA — ${slug}`);
}

/**
 * VISSZAÁLLÍTÁS — REJTETTEN (`publishAt: null`), a lapéval azonos okból: az archiválás oka épp a
 * rossz tartalom lehetett. ⚠ Foglalt szlugra nevesített hiba.
 *
 * The saved draft comes back too, as a draft (as for a page): it is the person's saved work, and a visitor never reads
 * a draft. A draft that cannot be read as an article stays in the archive, and the article still comes back.
 */
export async function planArticleRestore(store: ContentStore, slug: string): Promise<ArticlePlan> {
  const head = await store.head();
  const archivedDraft = articleArchiveDraftKey(slug);
  const [arch, foglalt, savedDraft, waiting] = await Promise.all([
    olvas(store, articleArchiveKey(slug)),
    store.read(articleKey(slug)),
    store.read(archivedDraft),
    store.read(articleDraftKey(slug)),
  ]);
  if (arch === null) throw new PageOpError(`[page] nincs archivált cikk ezen a szlugon: ${slug}`);
  if (foglalt !== null) {
    throw new PageOpError(`[page] a(z) ${slug} szlugon már áll cikk — a visszaállítás nem ír felül.`);
  }
  const uj = validateArticle({ ...arch, publishAt: null });
  const writes: ContentWrite[] = [
    { op: 'put', path: articleKey(slug), bytes: sorosit(uj) },
    { op: 'delete', path: articleArchiveKey(slug) },
  ];
  if (savedDraft !== null) {
    if (waiting !== null) {
      throw new PageOpError(
        `[page] a(z) ${slug} szlugon már áll piszkozat — a visszaállítás nem ír felül. Előbb vesd el vagy közöld azt.`,
      );
    }
    let readable = true;
    try {
      validateArticle(JSON.parse(new TextDecoder().decode(savedDraft.bytes)) as ArticleDocument);
    } catch (err) {
      console.warn(`[page] WARNING: the archived draft ${archivedDraft} stays in the archive: ${err instanceof Error ? err.message : String(err)}`);
      readable = false;
    }
    if (readable) {
      writes.push({ op: 'put', path: articleDraftKey(slug), bytes: savedDraft.bytes });
      writes.push({ op: 'delete', path: archivedDraft });
    }
  }
  return terv('restore', slug, head, writes, uj, `studio: cikk VISSZAÁLLÍTVA — ${slug}, nem láthatóan`);
}

/** PUBLIKÁLÁS + ÉLESÍTÉS — a draft élővé és láthatóvá, EGY commitban (a lapéval azonos ok). */
export async function planArticlePublishAndShow(
  store: ContentStore,
  slug: string,
  most: Date = new Date(),
  lang?: CopyLang,
): Promise<ArticlePlan> {
  const { elo, draft, head } = await alap(store, slug);
  if (elo === null) throw nincs(slug);
  if (draft === null) {
    throw new PageOpError(
      `[page] a(z) ${slug} cikknek nincs publikálható draftja — ha csak láthatóvá tennéd, az Élesítés (\`lathatova()\`) kell.`,
    );
  }
  const uj = validateArticle({ ...draft, publishAt: most.toISOString() });
  kapu(uj, slug, lang);
  return terv(
    'publishAndShow',
    slug,
    head,
    [
      { op: 'put', path: articleKey(slug), bytes: sorosit(uj) },
      { op: 'delete', path: articleDraftKey(slug) },
    ],
    uj,
    `studio: cikk draft KÖZZÉTÉVE és ÉLESÍTVE — ${slug}`,
  );
}

/** The endings of the other files the archive keeps: exact ones, an imported article's slug may hold a dot. */
const ARCHIVE_COPY = /(?:\.draft|\.saved-draft|\.earlier-[0-9a-f]{12})$/;

/** Az archivált cikkek szlugjai — az Archívum-lista cikk-sorai. */
export async function listArchivedArticles(store: ContentStore): Promise<string[]> {
  return (await store.list('articles-archive/'))
    .map((k) => /^articles-archive\/([^/]+)\.json$/.exec(k)?.[1])
    .filter((s): s is string => s !== undefined && !ARCHIVE_COPY.test(s))
    .sort();
}

/**
 * The Archive list's article rows: the path `lapVisszaallit` restores, and the article's own language (q291: the list
 * said „en” for every article). An unreadable document keeps its row, in the tenant's article language.
 */
export async function listArchivedArticleRows(store: ContentStore): Promise<{ lap: string; nyelvek: string[] }[]> {
  return Promise.all(
    (await listArchivedArticles(store)).map(async (slug) => {
      let lang: unknown;
      try {
        const found = await store.read(articleArchiveKey(slug));
        if (found !== null) lang = (JSON.parse(new TextDecoder().decode(found.bytes)) as { lang?: unknown }).lang;
      } catch {
        lang = undefined;
      }
      return { lap: `articles/${slug}`, nyelvek: [typeof lang === 'string' ? lang : CIKK_NYELV] };
    }),
  );
}
