/**
 * THE INTEGRATIONS DOCUMENT — `port-integrations` D1, D3. One closed root file in the content store:
 * `{ "v": 1, "items": { "<module>": { "on": boolean, "settings": { "<field>": string } } } }`.
 *
 * - **Write side** (`validateEntry`): closed; an unknown module or field is refused, and every declared field is
 *   format-checked even on an `off` entry, so nothing but a well-formed public id is ever stored. A refusal names the
 *   field and its format, never the value.
 * - **Read side** (`parseIntegrations`): an unknown module is dropped with a WARNING (a count, never the key); an
 *   INVALID entry of a known module reads as OFF (merge review: dropping it would fall back to the tenant file and
 *   could switch GA back on after an editor turned it off).
 * - **Absent vs unreadable** (`readIntegrations`): no file is `absent` (the tenant file rules); a store error, bad
 *   UTF-8, bad JSON or a wrong shape is `unreadable`, and the page renders the PROTECTED reading: no GA, no fallback
 *   (principle 2; a throw in the root layout would take down every page and the Studio that repairs it).
 *
 * ⚠ Imports RELATIVE with extensions: Node tests load it.
 */
import type { ContentStore } from '../content-store/contract.ts';
import { MODULES, moduleById, type IntegrationModule } from './registry.ts';

const TAG = '[integrations]';
export const INTEGRATIONS_KEY = 'integrations.json';

export type IntegrationEntry = { readonly on: boolean; readonly settings: Readonly<Record<string, string>> };
export type IntegrationsDoc = { readonly v: 1; readonly items: Readonly<Record<string, IntegrationEntry>> };

export const EMPTY_DOC: IntegrationsDoc = { v: 1, items: {} };

export type EntryFault =
  | { readonly kind: 'unknown_field'; readonly field: string; readonly declared: readonly string[] }
  | { readonly kind: 'bad_format'; readonly field: string; readonly help: string }
  | { readonly kind: 'missing_required'; readonly field: string }
  | { readonly kind: 'bad_shape' };

/** The faults of one entry against its module. Never carries a value. */
export function validateEntry(m: IntegrationModule, entry: unknown): EntryFault[] {
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return [{ kind: 'bad_shape' }];
  const e = entry as Record<string, unknown>;
  if (typeof e.on !== 'boolean') return [{ kind: 'bad_shape' }];
  if (Object.keys(e).some((k) => k !== 'on' && k !== 'settings')) return [{ kind: 'bad_shape' }];
  const s = Object.hasOwn(e, 'settings') ? e.settings : {};
  if (typeof s !== 'object' || s === null || Array.isArray(s)) return [{ kind: 'bad_shape' }];
  const faults: EntryFault[] = [];
  const declared = m.fields.map((f) => f.key);
  for (const [k, v] of Object.entries(s as Record<string, unknown>)) {
    const f = m.fields.find((x) => x.key === k);
    if (f === undefined) {
      faults.push({ kind: 'unknown_field', field: k, declared });
      continue;
    }
    if (typeof v !== 'string' || v.length > f.maxLength || !f.pattern.test(v)) faults.push({ kind: 'bad_format', field: k, help: f.help });
  }
  if (e.on === true) {
    const settings = s as Readonly<Record<string, string>>;
    for (const f of m.fields) {
      const needed = f.required || (f.requiredWhen?.(settings) ?? false);
      if (needed && !(Object.hasOwn(s, f.key) && typeof (s as Record<string, unknown>)[f.key] === 'string')) faults.push({ kind: 'missing_required', field: f.key });
    }
  }
  return faults;
}

/** The read side: a closed document; anything unknown or invalid is dropped with a WARNING (module name only). */
export function parseIntegrations(raw: unknown): IntegrationsDoc | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1 || typeof o.items !== 'object' || o.items === null || Array.isArray(o.items)) return null;
  if (Object.keys(o).some((k) => k !== 'v' && k !== 'items')) return null;
  const items: Record<string, IntegrationEntry> = {};
  let unknown = 0;
  for (const [id, entry] of Object.entries(o.items as Record<string, unknown>)) {
    const m = moduleById(id);
    if (m === undefined) {
      unknown += 1;
      continue;
    }
    const faults = validateEntry(m, entry);
    if (faults.length > 0) {
      // fail closed: an entry the editor wrote but the reader cannot trust means OFF, never "not set"
      console.warn(`${TAG} WARNING ${INTEGRATIONS_KEY}: the ${m.id} entry is invalid (${faults.map((f) => f.kind).join(', ')}); it reads as off. Fix: set_integration`);
      items[m.id] = { on: false, settings: {} };
      continue;
    }
    const e = entry as { on: boolean; settings?: Record<string, string> };
    items[m.id] = { on: e.on, settings: { ...(e.settings ?? {}) } };
  }
  if (unknown > 0) console.warn(`${TAG} WARNING ${INTEGRATIONS_KEY}: ${unknown} unknown module(s) dropped`);
  return { v: 1, items };
}

export type ReadResult =
  | { readonly state: 'absent' }
  | { readonly state: 'present'; readonly doc: IntegrationsDoc }
  | { readonly state: 'unreadable'; readonly reason: string };

export async function readIntegrations(store: ContentStore): Promise<ReadResult> {
  let found;
  try {
    found = await store.read(INTEGRATIONS_KEY);
  } catch (err) {
    console.warn(`${TAG} WARNING ${INTEGRATIONS_KEY} could not be read (${(err as Error).name})`);
    return { state: 'unreadable', reason: 'store' };
  }
  if (found === null) return { state: 'absent' };
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(found.bytes));
  } catch {
    console.warn(`${TAG} WARNING ${INTEGRATIONS_KEY} is not valid JSON`);
    return { state: 'unreadable', reason: 'json' };
  }
  const doc = parseIntegrations(raw);
  if (doc === null) {
    console.warn(`${TAG} WARNING ${INTEGRATIONS_KEY} has the wrong shape`);
    return { state: 'unreadable', reason: 'shape' };
  }
  return { state: 'present', doc };
}

/** The tenant file's part the precedence needs (injected: core code and tests never read `src/tenant/*` here). */
export type TenantDefaults = { readonly gaMeasurementId: string | null };

/** D3: the effective GA id and where it came from. */
export function effectiveGa(doc: IntegrationsDoc | null, tenant: TenantDefaults): { readonly id: string | null; readonly source: 'content' | 'tenant' } {
  const e = doc?.items.ga4;
  if (e === undefined) return { id: tenant.gaMeasurementId, source: 'tenant' };
  return { id: e.on ? (e.settings.measurementId ?? null) : null, source: 'content' };
}

/**
 * D1 + D3 at render time: the effective GA id for the page being rendered. ⚠ An UNREADABLE document gives the protected
 * reading, no GA (source `content`, so nothing falls back to the tenant file's id), with a WARNING naming the reason
 * code and the fix; it never throws (a throw in the root layout would fail every page and the Studio).
 */
export function resolveRenderedGa(read: ReadResult, tenant: TenantDefaults): { readonly id: string | null; readonly source: 'content' | 'tenant' } {
  if (read.state === 'unreadable') {
    console.warn(`${TAG} WARNING ${INTEGRATIONS_KEY} is unreadable (${read.reason}); rendering without measurement. Fix: set_integration replaces the file`);
    return { id: null, source: 'content' };
  }
  return effectiveGa(read.state === 'present' ? read.doc : null, tenant);
}

/** `analytics-lead-event` D4: on unless the content's ga4 entry says `off` (an unreadable file renders no GA anyway). */
export function leadEventsOn(read: ReadResult): boolean {
  if (read.state === 'unreadable') return false;
  return read.state !== 'present' || read.doc.items.ga4?.settings.leadEvents !== 'off';
}

/** A module's state when the content has no entry: what the tenant file gives (D3; v1 knows only ga4). */
export function tenantBaseline(moduleId: string, tenant: TenantDefaults): IntegrationEntry {
  if (moduleId === 'ga4' && tenant.gaMeasurementId !== null) return { on: true, settings: { measurementId: tenant.gaMeasurementId } };
  return { on: false, settings: {} };
}

export function serializeIntegrations(doc: IntegrationsDoc): Uint8Array {
  // stable order: the registry's module order, then the field order
  const items: Record<string, IntegrationEntry> = {};
  for (const m of MODULES) {
    const e = doc.items[m.id];
    if (e === undefined) continue;
    const settings: Record<string, string> = {};
    for (const f of m.fields) if (Object.hasOwn(e.settings, f.key)) settings[f.key] = e.settings[f.key]!;
    items[m.id] = { on: e.on, settings };
  }
  return new TextEncoder().encode(`${JSON.stringify({ v: 1, items }, null, 2)}\n`);
}
