/**
 * Studio MCP tools of the `pages` feature, moved verbatim out of the transport route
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
import { contentStore } from '@/lib/content-store/server';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { getSiteStructure } from '@/lib/studio/site-structure';
import { SITE_STRUCTURE_PARTS, szukitsdSiteStructure } from '@/lib/studio/site-structure-parts';
import { lapLista, lapSzerkezetOlvas } from '@/lib/studio/lap-olvasas';
import { letrehozLapot } from '@/lib/studio/lap-letrehozas';
import { nyelviValtozat } from '@/lib/studio/nyelvi-valtozat';
import { PrepareSiteLanguageSchema, runSiteLanguage, withLegalContextWhenNamed } from '@/lib/studio/site-language-mcp';
import { SUPPORTED_SITE_LOCALES } from '@/lib/site-language/readiness';
import { generaljSablont } from '@/lib/studio/sablon-muvelet';
import { ListCornerCardsSchema, SetPageCornerCardSchema, setPageCornerCardValasz } from '@/lib/studio/sarokkartya-mcp';
import { kartyaLista, sarokkartyaBeallit } from '@/lib/studio/sarokkartya-beallitas';
import { routing, type Locale } from '@/i18n/routing';
import {
  CreateLanguageVariantSchema,
  CreatePageSchema,
  CreatePageTemplateSchema,
  GetPageLayoutSchema,
  createLanguageVariantValasz,
  createPageKeres,
  createPageTemplateKeres,
  createPageTemplateValasz,
  createPageValasz,
} from '@/lib/studio/lap-mcp';
import { berloGuidelineResz, berloOlvasoGuideline, valtozatMertLapjai } from '@/lib/studio/lap-iranymutatas';
import { createLegalPage } from '@/lib/legal-pages/create';
import { legalContext } from '@/lib/legal-pages/context';
import { LEGAL_PAGE_PATH } from '@/lib/legal-pages/paths';
import { setPageFields } from '@/lib/studio/page-fields';
import { SetPageFieldsSchema, setPageFieldsAnswer } from '@/lib/studio/page-fields-mcp';
import { auditNotes } from '@/lib/studio/audit';
import { pageViewUrl, studioAgentUrl } from '@/lib/studio/studio-url';
import { sajatHostok } from '@/lib/link-audit/sajat-hostok';
import { AI_NYELV, cikkFuggosegek, cim, iroValasz, leirat, studioEredet, type McpToolServer } from '@/lib/studio/mcp-register/shared';

/** Whether `create_language_variant` should be registered on this site (`W2-5`: hidden on single-locale sites). */
export function shouldRegisterLanguageVariant(locales: readonly string[] = routing.locales): boolean {
  return locales.length > 1;
}

/** Whether `studio_prepare_site_language` should be registered: only while a supported language is off. */
export function shouldRegisterSiteLanguage(
  locales: readonly string[] = routing.locales,
  supported: readonly string[] = SUPPORTED_SITE_LOCALES,
): boolean {
  return supported.some((l) => !locales.includes(l));
}

export function registerPagesTools(server: McpToolServer): void {
  // ── `site-structure-and-menu` 3.1 — a referencia-Studio tooljai, ugyanazzal a névvel ─────────────
  server.registerTool(
    'get_site_structure',
    {
      title: cim('get_site_structure'),
      description: leirat('get_site_structure').description,
      inputSchema: z.object({
        parts: z
          .array(z.string())
          .optional()
          .describe(mcpParam('get_site_structure', 'parts', AI_NYELV, { parts: SITE_STRUCTURE_PARTS.join(' | ') })),
      }),
      annotations: leirat('get_site_structure').annotations,
    },
    async ({ parts }, extra) =>
      toolFutas('get_site_structure', kontextus().subject, { resource: 'site' }, kontextus().audit, async () => {
        const s = await getSiteStructure(contentStore().store);
        // ⚠ Az ismeretlen rész HANGOS hiba az érvényes listával — csendes üres vagy teljes válasz nem jöhet.
        const sz = szukitsdSiteStructure(s, parts as string[] | undefined);
        const valasz = sz.ok
          // The first read of a session names the Studio's address, so "open the Studio" does not open the public site.
          ? { ok: true, ...sz.value, studioUrl: studioAgentUrl(studioEredet(extra)) }
          : {
              ok: false,
              error: 'unknown_part',
              message: sz.message,
              nextStep: mcpNext('route.unknownPart', null, AI_NYELV),
              validParts: SITE_STRUCTURE_PARTS,
            };
        return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
      }),
  );

  // ── `page-read-create` 5.1 — a referencia-Studio lap-tooljai, ugyanazzal a névvel ─────────────────
  server.registerTool(
    'get_page_layout',
    {
      title: cim('get_page_layout'),
      description: leirat('get_page_layout').description,
      inputSchema: z.object(GetPageLayoutSchema),
      annotations: leirat('get_page_layout').annotations,
    },
    async ({ path, locale, include }) =>
      toolFutas('get_page_layout', kontextus().subject, { resource: path ?? 'pages' }, kontextus().audit, async () => {
        const { store } = contentStore();
        const valasz =
          path === undefined
            ? { ok: true, pages: await lapLista(store) }
            : await (async () => {
                const r = await lapSzerkezetOlvas(store, { ut: path, ...(locale ? { nyelv: locale } : {}), elemek: include === 'elements' });
                return r.ok
                  ? {
                      ok: true,
                      ...r.lap,
                      // ⚠ `hosted-tenants` 3.3 (D6): a lap blokkjainak mező-keretei — olvasón figyelmeztetés nélkül.
                      ...berloOlvasoGuideline(r.lap.sablon, r.lap.blocks),
                      saved: false,
                      next: resolveCopy('mcp.route.elementFieldsHint', {}, resultLang(AI_NYELV)),
                      ...(r.lap.omittedElementFields > 0 ? { elementFieldsHint: resolveCopy('mcp.route.elementFieldsInclude', {}, resultLang(AI_NYELV)) } : {}),
                    }
                  : r;
              })();
        return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
      }),
  );

  server.registerTool(
    'create_page',
    {
      title: cim('create_page'),
      description: leirat('create_page').description,
      inputSchema: z.object(CreatePageSchema),
      annotations: leirat('create_page').annotations,
    },
    async (bemenet) =>
      toolFutas('create_page', kontextus().subject, { resource: bemenet.path }, kontextus().audit, async () => {
        const f = { ...cikkFuggosegek(), lang: resultLang(AI_NYELV) };
        const e = await letrehozLapot(f, createPageKeres(bemenet));
        // ⚠ `hosted-tenants` 3.3: a keretet a MEGÍRT lapon mérjük (előtöltés és megtartott szöveg is), nyelvenként.
        const keret = e.ok ? await berloGuidelineResz(f.store, e.nyelvek.map((l) => [e.ut, l] as const), { figyelmeztet: true }) : {};
        return iroValasz({ lap: { ...createPageValasz(e), ...keret } });
      }),
  );

  if (shouldRegisterLanguageVariant(routing.locales)) {
    server.registerTool(
      'create_language_variant',
      {
        title: cim('create_language_variant'),
        description: leirat('create_language_variant').description,
        inputSchema: z.object(CreateLanguageVariantSchema),
        annotations: leirat('create_language_variant').annotations,
      },
      async ({ utak, nyelvek, tervAzonosito }) =>
        toolFutas('create_language_variant', kontextus().subject, { resource: utak.join(',') }, kontextus().audit, async () => {
          const f = cikkFuggosegek();
          const e = await nyelviValtozat(f, { utak, nyelvek, ...(tervAzonosito ? { tervAzonosito } : {}) });
          // ⚠ `hosted-tenants` 3.3: a TERVEN az átmásolandó szöveget mérjük, alkalmazás után a változatot.
          const keret = e.ok ? await berloGuidelineResz(f.store, valtozatMertLapjai(e.fazis, e.terv.sorok), { figyelmeztet: true }) : {};
          return iroValasz({ lap: { ...createLanguageVariantValasz(e), ...keret } });
        }),
    );
  }

  // ── `site-second-language-guided` D1, D2 — a language's content into the store before it is switched on in code. ──
  if (shouldRegisterSiteLanguage(routing.locales)) {
    server.registerTool(
      'studio_prepare_site_language',
      {
        title: cim('studio_prepare_site_language'),
        description: leirat('studio_prepare_site_language').description,
        inputSchema: PrepareSiteLanguageSchema,
        annotations: leirat('studio_prepare_site_language').annotations,
      },
      async (input) => {
        // The log's resource is a language code, never free text of the request.
        const resource = (SUPPORTED_SITE_LOCALES as readonly string[]).includes(input.locale) ? input.locale : 'site';
        return toolFutas('studio_prepare_site_language', kontextus().subject, { resource }, kontextus().audit, async () => {
          const f = await withLegalContextWhenNamed({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, input, legalContext);
          return iroValasz({ lap: { ...(await runSiteLanguage(f, input)) } });
        });
      },
    );
  }

  server.registerTool(
    'create_page_template',
    {
      title: cim('create_page_template'),
      description: leirat('create_page_template').description,
      inputSchema: z.object(CreatePageTemplateSchema),
      annotations: leirat('create_page_template').annotations,
    },
    async (bemenet) =>
      toolFutas('create_page_template', kontextus().subject, { resource: bemenet.ujUt }, kontextus().audit, async () => {
        const f = cikkFuggosegek();
        const e = await generaljSablont({ ...f, lang: resultLang(AI_NYELV) }, createPageTemplateKeres(bemenet));
        const keret = e.ok ? await berloGuidelineResz(f.store, e.nyelvek.map((l) => [e.ut, l] as const), { figyelmeztet: true }) : {};
        return iroValasz({ lap: { ...createPageTemplateValasz(e), ...keret } });
      }),
  );

  // ── `page-text-fields-tool` — an existing page's text fields into its DRAFT, one language per call. ──
  server.registerTool(
    'studio_set_page_fields',
    {
      title: cim('studio_set_page_fields'),
      description: leirat('studio_set_page_fields').description,
      inputSchema: z.object(SetPageFieldsSchema),
      annotations: leirat('studio_set_page_fields').annotations,
    },
    async ({ path, fields, locale }, extra) => {
      // D7: the text gate's codes reach this call's audit row, never a value.
      const notes = auditNotes();
      return toolFutas('studio_set_page_fields', kontextus().subject, { resource: path, notes }, kontextus().audit, async () => {
        // D5: the site's own hosts, so the save's own-domain link warning fires (as `studio_set_form_fields` passes them).
        const f = { ...cikkFuggosegek(), lang: resultLang(AI_NYELV), notes, sajatHostok: sajatHostok() };
        const e = await setPageFields(f, { path, fields, ...(locale ? { locale } : {}) });
        // D8: the guideline of exactly the written fields, measured on the saved draft.
        const written = new Set(e.ok ? e.written : []);
        const keret =
          e.ok && e.written.length > 0
            ? await berloGuidelineResz(f.store, [[e.path, e.locale]], { figyelmeztet: true, szukites: (field) => written.has(field) })
            : {};
        // The person's one-click preview of the page in the Studio (the page-links rule).
        return iroValasz({ lap: { ...setPageFieldsAnswer(e), ...keret, ...(e.ok ? { studioUrl: pageViewUrl(studioEredet(extra), e.path) } : {}) } });
      });
    },
  );

  // ── `legal-pages-and-registration-number` D4 — the Impresszum or the privacy notice, hidden, from the company details. ──
  server.registerTool(
    'create_legal_page',
    {
      title: cim('create_legal_page'),
      description: leirat('create_legal_page').description,
      inputSchema: z.object({ kind: z.enum(['imprint', 'privacy']).describe(mcpParam('create_legal_page', 'kind', AI_NYELV)) }),
      annotations: leirat('create_legal_page').annotations,
    },
    async ({ kind }) =>
      toolFutas('create_legal_page', kontextus().subject, { resource: LEGAL_PAGE_PATH[kind] }, kontextus().audit, async () => {
        const e = await createLegalPage({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, kind, await legalContext());
        return iroValasz({ lap: { ...e, nextStep: e.ok ? mcpNext('legalPage.created') : mcpNext('legalPage.refused') } });
      }),
  );

  // ── `sarokkartya` 4.3 — a lap sarokkártyája (a DRAFTBA) és a választható kártyák. ──
  server.registerTool(
    'set_page_corner_card',
    {
      title: cim('set_page_corner_card'),
      description: leirat('set_page_corner_card').description,
      inputSchema: z.object(SetPageCornerCardSchema),
      annotations: leirat('set_page_corner_card').annotations,
    },
    async ({ path, card, locale }) =>
      toolFutas('set_page_corner_card', kontextus().subject, { resource: `${path}#sarokkartya` }, kontextus().audit, async () => {
        const e = await sarokkartyaBeallit({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, { path, kartya: card, ...(locale ? { locale } : {}) });
        return iroValasz({ kartya: setPageCornerCardValasz(e) });
      }),
  );

  server.registerTool(
    'list_corner_cards',
    {
      title: cim('list_corner_cards'),
      description: leirat('list_corner_cards').description,
      inputSchema: z.object(ListCornerCardsSchema),
      annotations: leirat('list_corner_cards').annotations,
    },
    async ({ locale }) =>
      toolFutas('list_corner_cards', kontextus().subject, { resource: 'sarokkartyak' }, kontextus().audit, async () => {
        const nyelv = (locale ?? routing.defaultLocale) as Locale;
        const valasz = routing.locales.includes(nyelv)
          ? { ok: true, locale: nyelv, ...(await kartyaLista({ store: contentStore().store }, nyelv)), reserved: ['none', 'default'] }
          : { ok: false, error: 'bad_request', message: `Ismeretlen nyelv: ${locale}. Ismert: ${routing.locales.join(', ')}.` };
        return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
      }),
  );
}
