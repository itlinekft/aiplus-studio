/**
 * Studio MCP tools of the `visitor-numbers` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { contentStore } from '@/lib/content-store/server';
import { GetVisitorNumbersSchema, markArchivedPaths, visitorNumbersAnswer } from '@/lib/visitor-numbers/mcp';
import { siteVisitorNumbers } from '@/lib/visitor-numbers/server';
import { cim, leirat, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerVisitorNumbersTools(server: McpToolServer): void {
  // ── `visitor-numbers` D6 — the site's own Web Analytics numbers through the central box (read-only) ──
  server.registerTool(
    'studio_get_visitor_numbers',
    {
      title: cim('studio_get_visitor_numbers'),
      description: leirat('studio_get_visitor_numbers').description,
      inputSchema: z.object(GetVisitorNumbersSchema),
      annotations: leirat('studio_get_visitor_numbers').annotations,
    },
    async ({ days }) =>
      toolFutas('studio_get_visitor_numbers', kontextus().subject, { resource: `visitor-numbers/${days ?? 28}` }, kontextus().audit, async () => {
        const answer = visitorNumbersAnswer(await markArchivedPaths(await siteVisitorNumbers(days ?? 28), contentStore().store));
        return { content: [{ type: 'text' as const, text: JSON.stringify(answer, null, 2) }] };
      }),
  );
}
