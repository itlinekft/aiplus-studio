/**
 * THE TENANT KIT'S NEW FIELDS IN `szabalyok` — `shared-studio-plugin` 3.3 (design D3, D6).
 *
 * Beside today's voice, rules and supplements, `szabalyok` answers:
 * - `lists`: the three rules lists from the store (`rule-lists.ts`), `null` when one is missing or malformed;
 * - `kitVersion`: a short hash over what this caller receives, so a caller without `content.write` learns nothing
 *   about the lists from it;
 * - `minPlugin`: the lowest shared-plugin version this core supports (`SHARED_PLUGIN_MIN`, its only home);
 * - `path`: `shared` or `per-tenant`, from the store marker `studio/plugin.json`;
 * - `kitWarnings`: codes and counts, never an entry.
 *
 * ⚠ Imports are RELATIVE with extensions; nothing here reads `src/tenant/*` or `services/`.
 */
import { createHash } from 'node:crypto';

import type { ContentStore } from '../content-store/contract.ts';
import { PLUGIN_VERZIO_UT } from './plugin-marker.ts';
import { readRuleLists, type RuleLists, type RuleListWarning } from './rule-lists.ts';

/**
 * The lowest shared-plugin version this core supports. A shared skill whose own version is below it names the update
 * and writes nothing. It never exceeds the generic target's version in `shared-plugin-pin.json` (a core test checks).
 */
export const SHARED_PLUGIN_MIN = '1.0.0';

export type PluginPath = 'shared' | 'per-tenant';
export type KitWarning = RuleListWarning | { readonly code: 'plugin_marker_malformed'; readonly count: 1 };

/**
 * The plugin path from the marker's bytes. Only a MISSING marker takes the fallback: `per-tenant` on a hosted
 * site, `shared` on the own line. A marker with no `path` field is a legacy per-tenant plugin's marker (every one today),
 * so it reads as `per-tenant` everywhere, an own-line site included: a store that left hosting carries it along. A malformed marker is a warning
 * plus `per-tenant`, never a failed answer.
 */
export function parsePluginPath(raw: Uint8Array | null, selfHosted: boolean): { readonly path: PluginPath; readonly warning: KitWarning | null } {
  const fallback: PluginPath = selfHosted ? 'shared' : 'per-tenant';
  if (raw === null) return { path: fallback, warning: null };
  let doc: unknown;
  try {
    doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  } catch {
    return { path: 'per-tenant', warning: { code: 'plugin_marker_malformed', count: 1 } };
  }
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) {
    return { path: 'per-tenant', warning: { code: 'plugin_marker_malformed', count: 1 } };
  }
  const p = (doc as Record<string, unknown>).path;
  if (p === undefined) return { path: 'per-tenant', warning: null };
  if (p === 'shared' || p === 'per-tenant') return { path: p, warning: null };
  return { path: 'per-tenant', warning: { code: 'plugin_marker_malformed', count: 1 } };
}

export type TenantKit = {
  readonly lists: RuleLists | null;
  readonly path: PluginPath;
  readonly warnings: readonly KitWarning[];
};

/** The lists and the path from the store. A failed read costs only its own field, never the answer. */
export async function readTenantKit(store: Pick<ContentStore, 'read'>, selfHosted: boolean): Promise<TenantKit> {
  const { lists, warnings } = await readRuleLists(store);
  let marker: Uint8Array | null = null;
  let markerWarning: KitWarning | null = null;
  try {
    marker = (await store.read(PLUGIN_VERZIO_UT))?.bytes ?? null;
  } catch {
    markerWarning = { code: 'plugin_marker_malformed', count: 1 };
  }
  const parsed = markerWarning ? { path: 'per-tenant' as const, warning: markerWarning } : parsePluginPath(marker, selfHosted);
  return { lists, path: parsed.path, warnings: parsed.warning ? [...warnings, parsed.warning] : [...warnings] };
}

/** A short, stable hash over what the caller receives (canonical JSON: object keys sorted). */
export function kitVersion(received: unknown): string {
  return createHash('sha256').update(canonical(received)).digest('hex').slice(0, 12);
}

function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (x !== null && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(x ?? null);
}

/** Semver `a` ≤ `b` (X.Y.Z only). */
export function semverAtMost(a: string, b: string): boolean {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0);
  }
  return true;
}
