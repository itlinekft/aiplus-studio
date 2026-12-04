/**
 * The integration tools on the Studio MCP — `port-integrations` D6, D8. Schemas and answer shapes; the rules are in
 * `change.ts` and `rows.ts`.
 *
 * ⚠ Imports RELATIVE with extensions: Node tests load it.
 */
import { z } from 'zod';

import { resolveCopy } from '../copy-resolver.ts';

import type { IntegrationChangeResult } from './change.ts';
import { MODULES } from './registry.ts';
import type { IntegrationRows } from './rows.ts';

export const SetIntegrationSchema = {
  module: z.string().describe(`A modul azonosítója. Választható: ${MODULES.map((m) => m.id).join(', ')}.`),
  on: z.boolean().optional().describe('Be- vagy kikapcsolás. Elhagyva a mostani állapot marad.'),
  settings: z
    .record(z.string(), z.string().nullable())
    .optional()
    .describe('A modul mezői, például { "measurementId": "G-ABC123XYZ" } vagy { "provider": "brevo", "listId": "7" }. Csak a megadott mezők változnak; null törli a mezőt.'),
  tervAzonosito: z
    .string()
    .min(1)
    .optional()
    .describe('Hiányzik ⇒ TERV, semmi nem íródik. Megadva ⇒ alkalmazás, csak a szerkesztő kifejezett igene után.'),
};

export function getIntegrationsValasz(r: IntegrationRows): Record<string, unknown> {
  return {
    ...r,
    nextStep: r.unreadable
      ? 'A beállítás-fájl nem olvasható, ezért az oldal mérés nélkül fut. Egy set_integration terv és alkalmazás lecseréli.'
      : `A mérést a set_integration kapcsolja: előbb tervet ad, és csak a szerkesztő kifejezett igene után alkalmazd. ${resolveCopy('studio.integrations.newsletter.nextStep')}`,
  };
}

export function setIntegrationValasz(e: IntegrationChangeResult): Record<string, unknown> {
  if (e.ok && e.fazis === 'terv') return { ...e, nextStep: e.kovetkezoLepes };
  if (e.ok) return { ...e, nextStep: 'Mondd el a szerkesztőnek, hogy a beállítás mentve, és pár percen belül él az oldalon.' };
  return { ...e, nextStep: e.kovetkezoLepes ?? 'Javítsd a kérést az üzenet szerint, és kérj új tervet.' };
}
