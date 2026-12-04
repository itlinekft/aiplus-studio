/**
 * Studio MCP tools of the `history` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { resultLang } from '@/lib/studio/ai-surface-language';
import { resolveCopy } from '@/lib/copy-resolver';
import { contentStore } from '@/lib/content-store/server';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { listPageVersions, pageVersionDiff, restorePageVersion } from '@/lib/studio/page-history';
import {
  GetPageHistorySchema,
  RestorePageVersionSchema,
  getPageHistoryAnswer,
  oidWithKind,
  restorePageVersionAnswer,
} from '@/lib/studio/page-history-mcp';
import { createSiteSnapshot, isSnapshotId, listSiteSnapshots, restoreSiteSnapshot } from '@/lib/studio/site-snapshot';
import {
  CreateSiteSnapshotSchema,
  ListSiteSnapshotsSchema,
  RestoreSiteSnapshotSchema,
  createSiteSnapshotAnswer,
  listSiteSnapshotsAnswer,
  restoreSiteSnapshotAnswer,
} from '@/lib/studio/site-snapshot-mcp';
import { AI_NYELV, cikkFuggosegek, cim, iroValasz, leirat, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerHistoryTools(server: McpToolServer): void {
  // ── `page-version-history` 2.2 / 3.2 — a lap korábbi változatai (csak olvas) és a visszaállítás a PISZKOZATBA ──
  server.registerTool(
    'studio_get_page_history',
    {
      title: cim('studio_get_page_history'),
      description: leirat('studio_get_page_history').description,
      inputSchema: z.object(GetPageHistorySchema),
      annotations: leirat('studio_get_page_history').annotations,
    },
    async ({ path, locale, limit, page, oid, kind }) =>
      toolFutas('studio_get_page_history', kontextus().subject, { resource: path }, kontextus().audit, async () => {
        const { store } = contentStore();
        const lang = resultLang(AI_NYELV);
        const r = !oidWithKind({ oid, kind })
          ? ({ ok: false, error: 'bad_request', message: resolveCopy('mcp.pageHistory.badOid', {}, lang) } as const)
          : oid !== undefined && kind !== undefined
            ? await pageVersionDiff(store, { path, ...(locale ? { locale } : {}), oid, kind }, lang)
            : await listPageVersions(store, { path, ...(locale ? { locale } : {}), ...(limit ? { limit } : {}), ...(page ? { page } : {}) }, lang);
        return { content: [{ type: 'text' as const, text: JSON.stringify(getPageHistoryAnswer(r), null, 2) }] };
      }),
  );

  server.registerTool(
    'studio_restore_page_version',
    {
      title: cim('studio_restore_page_version'),
      description: leirat('studio_restore_page_version').description,
      inputSchema: z.object(RestorePageVersionSchema),
      annotations: leirat('studio_restore_page_version').annotations,
    },
    async ({ path, locale, oid, kind }) =>
      toolFutas('studio_restore_page_version', kontextus().subject, { resource: path }, kontextus().audit, async () => {
        const r = await restorePageVersion({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, { path, ...(locale ? { locale } : {}), oid, kind });
        return iroValasz({ lap: restorePageVersionAnswer(r) });
      }),
  );

  // ── `r2-site-snapshot` 4.1 — a named snapshot of the whole site (list, create) and its two-phase restore ──
  server.registerTool(
    'studio_list_site_snapshots',
    {
      title: cim('studio_list_site_snapshots'),
      description: leirat('studio_list_site_snapshots').description,
      inputSchema: z.object(ListSiteSnapshotsSchema),
      annotations: leirat('studio_list_site_snapshots').annotations,
    },
    async ({ limit, page }) =>
      toolFutas('studio_list_site_snapshots', kontextus().subject, { resource: 'site-snapshots' }, kontextus().audit, async () => {
        const { store } = contentStore();
        const r = await listSiteSnapshots(store, { ...(limit ? { limit } : {}), ...(page ? { page } : {}) }, resultLang(AI_NYELV));
        return { content: [{ type: 'text' as const, text: JSON.stringify(listSiteSnapshotsAnswer(r), null, 2) }] };
      }),
  );

  server.registerTool(
    'studio_create_site_snapshot',
    {
      title: cim('studio_create_site_snapshot'),
      description: leirat('studio_create_site_snapshot').description,
      inputSchema: z.object(CreateSiteSnapshotSchema),
      annotations: leirat('studio_create_site_snapshot').annotations,
    },
    async ({ name }) =>
      toolFutas('studio_create_site_snapshot', kontextus().subject, { resource: 'site-snapshots' }, kontextus().audit, async () => {
        const r = await createSiteSnapshot({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, { name });
        return iroValasz({ siteSnapshot: createSiteSnapshotAnswer(r) });
      }),
  );

  server.registerTool(
    'studio_restore_site_snapshot',
    {
      title: cim('studio_restore_site_snapshot'),
      description: leirat('studio_restore_site_snapshot').description,
      inputSchema: z.object(RestoreSiteSnapshotSchema),
      annotations: leirat('studio_restore_site_snapshot').annotations,
    },
    async ({ id, planId }) =>
      toolFutas('studio_restore_site_snapshot', kontextus().subject, { resource: isSnapshotId(id) ? `site-snapshots/${id}` : 'site-snapshots' }, kontextus().audit, async () => {
        // Two-phase (`r2-site-snapshot` D4/D5): without `planId` the plan, with it the apply, after the editor's yes.
        const r = await restoreSiteSnapshot({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, { id, ...(planId ? { planId } : {}) });
        return iroValasz({ siteSnapshot: restoreSiteSnapshotAnswer(r) });
      }),
  );
}
