/**
 * Studio MCP tools of the `search-console` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { ellenorzoKodBeallit, KERESO_KULCS } from '@/lib/kereso-konzol/beallitas';
import {
  GetSearchPerformanceSchema,
  SetSearchConsoleVerificationSchema,
  searchConsoleStatusValasz,
  searchPerformanceValasz,
  setSearchConsoleVerificationValasz,
} from '@/lib/kereso-konzol/mcp';
import { searchConsoleAllapot, searchConsoleTeljesitmeny } from '@/lib/kereso-konzol/szerver';
import { cikkFuggosegek, cim, iroValasz, leirat, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerSearchConsoleTools(server: McpToolServer): void {
  // ── `kereso-konzol` D7 — Google Search Console through the central reader: status, numbers, the verification tag ──
  server.registerTool(
    'get_search_console_status',
    {
      title: cim('get_search_console_status'),
      description: leirat('get_search_console_status').description,
      inputSchema: z.object({}),
      annotations: leirat('get_search_console_status').annotations,
    },
    async () =>
      toolFutas('get_search_console_status', kontextus().subject, { resource: 'kereso-konzol' }, kontextus().audit, async () => {
        const valasz = searchConsoleStatusValasz(await searchConsoleAllapot());
        return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
      }),
  );

  server.registerTool(
    'get_search_performance',
    {
      title: cim('get_search_performance'),
      description: leirat('get_search_performance').description,
      inputSchema: z.object(GetSearchPerformanceSchema),
      annotations: leirat('get_search_performance').annotations,
    },
    async ({ napok }) =>
      toolFutas('get_search_performance', kontextus().subject, { resource: `kereso-konzol/${napok ?? 28}` }, kontextus().audit, async () => {
        const valasz = searchPerformanceValasz(await searchConsoleTeljesitmeny(napok ?? 28));
        return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
      }),
  );

  server.registerTool(
    'set_search_console_verification',
    {
      title: cim('set_search_console_verification'),
      description: leirat('set_search_console_verification').description,
      inputSchema: z.object(SetSearchConsoleVerificationSchema),
      annotations: leirat('set_search_console_verification').annotations,
    },
    async ({ kod }) =>
      toolFutas('set_search_console_verification', kontextus().subject, { resource: KERESO_KULCS }, kontextus().audit, async () => {
        const { store, subject } = cikkFuggosegek();
        return iroValasz({ kereso: setSearchConsoleVerificationValasz(await ellenorzoKodBeallit({ store, subject }, kod)) });
      }),
  );
}
