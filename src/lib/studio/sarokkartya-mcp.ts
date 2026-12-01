/**
 * A SAROKKÁRTYA MCP-OLDALA — `sarokkartya` 4.3. Külön modul a `route.ts`-től (a `kep-mcp.ts`
 * precedense): a route Next-függő, itt a séma és a válasz-alak tesztelhető.
 *
 * ⚠ Importok RELATÍVAK (Node-teszt tölti).
 */
import { z } from 'zod';
import { mcpNext, mcpParam } from './mcp-copy.ts';

import type { SarokkartyaEredmeny } from './sarokkartya-beallitas.ts';

export const SetPageCornerCardSchema = {
  path: z.string().min(1).describe(mcpParam('set_page_corner_card', 'path')),
  card: z
    .string()
    .min(1)
    .describe(mcpParam('set_page_corner_card', 'card')),
  locale: z.string().optional().describe(mcpParam('set_page_corner_card', 'locale')),
};

export const ListCornerCardsSchema = {
  locale: z.string().optional().describe(mcpParam('list_corner_cards', 'locale')),
};

/** A `set_page_corner_card` válasza — a `set_block_image` alakja (`savedTo`, `pendingPublish`, `live`, `nextStep`). */
export function setPageCornerCardValasz(e: SarokkartyaEredmeny): Record<string, unknown> {
  if (!e.ok) {
    return {
      ...e,
      nextStep:
        e.error === 'ismeretlen_kartya'
          ? mcpNext('cornerCard.unknownCard')
          : e.error === 'draft_conflict'
            ? mcpNext('cornerCard.conflict')
            : mcpNext('cornerCard.fixRequest'),
    };
  }
  return {
    ...e,
    savedTo: 'draft',
    pendingPublish: true,
    live: false,
    nextStep: mcpNext('cornerCard.saved'),
  };
}
