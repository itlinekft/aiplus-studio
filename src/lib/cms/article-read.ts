import { contentStore } from '../content-store/server.ts';

import { isArticlePublished, validateArticle, type ArticleDocument } from './article-document.ts';

/**
 * CIKK-OLVASÁS A TÁR-SZERZŐDÉSEN — `studio-native-articles` 2.4.
 *
 * ## ⚠⚠ EZ A MODUL VÁLTJA A `src/lib/articles.ts`-t — ÉS A RÉGI KIESIK
 *
 * A `content-store-activation` szándékosan hagyta a cikkeket a lemezen, mert NÉGY élő
 * lemezes fogyasztójuk volt (`sitemap.ts`, `llms.txt/route.ts`, `articles/[slug]/page.tsx`,
 * `ArticleShell.tsx`). A 0.5 tulajdonosi döntése ezt a sorozatot zárja le.
 *
 * ⚠ A két olvasó NEM él együtt. Egy megmaradt `readFileSync`-es út azt jelentené, hogy a
 * Studióban írt cikk a lapon nem látszik — és ez a NÉMA fajta hiba: a mentés sikerül, a
 * lap régi szöveget mutat, és semmi nem szól. Ezért a `articles.ts` a 2.4-gyel törlődik,
 * nem marad „tartalékként".
 *
 * ## ⚠ ASZINKRON, mert a tár az
 *
 * A `ContentStore.read()` aszinkron (a `git`-ág hálózatot hív). A cikk-lap és a sitemap
 * emiatt `async` lett — a Next ezt mindkettőn engedi. ⚠ A cikk-route SSG
 * (`dynamicParams = false`), tehát a hívás BUILD-időben fut le, nem kérésenként.
 *
 * ## A KULCS-ALAK
 *
 * `articles/<szlug>.json`, a tartalom-gyökérhez képest RELATÍVAN — ugyanaz a szabály,
 * mint a lapoknál (`pages/<base>.<locale>.json`). ⚠ A cikk EGYNYELVŰ: nincs `.<locale>`
 * tag a néven, mert a hat cikk mind angol, és a frontmatter `lang` mezője hordozza a
 * nyelvet. Egy kitalált `.en.json` utótag azt ígérné, hogy van magyar párjuk.
 */

export const ARTICLES_PREFIX = 'articles/';

/**
 * A CIKK DRAFTJA és ARCHÍVUMA — `article-lifecycle` D3. KÜLÖN előtag, nem mező a dokumentumban:
 * ugyanaz az érv, mint a lapoknál (`document-key.ts`) — a nyilvános olvasók az `articles/`-t
 * sorolják, tehát a draft és az archivált cikk SZERKEZETILEG kiesik, egy elfelejtett szűrő-ág
 * nélkül is. ⚠ A `list('articles/')` az `articles-draft/`-ot NEM adja vissza (más előtag).
 */
export const ARTICLES_DRAFT_PREFIX = 'articles-draft/';
export const ARTICLES_ARCHIVE_PREFIX = 'articles-archive/';

/** A cikk kulcsa a TARTALOM-GYÖKÉRHEZ képest. */
export const articleKey = (slug: string): string => `${ARTICLES_PREFIX}${slug}.json`;
/** A cikk DRAFTJÁNAK kulcsa: `articles-draft/<szlug>.json`. */
export const articleDraftKey = (slug: string): string => `${ARTICLES_DRAFT_PREFIX}${slug}.json`;
/** Az archivált cikk kulcsa: `articles-archive/<szlug>.json`. */
export const articleArchiveKey = (slug: string): string => `${ARTICLES_ARCHIVE_PREFIX}${slug}.json`;
/**
 * The key of an archived draft, the one a restore brings back: `articles-archive/<slug>.saved-draft.json`.
 * ⚠ Earlier code kept it as `<slug>.draft.json` and a restore left it there, so such a file can be far older than the
 * article: nothing writes over it and no restore reads it. The list of archived articles skips both endings.
 */
export const articleArchiveDraftKey = (slug: string): string => `${ARTICLES_ARCHIVE_PREFIX}${slug}.saved-draft.json`;

/**
 * Egy cikk a tárból. `null` = NINCS ILYEN; minden más hiba DOB.
 *
 * ⚠ A `null` KIZÁRÓLAG a nem-létezés. A törött JSON és az érvénytelen dokumentum DOBÁS —
 * egy `null` ott 404-et adna egy LÉTEZŐ cikkre, és a hibát a legrosszabb helyen, az
 * olvasó előtt rejtené el.
 */
export async function readArticle(slug: string): Promise<ArticleDocument | null> {
  const { store } = contentStore();
  const found = await store.read(articleKey(slug));
  if (found === null) return null;

  let doc: unknown;
  try {
    doc = JSON.parse(new TextDecoder().decode(found.bytes));
  } catch (err) {
    throw new Error(
      `[cms.article-read] A cikk-dokumentum nem értelmezhető JSON: ${articleKey(slug)} — ` +
        `${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return validateArticle(doc as ArticleDocument);
}

/**
 * A SZERKESZTŐ olvasása: a cikk DRAFTJA, ha van, különben az élő — `article-lifecycle` D3.
 * ⚠ CSAK a Studio és a Studio MCP hívja (audit, állapot); a nyilvános út a `readPublishedArticle`.
 */
export async function readArticleForEdit(slug: string): Promise<ArticleDocument | null> {
  const { store } = contentStore();
  const draft = await store.read(articleDraftKey(slug));
  if (draft === null) return readArticle(slug);
  return validateArticle(JSON.parse(new TextDecoder().decode(draft.bytes)) as ArticleDocument);
}

/** A tárban lévő cikkek szlugjai, ábécérendben. */
export async function readArticleSlugs(): Promise<string[]> {
  const { store } = contentStore();
  const names = await store.list(ARTICLES_PREFIX);
  return names
    .filter((n) => n.endsWith('.json'))
    .map((n) => n.slice(ARTICLES_PREFIX.length).replace(/\.json$/, ''))
    .sort();
}

/**
 * A NYILVÁNOS olvasás: a cikk, ha PUBLIKÁLT; `null`, ha nincs, draft vagy ütemezett.
 *
 * ⚠ A `readArticle` a Studio MCP-é is (draftot is ad). A cikk-route ezt hívja: egy
 * `cikk_letrehoz`-zal született draft (`publishAt: null`) különben a következő builddel
 * kikerülne a nyilvános lapra — a publikálás a tulajdonos lépése, nem a buildé.
 */
export async function readPublishedArticle(slug: string, now: Date = new Date()): Promise<ArticleDocument | null> {
  const doc = await readArticle(slug);
  return doc !== null && isArticlePublished(doc, now) ? doc : null;
}

/**
 * A PUBLIKÁLT cikkek, LEGÚJABB ELÖL — a cikk-route, a sitemap és az `llms.txt` bemenete.
 *
 * ⚠ A draft és az ütemezett cikk NINCS benne. Előtte a lista csak a végére rendezte a
 * draftot, és a sitemap, az `llms.txt` és a `generateStaticParams` is kiírta.
 */
export async function readPublishedArticles(now: Date = new Date()): Promise<ArticleDocument[]> {
  const szlugok = await readArticleSlugs();
  const dokumentumok = await Promise.all(szlugok.map((s) => readPublishedArticle(s, now)));
  return dokumentumok
    .filter((d): d is ArticleDocument => d !== null)
    .sort((a, b) => ((a.publishAt as string) < (b.publishAt as string) ? 1 : -1));
}
