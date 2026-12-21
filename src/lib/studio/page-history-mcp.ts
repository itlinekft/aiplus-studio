/**
 * The MCP side of a page's earlier versions — `page-version-history` 2.2 / 3.2. Its own module, like
 * `sarokkartya-mcp.ts`: the route is Next-bound, here the schemas and the answer shapes are testable.
 *
 * ⚠ The imports are RELATIVE (the studio modules are loaded by Node tests).
 */
import { z } from 'zod';

import { resolveCopy } from '../copy-resolver.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import type { listPageVersions, pageVersionDiff, restorePageVersion } from './page-history.ts';
import { versionActionLabel } from './page-history-view.ts';

const Kind = z.enum(['draft', 'published']);

export const GetPageHistorySchema = {
  path: z.string().min(1).describe(mcpParam('studio_get_page_history', 'path')),
  locale: z.string().optional().describe(mcpParam('studio_get_page_history', 'locale')),
  limit: z.number().int().min(1).max(30).optional().describe(mcpParam('studio_get_page_history', 'limit')),
  page: z.number().int().min(1).optional().describe(mcpParam('studio_get_page_history', 'page')),
  oid: z.string().min(7).max(64).optional().describe(mcpParam('studio_get_page_history', 'oid')),
  kind: Kind.optional().describe(mcpParam('studio_get_page_history', 'kind')),
};

export const RestorePageVersionSchema = {
  path: z.string().min(1).describe(mcpParam('studio_restore_page_version', 'path')),
  locale: z.string().optional().describe(mcpParam('studio_restore_page_version', 'locale')),
  oid: z.string().min(7).max(64).describe(mcpParam('studio_restore_page_version', 'oid')),
  kind: Kind.describe(mcpParam('studio_restore_page_version', 'kind')),
};

type Awaited2<T> = T extends Promise<infer U> ? U : T;
type ListResult = Awaited2<ReturnType<typeof listPageVersions>>;
type DiffResult = Awaited2<ReturnType<typeof pageVersionDiff>>;
type RestoreResult = Awaited2<ReturnType<typeof restorePageVersion>>;

/** The `studio_get_page_history` answer: the list or one version's differences, each with its `nextStep`. */
export function getPageHistoryAnswer(r: ListResult | DiffResult): Record<string, unknown> {
  if (!r.ok) return { ...r, nextStep: mcpNext('pageHistory.fixRequest') };
  if ('versions' in r) {
    // Each row carries the person's action word, never the raw commit subject (`studio-copy-tail` 2.2, PL-2).
    const lang = resultLang(aiSurfaceLanguage());
    const versions = r.versions.map((v) => ({
      oid: v.oid,
      at: v.at,
      kind: v.kind,
      action: resolveCopy(`studio.pageHistory.${versionActionLabel(v.message)}`, {}, lang),
    }));
    return { ...r, versions, nextStep: mcpNext('pageHistory.list') };
  }
  return { ...r, nextStep: mcpNext('changes' in r ? 'pageHistory.diff' : 'pageHistory.list') };
}

/** The `studio_restore_page_version` answer, with its `nextStep` (the person's „Publikálás…”). */
export function restorePageVersionAnswer(r: RestoreResult): Record<string, unknown> {
  if (!r.ok) {
    return { ...r, nextStep: mcpNext(r.error === 'draft_conflict' ? 'pageHistory.conflict' : 'pageHistory.fixRequest') };
  }
  return { ...r, savedTo: 'draft', live: false, nextStep: mcpNext('pageHistory.restored') };
}

/** `oid` and `kind` go together: one without the other is a request the tool cannot read. */
export const oidWithKind = (a: { oid?: string; kind?: 'draft' | 'published' }): boolean =>
  (a.oid === undefined) === (a.kind === undefined);
