/**
 * Studio MCP tools of the `studio-core` feature, moved verbatim out of the transport route
 * (`mcp-per-feature-registration`). The route only calls `registerStudioTools` (`index.ts`).
 *
 * ⚠ A tool's name, title, description and annotations still come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { mcpNext, mcpParam } from '@/lib/studio/mcp-copy';
import { getNextStep } from '@/lib/studio/next-step/server';
import { getAutoConnect, setAutoConnect, SetAutoConnectSchema } from '@/lib/studio/auto-connect';
import { listEditorsAnswer } from '@/lib/studio/editors/colleague-invite';
import { createEditorStore } from '@/lib/studio/editors/store';
import { guideAnswer } from '@/lib/studio/guide/guide';
import { GetGuideSchema } from '@/lib/studio/guide/guide-mcp';
import { resultLang } from '@/lib/studio/ai-surface-language';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { pluginVerzio, pluginVerzioValasz } from '@/lib/studio/plugin-verzio';
import { contentStore } from '@/lib/content-store/server';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { SzabalyokSchema, berloSzabalyokValasz, hangBemenet } from '@/lib/studio/szabalyok-mcp';
import { AddRuleEntrySchema, addRuleEntry } from '@/lib/studio/rule-list-writer';
import { SetSkillSupplementSchema, readSupplements, setSkillSupplement } from '@/lib/studio/skill-supplements';
import { AI_NYELV, cikkFuggosegek, cim, iroValasz, leirat, studioEredet, type McpToolServer } from '@/lib/studio/mcp-register/shared';
import { studioStatusFromRequest } from '@/lib/studio/site-identity';
import { studioAgentUrl } from '@/lib/studio/studio-url';
import { SITE_URL } from '@/lib/seo';
import { berlo } from '@/tenant';
import { cegAdatok } from '@/lib/ceg-adatok';
import { readTenantKit } from '@/lib/studio/tenant-kit';
import { sajatVonalon } from '@/lib/studio/sajat-vonal';
import { can } from '@/lib/studio/authz';
import { routing } from '@/i18n/routing';

export function registerStudioCoreTools(server: McpToolServer): void {
  /**
   * ⚠ A nevet, a leírást és MIND A NÉGY annotációt a KATALÓGUS adja — l. `leirat()`.
   */
  server.registerTool(
    'studio_allapot',
    {
      title: cim('studio_allapot'),
      // ⚠⚠ A LEÍRÁS IS A KATALÓGUSBÓL JÖN (5.1), nem itt kézzel írva. A négy elem —
      // mit ad vissza · mikor válaszd · mit nem tud · mit hívj utána — ott TÍPUS, tehát
      // nem maradhat el, és a sorrendet az építő adja, nem a szerző. Egy itt kézzel írt
      // szöveg ugyanaz a sodródás volna, mint amit az annotációknál már megmértünk.
      description: leirat('studio_allapot').description,
      inputSchema: z.object({}),
      // ⚠⚠ Az annotációk a KATALÓGUSBÓL jönnek (2.2), nem itt kézzel írt objektumból.
      // A referencián épp az volt a mért sodródás, hogy a besorolás négy helyen állt, és
      // egyik sem ellenőrizte a másikat. A `check:mcp-leltar` méri, hogy minden
      // regisztrációnak van katalógus-sora, és fordítva.
      annotations: leirat('studio_allapot').annotations,
    },
    /**
     * ⚠⚠ MINDEN kezelő a `toolFutas`-on át fut, MÉG AZ OLVASÓ IS (3.7).
     *
     * Ma ez a hívás nem ír naplósort — és épp ez a bizonyíték: az osztályozást a
     * KATALÓGUS adja (`readOnlyNames`), nem egy külön lista, amit az első író tool
     * felvételekor valaki elfelejtene bővíteni. Az út tehát ÉL, nem ígéret: aki író
     * sort vesz fel a katalógusba, annak a naplózása magától bekapcsol.
     */
    // `shared-studio-plugin` 3.1 (D2): the answer names the site, so one shared plugin learns it from the connector.
    async (_args, extra) =>
      toolFutas(
        'studio_allapot',
        kontextus().subject,
        { resource: 'transport/studio' },
        kontextus().audit,
        async () => {
          const answer = await studioStatusFromRequest(extra, {
            id: berlo.azonossag.id,
            siteUrl: SITE_URL,
            readName: async () => (await cegAdatok()).LEGAL_NAME,
            locales: routing.locales,
            defaultLocale: routing.defaultLocale,
            deploymentMode: sajatVonalon() ? 'self-hosted' : 'hosted',
          });
          // The first read names the Studio's agent-view address (the site address is the public site, not the Studio).
          const withStudio = { ...answer, studioUrl: studioAgentUrl(studioEredet(extra)) };
          return { content: [{ type: 'text' as const, text: JSON.stringify(withStudio, null, 2) }] };
        },
      ),
  );

  // ── `tenant-plugin-marketplace` 3.2 ──────────────────────────────────────────────────────────────
  server.registerTool(
    'plugin_verzio',
    {
      title: cim('plugin_verzio'),
      description: leirat('plugin_verzio').description,
      inputSchema: z.object({}),
      annotations: leirat('plugin_verzio').annotations,
    },
    async () =>
      toolFutas('plugin_verzio', kontextus().subject, { resource: 'plugin' }, kontextus().audit, async () => ({
        content: [{ type: 'text' as const, text: JSON.stringify(pluginVerzioValasz(await pluginVerzio(contentStore().store)), null, 2) }],
      })),
  );

  // ── `invite-colleague` D5 — who can edit the site. Never a hash, a key or a link: the invitation is the pane's. ──
  server.registerTool(
    'studio_list_editors',
    {
      title: cim('studio_list_editors'),
      description: leirat('studio_list_editors').description,
      inputSchema: z.object({}),
      annotations: leirat('studio_list_editors').annotations,
    },
    async () =>
      toolFutas('studio_list_editors', kontextus().subject, { resource: 'editors' }, kontextus().audit, async () => {
        // Admins only, like the pane (checker 1: WordPress lists users to administrators only).
        const answer = await listEditorsAnswer(kontextus().subject, createEditorStore(contentStore().store), mcpNext('editors.list', null, AI_NYELV));
        return { content: [{ type: 'text' as const, text: JSON.stringify(answer, null, 2) }] };
      }),
  );

  // ── `studio-auto-connect` D4 — the trusted-issuer setting: every editor reads it, only an admin writes it ──
  server.registerTool(
    'studio_get_auto_connect',
    {
      title: cim('studio_get_auto_connect'),
      description: leirat('studio_get_auto_connect').description,
      inputSchema: z.object({}),
      annotations: leirat('studio_get_auto_connect').annotations,
    },
    async () =>
      toolFutas('studio_get_auto_connect', kontextus().subject, { resource: 'auto-connect' }, kontextus().audit, async () => {
        const answer = await getAutoConnect({ store: contentStore().store, subject: kontextus().subject });
        return { content: [{ type: 'text' as const, text: JSON.stringify(answer, null, 2) }] };
      }),
  );
  server.registerTool(
    'studio_set_auto_connect',
    {
      title: cim('studio_set_auto_connect'),
      description: leirat('studio_set_auto_connect').description,
      inputSchema: z.object(SetAutoConnectSchema),
      annotations: leirat('studio_set_auto_connect').annotations,
    },
    async ({ enabled, issuers }) =>
      toolFutas('studio_set_auto_connect', kontextus().subject, { resource: 'auto-connect' }, kontextus().audit, async () =>
        iroValasz({
          autoConnect: await setAutoConnect(
            { store: contentStore().store, subject: kontextus().subject, narrowOnly: true },
            { ...(enabled === undefined ? {} : { enabled }), ...(issuers === undefined ? {} : { issuers }) },
          ),
        }),
      ),
  );

  // ── `studio-ai-guide` D2 — the guide by function, from this release's catalogue; reads no store. ──
  server.registerTool(
    'studio_get_guide',
    {
      title: cim('studio_get_guide'),
      description: leirat('studio_get_guide').description,
      inputSchema: z.object(GetGuideSchema),
      annotations: leirat('studio_get_guide').annotations,
    },
    async ({ topic }, extra) =>
      toolFutas('studio_get_guide', kontextus().subject, { resource: 'guide' }, kontextus().audit, async () => ({
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(
              {
                ...guideAnswer(topic, resultLang(AI_NYELV), { ownLine: sajatVonalon(), locales: routing.locales }),
                studioUrl: studioAgentUrl(studioEredet(extra)),
              },
              null,
              2,
            ),
          },
        ],
      })),
  );

  // ── `studio-computed-next-step` D4 — what waits for a button and the next step. Read-only; always loaded, because the
  // call after „kész” must not depend on Claude searching for a deferred tool. ──
  server.registerTool(
    'studio_get_next_step',
    {
      title: cim('studio_get_next_step'),
      description: leirat('studio_get_next_step').description,
      inputSchema: z.object({ asked: z.boolean().optional().describe(mcpParam('studio_get_next_step', 'asked')) }),
      annotations: leirat('studio_get_next_step').annotations,
      _meta: { 'anthropic/alwaysLoad': true },
    },
    async ({ asked }, extra) =>
      toolFutas('studio_get_next_step', kontextus().subject, { resource: 'next-step' }, kontextus().audit, async () => {
        const answer = await getNextStep(contentStore().store, studioEredet(extra), asked === true, can(kontextus().subject, 'content.publish'));
        return { content: [{ type: 'text' as const, text: JSON.stringify(answer, null, 2) }] };
      }),
  );

  // ── `skill-supplements` D3 — a tenant's skill supplement, two-phase; the yes is the agent's duty (rule 1) ──
  server.registerTool(
    'studio_set_skill_supplement',
    {
      title: cim('studio_set_skill_supplement'),
      description: leirat('studio_set_skill_supplement').description,
      inputSchema: z.object(SetSkillSupplementSchema),
      annotations: leirat('studio_set_skill_supplement').annotations,
    },
    async ({ skill, text, tervAzonosito }) =>
      toolFutas('studio_set_skill_supplement', kontextus().subject, { resource: 'skill-supplement' }, kontextus().audit, async () =>
        iroValasz({ skillSupplement: await setSkillSupplement(cikkFuggosegek(), { skill, text, ...(tervAzonosito ? { tervAzonosito } : {}) }) }),
      ),
  );

  // ── `shared-studio-plugin` D9 — one rules-list entry, two-phase; the person's yes is the agent's duty ──
  server.registerTool(
    'studio_add_rule_entry',
    {
      title: cim('studio_add_rule_entry'),
      description: leirat('studio_add_rule_entry').description,
      inputSchema: z.object(AddRuleEntrySchema),
      annotations: leirat('studio_add_rule_entry').annotations,
    },
    async ({ list, text, reason, tervAzonosito }) =>
      toolFutas('studio_add_rule_entry', kontextus().subject, { resource: 'rule-entry' }, kontextus().audit, async () =>
        iroValasz({
          ruleEntry: await addRuleEntry(cikkFuggosegek(), {
            list,
            text,
            ...(reason ? { reason } : {}),
            ...(tervAzonosito ? { tervAzonosito } : {}),
          }),
        }),
      ),
  );

  // ── `hosted-tenants` 3.3 (D6) — a bérlő szerkesztési szabályai és a mező-keret tábla, csak olvas ──
  server.registerTool(
    'szabalyok',
    {
      title: cim('szabalyok'),
      description: leirat('szabalyok').description,
      inputSchema: z.object(SzabalyokSchema),
      annotations: leirat('szabalyok').annotations,
    },
    async ({ template, skill }) =>
      toolFutas('szabalyok', kontextus().subject, { resource: 'szabalyok' }, kontextus().audit, async () => {
        const { store } = contentStore();
        // `marka-keszlet` D9: one voice source — the brand kit and the tenant's direction from the store.
        // `skill-supplements` D2: the tenant's skill supplements from the same store, in the result (no description grows).
        // `shared-studio-plugin` 3.3: the three lists, the kit version and the plugin path, names only to writers.
        const kit = { tenant: await readTenantKit(store, sajatVonalon()), canSeeNames: can(kontextus().subject, 'content.write') };
        const v = berloSzabalyokValasz(template, await hangBemenet(store), await readSupplements(store, skill), kit);
        return { content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] };
      }),
  );
}
