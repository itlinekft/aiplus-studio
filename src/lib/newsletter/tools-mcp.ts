/**
 * The MCP side of the newsletter's Studio tools — `studio-newsletter` D8. Its own module, like `form-fields-mcp.ts`:
 * the registration is Next-bound, here the schemas and the answer shapes are testable. The input names are English;
 * each answer carries `nextStep` in the AI surface's language (`mcp.next.newsletter.*`).
 *
 * ⚠ RELATIVE imports with extensions: Node tests load it.
 */
import { z } from 'zod';

import { mcpNext, mcpParam } from '../studio/mcp-copy.ts';
import { NEWSLETTER_HEADING_MAX, NEWSLETTER_TEXT_MAX } from './block.ts';
import type { NewsletterStatus, RemoveResult, SetSignupResult } from './tools.ts';

const p = (tool: string, k: string) => mcpParam(tool, k);

export const GetNewsletterStatusSchema = {};

export const SetNewsletterSignupSchema = {
  page: z.string().min(1).describe(p('studio_set_newsletter_signup', 'page')),
  locale: z.string().optional().describe(p('studio_set_newsletter_signup', 'locale')),
  block: z.string().min(1).describe(p('studio_set_newsletter_signup', 'block')),
  signup: z
    .object({
      heading: z.string().max(NEWSLETTER_HEADING_MAX).optional(),
      text: z.string().max(NEWSLETTER_TEXT_MAX).optional(),
      nameField: z.boolean().optional(),
      button: z.string().max(40).optional(),
      privacy: z.object({ href: z.string().min(1), label: z.string().min(1) }),
    })
    .strict()
    .nullable()
    .describe(p('studio_set_newsletter_signup', 'signup')),
};

export const RemoveNewsletterSubscriberSchema = {
  email: z.string().min(3).max(254).describe(p('studio_remove_newsletter_subscriber', 'email')),
  planId: z.string().max(64).optional().describe(p('studio_remove_newsletter_subscriber', 'planId')),
};

/** `studio_get_newsletter_status`: the status with `nextStep` instead of the internal `next`. */
export function newsletterStatusAnswer(s: NewsletterStatus): Record<string, unknown> {
  const { next, ...rest } = s;
  return { ...rest, nextStep: mcpNext(next.code, next.vars) };
}

export function setNewsletterSignupAnswer(r: SetSignupResult): Record<string, unknown> {
  if (!r.ok) {
    const { next, ...rest } = r;
    return { ...rest, nextStep: mcpNext(next) };
  }
  const code = r.removed ? 'newsletter.signupRemoved' : r.moduleReady ? 'newsletter.signupSaved' : 'newsletter.signupSavedNotReady';
  return { ...r, nextStep: mcpNext(code) };
}

export function removeSubscriberAnswer(r: RemoveResult): Record<string, unknown> {
  if (!r.ok) {
    const { next, ...rest } = r;
    return { ...rest, nextStep: mcpNext(next) };
  }
  if (r.phase === 'plan') {
    // the list is named by its id: the provider's list name is foreign text and stays in its own field, never in the
    // sentence that tells the person's Claude what to do (`aiplus-foreign-text.md` rule 6)
    return { ...r, nextStep: mcpNext('newsletter.removePlan', { planId: r.planId, list: `#${r.listId}`, minutes: String(r.validMinutes) }) };
  }
  return { ...r, nextStep: mcpNext(r.found ? 'newsletter.removed' : 'newsletter.removedUnknown') };
}
