/**
 * The MCP side of the visitor numbers — `visitor-numbers` D6. The schema and the answer shape; the rules are in
 * `client.ts`.
 *
 * ⚠ Imports RELATIVE with extensions: Node tests load it.
 */
import { z } from 'zod';

import { mcpNext, mcpParam } from '../studio/mcp-copy.ts';
import type { VisitorResult } from './client.ts';

export const GetVisitorNumbersSchema = {
  days: z.union([z.literal(7), z.literal(28), z.literal(90)]).optional().describe(mcpParam('studio_get_visitor_numbers', 'days')),
};

/** The `studio_get_visitor_numbers` answer: the state, the numbers when connected, and one next step. */
export function visitorNumbersAnswer(r: VisitorResult): Record<string, unknown> {
  return { ...r, nextStep: mcpNext(`visitors.${r.state}`) };
}
