/**
 * The MCP side of the visitor numbers — `visitor-numbers` D6. The schema and the answer shape; the rules are in
 * `client.ts`.
 *
 * ⚠ Imports RELATIVE with extensions: Node tests load it.
 */
import { z } from 'zod';

import { publicPathOf } from '../blocks/document-key.ts';
import { listArchivedArticles } from '../cms/article-lifecycle.ts';
import { articleKey } from '../cms/article-read.ts';
import type { ContentStore } from '../content-store/contract.ts';
import { existingLocales, listArchivedPages } from '../pages/lifecycle.ts';
import { kanonikus } from '../studio/elerhetoseg.ts';
import { mcpNext, mcpParam } from '../studio/mcp-copy.ts';
import type { VisitorResult } from './client.ts';

export const GetVisitorNumbersSchema = {
  days: z.union([z.literal(7), z.literal(28), z.literal(90)]).optional().describe(mcpParam('studio_get_visitor_numbers', 'days')),
};

/** The public paths that belong to an archived page or article and to nothing live at the same address today. */
async function archivedPaths(store: ContentStore): Promise<Set<string>> {
  const found = new Set<string>();
  for (const { lap } of await listArchivedPages(store)) {
    if ((await existingLocales(store, lap)).length === 0) found.add(publicPathOf(lap));
  }
  for (const slug of await listArchivedArticles(store)) {
    if ((await store.read(articleKey(slug))) === null) found.add(`/articles/${slug}.html`);
  }
  return found;
}

/**
 * Marks the top pages that are archived addresses (`archived: true`), so a visit to one (often our own check) is not
 * explained as a visitor mistyping. A store that cannot be read leaves the numbers as they came: this is a hint on a
 * read, never a reason to lose the numbers.
 */
export async function markArchivedPaths(r: VisitorResult, store: ContentStore): Promise<VisitorResult> {
  if (r.state !== 'connected') return r;
  try {
    const archived = await archivedPaths(store);
    return { ...r, topPages: r.topPages.map((p) => (archived.has(kanonikus(p.path) ?? p.path) ? { ...p, archived: true } : p)) };
  } catch (err) {
    console.warn(`[visitor-numbers] WARNING: archived addresses not marked: ${err instanceof Error ? err.name : 'error'}`);
    return r;
  }
}

/** The `studio_get_visitor_numbers` answer: the state, the numbers when connected, and one next step. */
export function visitorNumbersAnswer(r: VisitorResult): Record<string, unknown> {
  return { ...r, nextStep: mcpNext(`visitors.${r.state}`) };
}
