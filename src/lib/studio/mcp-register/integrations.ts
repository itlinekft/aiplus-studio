/**
 * Studio MCP tools of the `integrations` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { integrationChange } from '@/lib/integrations/change';
import { INTEGRATIONS_KEY } from '@/lib/integrations/document';
import { getIntegrationsValasz, SetIntegrationSchema, setIntegrationValasz } from '@/lib/integrations/mcp';
import { integrationRows } from '@/lib/integrations/rows';
import { privacyNoticePublished, siteIntegrations, tenantDefaults } from '@/lib/integrations/server';
import { cikkFuggosegek, cim, iroValasz, leirat, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerIntegrationsTools(server: McpToolServer): void {
  // ── `port-integrations` D6, D8 — the site's measurement (GA4) as content: read, then plan and apply ──
  server.registerTool(
    'get_integrations',
    {
      title: cim('get_integrations'),
      description: leirat('get_integrations').description,
      inputSchema: z.object({}),
      annotations: leirat('get_integrations').annotations,
    },
    async () =>
      toolFutas('get_integrations', kontextus().subject, { resource: INTEGRATIONS_KEY }, kontextus().audit, async () => {
        const valasz = getIntegrationsValasz(integrationRows(await siteIntegrations(), tenantDefaults, process.env));
        return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
      }),
  );

  server.registerTool(
    'set_integration',
    {
      title: cim('set_integration'),
      description: leirat('set_integration').description,
      inputSchema: z.object(SetIntegrationSchema),
      annotations: leirat('set_integration').annotations,
    },
    async ({ module, on, settings, tervAzonosito }) =>
      toolFutas('set_integration', kontextus().subject, { resource: INTEGRATIONS_KEY }, kontextus().audit, async () => {
        const { store, subject } = cikkFuggosegek();
        const e = await integrationChange(
          { store, subject, audit: kontextus().audit, privacyNoticePublished, tenant: tenantDefaults, env: process.env },
          { module, ...(on !== undefined ? { on } : {}), ...(settings !== undefined ? { settings } : {}), ...(tervAzonosito ? { tervAzonosito } : {}) },
        );
        return iroValasz({ integraciok: setIntegrationValasz(e) });
      }),
  );
}
