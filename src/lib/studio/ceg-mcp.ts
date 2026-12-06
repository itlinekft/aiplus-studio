/**
 * `set_company_details` on MCP — `first-run-in-desktop` 3.2. The schema and the answer's shape; the rule is the
 * shared core (`ceg-beallitas.ts`).
 */
import { z } from 'zod';

import { NAPOK } from '../oldal/ceg.ts';
import { resolveCopy } from '../copy-resolver.ts';

import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import type { CegEredmeny } from './ceg-beallitas.ts';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import { uiLabelVars } from './tool-katalogus.ts';

/** A `set_company_details` parameter description from the catalogue; the shared „null deletes" tail is its own key. */
function ceg(param: string): string {
  return mcpParam('set_company_details', param, aiSurfaceLanguage(), (x) => ({
    clear: resolveCopy('mcp.params.set_company_details.clear', null, x),
  }));
}

export const SetCompanyDetailsSchema = {
  telefon: z.string().nullable().optional().describe(ceg('telefon')),
  email: z.string().nullable().optional().describe(ceg('email')),
  adoszam: z.string().nullable().optional().describe(ceg('adoszam')),
  szekhely: z
    .object({ iranyitoszam: z.string(), telepules: z.string(), utca: z.string() })
    .nullable()
    .optional()
    .describe(ceg('szekhely')),
  terulet: z.array(z.string()).nullable().optional().describe(ceg('terulet')),
  leiras: z
    .object({ hu: z.string(), en: z.string().optional() })
    .nullable()
    .optional()
    .describe(ceg('leiras')),
  szolgaltatasok: z
    .array(z.object({ hu: z.string(), en: z.string().optional() }))
    .nullable()
    .optional()
    .describe(ceg('szolgaltatasok')),
  // `kereshetoseg-mag` D2: the JSON-LD `sameAs` and the LocalBusiness opening hours.
  profilok: z
    .array(z.string())
    .nullable()
    .optional()
    .describe(ceg('profilok')),
  nyitvatartas: z
    .array(
      z.object({
        napok: z.array(z.enum(NAPOK)),
        nyit: z.string(),
        zar: z.string(),
      }),
    )
    .nullable()
    .optional()
    .describe(ceg('nyitvatartas')),
  // `legal-pages-and-registration-number` D1: cégjegyzékszám or egyéni vállalkozó nyilvántartási szám, for the Impresszum.
  registrationNumber: z.string().nullable().optional().describe(ceg('registrationNumber')),
};

export function setCompanyDetailsValasz(e: CegEredmeny): Record<string, unknown> {
  if (e.ok) {
    return {
      ...e,
      nextStep: e.irva ? mcpNext('company.saved') : mcpNext('company.unchanged'),
    };
  }
  if (e.hiba === 'szemely_teszi_elesre') {
    // `ceg-javaslat` D8: the values wait pre-filled on the Cégadatok tab; the person checks and saves, nothing to retype.
    const lang = aiSurfaceLanguage();
    const l = resultLang(lang);
    const vars = { ...uiLabelVars(l), saveButton: resolveCopy('studio.company.save', null, l) };
    return {
      ...e,
      nextStep: mcpNext('company.personGoesLive', vars, lang) + (e.felulirt ? ' ' + mcpNext('company.overwroteEarlier', null, lang) : ''),
    };
  }
  if (e.hiba === 'konfliktus') return { ...e, nextStep: mcpNext('company.conflict') };
  return { ...e, nextStep: mcpNext('company.fixFields') };
}
