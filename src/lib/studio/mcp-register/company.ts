/**
 * Studio MCP tools of the `company` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { resultLang } from '@/lib/studio/ai-surface-language';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { feltoltesEredet } from '@/lib/studio/upload-ticket';
import { cegBeallit } from '@/lib/studio/ceg-beallitas';
import { SetCompanyDetailsSchema, setCompanyDetailsValasz } from '@/lib/studio/ceg-mcp';
import { cegOlvas } from '@/lib/studio/ceg-olvas';
import { cegAdatok } from '@/lib/ceg-adatok';
import { SITE_URL } from '@/lib/seo';
import { AI_NYELV, cikkFuggosegek, cim, iroValasz, leirat, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerCompanyTools(server: McpToolServer): void {
  // ── `get_company_details` (rehearsal on a Windows test machine, 2026-11-06): the published company details, read only, so a skill can
  //    compare them with the contact page before it drafts a Business Profile. ──
  server.registerTool(
    'get_company_details',
    {
      title: cim('get_company_details'),
      description: leirat('get_company_details').description,
      inputSchema: z.object({}),
      annotations: leirat('get_company_details').annotations,
    },
    async (_args, extra) =>
      toolFutas('get_company_details', kontextus().subject, { resource: 'ceg' }, kontextus().audit, async () => {
        const fej = extra.http?.req?.headers;
        const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
        const v = cegOlvas(await cegAdatok(), eredet);
        return { content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] };
      }),
  );

  // ── `first-run-in-desktop` 3.2 — the company details: written while the site is being built, a plan after go-live. ──
  server.registerTool(
    'set_company_details',
    {
      title: cim('set_company_details'),
      description: leirat('set_company_details').description,
      inputSchema: z.object(SetCompanyDetailsSchema),
      annotations: leirat('set_company_details').annotations,
    },
    async (mezok, extra) =>
      toolFutas('set_company_details', kontextus().subject, { resource: 'ceg' }, kontextus().audit, async () => {
        const fej = extra.http?.req?.headers;
        const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
        const { store, subject } = cikkFuggosegek();
        return iroValasz({ ceg: setCompanyDetailsValasz(await cegBeallit({ store, subject, lang: resultLang(AI_NYELV) }, mezok, eredet)) });
      }),
  );
}
