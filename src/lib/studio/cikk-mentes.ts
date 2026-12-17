import { ARTICLES_DRAFT_PREFIX, ARTICLES_PREFIX, articleDraftKey, articleKey } from '../cms/article-read.ts';
import { normalizeTags, type TagResult } from '../cms/article-tags.ts';
import {
  articleBlocks,
  isArticlePublished,
  isArticleScheduled,
  validateArticle,
  type ArticleDocument,
} from '../cms/article-document.ts';
import { placeImageLine, writeBlock, type ArticleBlock } from '../cms/blocks.ts';
import { ContentStoreConflictError, ContentStoreOutcomeUnknownError } from '../content-store/contract.ts';
import type { AssetStore, ContentStore, ContentVersion } from '../content-store/contract.ts';
import { assetNevUrlbol, assetUrl } from '../content-store/asset-nev.ts';
import { noticeAfterWrite } from './schedule-notice.ts';
import { kepMeret } from './kep-meret.ts';
import { resolvePlacementAlt } from './kep-elhelyezes.ts';

import type { StudioHiba } from './api-valasz.ts';
import { MissingCapabilityError, requireCapability } from './authz.ts';
import { withAudit, type AuditContext } from './audit/index.ts';
import { assertContentWriteScope } from './content-scope.ts';
import { storeErrorSentence } from './store-error.ts';
import { mcpNext } from './mcp-copy.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { checkArticleTexts, noteGate, readGateLists, type AuditNotes, type GateRefusal, type GateText, type GateWarning } from './article-gate.ts';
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
  /**
   * `shared-studio-plugin` D4: whether the site runs on the own line, for the plugin path's fallback (`tenant-kit.ts`).
   * Absent, `sajatVonalon()` decides.
   */
  readonly selfHosted?: boolean;
  /** The call's audit notes (`toolFutas`): the article gate's codes go there. */
  readonly notes?: AuditNotes;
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
  /** `shared-studio-plugin` D4: the article gate's warnings (a banned phrase; a named client on a per-tenant site). */
  readonly warnings?: readonly GateWarning[];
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

/**
 * A slug of an EXISTING article that could leave its own key: `../articles/x` turns the draft key into the live one.
 * Looser than `SZLUG` on purpose, so an imported article with an older name stays editable.
 */
const escapesKey = (slug: string): boolean => /[/\\]|\.\./u.test(slug);

/**
 * `golive-waits-for-draft`: while the PUBLISHED article waits for its time, a draft write says the time shows the
 * published version.
 */
async function articleScheduleNotice(f: Pick<CikkFuggosegek, 'store' | 'lang'>, slug: string, now: Date): Promise<string> {
  const notice = await noticeAfterWrite(
    async () => {
      const found = await f.store.read(articleKey(slug));
      return found === null ? [] : [(JSON.parse(new TextDecoder().decode(found.bytes)) as { publishAt?: unknown }).publishAt];
    },
    f.lang,
    now,
  );
  return notice === '' ? '' : `${notice} `;
}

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
    storeErrorSentence(err, lang) ?? (err instanceof Error ? err.message : String(err)),
    // `article.writeFailed` says the article is unchanged, which an unknown outcome cannot promise: read it again first.
    mcpNext(err instanceof ContentStoreOutcomeUnknownError ? 'article.conflict' : 'article.writeFailed'),
  );
}

/**
 * THE ARTICLE GATE (`shared-studio-plugin` D4), before anything is read or written for the article itself. The lists are
 * read once here and serve every check of this call. A refusal returns before the write, so nothing is stored; its
 * codes reach the call's audit row and make it `failed`.
 */
async function gate(
  f: CikkFuggosegek,
  texts: readonly GateText[],
): Promise<{ readonly refusal: ({ ok: false } & StudioHiba & Omit<GateRefusal, 'error' | 'message' | 'nextStep'>) | null; readonly warnings: readonly GateWarning[] }> {
  const lists = await readGateLists(f.store, f.selfHosted);
  const r = checkArticleTexts(lists, texts, f.lang);
  noteGate(f.notes, r.auditCodes, r.refusal !== null);
  if (r.refusal === null) return { refusal: null, warnings: r.warnings };
  const { error, message, nextStep, ...rest } = r.refusal;
  return { refusal: { ok: false, error, message, nextStep, ...rest }, warnings: [] };
}

const withWarnings = (warnings: readonly GateWarning[]): { warnings?: readonly GateWarning[] } => (warnings.length > 0 ? { warnings } : {});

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

    const g = await gate(f, [
      { field: 'title', text: input.title },
      // The slug becomes the public address and the article key (merge review 4.6). Its hyphens read as spaces, so a
      // name of several words on the list („Acme Kft”) matches its slug form („acme-kft-esettanulmany”) too.
      { field: 'slug', text: input.slug.replace(/-/gu, ' ') },
      { field: 'summary', text: input.summary },
      { field: 'body', text: input.body },
      ...(input.tags !== undefined ? [{ field: 'tags' as const, text: input.tags.join('\n') }] : []),
    ]);
    if (g.refusal) return g.refusal;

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
          ...withWarnings(g.warnings),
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
    if (escapesKey(input.slug)) {
      return hiba('unknown_article', resolveCopy('mcp.articleSave.unknownArticle', { slug: JSON.stringify(input.slug) }, f.lang), mcpNext('article.unknownArticle'));
    }

    const g = await gate(f, [{ field: 'block', text: input.szoveg }]);
    if (g.refusal) return g.refusal;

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

        const notice = await articleScheduleNotice(f, input.slug, nap);

        return {
          ok: true as const,
          blocks: ujTorzs.blocks,
          verzio: verzio.oid,
          doc: ujDoc,
          draft: true as const,
          uzenet:
            resolveCopy('mcp.articleSave.draftSaved', {}, f.lang) +
            (eloVolt ? resolveCopy('mcp.articleSave.draftSavedLiveWarning', {}, f.lang) : '') +
            notice +
            resolveCopy('mcp.articleSave.draftPublishInstructions', {}, f.lang),
          ...withWarnings(g.warnings),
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
  /** `shared-studio-plugin` D4: the article gate's warnings on the tags. */
  readonly warnings?: readonly GateWarning[];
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
    if (escapesKey(input.slug)) {
      return hiba('unknown_article', resolveCopy('mcp.articleSave.unknownArticle', { slug: JSON.stringify(input.slug) }, f.lang), mcpNext('article.unknownArticle'));
    }
    const g = await gate(f, [{ field: 'tags', text: input.tags.join('\n') }]);
    if (g.refusal) return g.refusal;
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
        return { ok: true as const, version: null, tags: r.tags, draft: true as const, changed: false, message: resolveCopy('mcp.articleSave.tagsUnchanged', {}, f.lang) + mergedNote, ...merged, ...withWarnings(g.warnings) };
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
      const notice = await articleScheduleNotice(f, input.slug, at);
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
          notice +
          resolveCopy('mcp.articleSave.draftPublishInstructions', {}, f.lang),
        ...merged,
        ...withWarnings(g.warnings),
      };
    });
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}


/** What `add_article_image` answers on success. */
export type ArticleImageResult = {
  readonly slug: string;
  /** The image block's id in the fresh list (positional: re-read the list after any later write). */
  readonly block: string;
  readonly blocks: ArticleBlock[];
  readonly assetUrl: string;
  readonly width: number;
  readonly height: number;
  readonly replaced: boolean;
  readonly version: string;
  readonly savedTo: 'draft';
  readonly live: false;
  readonly message: string;
  readonly nextStep: string;
  readonly warnings?: readonly GateWarning[];
};

/** Characters that would break the `<img …>` line or its attribute parse (`markdown.ts` `imgProps`): refused, not rewritten. */
const ALT_BREAKS_LINE = /["<>\r\n]/;

/**
 * ONE OWN IMAGE INTO AN ARTICLE'S DRAFT: the article's side of `set_block_image`.
 *
 * The same discipline as `irCikkBlokkot`: the base is the draft, else the live article, and the write goes to the draft
 * only. The image is an own asset that already exists (`/api/assets/<name>`, the upload ticket's answer); an outside
 * address is not fetched (`bad_url`), as on a page. Its size is measured from its bytes, its alt comes from
 * `resolvePlacementAlt` (the given one, else the image's own), and it lands as one `<img>` line, its own block: before
 * the first block, after a named one, or in place of a named image block. The article page and the Studio preview
 * render that line (`markdown.ts`), so no tenant file changes.
 */
export async function addArticleImage(
  f: CikkFuggosegek & { readonly assets: AssetStore },
  input: { readonly slug: string; readonly imageUrl: string; readonly alt?: string; readonly after?: string; readonly replace?: string },
): Promise<CikkValasz<ArticleImageResult>> {
  const key = articleKey(input.slug);
  const draftKey = articleDraftKey(input.slug);
  const now = f.most ?? (() => new Date());
  const refuse = (error: StudioHiba['error'], message: string, nextStep: string) => hiba(error, message, nextStep);
  try {
    requireCapability(f.subject, 'content.write');
    if (escapesKey(input.slug)) {
      return refuse('unknown_article', resolveCopy('mcp.articleSave.unknownArticle', { slug: JSON.stringify(input.slug) }, f.lang), mcpNext('articleImage.fixRequest'));
    }
    if (input.after !== undefined && input.replace !== undefined) {
      return refuse('bad_request', resolveCopy('mcp.articleImage.afterOrReplace', {}, f.lang), mcpNext('articleImage.fixRequest'));
    }
    const name = assetNevUrlbol(input.imageUrl);
    if (name === null) return refuse('bad_url', resolveCopy('mcp.imagePlace.badUrl', {}, f.lang), mcpNext('articleImage.fixRequest'));
    const alt = await resolvePlacementAlt(f, input);
    if (!alt.ok) return refuse(alt.error as StudioHiba['error'], alt.message, alt.nextStep ?? mcpNext('articleImage.fixRequest'));
    if (ALT_BREAKS_LINE.test(alt.alt)) {
      return refuse('bad_request', resolveCopy('mcp.articleImage.altCharacters', {}, f.lang), mcpNext('articleImage.fixRequest'));
    }
    return await withAudit(f.subject, { action: 'article.image', resource: draftKey }, f.audit, async () => {
      const found = (await f.store.read(draftKey)) ?? (await f.store.read(key));
      if (found === null) {
        return refuse('unknown_article', resolveCopy('mcp.articleSave.unknownArticle', { slug: JSON.stringify(input.slug) }, f.lang), mcpNext('article.unknownArticle'));
      }
      const doc = validateArticle(JSON.parse(new TextDecoder().decode(found.bytes)) as ArticleDocument);
      const bytes = await f.assets.read(name);
      if (bytes === null) return refuse('bad_url', resolveCopy('mcp.imagePlace.badUrl', {}, f.lang), mcpNext('articleImage.fixRequest'));
      const size = kepMeret(bytes);
      if (size === null) return refuse('meret_ismeretlen', resolveCopy('mcp.articleImage.unknownSize', {}, f.lang), mcpNext('articleImage.fixRequest'));
      const url = assetUrl(name);
      const line = `<img src="${url}" alt="${alt.alt}" width="${size.szelesseg}" height="${size.magassag}" loading="lazy">`;
      const placed = placeImageLine(doc.body, line, {
        ...(input.after === undefined ? {} : { after: input.after }),
        ...(input.replace === undefined ? {} : { replace: input.replace }),
      });
      if (!placed.ok) {
        const ids = placed.blockIds.join(', ') || '—';
        if (placed.fault === 'unknown_block') {
          return refuse('unknown_block', resolveCopy('mcp.articleImage.unknownBlock', { block: JSON.stringify(input.after ?? input.replace ?? '') }, f.lang), resolveCopy('mcp.articleImage.pickBlock', { ids }, f.lang));
        }
        if (placed.fault === 'not_an_image') {
          return refuse('image_block', resolveCopy('mcp.articleImage.notAnImage', { block: JSON.stringify(input.replace ?? '') }, f.lang), mcpNext('articleImage.fixRequest'));
        }
        return refuse('iras_sikertelen', resolveCopy('mcp.articleImage.notPlaced', {}, f.lang), resolveCopy('mcp.articleImage.pickBlock', { ids }, f.lang));
      }
      const at = now();
      const wasLive = isArticlePublished(doc, at) || isArticleScheduled(doc, at);
      const notice = await articleScheduleNotice(f, input.slug, at);
      const nextDoc = validateArticle({ ...doc, body: placed.body, updatedAt: at.toISOString() });
      assertContentWriteScope([draftKey]);
      const commit = await f.store.commit([{ op: 'put', path: draftKey, bytes: sorosit(nextDoc) }], {
        message: `studio: ${input.slug} — image ${placed.blockId} into the draft`,
        expectedVersion: found.version,
      });
      console.info(`[cikk-mentes] article image placed slug=${input.slug} block=${placed.blockId} replaced=${placed.replaced} live=${wasLive}`);
      return {
        ok: true as const,
        slug: input.slug,
        block: placed.blockId,
        blocks: placed.blocks,
        assetUrl: url,
        width: size.szelesseg,
        height: size.magassag,
        replaced: placed.replaced,
        version: commit.oid,
        savedTo: 'draft' as const,
        live: false as const,
        message:
          resolveCopy('mcp.articleImage.saved', { block: placed.blockId }, f.lang) +
          (wasLive ? resolveCopy('mcp.articleSave.draftSavedLiveWarning', {}, f.lang) : '') +
          notice +
          resolveCopy('mcp.articleSave.draftPublishInstructions', {}, f.lang),
        nextStep: mcpNext('articleImage.saved'),
        ...withWarnings(alt.warnings),
      };
    });
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

export type ArticleFieldsResult = {
  readonly version: string | null;
  readonly draft: true;
  readonly changed: boolean;
  readonly title: string;
  readonly summary: string;
  /** The summary is also the search description: its length, so Claude can hold it to the advised range. */
  readonly summaryLength: number;
  readonly message: string;
  readonly warnings?: readonly GateWarning[];
};

/** One line: both values stand in the page head. */
const oneLine = (s: string | undefined): string | undefined => s?.replace(/[\r\n\t]+/gu, ' ').trim();

/**
 * AN ARTICLE'S TITLE AND SUMMARY INTO ITS DRAFT (`article-text-fields-tool`) — the draft discipline of
 * `setArticleTags`. An empty value is refused: the publish check needs both. The log carries the field names only.
 */
export async function setArticleFields(
  f: CikkFuggosegek,
  input: { readonly slug: string; readonly title?: string; readonly summary?: string },
): Promise<CikkValasz<ArticleFieldsResult>> {
  const key = articleKey(input.slug);
  const draftKey = articleDraftKey(input.slug);
  const now = f.most ?? (() => new Date());
  try {
    requireCapability(f.subject, 'content.write');
    if (escapesKey(input.slug)) {
      return hiba('unknown_article', resolveCopy('mcp.articleSave.unknownArticle', { slug: JSON.stringify(input.slug) }, f.lang), mcpNext('article.unknownArticle'));
    }
    const given = (['title', 'summary'] as const).flatMap((field) => {
      const text = oneLine(input[field]);
      return text === undefined ? [] : [{ field, text }];
    });
    if (given.length === 0 || given.some((g) => g.text === '')) {
      return hiba('bad_request', resolveCopy('mcp.articleSave.fieldsEmpty', {}, f.lang), mcpNext('article.fixFields'));
    }
    const g = await gate(f, given);
    if (g.refusal) return g.refusal;
    return await withAudit(f.subject, { action: 'article.fields', resource: draftKey }, f.audit, async () => {
      const found = (await f.store.read(draftKey)) ?? (await f.store.read(key));
      if (found === null) {
        return hiba('unknown_article', resolveCopy('mcp.articleSave.unknownArticle', { slug: JSON.stringify(input.slug) }, f.lang), mcpNext('article.unknownArticle'));
      }
      const doc = validateArticle(JSON.parse(new TextDecoder().decode(found.bytes)) as ArticleDocument);
      const changes = given.filter((c) => doc[c.field] !== c.text);
      const answer = (d: ArticleDocument) => ({ ok: true as const, draft: true as const, title: d.title, summary: d.summary, summaryLength: d.summary.length, ...withWarnings(g.warnings) });
      if (changes.length === 0) {
        return { ...answer(doc), version: null, changed: false, message: resolveCopy('mcp.articleSave.fieldsUnchanged', {}, f.lang) };
      }
      const at = now();
      const wasLive = isArticlePublished(doc, at) || isArticleScheduled(doc, at);
      const nextDoc = validateArticle({ ...doc, ...Object.fromEntries(changes.map((c) => [c.field, c.text])), updatedAt: at.toISOString() });
      assertContentWriteScope([draftKey]);
      const names = changes.map((c) => c.field).join(',');
      const commit = await f.store.commit([{ op: 'put', path: draftKey, bytes: sorosit(nextDoc) }], {
        message: `studio: ${input.slug} — ${names} into the draft`,
        expectedVersion: found.version,
      });
      const notice = await articleScheduleNotice(f, input.slug, at);
      console.info(`[cikk-mentes] fields set slug=${input.slug} fields=${names} live=${wasLive}`);
      return {
        ...answer(nextDoc),
        version: commit.oid,
        changed: true,
        message:
          resolveCopy('mcp.articleSave.draftSaved', {}, f.lang) +
          (wasLive ? resolveCopy('mcp.articleSave.draftSavedLiveWarning', {}, f.lang) : '') +
          notice +
          resolveCopy('mcp.articleSave.draftPublishInstructions', {}, f.lang),
      };
    });
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}
