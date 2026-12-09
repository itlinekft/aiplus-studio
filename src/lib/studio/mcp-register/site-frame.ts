/**
 * Studio MCP tools of the `site-frame` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { can } from '@/lib/studio/authz';
import { mcpNext } from '@/lib/studio/mcp-copy';
import { BUTTON_HANDOFF_FIELD } from '@/lib/studio/mcp-register/step-hint';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { contentStore } from '@/lib/content-store/server';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { feltoltesEredet } from '@/lib/studio/upload-ticket';
import { GetSiteFrameSchema, SetSiteFrameFieldSchema, getSiteFrame, setSiteFrameField } from '@/lib/studio/keret-mcp';
import { requestGoLive } from '@/lib/studio/elesites-mcp';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/lib/seo';
import { AI_NYELV, cikkFuggosegek, cim, iroValasz, leirat, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerSiteFrameTools(server: McpToolServer): void {
  // ── `design-import-complete` 2.4 — the site frame: the agent writes the draft; no publish tool, the person publishes. ──
  server.registerTool(
    'get_site_frame',
    {
      title: cim('get_site_frame'),
      description: leirat('get_site_frame').description,
      inputSchema: z.object(GetSiteFrameSchema),
      annotations: leirat('get_site_frame').annotations,
    },
    async (args, extra) =>
      toolFutas('get_site_frame', kontextus().subject, { resource: 'oldal-keret' }, kontextus().audit, async () => {
        const fej = extra.http?.req?.headers;
        const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
        const v = await getSiteFrame(contentStore().store, args, routing.locales, eredet);
        // This read names the publishing step; without the right it says whose step that is.
        const theirs = can(kontextus().subject, 'content.publish') ? {} : { [BUTTON_HANDOFF_FIELD]: mcpNext('step.handoffNoPublish') };
        return { content: [{ type: 'text' as const, text: JSON.stringify({ ...v, ...theirs }, null, 2) }] };
      }),
  );

  server.registerTool(
    'set_site_frame_field',
    {
      title: cim('set_site_frame_field'),
      description: leirat('set_site_frame_field').description,
      inputSchema: z.object(SetSiteFrameFieldSchema),
      annotations: leirat('set_site_frame_field').annotations,
    },
    async (args, extra) =>
      toolFutas('set_site_frame_field', kontextus().subject, { resource: `oldal-keret#${args.field}` }, kontextus().audit, async () => {
        const fej = extra.http?.req?.headers;
        const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
        const { store, subject, audit } = cikkFuggosegek();
        // the default locale first: a call without `locale` writes it
        const nyelvek = [routing.defaultLocale, ...routing.locales.filter((l) => l !== routing.defaultLocale)];
        return iroValasz({ keret: await setSiteFrameField({ store, subject, audit }, args, nyelvek, eredet) });
      }),
  );

  // ── `first-run-in-desktop` 4.2 — the go-live checks; read-only, the click is the person's. ──
  server.registerTool(
    'request_go_live',
    {
      title: cim('request_go_live'),
      description: leirat('request_go_live').description,
      inputSchema: z.object({}),
      annotations: leirat('request_go_live').annotations,
    },
    async (_args, extra) =>
      toolFutas('request_go_live', kontextus().subject, { resource: 'oldal' }, kontextus().audit, async () => {
        const fej = extra.http?.req?.headers;
        const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
        return { content: [{ type: 'text' as const, text: JSON.stringify(await requestGoLive(contentStore().store, eredet, AI_NYELV, can(kontextus().subject, 'content.publish')), null, 2) }] };
      }),
  );
}
