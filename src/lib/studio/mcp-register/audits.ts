/**
 * Studio MCP tools of the `audits` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { contentStore } from '@/lib/content-store/server';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { routing } from '@/i18n/routing';
import { AuditLinksSchema, auditLinksValasz } from '@/lib/link-audit/mcp';
import { ellenorizKulsoUrlokat } from '@/lib/link-audit/kulso';
import { aiReadinessValasz } from '@/lib/ai-keszultseg/mcp';
import { aiGyujtesOpciok } from '@/lib/ai-keszultseg/szerver';
import { CIKK_NYELV } from '@/lib/cms/cikk-nyelv';
import { sajatHostok } from '@/lib/link-audit/sajat-hostok';
import { cim, leirat, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerAuditsTools(server: McpToolServer): void {
  // ── `port-audits` 3.2 — a két olvasó audit. ⚠ Semmit nem írnak: a válasz a mérés és a javítás VÁZLATA. ──
  server.registerTool(
    'audit_links',
    {
      title: cim('audit_links'),
      description: leirat('audit_links').description,
      inputSchema: z.object(AuditLinksSchema),
      annotations: leirat('audit_links').annotations,
    },
    async (bemenet) =>
      toolFutas(
        'audit_links',
        kontextus().subject,
        { resource: bemenet.path ?? (bemenet.slug !== undefined ? `article/${bemenet.slug}` : bemenet.frame ? 'nav' : 'site') },
        kontextus().audit,
        async () => {
          const { store, assets } = contentStore();
          const valasz = await auditLinksValasz(
            { store, assets },
            bemenet,
            { nyelvek: routing.locales, alapNyelv: routing.defaultLocale, sajatHostok: sajatHostok(), cikkNyelv: CIKK_NYELV },
            (urlok) => ellenorizKulsoUrlokat(urlok),
          );
          return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
        },
      ),
  );

  server.registerTool(
    'audit_ai_readiness',
    {
      title: cim('audit_ai_readiness'),
      description: leirat('audit_ai_readiness').description,
      inputSchema: z.object({}),
      annotations: leirat('audit_ai_readiness').annotations,
    },
    async () =>
      toolFutas('audit_ai_readiness', kontextus().subject, { resource: 'site' }, kontextus().audit, async () => {
        // `kereshetoseg-mag` D6: the same inputs the Studio's „Kereshetőség" panel scores
        const valasz = await aiReadinessValasz(contentStore().store, await aiGyujtesOpciok());
        return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
      }),
  );
}
