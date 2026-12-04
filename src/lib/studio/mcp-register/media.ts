/**
 * Studio MCP tools of the `media` feature, moved verbatim out of the transport route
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
import { auditNotes } from '@/lib/studio/audit';
import { createUploadTicket, feltoltesEredet } from '@/lib/studio/upload-ticket';
import { SetBlockImageSchema, createImageUploadValasz, setBlockImageValasz } from '@/lib/studio/kep-mcp';
import { kepElhelyez } from '@/lib/studio/kep-elhelyezes';
import { listSiteImages, setImageAlt } from '@/lib/studio/media-list';
import { ListImagesSchema, SetImageAltSchema, listImagesAnswer, setImageAltAnswer } from '@/lib/studio/media-list-mcp';
import { SITE_URL } from '@/lib/seo';
import { berloGuidelineResz, kepSlotSzukites } from '@/lib/studio/lap-iranymutatas';
import { AI_NYELV, cikkFuggosegek, cim, iroValasz, leirat, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerMediaTools(server: McpToolServer): void {
  // ── `media-list` 2.2 / 3.1 — az oldal képei (csak olvas) és a kép saját alt szövege ──
  server.registerTool(
    'studio_list_images',
    {
      title: cim('studio_list_images'),
      description: leirat('studio_list_images').description,
      inputSchema: z.object(ListImagesSchema),
      annotations: leirat('studio_list_images').annotations,
    },
    async ({ path, locale }) =>
      toolFutas('studio_list_images', kontextus().subject, { resource: path ?? 'media' }, kontextus().audit, async () => {
        const { store } = contentStore();
        const r = await listSiteImages(store, { ...(path ? { path } : {}), ...(locale ? { locale } : {}) }, resultLang(AI_NYELV));
        return { content: [{ type: 'text' as const, text: JSON.stringify(listImagesAnswer(r), null, 2) }] };
      }),
  );

  server.registerTool(
    'studio_set_image_alt',
    {
      title: cim('studio_set_image_alt'),
      description: leirat('studio_set_image_alt').description,
      inputSchema: z.object(SetImageAltSchema),
      annotations: leirat('studio_set_image_alt').annotations,
    },
    async ({ image, alt }) => {
      // `shared-studio-plugin` D4: the alt check's code reaches this call's audit row.
      const notes = auditNotes();
      return toolFutas('studio_set_image_alt', kontextus().subject, { resource: 'media', notes }, kontextus().audit, async () => {
        const r = await setImageAlt({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV), notes }, { image, alt });
        return iroValasz({ kep: setImageAltAnswer(r) });
      });
    },
  );

  // ── `studio-images` D4 — a feltöltő-jegy. A bájt HTTP-n megy, a kontextusba csak a cím jut. ──
  server.registerTool(
    'create_image_upload',
    {
      title: cim('create_image_upload'),
      description: leirat('create_image_upload').description,
      inputSchema: z.object({}),
      annotations: leirat('create_image_upload').annotations,
    },
    async (_bemenet, extra) =>
      toolFutas('create_image_upload', kontextus().subject, { resource: 'assets' }, kontextus().audit, async () => {
        // Az SDK v2 az eredeti kérést az `extra.http.req`-en adja — az `uploadUrl` a hoszt, AMIN az agent elért.
        const fej = extra.http?.req?.headers;
        const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
        const jegy = await createUploadTicket(process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim(), eredet);
        return iroValasz({ kep: createImageUploadValasz(jegy, resultLang(AI_NYELV)) });
      }),
  );

  // ── `studio-images` D7 — a kép elhelyezése a DRAFTBA, felismert slotba, mért mérettel. ──
  server.registerTool(
    'set_block_image',
    {
      title: cim('set_block_image'),
      description: leirat('set_block_image').description,
      inputSchema: z.object(SetBlockImageSchema),
      annotations: leirat('set_block_image').annotations,
    },
    async (bemenet) => {
      const notes = auditNotes();
      return toolFutas('set_block_image', kontextus().subject, { resource: `${bemenet.path}#${bemenet.field}`, notes }, kontextus().audit, async () => {
        const f = cikkFuggosegek();
        const e = await kepElhelyez({ ...f, assets: f.assets, lang: resultLang(AI_NYELV), notes }, bemenet);
        const keret = e.ok
          ? await berloGuidelineResz(f.store, [[e.path, e.locale]], { figyelmeztet: true, szukites: kepSlotSzukites(e.field) })
          : {};
        return iroValasz({ kep: { ...setBlockImageValasz(e), ...keret } });
      });
    },
  );
}
