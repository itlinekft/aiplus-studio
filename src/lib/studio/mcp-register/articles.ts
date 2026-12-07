/**
 * Studio MCP tools of the `articles` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { mcpNext, mcpParam } from '@/lib/studio/mcp-copy';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { resultLang } from '@/lib/studio/ai-surface-language';
import { resolveCopy } from '@/lib/copy-resolver';
import { auditArticle } from '@/lib/studio/cikk-audit';
import { articleViewUrl } from '@/lib/studio/studio-url';
import { readGateLists } from '@/lib/studio/article-gate';
import { readVoiceListak } from '@/lib/studio/voice-lista';
import { readArticleForEdit } from '@/lib/cms/article-read';
import { addArticleImage, irCikkBlokkot, setArticleFields, setArticleTags, letrehozCikket } from '@/lib/studio/cikk-mentes';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { auditNotes } from '@/lib/studio/audit';
import { AI_NYELV, cikkFuggosegek, cim, iroValasz, leirat, studioEredet, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerArticlesTools(server: McpToolServer): void {
  /**
   * A CIKK-AUDIT — `studio-native-articles` 3.1.
   *
   * ⚠⚠ EZ AZ AUDIT EGYETLEN FOGYASZTÓJA, és ezért van itt. A modul enélkül árva volna
   * (`check:orphans`), és az árvaság nem formai kifogás: egy audit, amit SEMMI nem hív,
   * nem mond semmit a cikkekről — csak arról, hogy megírtuk.
   *
   * ⚠ CSAK OLVAS: a tárból kiveszi a cikket, megméri, és visszaadja a mérést. A
   * pontszám TÁJÉKOZTAT (4.5) — sem itt, sem máshol nem blokkol.
   */
  server.registerTool(
    'cikk_audit',
    {
      title: cim('cikk_audit'),
      description: leirat('cikk_audit').description,
      inputSchema: z.object({
        szlug: z.string().min(1).describe(mcpParam('cikk_audit', 'szlug')),
      }),
      annotations: leirat('cikk_audit').annotations,
    },
    async ({ szlug }) =>
      toolFutas(
        'cikk_audit',
        kontextus().subject,
        { resource: `article/${szlug as string}` },
        kontextus().audit,
        async () => {
          const doc = await readArticleForEdit(szlug as string);
          if (doc === null) {
            /*
             * ⚠ D6-alak: `error` + `message` + `nextStep`. Egy puszta „nincs ilyen"
             * mellett a hívó TALÁLGAT — és a találgató agent ugyanazt a bukó hívást
             * ismétli, más szluggal.
             */
            return {
              content: [
                {
                  type: 'text' as const,
                  text: JSON.stringify(
                    {
                      error: 'unknown_article',
                      message: resolveCopy('mcp.route.unknownArticle', { szlug: JSON.stringify(szlug) }, resultLang(AI_NYELV)),
                      nextStep: mcpNext('route.unknownArticle', null, AI_NYELV),
                    },
                    null,
                    2,
                  ),
                },
              ],
            };
          }
          // the site's own rule lists, read like the save gate reads them (fail closed: an unreadable list is a finding).
          const gate = await readGateLists(cikkFuggosegek().store);
          const eredmeny = auditArticle({
            gate,
            tags: doc.tags,
            body: doc.body,
            title: doc.title,
            summary: doc.summary,
            lang: resultLang(AI_NYELV),
            /*
             * ⚠ A SZÓLISTÁK A MUNKAMAPPÁBÓL jönnek, FUTÁSIDŐBEN (4.2). Nem import, nem
             * beégetés: egy `voice/<kategória>.txt` sor hozzáadása nem kód-változás.
             *
             * ⚠⚠ ÉS EZÉRT ÁLL A `voice/` A `next.config.ts` `outputFileTracingIncludes`-ában.
             * A fordító ezt az olvasást NEM LÁTJA, tehát a könyvtár magától nem kerülne a
             * függvény-csomagba — a tool lokálisan menne, élesben dobna. A `voice.test.ts`
             * méri, hogy a config-sor megmaradjon.
             *
             * ⚠ A `readVoiceListak()` DOB, ha nincs lista. Ez itt SZÁNDÉKOS: egy csendben
             * kihagyott hangnem-mérés zöldnek mutatná azt, ami meg sem történt.
             */
            hangnem: readVoiceListak(),
          });
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(eredmeny, null, 2) }],
          };
        },
      ),
  );

  /**
   * A KÉT ÍRÓ TOOL — `studio-native-articles` 5.1, 5.2.
   *
   * ⚠⚠ EZEK AZ ELSŐ ÍRÓK A FELÜLETEN. Amit ez bekapcsol, az nem csak két kezelő:
   *   · a napló ÍR (a `toolFutas` a katalógus `readOnlyNames`-éből osztályoz — az út
   *     eddig is élt, csak nem volt mit naplóznia),
   *   · a `check:authz` tartalom-író ága rájuk is vonatkozik (`assertContentWriteScope`),
   *   · és a válaszaikon utazik a belépő kontextus (5b.1).
   *
   * ⚠ A DRAFT-FEGYELEM NEM ITT ÁLL, hanem a `cikk-mentes.ts`-ben: a `publishAt` nem
   * paraméter, és a publikált cikk írása nevesítve elutasított. Ez a réteg csak a
   * protokoll-alakot adja hozzá.
   */
  server.registerTool(
    'cikk_letrehoz',
    {
      title: cim('cikk_letrehoz'),
      description: leirat('cikk_letrehoz').description,
      inputSchema: z.object({
        szlug: z.string().min(1).describe(mcpParam('cikk_letrehoz', 'szlug')),
        cim: z.string().min(1).describe(mcpParam('cikk_letrehoz', 'cim')),
        osszefoglalo: z.string().min(1).describe(mcpParam('cikk_letrehoz', 'osszefoglalo')),
        torzs: z.string().min(1).describe(mcpParam('cikk_letrehoz', 'torzs')),
        tags: z.array(z.string()).optional().describe(mcpParam('cikk_letrehoz', 'tags')),
      }),
      annotations: leirat('cikk_letrehoz').annotations,
    },
    async ({ szlug, cim, osszefoglalo, torzs, tags }, extra) => {
      // `shared-studio-plugin` D4: the article gate's codes reach this call's audit row.
      const notes = auditNotes();
      return toolFutas(
        'cikk_letrehoz',
        kontextus().subject,
        { resource: `article/${szlug as string}`, notes },
        kontextus().audit,
        async () =>
          iroValasz(
            await letrehozCikket({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV), notes }, {
              slug: szlug as string,
              title: cim as string,
              summary: osszefoglalo as string,
              body: torzs as string,
              ...(tags !== undefined ? { tags: tags as string[] } : {}),
            }),
            studioEredet(extra),
          ),
      );
    },
  );

  server.registerTool(
    'cikk_blokk_ir',
    {
      title: cim('cikk_blokk_ir'),
      description: leirat('cikk_blokk_ir').description,
      inputSchema: z.object({
        szlug: z.string().min(1).describe(mcpParam('cikk_blokk_ir', 'szlug')),
        blokk: z
          .string()
          .min(1)
          .describe(mcpParam('cikk_blokk_ir', 'blokk')),
        szoveg: z
          .string()
          .min(1)
          .describe(mcpParam('cikk_blokk_ir', 'szoveg')),
      }),
      annotations: leirat('cikk_blokk_ir').annotations,
    },
    async ({ szlug, blokk, szoveg }, extra) => {
      const notes = auditNotes();
      return toolFutas(
        'cikk_blokk_ir',
        kontextus().subject,
        { resource: `article/${szlug as string}#${blokk as string}`, notes },
        kontextus().audit,
        async () =>
          iroValasz(
            await irCikkBlokkot({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV), notes }, {
              slug: szlug as string,
              blokkId: blokk as string,
              szoveg: szoveg as string,
            }),
            studioEredet(extra),
          ),
      );
    },
  );

  // ── `article-tags` D2 — an article's whole tag list into its DRAFT (the live article stays unchanged). ──
  server.registerTool(
    'studio_set_article_tags',
    {
      title: cim('studio_set_article_tags'),
      description: leirat('studio_set_article_tags').description,
      inputSchema: z.object({
        slug: z.string().min(1).describe(mcpParam('studio_set_article_tags', 'slug')),
        tags: z.array(z.string()).describe(mcpParam('studio_set_article_tags', 'tags')),
      }),
      annotations: leirat('studio_set_article_tags').annotations,
    },
    async ({ slug, tags }) => {
      const notes = auditNotes();
      return toolFutas('studio_set_article_tags', kontextus().subject, { resource: `article/${slug as string}`, notes }, kontextus().audit, async () =>
        iroValasz({ articleTags: await setArticleTags({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV), notes }, { slug: slug as string, tags: tags as string[] }) }),
      );
    },
  );

  // ── `article-text-fields-tool` — an article's title and summary into its DRAFT. ──
  server.registerTool(
    'studio_set_article_fields',
    {
      title: cim('studio_set_article_fields'),
      description: leirat('studio_set_article_fields').description,
      inputSchema: z.object({
        slug: z.string().min(1).describe(mcpParam('studio_set_article_fields', 'slug')),
        title: z.string().max(300).optional().describe(mcpParam('studio_set_article_fields', 'title')),
        summary: z.string().max(1000).optional().describe(mcpParam('studio_set_article_fields', 'summary')),
      }),
      annotations: leirat('studio_set_article_fields').annotations,
    },
    async ({ slug, title, summary }, extra) => {
      const notes = auditNotes();
      return toolFutas('studio_set_article_fields', kontextus().subject, { resource: `article/${slug as string}`, notes }, kontextus().audit, async () => {
        const r = await setArticleFields(
          { ...cikkFuggosegek(), lang: resultLang(AI_NYELV), notes },
          { slug: slug as string, title: title as string | undefined, summary: summary as string | undefined },
        );
        // The keyed answer branch carries no origin, so the article's view address is added here.
        return iroValasz({ articleFields: { ...r, ...(r.ok ? { studioUrl: articleViewUrl(studioEredet(extra), slug as string) } : {}) } });
      });
    },
  );

  // ── self-install image slot — one own image into an article's DRAFT, the article's side of `set_block_image`. ──
  server.registerTool(
    'add_article_image',
    {
      title: cim('add_article_image'),
      description: leirat('add_article_image').description,
      inputSchema: z.object({
        slug: z.string().min(1).describe(mcpParam('add_article_image', 'slug')),
        imageUrl: z.string().min(1).describe(mcpParam('add_article_image', 'imageUrl')),
        alt: z.string().min(1).max(300).optional().describe(mcpParam('add_article_image', 'alt')),
        after: z.string().min(1).optional().describe(mcpParam('add_article_image', 'after')),
        replace: z.string().min(1).optional().describe(mcpParam('add_article_image', 'replace')),
      }),
      annotations: leirat('add_article_image').annotations,
    },
    async ({ slug, imageUrl, alt, after, replace }) => {
      const notes = auditNotes();
      return toolFutas('add_article_image', kontextus().subject, { resource: `article/${slug as string}`, notes }, kontextus().audit, async () => {
        const f = cikkFuggosegek();
        return iroValasz({
          articleImage: await addArticleImage({ ...f, lang: resultLang(AI_NYELV), notes }, {
            slug: slug as string,
            imageUrl: imageUrl as string,
            ...(alt === undefined ? {} : { alt: alt as string }),
            ...(after === undefined ? {} : { after: after as string }),
            ...(replace === undefined ? {} : { replace: replace as string }),
          }),
        });
      });
    },
  );
}
