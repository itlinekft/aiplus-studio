/**
 * Studio MCP tools of the `newsletter` feature (`studio-newsletter` D8). The route only calls `registerStudioTools`
 * (`index.ts`); the behaviour is `src/lib/newsletter/tools.ts`, the schemas and answers `tools-mcp.ts`.
 *
 * ⚠ A tool's name, title, description and annotations come from the tool catalogue through `leirat`/`cim`, and
 * `check:mcp-leltar` measures every registration here against `tool-katalogus.ts`.
 */
import { z } from 'zod';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { resultLang } from '@/lib/studio/ai-surface-language';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { privacyNoticePublished } from '@/lib/integrations/server';
import { createBrevoProvider } from '@/lib/newsletter/brevo';
import { newsletterStatus, removeSubscriber, setNewsletterSignup, type NewsletterToolDeps } from '@/lib/newsletter/tools';
import {
  GetNewsletterStatusSchema,
  RemoveNewsletterSubscriberSchema,
  SetNewsletterSignupSchema,
  newsletterStatusAnswer,
  removeSubscriberAnswer,
  setNewsletterSignupAnswer,
} from '@/lib/newsletter/tools-mcp';
import { AI_NYELV, cikkFuggosegek, cim, iroValasz, leirat, type McpToolServer } from '@/lib/studio/mcp-register/shared';

function toolDeps(): NewsletterToolDeps {
  const { store } = cikkFuggosegek();
  return { store, env: process.env, provider: (st) => createBrevoProvider(st.key), privacyNoticePublished, lang: resultLang(AI_NYELV) };
}

export function registerNewsletterTools(server: McpToolServer): void {
  // ── `studio-newsletter` D8 — the state, never gated ──
  server.registerTool(
    'studio_get_newsletter_status',
    {
      title: cim('studio_get_newsletter_status'),
      description: leirat('studio_get_newsletter_status').description,
      inputSchema: z.object(GetNewsletterStatusSchema),
      annotations: leirat('studio_get_newsletter_status').annotations,
    },
    async () =>
      toolFutas('studio_get_newsletter_status', kontextus().subject, { resource: 'newsletter' }, kontextus().audit, async () => {
        const s = await newsletterStatus(toolDeps());
        return { content: [{ type: 'text' as const, text: JSON.stringify(newsletterStatusAnswer(s), null, 2) }] };
      }),
  );

  // ── the signup into the page's DRAFT, through the page save ──
  server.registerTool(
    'studio_set_newsletter_signup',
    {
      title: cim('studio_set_newsletter_signup'),
      description: leirat('studio_set_newsletter_signup').description,
      inputSchema: z.object(SetNewsletterSignupSchema),
      annotations: leirat('studio_set_newsletter_signup').annotations,
    },
    async (bemenet) =>
      toolFutas('studio_set_newsletter_signup', kontextus().subject, { resource: `${bemenet.page}#${bemenet.block}` }, kontextus().audit, async () => {
        const f = cikkFuggosegek();
        const r = await setNewsletterSignup({ ...f, lang: resultLang(AI_NYELV), env: process.env }, bemenet);
        return iroValasz({ newsletter: setNewsletterSignupAnswer(r) });
      }),
  );

  // ── removing an address at the provider: plan, then apply with the plan's id; the address never in a log ──
  server.registerTool(
    'studio_remove_newsletter_subscriber',
    {
      title: cim('studio_remove_newsletter_subscriber'),
      description: leirat('studio_remove_newsletter_subscriber').description,
      inputSchema: z.object(RemoveNewsletterSubscriberSchema),
      annotations: leirat('studio_remove_newsletter_subscriber').annotations,
    },
    async ({ email, planId }) =>
      toolFutas('studio_remove_newsletter_subscriber', kontextus().subject, { resource: 'newsletter' }, kontextus().audit, async () => {
        const f = cikkFuggosegek();
        const r = await removeSubscriber({ ...toolDeps(), subject: f.subject, audit: kontextus().audit }, { email, ...(planId ? { planId } : {}) });
        return iroValasz({ newsletter: removeSubscriberAnswer(r) });
      }),
  );
}
