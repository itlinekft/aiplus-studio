/**
 * THE MCP SIDE OF `studio_set_page_fields` — `page-text-fields-tool` D1, D10. Apart from the route registration (the
 * `kep-mcp.ts` precedent): the registration is Next-bound, the schema and the answer shape are tested here.
 */
import { z } from 'zod';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import { MAX_VALUE_CHARS, type PageFieldsResult } from './page-fields.ts';

export const SetPageFieldsSchema = {
  path: z.string().min(1).describe(mcpParam('studio_set_page_fields', 'path')),
  fields: z
    // The count bound (`MAX_FIELDS_PER_CALL`) is the core's, answered with its sentence: a refined schema would not
    // survive the JSON-schema export the client reads.
    .record(z.string().min(1).max(300), z.string().max(MAX_VALUE_CHARS))
    .describe(mcpParam('studio_set_page_fields', 'fields')),
  locale: z.string().optional().describe(mcpParam('studio_set_page_fields', 'locale')),
};

/** The answer: closed on success (`savedTo`, `pendingPublish`, `live`), the refusal with its way out. */
export function setPageFieldsAnswer(e: PageFieldsResult): Record<string, unknown> {
  if (!e.ok) {
    return {
      ...e,
      nextStep:
        e.nextStep ??
        (e.error === 'nem_szerkesztheto_mezo'
          ? mcpNext('pageFields.rejected')
          : e.error === 'draft_conflict'
            ? mcpNext('pageFields.conflict')
            : mcpNext('pageFields.fixRequest')),
    };
  }
  if (e.written.length === 0) {
    return { ...e, savedTo: 'nothing', pendingPublish: false, live: false, nextStep: mcpNext('pageFields.unchanged') };
  }
  return { ...e, savedTo: 'draft', pendingPublish: true, live: false, nextStep: mcpNext('pageFields.saved') };
}
