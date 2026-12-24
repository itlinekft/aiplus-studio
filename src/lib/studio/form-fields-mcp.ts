/**
 * The MCP side of setting a contact form's fields — `form-field-types` 3.1. Its own module, like `form-list-mcp.ts`:
 * the route is Next-bound, here the schema and the answer shape are testable.
 *
 * ⚠ The imports are RELATIVE (the studio modules are loaded by Node tests).
 */
import { z } from 'zod';

import { MEZO_FAJTAK } from '../urlap/mezok.ts';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import type { FormFieldsEredmeny } from './form-fields.ts';

const p = (k: string) => mcpParam('studio_set_form_fields', k);

export const SetFormFieldsSchema = {
  path: z.string().min(1).describe(p('path')),
  locale: z.string().optional().describe(p('locale')),
  blockId: z.string().min(1).describe(p('blockId')),
  fields: z
    .array(
      z.object({
        key: z.string().min(1).optional().describe(p('fieldKey')),
        kind: z.enum(MEZO_FAJTAK).describe(p('fieldKind')),
        label: z.string().max(80).optional().describe(p('fieldLabel')),
        required: z.boolean().optional().describe(p('fieldRequired')),
        options: z.array(z.string()).max(20).optional().describe(p('fieldOptions')),
        placeholder: z.string().max(80).optional().describe(p('fieldPlaceholder')),
        showWhen: z.object({ field: z.string().min(1), anyOf: z.array(z.string()).min(1).max(20) }).nullable().optional().describe(p('fieldShowWhen')),
        step: z.number().int().min(1).max(8).nullable().optional().describe(p('fieldStep')),
      }),
    )
    .min(1)
    .max(20)
    .describe(p('fields')),
  button: z.string().max(40).optional().describe(p('button')),
  privacy: z
    .object({
      href: z.string().min(1).describe(p('privacyHref')),
      label: z.string().min(1).max(80).describe(p('privacyLabel')),
    })
    .optional()
    .describe(p('privacy')),
};

/** The `studio_set_form_fields` answer, with its `nextStep`. */
export function setFormFieldsAnswer(r: FormFieldsEredmeny, opts?: { readonly ownLine?: boolean }): Record<string, unknown> {
  if (!r.ok) return { ...r, nextStep: mcpNext('forms.fixRequest') };
  // Said, not left conditional: whether publishing changes what the visitor sees.
  const live = mcpNext(`formFields.live.${r.liveForm}`);
  const parts = [
    r.otherLocales ? mcpNext('formFields.savedOtherLocales', { locales: r.otherLocales.join(', '), live }) : mcpNext('formFields.saved', { live }),
  ];
  if (!r.privacyLink) parts.push(mcpNext('formFields.privacyMissing'));
  if (r.mailConfigured === false) parts.push(mcpNext(opts?.ownLine ? 'formFields.mailOffOwn' : 'formFields.mailOffOperator'));
  return {
    ...r,
    nextStep: parts.join(' '),
  };
}
