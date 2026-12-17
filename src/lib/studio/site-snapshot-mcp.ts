/**
 * The MCP side of the whole-site snapshot — `r2-site-snapshot` 4.1. Its own module, like `page-history-mcp.ts`: the
 * route is Next-bound, here the schemas and the answer shapes are testable.
 *
 * ⚠ The imports are RELATIVE (the studio modules are loaded by Node tests).
 */
import { z } from 'zod';

import { mcpNext, mcpParam } from './mcp-copy.ts';
import { SNAPSHOT_LIST_MAX, SNAPSHOT_NAME_MAX, type createSiteSnapshot, type listSiteSnapshots, type RestoreAnswer } from './site-snapshot.ts';

export const ListSiteSnapshotsSchema = {
  limit: z.number().int().min(1).max(SNAPSHOT_LIST_MAX).optional().describe(mcpParam('studio_list_site_snapshots', 'limit')),
  page: z.number().int().min(1).optional().describe(mcpParam('studio_list_site_snapshots', 'page')),
};

export const CreateSiteSnapshotSchema = {
  // The bound is checked again in the core (the trimmed name); the schema keeps a runaway string out of the call.
  name: z.string().min(1).max(SNAPSHOT_NAME_MAX * 4).describe(mcpParam('studio_create_site_snapshot', 'name')),
};

export const RestoreSiteSnapshotSchema = {
  id: z.string().min(1).max(64).describe(mcpParam('studio_restore_site_snapshot', 'id')),
  planId: z.string().min(1).max(200).optional().describe(mcpParam('studio_restore_site_snapshot', 'planId')),
};

type Awaited2<T> = T extends Promise<infer U> ? U : T;
type ListResult = Awaited2<ReturnType<typeof listSiteSnapshots>>;
type CreateResult = Awaited2<ReturnType<typeof createSiteSnapshot>>;

/** The `studio_list_site_snapshots` answer, with its `nextStep`. */
export function listSiteSnapshotsAnswer(r: ListResult): Record<string, unknown> {
  return { ...r, nextStep: mcpNext(r.ok ? 'siteSnapshot.list' : 'siteSnapshot.fixRequest') };
}

/** The `studio_create_site_snapshot` answer, with its `nextStep`. */
export function createSiteSnapshotAnswer(r: CreateResult): Record<string, unknown> {
  // A store failure is not the request's fault, and it may have landed: the list shows whether the snapshot is there.
  const next = r.ok ? 'siteSnapshot.created' : r.error === 'iras_sikertelen' ? 'siteSnapshot.list' : 'siteSnapshot.fixRequest';
  return { ...r, nextStep: mcpNext(next) };
}

/** The `studio_restore_site_snapshot` answer: the plan, the result or the refusal, each with its `nextStep`. */
export function restoreSiteSnapshotAnswer(r: RestoreAnswer): Record<string, unknown> {
  if (r.ok) {
    const next = r.phase === 'plan' ? 'siteSnapshot.plan' : r.phase === 'applied' ? 'siteSnapshot.applied' : 'siteSnapshot.unchanged';
    // `live` says where a WRITE landed, as on the draft tools; a plan or an unchanged answer writes nothing, and a
    // `live: false` beside the plan's change list read as „these are draft changes” in a Cowork run.
    return { ...r, ...(r.phase === 'applied' ? { live: true } : {}), nextStep: mcpNext(next) };
  }
  // `iras_sikertelen` (the store's host failed) may have landed: a fresh plan shows it, as after a conflict.
  const replan = r.error === 'draft_conflict' || r.error === 'iras_sikertelen';
  const next = r.error === 'elavult-terv' ? 'siteSnapshot.stale' : replan ? 'siteSnapshot.conflict' : 'siteSnapshot.fixRequest';
  return { ...r, nextStep: mcpNext(next) };
}
