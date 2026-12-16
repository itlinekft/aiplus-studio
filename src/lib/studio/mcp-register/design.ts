/**
 * Studio MCP tools of the `design` feature, moved verbatim out of the transport route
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
import { feltoltesEredet } from '@/lib/studio/upload-ticket';
import { createDesignUploadValasz, designJegyKiad } from '@/lib/studio/design-feltoltes';
import { GetDesignSchema, designOlvas } from '@/lib/studio/design-olvasas';
import { AnalyzeDesignSchema, designElemez, elemzesBeallitas } from '@/lib/studio/design-elemzes';
import {
  GetDesignJobSchema,
  GetDesignPackSchema,
  StartDesignJobSchema,
  SubmitDesignPackSchema,
  hibaValaszKi,
  inditasValaszKi,
} from '@/lib/design-munka/mcp';
import { jobFindings, withFindings } from '@/lib/design-munka/findings-answer';
import { designJobHeld, designSubmitHeld, holdSeconds, type HoldDeps } from '@/lib/design-munka/hold';
import { designPackGet, designPackSubmit } from '@/lib/design-munka/pack';
import { designMunkaIndit, designMunkaOlvas } from '@/lib/design-munka/tar';
import { SITE_URL } from '@/lib/seo';
import { sajatVonalon, sajatVonalSzoveg } from '@/lib/studio/sajat-vonal';
import { resolveCopy } from '@/lib/copy-resolver';
import { AI_NYELV, cim, iroValasz, keresEredet, leirat, olvasoJson, type McpToolServer } from '@/lib/studio/mcp-register/shared';

/**
 * What a held design call reads with (`hold.ts`): the store, and the job answer's findings on a red end, so the
 * state a held `submit_design_pack` carries is the same object `get_design_job` gives.
 */
function holdDeps(store: ReturnType<typeof contentStore>['store']): HoldDeps {
  return { store, decorate: async (answer, m) => withFindings(answer, m, await jobFindings(store, m), AI_NYELV) };
}

export function registerDesignTools(server: McpToolServer): void {
  // ── `design-upload` D2 — a kezdő design feltöltő-jegye. A jegy a kiadó szerkesztőt viszi, az a manifestbe kerül. ──
  server.registerTool(
    'create_design_upload',
    {
      title: cim('create_design_upload'),
      description: leirat('create_design_upload').description,
      inputSchema: z.object({}),
      annotations: leirat('create_design_upload').annotations,
    },
    async (_bemenet, extra) =>
      toolFutas('create_design_upload', kontextus().subject, { resource: 'design' }, kontextus().audit, async () => {
        // `W2-1`: on a self-hosted site, designs are built directly in Claude Code (`studio-design`), not via the hosted upload worker.
        if (sajatVonalon()) {
          const lang = resultLang(AI_NYELV);
          return iroValasz({
            design: {
              ok: false,
              error: 'not_configured',
              message: resolveCopy('mcp.designAnalysis.notConfigured', {}, lang),
              nextStep: sajatVonalSzoveg('designServiceOwn', lang),
            },
          });
        }
        const fej = extra.http?.req?.headers;
        const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
        const jegy = await designJegyKiad(process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim(), eredet, kontextus().subject.editor.id);
        return iroValasz({ design: createDesignUploadValasz(jegy) });
      }),
  );

  // ── `design-upload` D3 — a tárolt design vissza, csak szöveg, kerettel. Olvasó, nincs kapuzva (7. elv). ──
  server.registerTool(
    'get_design',
    {
      title: cim('get_design'),
      description: leirat('get_design').description,
      inputSchema: z.object(GetDesignSchema),
      annotations: leirat('get_design').annotations,
    },
    async ({ version, files }) =>
      toolFutas('get_design', kontextus().subject, { resource: version === undefined ? 'design' : `design/v${version}` }, kontextus().audit, async () => {
        const valasz = await designOlvas(contentStore().store, { ...(version !== undefined ? { version } : {}), ...(files ? { files } : {}) }, resultLang(AI_NYELV));
        return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
      }),
  );

  // ── `design-upload` D4 — a tárolt design elemzése a doboz `design-service`-ében, aláírt kéréssel. Olvasó. ──
  server.registerTool(
    'analyze_design',
    {
      title: cim('analyze_design'),
      description: leirat('analyze_design').description,
      inputSchema: z.object(AnalyzeDesignSchema),
      annotations: leirat('analyze_design').annotations,
    },
    async ({ version }) =>
      toolFutas('analyze_design', kontextus().subject, { resource: version === undefined ? 'design' : `design/v${version}` }, kontextus().audit, async () => {
        const valasz = await designElemez(contentStore().store, elemzesBeallitas(process.env), version !== undefined ? { version } : {}, fetch, Date.now, resultLang(AI_NYELV));
        return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
      }),
  );

  // ── `design-onallo` D5 — a design-ből kinézet: a munka sorba áll, a szolgáltató gépe futtatja, az előnézetre kerül. ──
  // ⚠ Élesítő tool NINCS: a `get_design_job` a tervet és a Studio linkjét adja, az élesítést a szerkesztő kéri (D7).
  server.registerTool(
    'start_design_job',
    {
      title: cim('start_design_job'),
      description: leirat('start_design_job').description,
      inputSchema: z.object(StartDesignJobSchema),
      annotations: leirat('start_design_job').annotations,
    },
    async ({ version }, extra) =>
      toolFutas('start_design_job', kontextus().subject, { resource: version === undefined ? 'design/munkak' : `design/v${version}` }, kontextus().audit, async () => {
        const { store } = contentStore();
        const ctx = kontextus();
        const v = await designMunkaIndit(
          { store, subject: ctx.subject, audit: ctx.audit, elemez: (verzio) => designElemez(store, elemzesBeallitas(process.env), { version: verzio }, fetch, Date.now, resultLang(AI_NYELV)) },
          version !== undefined ? { version } : {},
        );
        return iroValasz({ design: v.ok ? inditasValaszKi(v.munka, keresEredet(extra)) : hibaValaszKi(v) });
      }),
  );

  server.registerTool(
    'get_design_job',
    {
      title: cim('get_design_job'),
      description: leirat('get_design_job').description,
      inputSchema: z.object(GetDesignJobSchema),
      annotations: leirat('get_design_job').annotations,
    },
    async ({ id }, extra) =>
      toolFutas('get_design_job', kontextus().subject, { resource: id === undefined ? 'design/munkak' : `design/munkak/${id}` }, kontextus().audit, async () => {
        // While the worker runs the job and no pack waits, the call is held here (`hold.ts`) and answers with the pack.
        const started = Date.now();
        const { store } = contentStore();
        const v = await designMunkaOlvas({ store }, id !== undefined ? { id } : {});
        if (!v.ok) return olvasoJson(hibaValaszKi(v));
        return olvasoJson(await designJobHeld(holdDeps(store), v.munka, { started, seconds: holdSeconds(process.env), eredet: keresEredet(extra) }));
      }),
  );

  // ── the design job's model step on the client: the waiting pack read in batches, the answer in one call. ──
  // The worker's gates judge the answer; nothing here changes the live site or the preview.
  server.registerTool(
    'get_design_pack',
    {
      title: cim('get_design_pack'),
      description: leirat('get_design_pack').description,
      inputSchema: z.object(GetDesignPackSchema),
      annotations: leirat('get_design_pack').annotations,
    },
    async ({ id, batch, file, part }) =>
      toolFutas('get_design_pack', kontextus().subject, { resource: id === undefined ? 'design/munkak' : `design/munkak/${id}` }, kontextus().audit, async () =>
        olvasoJson(
          await designPackGet(
            { store: contentStore().store },
            { ...(id !== undefined ? { id } : {}), ...(batch !== undefined ? { batch } : {}), ...(file !== undefined ? { file } : {}), ...(part !== undefined ? { part } : {}) },
          ),
        ),
      ),
  );

  server.registerTool(
    'submit_design_pack',
    {
      title: cim('submit_design_pack'),
      description: leirat('submit_design_pack').description,
      inputSchema: z.object(SubmitDesignPackSchema),
      annotations: leirat('submit_design_pack').annotations,
    },
    async ({ id, pack, files, file, content, done }, extra) => {
      const started = Date.now();
      const { store } = contentStore();
      // The write and its audit row end here; the hold below is a read and must not keep the row open.
      const v = await toolFutas('submit_design_pack', kontextus().subject, { resource: id === undefined ? 'design/munkak' : `design/munkak/${id}` }, kontextus().audit, async () => {
        const ctx = kontextus();
        return designPackSubmit(
          { store, subject: ctx.subject, audit: ctx.audit },
          { pack, ...(id !== undefined ? { id } : {}), ...(files !== undefined ? { files } : {}), ...(file !== undefined ? { file } : {}), ...(content !== undefined ? { content } : {}), ...(done !== undefined ? { done } : {}) },
        );
      });
      // A closed answer is held for the worker's next pack (`hold.ts`); a refusal or a partial submit passes through.
      return iroValasz({ design: await designSubmitHeld(holdDeps(store), v, { started, seconds: holdSeconds(process.env), eredet: keresEredet(extra) }) });
    },
  );
}
