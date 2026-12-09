/**
 * Where a Studio MCP tool is registered: one `register<Feature>Tools` function per feature in this folder, called once
 * from `registerStudioTools`, which the transport route calls. To add a tool of your own, add it to the feature it
 * belongs to (or a new feature file listed here) and give it a row in `tool-katalogus.ts`; `check:mcp-leltar` fails
 * on a tool with no catalogue row, on a catalogue row with no registration, and on a function this list does not call.
 * A manifest point that lets a tenant register a tool without editing a core file comes later.
 */
import { studioEredet, type McpToolServer } from '@/lib/studio/mcp-register/shared';
import { linkHosts, withBrowserHint } from '@/lib/studio/mcp-register/browser-hint';
import { hintTextFor, withStepHint, type StepHintTextKey } from '@/lib/studio/mcp-register/step-hint';
import { can } from '@/lib/studio/authz';
import { kontextus, vanKontextus } from '@/lib/studio/mcp-kontextus';
import { mcpNext } from '@/lib/studio/mcp-copy';
import { nextStepOffersOn } from '@/lib/studio/skill-supplements';
import { readAttachedStep } from '@/lib/studio/next-step/server';
import { contentStore } from '@/lib/content-store/server';
import { SITE_URL } from '@/lib/seo';
import { registerStudioCoreTools } from '@/lib/studio/mcp-register/studio-core';
import { registerArticlesTools } from '@/lib/studio/mcp-register/articles';
import { registerPagesTools } from '@/lib/studio/mcp-register/pages';
import { registerMenuTools } from '@/lib/studio/mcp-register/menu';
import { registerHistoryTools } from '@/lib/studio/mcp-register/history';
import { registerMediaTools } from '@/lib/studio/mcp-register/media';
import { registerFormsTools } from '@/lib/studio/mcp-register/forms';
import { registerNewsletterTools } from '@/lib/studio/mcp-register/newsletter';
import { registerAuditsTools } from '@/lib/studio/mcp-register/audits';
import { registerSearchConsoleTools } from '@/lib/studio/mcp-register/search-console';
import { registerVisitorNumbersTools } from '@/lib/studio/mcp-register/visitor-numbers';
import { registerIntegrationsTools } from '@/lib/studio/mcp-register/integrations';
import { registerCompanyTools } from '@/lib/studio/mcp-register/company';
import { registerSiteFrameTools } from '@/lib/studio/mcp-register/site-frame';
import { registerDesignTools } from '@/lib/studio/mcp-register/design';
import { registerBrandTools } from '@/lib/studio/mcp-register/brand';
import { registerSocialTools } from '@/lib/studio/mcp-register/social';

/** The catalogue's `readOnlyHint` as the registration passes it; `undefined` when the config carries none. */
function readOnlyHintOf(config: unknown): boolean | undefined {
  const hint = (config as { annotations?: { readOnlyHint?: unknown } } | null | undefined)?.annotations?.readOnlyHint;
  return typeof hint === 'boolean' ? hint : undefined;
}

/** The site's switch `guide.next_step_offers`, read from this request's store (`next-step-server-hint` D4). */
const nextStepOffers = (): Promise<boolean> => nextStepOffersOn(contentStore().store);
const stepHintText = (key: StepHintTextKey): string => mcpNext(`step.${key}`);
/** Whether this request's editor may publish; without a request context the sentences stay the publisher's. */
const callerCanPublish = (): boolean => !vanKontextus() || can(kontextus().subject, 'content.publish');

/**
 * Every tool registered below answers through `withBrowserHint`, so an answer that names a Studio or site
 * page tells Claude to open it in Claude Desktop's built-in browser (`browser-hint.ts`). The server itself is untouched;
 * only the tool registration of this one call path is wrapped, and the handlers stay as they are.
 *
 * The same wrapper applies `withStepHint` (`step-hint.ts`, `next-step-server-hint` D2): a write tool's answer, and the
 * reads its table lists, carry `buttonHandoff` and, while the site's offers are on, `nextStepOffer`. The switch is read
 * after the handler, so the write that switches the offers off already answers without the field, and only for an
 * answer that could carry it.
 */
function withBrowserHintedTools(server: McpToolServer): McpToolServer {
  const register = server.registerTool.bind(server) as (...a: unknown[]) => unknown;
  const hinted = (name: unknown, config: unknown, handler: (...args: unknown[]) => unknown) =>
    register(name, config, async (...args: unknown[]) => {
      const result = await handler(...args);
      // the handler's last argument is the request's `extra` (the first, when the tool has no input schema)
      const extra = args[args.length - 1] as Parameters<typeof studioEredet>[0];
      const browserHinted = withBrowserHint(result, linkHosts(studioEredet(extra), SITE_URL), mcpNext('builtInBrowser'));
      const canPublish = callerCanPublish();
      const readStep = (tool?: string) => readAttachedStep(contentStore().store, studioEredet(extra), tool, canPublish);
      const tool = { name: String(name), readOnlyHint: readOnlyHintOf(config) };
      return withStepHint(browserHinted, tool, nextStepOffers, hintTextFor(canPublish, stepHintText), readStep);
    });
  return new Proxy(server, {
    get(target, prop) {
      if (prop === 'registerTool') return hinted;
      const value = Reflect.get(target, prop, target) as unknown;
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  });
}

export function registerStudioTools(studioServer: McpToolServer): void {
  const server = withBrowserHintedTools(studioServer);
  registerStudioCoreTools(server);
  registerArticlesTools(server);
  registerPagesTools(server);
  registerMenuTools(server);
  registerHistoryTools(server);
  registerMediaTools(server);
  registerFormsTools(server);
  registerNewsletterTools(server);
  registerAuditsTools(server);
  registerSearchConsoleTools(server);
  registerVisitorNumbersTools(server);
  registerIntegrationsTools(server);
  registerCompanyTools(server);
  registerSiteFrameTools(server);
  registerDesignTools(server);
  registerBrandTools(server);
  registerSocialTools(server);
}
