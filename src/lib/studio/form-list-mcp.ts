/**
 * The MCP side of the site's forms — `form-enquiries` 2.3. Its own module, like `media-list-mcp.ts`: the route is
 * Next-bound, here the schema and the answer shape are testable.
 *
 * ⚠ The imports are RELATIVE (the studio modules are loaded by Node tests).
 */
import { z } from 'zod';

import { mcpNext, mcpParam } from './mcp-copy.ts';
import type { listSiteForms } from './form-list.ts';

export const ListFormsSchema = {
  path: z.string().min(1).optional().describe(mcpParam('studio_list_forms', 'path')),
  locale: z.string().optional().describe(mcpParam('studio_list_forms', 'locale')),
};

type Awaited2<T> = T extends Promise<infer U> ? U : T;

/** The `studio_list_forms` answer, with its `nextStep`. */
export function listFormsAnswer(r: Awaited2<ReturnType<typeof listSiteForms>>, opts?: { readonly ownLine?: boolean }): Record<string, unknown> {
  if (!r.ok) return { ...r, nextStep: mcpNext('forms.fixRequest') };
  const base = mcpNext(r.forms.length === 0 ? 'forms.none' : 'forms.list');
  const mailNote = r.mailConfigured === false ? ` ${mcpNext(opts?.ownLine ? 'forms.mailOffOwn' : 'forms.mailOffOperator')}` : '';
  return { ...r, nextStep: `${base}${mailNote}` };
}
