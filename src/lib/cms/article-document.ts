/**
 * A CIKK MINT DOKUMENTUM — `studio-native-articles` 1.1.
 *
 * Tézis: a `content-articles` spec MODIFIED követelménye („Articles authored as MDX
 * content"), ami a MAI állapotot is helyesbíti.
 *
 * ## ⚠⚠ MIT HELYESBÍT EZ, ÉS MIÉRT NEM „MDX"
 *
 * Mérve 2026-09-24: a cikkek NEM MDX-ben élnek. Fejenként `content/articles/<slug>.md`
 * (aminek a frontmatterjét olvassuk, a törzsét NEM) ÉS `<slug>.body.html`, amit a pandoc
 * egy MÁSIK repóban renderel. A főspec „MDX" szava olyan állapotot ír le, ami nem áll fenn
 * — a drift a specifikáció oldalán van. Ez a dokumentum-alak a helyreigazítás: a törzs
 * MARKDOWN, egy dokumentumban, a tartalom-tárban.
 *
 * ## A MEZŐK, ÉS AMI A SPEC-EN FELÜL VAN
 *
 * A spec magja: `{ slug, title, summary, body, publishAt, updatedAt, type? }`. A mai lapok
 * viszont ennél többet RENDERELNEK (címke-sor, olvasási idő, célközönség, sorozat-jelölés),
 * és a `llms.txt` meg a `sitemap.xml` is ebből él. Ezek a mezők ezért NEM maradhatnak ki —
 * egy „spec-tiszta", de kevesebbet tudó dokumentum a migrációnál veszítene tartalmat, és a
 * veszteség a kész lapon látszana először.
 *
 * ⚠ A LEKÉPEZÉS a mai frontmatterből, és ezt egy helyen mondjuk ki, mert a migráció (2.1)
 * ebből dolgozik:
 *
 *   | frontmatter   | dokumentum   | megjegyzés                                           |
 *   |---------------|--------------|------------------------------------------------------|
 *   | `title`       | `title`      |                                                      |
 *   | `description` | `summary`    | a spec neve; a `<meta description>` ebből jön        |
 *   | `date`        | `publishAt`  | ⚠ ISO-dátum; `null` = DRAFT (5.1)                    |
 *   | —             | `updatedAt`  | a frontmatterben nincs; migrációnál `null`           |
 *   | (a törzs)     | `body`       | markdown, frontmatter NÉLKÜL                         |
 *   | `tags`        | `tags`       |                                                      |
 *   | `duration`    | `duration`   | „12 min" — SZÖVEG, nem szám (a mai alak)             |
 *   | `audience`    | `audience`   |                                                      |
 *   | `lang`        | `lang`       | mind a hat mai cikk `en`                             |
 *   | `series`      | `series`     |                                                      |
 *   | `series_part` | `seriesPart` | ⚠ camelCase: a dokumentum-mezők itt camelCase-ek      |
 *
 * ## ⚠ A `heroImage` KÜLÖN MEZŐ, ÉS EZ MÉRÉS EREDMÉNYE
 *
 * Ma a hero-képet a renderelő REGEXSZEL keresi ki a HTML-törzsből
 * (`articles.ts` `heroImageOf`). Ez azért működik, mert a pandoc-lánc oda beírja. A
 * markdown forrásban viszont a hero HÁROM különböző alakban áll (mérve 2026-09-24 a hat
 * forráson): négyben nyers `<img …class="hero-image">`, kettőben `<!-- HERO -->` JELÖLŐ,
 * amit az upstream `build.sh` cserél képre. Egy regex-alapú kinyerés tehát két cikken ma
 * NÉMÁN semmit nem találna. A dokumentum ezért NEVESÍTETT mezőben hordozza — a migráció
 * oldja fel egyszer, nem a renderelő minden kérésnél.
 */
import type { ArticleBlock } from './blocks.ts';
import { deriveBlocks } from './blocks.ts';
import { tagListShapeProblem } from './article-tags.ts';

const LABEL = '[cms.article]';

/**
 * A dokumentum `type`-ja. ⚠ A DOKUMENTUM FAJTÁJA, nem a cikk műfaja: a tár ugyanazon
 * gyökér alatt lap- és cikk-dokumentumokat is hordoz, és egy fogyasztó, ami rossz alakra
 * számít, a mezők hiányán fog elhasalni — nem azon, hogy tudja, mit kapott.
 */
export const ARTICLE_TYPE = 'article' as const;

export type ArticleDocument = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  /** A törzs MARKDOWN-ban. ⚠ Frontmatter NÉLKÜL — a metaadat a mezőkben áll. */
  readonly body: string;
  /**
   * Publikálás ideje ISO-alakban.
   *
   * ⚠ `null` = DRAFT, és ez a mező hordozza az 5.1-et: az agent által létrehozott cikk
   * KÖTELEZŐEN `null`-lal születik. A hiányzó mező NEM megengedett — a lap-modellben a
   * hiány „publikált"-at jelent (`block-model.ts`), és ugyanez a konvenció itt azt adná,
   * hogy egy elfelejtett mező PUBLIKÁLJA a cikket. A cikknél ez a rosszabb irány.
   */
  readonly publishAt: string | null;
  /** Utolsó érdemi módosítás ISO-alakban, vagy `null`, ha sosem volt. */
  readonly updatedAt: string | null;
  readonly type?: typeof ARTICLE_TYPE;

  // — a mai lapok által RENDERELT metaadat, l. a fejléc leképezés-tábláját —
  readonly tags?: readonly string[];
  readonly duration?: string;
  readonly audience?: readonly string[];
  readonly lang?: string;
  readonly series?: string;
  readonly seriesPart?: number;
  /** A hero-kép URL-je, feloldva. ⚠ Nem a törzsből regexeljük — l. a fejlécet. */
  readonly heroImage?: string;
};

const szoveg = (v: unknown): v is string => typeof v === 'string';

/**
 * Hangos validáció — a törött dokumentum az olvasáskor bukjon, ne az ügyfél előtt.
 *
 * ⚠ Ugyanaz az elv, mint a `validatePage`-nél: visszaadja UGYANAZT az objektumot, hogy a
 * hívó láncolhassa. Ami itt NEM dob: a `body` TARTALMA. Egy üres törzsű cikk érvényes
 * dokumentum (egy frissen létrehozott draft pont ilyen) — hogy publikálható-e, az MÁS
 * kérdés, és az audit felel rá (3.x), nem ez.
 */
export function validateArticle<A extends ArticleDocument>(doc: A): A {
  for (const mezo of ['slug', 'title', 'summary', 'body'] as const) {
    if (!szoveg(doc[mezo])) {
      throw new Error(
        `${LABEL} Hiányzó vagy nem szöveges "${mezo}" mező — szlug: ${JSON.stringify(doc.slug)}. ` +
          'A cikk-dokumentum kötelező mezői: slug, title, summary, body.',
      );
    }
  }
  if (doc.slug.trim() === '') {
    throw new Error(`${LABEL} Üres "slug". A szlug adja a cikk URL-jét, tehát nem lehet üres.`);
  }
  for (const mezo of ['publishAt', 'updatedAt'] as const) {
    const ertek = doc[mezo];
    if (ertek === undefined) {
      throw new Error(
        `${LABEL} A "${mezo}" mező HIÁNYZIK — szlug: ${JSON.stringify(doc.slug)}. ` +
          'Adj ISO-dátumot, vagy KIMONDOTT null-t. A hiány itt nem alapértelmezés: a ' +
          'publishAt hiánya a lap-modellben „publikált"-at jelent, és egy elfelejtett mező ' +
          'nem publikálhat cikket.',
      );
    }
    if (ertek !== null && Number.isNaN(Date.parse(ertek))) {
      throw new Error(
        `${LABEL} Értelmezhetetlen "${mezo}": ${JSON.stringify(ertek)} — szlug: ${JSON.stringify(doc.slug)}. ` +
          'Várt alak: ISO-dátum vagy null.',
      );
    }
  }
  // `article-tags` D1: the shape only — a read is never gated by the tag rule, which binds the writes.
  const tagProblem = tagListShapeProblem(doc.tags);
  if (tagProblem !== null) throw new Error(`${LABEL} ${tagProblem} — slug: ${JSON.stringify(doc.slug)}.`);
  if (doc.type !== undefined && doc.type !== ARTICLE_TYPE) {
    throw new Error(
      `${LABEL} Ismeretlen dokumentum-típus: ${JSON.stringify(doc.type)} — ` +
        `szlug: ${JSON.stringify(doc.slug)}. Cikk-dokumentumon a "type" csak "${ARTICLE_TYPE}" lehet.`,
    );
  }
  return doc;
}

/**
 * Publikált-e a cikk. ⚠ A `null` DRAFT, a jövőbeli dátum ÜTEMEZETT — és egyik sem
 * publikált. Az 5.2 mindkettőt elutasítja íráskor, de MÁS üzenettel: a draft szabadon
 * írható, a publikált nem.
 */
export function isArticlePublished(doc: ArticleDocument, now: Date = new Date()): boolean {
  if (doc.publishAt === null) return false;
  return Date.parse(doc.publishAt) <= now.getTime();
}

/** Ütemezett-e: van dátuma, de még nem járt le. */
export function isArticleScheduled(doc: ArticleDocument, now: Date = new Date()): boolean {
  if (doc.publishAt === null) return false;
  return Date.parse(doc.publishAt) > now.getTime();
}

/**
 * A CIKK `lastmod`-ja a sitemaphoz — `studio-native-articles` 6.4.
 *
 * ⚠⚠ A SORREND NEM MINDEGY: `updatedAt` ELŐBB, `publishAt` csak utána. A megjelenés
 * dátuma nem mozdul, amikor a cikket JAVÍTJÁK — a `publishAt`-ra épülő sitemap tehát egy
 * átírt cikket VÁLTOZATLANNAK mutatna a keresőnek. A hiba NÉMA: a lap jól renderel, a
 * sitemap érvényes, csak épp nem kéri az újraindexelést.
 *
 * ⚠ Ez a migrációval vált éles kérdéssé: a `updatedAt` addig MINDIG `null` volt (a
 * pandoc-lánc nem ismerte), a Studio írása óta viszont valódi értéket kap.
 *
 * ⚠ Üres sztringet ad, ha egyik dátum sincs (draft): a hívó ilyenkor HAGYJA EL a
 * `lastModified` mezőt. Egy kitalált „ma" dátum minden futásnál mozdulna, és a sitemap
 * minden deploynál azt állítaná, hogy minden cikk megváltozott.
 */
export function articleLastModified(doc: ArticleDocument): string {
  return (doc.updatedAt ?? doc.publishAt ?? '').slice(0, 10);
}

/** A cikk blokkjai. ⚠ SZÁRMAZTATOTT a törzsből, nem tárolt — l. `blocks.ts`. */
export function articleBlocks(doc: ArticleDocument): ArticleBlock[] {
  return deriveBlocks(doc.body);
}

export const ARTICLE_ERROR_LABEL = LABEL;
