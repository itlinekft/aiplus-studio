/**
 * THE MCP SIDE OF `studio_prepare_site_language` — `site-second-language-guided` D1, D2. Apart from the route
 * registration (the `page-fields-mcp.ts` precedent): the registration is Next-bound, the schema and the dispatch are
 * tested here.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { z } from 'zod';

import { mcpParam } from './mcp-copy.ts';
import {
  prepareSiteLanguage,
  publishPrivacyPage,
  type PreparePlan,
  type PrivacyPublishPlan,
  type SiteLanguageDeps,
  type SiteLanguageResult,
} from './site-language.ts';

const TOOL = 'studio_prepare_site_language';
// Request bounds, set far above real use (a menu of a few dozen entries, a landing of a few hundred fields, a page
// text of a few thousand characters) so a valid request never meets them and an oversized one is refused at the door.
const MAX_LIST = 500;
const MAX_KEY = 300;
const MAX_TEXT = 20000;
const MODES = ['prepare', 'publish-privacy-page'] as const;

const menuEntry = z.union([
  z.object({ href: z.string().min(1).max(MAX_TEXT) }),
  z.object({ parent: z.string().min(1).max(MAX_TEXT).nullable().optional(), order: z.number() }),
]);

const locale = z.string().min(1).describe(mcpParam(TOOL, 'locale'));
const landingFields = z.record(z.string().min(1).max(MAX_KEY), z.string().max(MAX_TEXT)).describe(mcpParam(TOOL, 'landingFields'));
const menuLabels = z
  .array(z.object({ entry: menuEntry, label: z.string().max(MAX_TEXT), allLabel: z.string().max(MAX_TEXT).optional() }))
  .max(MAX_LIST)
  .describe(mcpParam(TOOL, 'menuLabels'));
const privacyPages = z.array(z.string().min(1).max(MAX_KEY)).max(MAX_LIST).describe(mcpParam(TOOL, 'privacyPages'));
const planId = z.string().min(1).optional().describe(mcpParam(TOOL, 'planId'));

/** The request by `mode`: each mode takes its own arguments and no other's. */
export const SiteLanguageRequestSchema = z.discriminatedUnion('mode', [
  z.strictObject({
    mode: z.literal('prepare').optional(),
    locale,
    landingFields: landingFields.optional(),
    menuLabels: menuLabels.optional(),
    privacyPages: privacyPages.optional(),
    planId,
  }),
  z.strictObject({ mode: z.literal('publish-privacy-page'), locale, privacyPages, planId }),
]);

/**
 * The tool's `inputSchema`. A union at the root would reach the client as a top-level `oneOf`, which the model API does
 * not take in a tool's input schema: the client reads one flat object, and the union judges the call.
 */
export const PrepareSiteLanguageSchema = z
  .object({
    mode: z.enum(MODES).optional().describe(mcpParam(TOOL, 'mode')),
    locale,
    landingFields: landingFields.optional(),
    menuLabels: menuLabels.optional(),
    privacyPages: privacyPages.optional(),
    planId,
  })
  .superRefine((value, ctx) => {
    // a fixed message: nothing of the request is repeated
    if (!SiteLanguageRequestSchema.safeParse(value).success) {
      ctx.addIssue({ code: 'custom', message: '`mode` publish-privacy-page takes locale, privacyPages (required) and planId only' });
    }
  });

/**
 * The door's dependencies: the company context of the legal pages is read only when the request names `privacyPages`
 * (`readLegalContext` is the injected seam), so a call without it never touches the context.
 */
export async function withLegalContextWhenNamed<D extends SiteLanguageDeps>(
  base: D,
  input: { readonly privacyPages?: unknown },
  readLegalContext: () => Promise<NonNullable<SiteLanguageDeps['legalContext']>>,
): Promise<D> {
  return input.privacyPages === undefined ? base : { ...base, legalContext: await readLegalContext() };
}

/** The call, to the door its mode names. */
export function runSiteLanguage(
  f: SiteLanguageDeps,
  input: z.infer<typeof PrepareSiteLanguageSchema>,
): Promise<SiteLanguageResult<PreparePlan> | SiteLanguageResult<PrivacyPublishPlan>> {
  const { mode, locale: language, landingFields: fields, menuLabels: labels, privacyPages: pages, planId: id } = input;
  const plan = id === undefined ? {} : { planId: id };
  if (mode === 'publish-privacy-page') return publishPrivacyPage(f, { locale: language, privacyPages: pages ?? [], ...plan });
  return prepareSiteLanguage(f, {
    locale: language,
    ...(fields === undefined ? {} : { landingFields: fields }),
    ...(labels === undefined ? {} : { menuLabels: labels }),
    ...(pages === undefined ? {} : { privacyPages: pages }),
    ...plan,
  });
}
