/**
 * Studio MCP tools of the `social` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { resultLang } from '@/lib/studio/ai-surface-language';
import { toolFutas } from '@/lib/studio/tool-naplo';
import {
  ApproveSocialPostSchema,
  CreateSocialPostSchema,
  DiscardSocialPostSchema,
  DuplicateSocialPostSchema,
  GetSocialPostSchema,
  ListSocialPostsSchema,
  RecordSocialPostSentSchema,
  RenderSocialPostImageSchema,
  SetSocialPostImageSchema,
  kepValasztas,
  UpdateSocialPostSchema,
  hibaKi,
  iroValaszKi,
  jovahagyasValaszKi,
  kikuldesKeres,
  kikuldesValaszKi,
  listaValaszKi,
  masolasValaszKi,
  olvasoValaszKi,
  rajzolasValaszKi,
} from '@/lib/studio/social-mcp';
import { tenantSocialKepRajzolo } from '@/lib/studio/social-kep-szerver';
import {
  elvetSocialPoszt,
  frissitSocialPoszt,
  jovahagySocialPoszt,
  kepBeallitSocialPoszt,
  kepRajzolSocialPoszt,
  kikuldesRogzit,
  letrehozSocialPoszt,
  listaSocialPoszt,
  masolSocialPoszt,
  olvasSocialPoszt,
} from '@/lib/studio/social-poszt-tar';
import { socialPosztStudioUrl } from '@/lib/studio/social-poszt';
import { routing } from '@/i18n/routing';
import { AI_NYELV, cim, iroValasz, keresEredet, leirat, olvasoJson, socialFuggosegek, type McpToolServer } from '@/lib/studio/mcp-register/shared';

export function registerSocialTools(server: McpToolServer): void {
  // ── `social-drafts` D6 — social post drafts. The agent writes them; the Studio posts nothing. ──
  // `approve_social_post` applies here with the plan id after the editor's explicit yes in the chat: the core
  // (`jovahagySocialPoszt`) gates on `content.publish`, not on the origin, and re-checks the plan id. The yes itself is
  // the agent's duty, not a mechanism (meta-kapu review, finding 1).
  server.registerTool(
    'create_social_post',
    {
      title: cim('create_social_post'),
      description: leirat('create_social_post').description,
      inputSchema: z.object(CreateSocialPostSchema),
      annotations: leirat('create_social_post').annotations,
    },
    async (b, extra) =>
      toolFutas('create_social_post', kontextus().subject, { resource: `social-posztok/${b.platform}` }, kontextus().audit, async () => {
        const v = await letrehozSocialPoszt(socialFuggosegek(), { ...b, nyelv: b.nyelv ?? routing.defaultLocale });
        return iroValasz({ social: iroValaszKi(v, keresEredet(extra)) });
      }),
  );

  server.registerTool(
    'update_social_post',
    {
      title: cim('update_social_post'),
      description: leirat('update_social_post').description,
      inputSchema: z.object(UpdateSocialPostSchema),
      annotations: leirat('update_social_post').annotations,
    },
    async ({ id, ...v }, extra) =>
      toolFutas('update_social_post', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () =>
        iroValasz({ social: iroValaszKi(await frissitSocialPoszt(socialFuggosegek(), id, v), keresEredet(extra)) }),
      ),
  );

  server.registerTool(
    'get_social_post',
    {
      title: cim('get_social_post'),
      description: leirat('get_social_post').description,
      inputSchema: z.object(GetSocialPostSchema),
      annotations: leirat('get_social_post').annotations,
    },
    async ({ id }, extra) =>
      toolFutas('get_social_post', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () =>
        olvasoJson(olvasoValaszKi(await olvasSocialPoszt(socialFuggosegek(), id), keresEredet(extra))),
      ),
  );

  server.registerTool(
    'list_social_posts',
    {
      title: cim('list_social_posts'),
      description: leirat('list_social_posts').description,
      inputSchema: z.object(ListSocialPostsSchema),
      annotations: leirat('list_social_posts').annotations,
    },
    async (szuro, extra) =>
      toolFutas('list_social_posts', kontextus().subject, { resource: 'social-posztok' }, kontextus().audit, async () =>
        olvasoJson(listaValaszKi(await listaSocialPoszt(socialFuggosegek(), szuro), keresEredet(extra))),
      ),
  );

  server.registerTool(
    'discard_social_post',
    {
      title: cim('discard_social_post'),
      description: leirat('discard_social_post').description,
      inputSchema: z.object(DiscardSocialPostSchema),
      annotations: leirat('discard_social_post').annotations,
    },
    async ({ id }, extra) =>
      toolFutas('discard_social_post', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () => {
        const v = await elvetSocialPoszt(socialFuggosegek(), id);
        return iroValasz({ social: v.ok ? { ok: true, poszt: v.poszt, ...(v.changed === false ? { changed: false } : {}), studioUrl: socialPosztStudioUrl(keresEredet(extra), id) } : hibaKi(v, keresEredet(extra)) });
      }),
  );

  // `kozossegi-kezi-ut` D4: a copy as a new draft. (Back to draft and the rework note are deliberately NOT here: they
  // are the person's, from the Studio's server actions only.)
  server.registerTool(
    'duplicate_social_post',
    {
      title: cim('duplicate_social_post'),
      description: leirat('duplicate_social_post').description,
      inputSchema: z.object(DuplicateSocialPostSchema),
      annotations: leirat('duplicate_social_post').annotations,
    },
    async ({ id }, extra) =>
      toolFutas('duplicate_social_post', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () =>
        iroValasz({ social: masolasValaszKi(await masolSocialPoszt(socialFuggosegek(), id), keresEredet(extra), resultLang(AI_NYELV)) }),
      ),
  );

  server.registerTool(
    'set_social_post_image',
    {
      title: cim('set_social_post_image'),
      description: leirat('set_social_post_image').description,
      inputSchema: z.object(SetSocialPostImageSchema),
      annotations: leirat('set_social_post_image').annotations,
    },
    async ({ id, kep, kepek, altok }, extra) =>
      toolFutas('set_social_post_image', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () => {
        // `kozossegi-anyagok` D1: one image, an uploaded carousel, or `null`, never both
        const valasztas = kepValasztas({ ...(kep !== undefined ? { kep } : {}), ...(kepek ? { kepek } : {}) }, resultLang(AI_NYELV));
        if ('ok' in valasztas) return iroValasz({ social: hibaKi(valasztas, keresEredet(extra)) });
        return iroValasz({ social: iroValaszKi(await kepBeallitSocialPoszt(socialFuggosegek(), id, valasztas.kep, altok), keresEredet(extra)) });
      }),
  );

  // `kozossegi-kep` D7: the Studio draws the post's image(s) from the post's own text and the site's tokens. It stores
  // them on the DRAFT like `set_social_post_image`; approval stays the person's, posting stays the person's.
  server.registerTool(
    'render_social_post_image',
    {
      title: cim('render_social_post_image'),
      description: leirat('render_social_post_image').description,
      inputSchema: z.object(RenderSocialPostImageSchema),
      annotations: leirat('render_social_post_image').annotations,
    },
    async ({ id, formatum, diak, hatterKep }, extra) =>
      toolFutas('render_social_post_image', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () => {
        const f = socialFuggosegek();
        const v = await kepRajzolSocialPoszt({ ...f, kepTar: f.assets, rajzolo: tenantSocialKepRajzolo() }, id, {
          ...(formatum ? { formatum } : {}),
          ...(diak ? { diak } : {}),
          ...(hatterKep ? { hatterKep } : {}),
        });
        return iroValasz({ social: rajzolasValaszKi(v, keresEredet(extra)) });
      }),
  );

  server.registerTool(
    'approve_social_post',
    {
      title: cim('approve_social_post'),
      description: leirat('approve_social_post').description,
      inputSchema: z.object(ApproveSocialPostSchema),
      annotations: leirat('approve_social_post').annotations,
    },
    async ({ id, tervAzonosito }, extra) =>
      toolFutas('approve_social_post', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () => {
        const eredet = keresEredet(extra);
        return iroValasz({ social: jovahagyasValaszKi(await jovahagySocialPoszt(socialFuggosegek(), { id, ...(tervAzonosito ? { tervAzonosito } : {}) }, eredet), eredet) });
      }),
  );

  // `meta-kapu` D5: a machine subject may record a send; it reports what the client's own gateway did, it posts nothing.
  server.registerTool(
    'record_social_post_sent',
    {
      title: cim('record_social_post_sent'),
      description: leirat('record_social_post_sent').description,
      inputSchema: z.object(RecordSocialPostSentSchema),
      annotations: leirat('record_social_post_sent').annotations,
    },
    async (b, extra) =>
      toolFutas('record_social_post_sent', kontextus().subject, { resource: `social-posztok/${b.id}` }, kontextus().audit, async () => {
        const eredet = keresEredet(extra);
        return iroValasz({ social: kikuldesValaszKi(await kikuldesRogzit(socialFuggosegek(), kikuldesKeres(b)), eredet) });
      }),
  );
}
