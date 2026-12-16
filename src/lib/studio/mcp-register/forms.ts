/**
 * Studio MCP tools of the `forms` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { resultLang } from '@/lib/studio/ai-surface-language';
import { contentStore } from '@/lib/content-store/server';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { SZOVEG } from '@/lib/tenant-nevek';
import { pageViewUrl } from '@/lib/studio/studio-url';
import { listSiteForms } from '@/lib/studio/form-list';
import { ListFormsSchema, listFormsAnswer } from '@/lib/studio/form-list-mcp';
import { setFormFields } from '@/lib/studio/form-fields';
import { SetFormFieldsSchema, setFormFieldsAnswer } from '@/lib/studio/form-fields-mcp';
import { sajatHostok } from '@/lib/link-audit/sajat-hostok';
import { SITE_URL } from '@/lib/seo';
import { sajatVonalon } from '@/lib/studio/sajat-vonal';
import { publicFormMail } from '@/lib/urlap/mail-status';
import { AI_NYELV, cikkFuggosegek, cim, iroValasz, leirat, studioEredet, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerFormsTools(server: McpToolServer): void {
  // ── `form-enquiries` 2.3 — az oldal űrlapjai és az érdeklődések útja (csak olvas, tartalmat nem olvas) ──
  server.registerTool(
    'studio_list_forms',
    {
      title: cim('studio_list_forms'),
      description: leirat('studio_list_forms').description,
      inputSchema: z.object(ListFormsSchema),
      annotations: leirat('studio_list_forms').annotations,
    },
    async ({ path, locale }) =>
      toolFutas('studio_list_forms', kontextus().subject, { resource: path ?? 'forms' }, kontextus().audit, async () => {
        const { store } = contentStore();
        const r = await listSiteForms(
          store,
          { siteName: SZOVEG.nev, ...(path ? { path } : {}), ...(locale ? { locale } : {}), formMail: () => publicFormMail(SITE_URL) },
          resultLang(AI_NYELV),
        );
        return { content: [{ type: 'text' as const, text: JSON.stringify(listFormsAnswer(r, { ownLine: sajatVonalon() }), null, 2) }] };
      }),
  );

  // ── `form-field-types` D2 — a contact block's whole field list into the DRAFT, one language per call. ──
  server.registerTool(
    'studio_set_form_fields',
    {
      title: cim('studio_set_form_fields'),
      description: leirat('studio_set_form_fields').description,
      inputSchema: z.object(SetFormFieldsSchema),
      annotations: leirat('studio_set_form_fields').annotations,
    },
    async (bemenet, extra) =>
      toolFutas('studio_set_form_fields', kontextus().subject, { resource: `${bemenet.path}#${bemenet.blockId}` }, kontextus().audit, async () => {
        const f = cikkFuggosegek();
        const r = await setFormFields(
          { ...f, lang: resultLang(AI_NYELV), sajatHostok: sajatHostok() },
          bemenet,
          { formMail: () => publicFormMail(SITE_URL) },
        );
        // the page's Studio view, whole address, for the link Claude hands over.
        return iroValasz({ lap: { ...setFormFieldsAnswer(r, { ownLine: sajatVonalon() }), studioUrl: pageViewUrl(studioEredet(extra), bemenet.path) } });
      }),
  );
}
