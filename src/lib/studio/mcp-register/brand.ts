/**
 * Studio MCP tools of the `brand` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { contentStore } from '@/lib/content-store/server';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { SetBrandKitSchema, createBrandUploadValasz, getBrandKitValasz, setBrandKitValasz } from '@/lib/marka/mcp';
import { markaAllas, markaJegyKiad, markaMentes } from '@/lib/marka/tar';
import { cim, iroValasz, keresEredet, leirat, olvasoJson, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerBrandTools(server: McpToolServer): void {
  // ── `marka-keszlet` D3, D4 — the brand kit: an SVG logo through a ticket, the kit as a checked draft, its state. ──
  // ⚠ No go-live tool: `get_brand_kit` gives the plan and the Studio link; the person requests it there (D8).
  server.registerTool(
    'create_brand_upload',
    {
      title: cim('create_brand_upload'),
      description: leirat('create_brand_upload').description,
      inputSchema: z.object({}),
      annotations: leirat('create_brand_upload').annotations,
    },
    async (_bemenet, extra) =>
      toolFutas('create_brand_upload', kontextus().subject, { resource: 'marka/logok' }, kontextus().audit, async () => {
        const jegy = await markaJegyKiad(process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim(), keresEredet(extra), kontextus().subject.editor.id);
        return iroValasz({ marka: createBrandUploadValasz(jegy) });
      }),
  );

  server.registerTool(
    'set_brand_kit',
    {
      title: cim('set_brand_kit'),
      description: leirat('set_brand_kit').description,
      inputSchema: z.object(SetBrandKitSchema),
      annotations: leirat('set_brand_kit').annotations,
    },
    async ({ tokens, ellenorzes, ...bemenet }, extra) =>
      toolFutas('set_brand_kit', kontextus().subject, { resource: 'marka/marka-draft.json' }, kontextus().audit, async () => {
        const ctx = kontextus();
        const v = await markaMentes(
          { store: contentStore().store, subject: ctx.subject, audit: ctx.audit },
          { bemenet, ...(tokens !== undefined ? { tokens } : {}), ...(ellenorzes ? { ellenorzes } : {}) },
        );
        return iroValasz({ marka: setBrandKitValasz(v, keresEredet(extra)) });
      }),
  );

  server.registerTool(
    'get_brand_kit',
    {
      title: cim('get_brand_kit'),
      description: leirat('get_brand_kit').description,
      inputSchema: z.object({}),
      annotations: leirat('get_brand_kit').annotations,
    },
    async (_bemenet, extra) =>
      toolFutas('get_brand_kit', kontextus().subject, { resource: 'marka' }, kontextus().audit, async () =>
        olvasoJson(getBrandKitValasz(await markaAllas(contentStore().store), keresEredet(extra))),
      ),
  );
}
