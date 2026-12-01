import { ARTICLES_DRAFT_PREFIX, ARTICLES_PREFIX, articleDraftKey, articleKey } from '../cms/article-read.ts';
import { normalizeTags, type TagResult } from '../cms/article-tags.ts';
import {
  articleBlocks,
  isArticlePublished,
  isArticleScheduled,
  validateArticle,
  type ArticleDocument,
} from '../cms/article-document.ts';
import { writeBlock, type ArticleBlock } from '../cms/blocks.ts';
import { ContentStoreConflictError } from '../content-store/contract.ts';
import type { ContentStore, ContentVersion } from '../content-store/contract.ts';

import type { StudioHiba } from './api-valasz.ts';
import { MissingCapabilityError, requireCapability } from './authz.ts';
import { withAudit, type AuditContext } from './audit/index.ts';
import { assertContentWriteScope } from './content-scope.ts';
import { mcpNext } from './mcp-copy.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import type { Subject } from './types.ts';

/**
 * A CIKK ÍRÁSA — DRAFT-FEGYELEMMEL — `studio-native-articles` 5.1–5.3.
 *
 * A `lap-mentes.ts` párja, cikkekre. Ami itt MÁS, az mind a draft-fegyelemből jön.
 *
 * ## ⚠⚠ A `publishAt` NEM PARAMÉTER — ez a 5.1 egész tartalma
 *
 * A létrehozó nem kap `publishAt` mezőt, tehát nem tud publikált cikket létrehozni. Ez
 * nem ellenőrzés, hanem TÍPUS: egy ellenőrzést („ha jött publishAt, utasítsd el") a
 * következő szerző kikerülhetné egy második belépési ponttal. A hiányzó paramétert nem
 * lehet kikerülni, csak megírni — és azt a `cikk-mentes.test.ts` meg a
 * `publikalas-hianya.test.ts` is észrevenné.
 *
 * ## ⚠⚠ AZ ÉLŐ CIKK ÍRÁSA A DRAFTBA MEGY (`article-lifecycle` D3 — a korábbi 5.2 elutasítás helyett)
 *
 * A publikált cikk URL-je INDEXELT és MEGOSZTOTT: az olvasó alatt nem változhat a szöveg,
 * változás-nyom nélkül. Korábban ezért az írás ELUTASÍTVA volt (`published_article`), és a
 * javítás visszavonást kívánt. Ma az írás az `articles-draft/<szlug>.json`-ba megy: az élő cikk
 * bájtra változatlan, amíg a szerkesztő a Studio cikk-nézetén (`/studio?cikk=<szlug>`) a
 * Publikálás…-t meg nem nyomja (vagy az ajtó kétfázisú `kozzetetel`-jét a szerkesztő igenjével).
 *
 * ⚠ A válasz ezt KIMONDJA (`draft: true` + `uzenet`) — különben az agent azt hinné, hogy a
 * látogató már az új szöveget látja.
 *
 * ## ⚠ A VERZIÓ-HORGONY ITT A SAJÁT OLVASÁSUNKBÓL JÖN — eltérés a `lap-mentes`-től
 *
 * A lap-mentés a HÍVÓTÓL kapja az `expectedVersion`-t, mert a szerkesztő percekig dolgozik
 * egy megnyitott lapon: ott az a tár-fej a helyes horgony, amiből ELINDULT. Egy MCP
 * blokk-írás viszont EGY kör: olvasás és írás ugyanabban a hívásban. A horgony ezért a
 * saját olvasásunk feje.
 *
 * ⚠ Ez SZŰKEBB versenyablak, nem hiánya: a CAS továbbra is valódi, és a `commit` dob, ha
 * közben más írt. Amit ez NEM véd: azt, hogy a hívó egy RÉGEBBI blokk-listából címez — az
 * ellen a friss lista visszaadása (1.4) és a leírás figyelmeztetése véd.
 *
 * ## ⚠ SOSEM DOB — nevesített válasz, D6-alakban
 *
 * Ugyanaz az elv, mint a `lap-mentes`-nél, de itt a hiba-alak a `StudioHiba`
 * (`error`/`message`/`nextStep`), mert a hívó a protokollon túl egy AGENT: a `nextStep` az
 * egyetlen dolog, ami megkülönbözteti a használható elutasítást a zajtól.
 */

export type CikkFuggosegek = {
  readonly store: ContentStore;
  readonly subject: Subject;
  readonly audit: AuditContext;
  readonly lang?: CopyLang;
  /**
   * ⚠ INJEKTÁLHATÓ ÓRA. A `updatedAt` valós időt ír, tehát a selftest enélkül a saját
   * futási idejét mérné — és egy „a dokumentum nem változott" állítás sosem lenne
   * reprodukálható.
   */
  readonly most?: () => Date;
};

export type CikkValasz<T> = ({ readonly ok: true } & T) | ({ readonly ok: false } & StudioHiba);

/**
 * A SIKERES ÍRÁS eredménye.
 *
 * ⚠ A `doc` a HÍVÁSI LÁNCNAK szól, nem a hívónak: belőle áll elő a szerkezeti kontextus
 * (5b.1), extra tár-olvasás nélkül. A protokollra menő válaszból a route KIVESZI — a
 * törzs 12–34 ezer bájt, és a hívó épp az imént küldte el. Egy visszaküldött törzs
 * kétszer fizettetné meg ugyanazt a szöveget, és a következő írását rontaná el vele.
 */
export type IrasEredmeny = {
  readonly blocks: ArticleBlock[];
  readonly verzio: string;
  readonly doc: ArticleDocument;
  /** `article-lifecycle` D3: az írás mindig a draftba megy. */
  readonly draft?: true;
  readonly uzenet?: string;
};

const hiba = (error: StudioHiba['error'], message: string, nextStep: string): { ok: false } & StudioHiba => ({
  ok: false,
  error,
  message,
  nextStep,
});

/**
 * ⚠ A SZLUG ALAKJA KÖTÖTT, mert ez lesz az URL. `/articles/<szlug>.html` — a `.html`-t a
 * route birtokolja, tehát a szlugban NEM szerepel. Egy `spec.html` szlugból
 * `/articles/spec.html.html` lenne, és a hiba a megosztott linken derülne ki.
 */
const SZLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A közös hiba-fordítás — a három művelet UGYANAZOKBA a falakba ütközik. */
function valaszHibabol(err: unknown, lang?: CopyLang): { ok: false } & StudioHiba {
  if (err instanceof MissingCapabilityError) {
    return hiba(
      'nincs_jogosultsag',
      err.message,
      mcpNext('article.noPermission'),
    );
  }
  if (err instanceof ContentStoreConflictError) {
    return hiba(
      'konfliktus',
      resolveCopy('mcp.articleSave.conflict', { paths: err.contendedPaths.join(', ') }, lang),
      mcpNext('article.conflict'),
    );
  }
  return hiba(
    'iras_sikertelen',
    err instanceof Error ? err.message : String(err),
    mcpNext('article.writeFailed'),
  );
}

const sorosit = (doc: ArticleDocument): Uint8Array =>
  new TextEncoder().encode(`${JSON.stringify(doc, null, 2)}\n`);

/**
 * ÚJ CIKK — MINDIG DRAFTKÉNT (5.1).
 *
 * ⚠ A bemenet NEM hordoz `publishAt`-ot, és nem is fog: l. a fejlécet.
 */
export async function letrehozCikket(
  f: CikkFuggosegek,
  input: {
    readonly slug: string;
    readonly title: string;
    readonly summary: string;
    readonly body: string;
    /** `article-tags` D2: optional; normalised by the tag rule, the site's existing spellings reused. */
    readonly tags?: readonly string[];
  },
): Promise<CikkValasz<IrasEredmeny>> {
  const kulcs = articleKey(input.slug);
  try {
    requireCapability(f.subject, 'content.write');

    if (!SZLUG.test(input.slug)) {
      return hiba(
        'invalid_slug',
        resolveCopy('mcp.articleSave.invalidSlug', { slug: JSON.stringify(input.slug) }, f.lang),
        mcpNext('article.invalidSlug'),
      );
    }

    return await withAudit(
      f.subject,
      { action: 'cikk.letrehozas', resource: kulcs },
      f.audit,
      async () => {
        const letezo = await f.store.read(kulcs);
        if (letezo !== null) {
          // ⚠ A LÉTEZŐ CIKK FELÜLÍRÁSA NÉMA ADATVESZTÉS volna: a `put` az egész
          // dokumentumot cseréli, tehát egy elgépelt szlug egy kész cikket törölne.
          return hiba(
            'article_exists',
            resolveCopy('mcp.articleSave.articleExists', { slug: JSON.stringify(input.slug) }, f.lang),
            mcpNext('article.exists'),
          );
        }

        /*
         * ⚠⚠ ITT SZÜLETIK A DRAFT-FEGYELEM. A `publishAt: null` LITERÁL: nem a bemenetből
         * jön, nem alapértelmezés, és nincs ág, ami mást írna ide. A `updatedAt: null`
         * ugyanígy — egy sosem szerkesztett dokumentumnak nincs módosítási ideje.
         */
        const tagResult = input.tags === undefined ? null : normalizeTags(input.tags, await siteTags(f.store));
        if (tagResult !== null && !tagResult.ok) return tagError(tagResult, f.lang);
        const doc = validateArticle({
          slug: input.slug,
          title: input.title,
          summary: input.summary,
          body: input.body,
          publishAt: null,
          updatedAt: null,
          type: 'article',
          ...(tagResult !== null && tagResult.tags.length > 0 ? { tags: tagResult.tags } : {}),
        });

        assertContentWriteScope([kulcs]);
        const verzio: ContentVersion = await f.store.commit(
          [{ op: 'put', path: kulcs, bytes: sorosit(doc) }],
          {
            message: `studio: ${input.slug} cikk létrehozva (draft)`,
            /*
             * ⚠ A HORGONY A MAI FEJ, és a szándék kimondva: „a mai állapotból indultam, és
             * akkor még nem volt ilyen cikk". Ha közben valaki létrehozza, a `commit`
             * konfliktust dob — a hívó `konfliktus`-t kap, nem `article_exists`-et, és ez
             * pontosan igaz: a versenyt nem mi döntöttük el.
             */
            expectedVersion: await f.store.head(),
          },
        );

        return {
          ok: true as const,
          // ⚠ A friss blokk-lista a létrehozásnál is utazik: a hívó ezzel tud azonnal
          // javítani, második olvasás nélkül.
          blocks: articleBlocks(doc),
          verzio: verzio.oid,
          doc,
        };
      },
    );
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

/**
 * EGY BLOKK ÁTÍRÁSA egy cikkben (1.5 + 5.2).
 *
 * A blokk-szintű szabályokat (`unknown_block`, `empty_text`, `blank_line`, `image_block`)
 * a `writeBlock` dönti el; ez a függvény a TÁRAT, a JOGOT és a DRAFT-ÁLLAPOTOT kezeli.
 */
export async function irCikkBlokkot(
  f: CikkFuggosegek,
  input: { readonly slug: string; readonly blokkId: string; readonly szoveg: string },
): Promise<CikkValasz<IrasEredmeny>> {
  const kulcs = articleKey(input.slug);
  // ⚠ AZ ÍRÁS A DRAFTBA MEGY (`article-lifecycle` D3) — az élő cikk a Publikálásig változatlan.
  // Az alap a meglévő draft (különben a második írás az elsőt törölné), ha nincs, az élő cikk.
  const draftKulcs = articleDraftKey(input.slug);
  const most = f.most ?? (() => new Date());
  try {
    requireCapability(f.subject, 'content.write');

    return await withAudit(
      f.subject,
      { action: 'cikk.blokk-iras', resource: `${draftKulcs}#${input.blokkId}` },
      f.audit,
      async () => {
        const talalt = (await f.store.read(draftKulcs)) ?? (await f.store.read(kulcs));
        if (talalt === null) {
          return hiba(
            'unknown_article',
            resolveCopy('mcp.articleSave.unknownArticle', { slug: JSON.stringify(input.slug) }, f.lang),
            mcpNext('article.unknownArticle'),
          );
        }
        const doc = validateArticle(JSON.parse(new TextDecoder().decode(talalt.bytes)) as ArticleDocument);

        // ⚠ A PUBLIKÁLT cikk írása MÁR NEM elutasított (`article-lifecycle`, BREAKING, szándékos):
        // a draftba kerül, a látogató az élőt látja, amíg valaki nem publikálja.
        const nap = most();
        const eloVolt = isArticlePublished(doc, nap) || isArticleScheduled(doc, nap);

        const ujTorzs = writeBlock(doc.body, input.blokkId, input.szoveg);
        // ⚠ A blokk-szintű elutasítás VÁLTOZATLANUL megy tovább: a `writeBlock` üzenete
        // pontosabb, mint bármi, amit itt újrafogalmaznánk (és a `nextStep`-je a LÉTEZŐ
        // azonosítókat is viszi).
        if (!ujTorzs.ok) return { ...ujTorzs };

        const ujDoc = validateArticle({
          ...doc,
          body: ujTorzs.body,
          updatedAt: nap.toISOString(),
        });

        assertContentWriteScope([draftKulcs]);
        const verzio = await f.store.commit([{ op: 'put', path: draftKulcs, bytes: sorosit(ujDoc) }], {
          message: `studio: ${input.slug} — ${input.blokkId} blokk átírva (draft)`,
          expectedVersion: talalt.version,
        });

        return {
          ok: true as const,
          blocks: ujTorzs.blocks,
          verzio: verzio.oid,
          doc: ujDoc,
          draft: true as const,
          uzenet:
            resolveCopy('mcp.articleSave.draftSaved', {}, f.lang) +
            (eloVolt ? resolveCopy('mcp.articleSave.draftSavedLiveWarning', {}, f.lang) : '') +
            resolveCopy('mcp.articleSave.draftPublishInstructions', {}, f.lang),
        };
      },
    );
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

/** Every tag the site's articles carry, published and draft (`article-tags` D1: a new tag reuses an existing spelling). */
export async function siteTags(store: ContentStore): Promise<string[]> {
  const keys = [...(await store.list(ARTICLES_PREFIX)), ...(await store.list(ARTICLES_DRAFT_PREFIX))].filter((k) => k.endsWith('.json'));
  const out: string[] = [];
  for (const k of keys.sort()) {
    const doc = await store.read(k);
    if (doc === null) continue;
    try {
      const tags = (JSON.parse(new TextDecoder().decode(doc.bytes)) as { tags?: unknown }).tags;
      if (Array.isArray(tags)) for (const t of tags) if (typeof t === 'string') out.push(t);
    } catch {
      console.warn(`[cikk-mentes] WARNING unreadable article skipped for the tag list: ${k}`);
    }
  }
  return out;
}

function tagError(r: Extract<TagResult, { ok: false }>, lang?: CopyLang): { ok: false } & StudioHiba {
  const reason = resolveCopy(`mcp.articleTags.${r.reason}`, { tag: r.tag ?? '' }, lang);
  return hiba('invalid_tags', resolveCopy('mcp.articleSave.tagsInvalid', { reason }, lang), mcpNext('article.tagsInvalid'));
}

export type ArticleTagsResult = {
  readonly version: string | null;
  readonly tags: string[];
  readonly draft: true;
  readonly changed: boolean;
  readonly message: string;
  /** The given tags dropped as a duplicate of another in the same list; said in `message` too. */
  readonly merged?: readonly string[];
};

/**
 * AN ARTICLE'S WHOLE TAG LIST INTO ITS DRAFT (`article-tags` D2) — the same draft discipline as `irCikkBlokkot`: the
 * base is the draft, else the live article; the live article stays unchanged until it is published. An unchanged list
 * writes nothing. The log carries the slug and the count, never the tags (D6).
 */
export async function setArticleTags(
  f: CikkFuggosegek,
  input: { readonly slug: string; readonly tags: readonly string[] },
): Promise<CikkValasz<ArticleTagsResult>> {
  const key = articleKey(input.slug);
  const draftKey = articleDraftKey(input.slug);
  const now = f.most ?? (() => new Date());
  try {
    requireCapability(f.subject, 'content.write');
    return await withAudit(f.subject, { action: 'article.tags', resource: draftKey }, f.audit, async () => {
      const found = (await f.store.read(draftKey)) ?? (await f.store.read(key));
      if (found === null) {
        return hiba('unknown_article', resolveCopy('mcp.articleSave.unknownArticle', { slug: JSON.stringify(input.slug) }, f.lang), mcpNext('article.unknownArticle'));
      }
      const doc = validateArticle(JSON.parse(new TextDecoder().decode(found.bytes)) as ArticleDocument);
      const r = normalizeTags(input.tags, await siteTags(f.store));
      if (!r.ok) return tagError(r, f.lang);
      // a dropped duplicate is said, not swallowed: Claude may have meant two different tags
      const merged = r.merged.length > 0 ? { merged: r.merged } : {};
      const mergedNote = r.merged.length > 0 ? resolveCopy('mcp.articleSave.tagsMerged', { tags: r.merged.join(', ') }, f.lang) : '';
      const oldTags = doc.tags ?? [];
      if (oldTags.length === r.tags.length && oldTags.every((t, i) => t === r.tags[i])) {
        return { ok: true as const, version: null, tags: r.tags, draft: true as const, changed: false, message: resolveCopy('mcp.articleSave.tagsUnchanged', {}, f.lang) + mergedNote, ...merged };
      }
      const at = now();
      const wasLive = isArticlePublished(doc, at) || isArticleScheduled(doc, at);
      const { tags: _oldTags, ...rest } = doc;
      const nextDoc = validateArticle({ ...rest, ...(r.tags.length > 0 ? { tags: r.tags } : {}), updatedAt: at.toISOString() } as ArticleDocument);
      assertContentWriteScope([draftKey]);
      const commit = await f.store.commit([{ op: 'put', path: draftKey, bytes: sorosit(nextDoc) }], {
        message: `studio: ${input.slug} — tags (${r.tags.length}) into the draft`,
        expectedVersion: found.version,
      });
      console.info(`[cikk-mentes] tags set slug=${input.slug} count=${r.tags.length} live=${wasLive}`);
      return {
        ok: true as const,
        version: commit.oid,
        tags: r.tags,
        draft: true as const,
        changed: true,
        message:
          (r.tags.length > 0 ? resolveCopy('mcp.articleSave.tagsSaved', { tags: r.tags.join(', ') }, f.lang) : resolveCopy('mcp.articleSave.tagsCleared', {}, f.lang)) +
          mergedNote +
          (wasLive ? resolveCopy('mcp.articleSave.draftSavedLiveWarning', {}, f.lang) : '') +
          resolveCopy('mcp.articleSave.draftPublishInstructions', {}, f.lang),
        ...merged,
      };
    });
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

