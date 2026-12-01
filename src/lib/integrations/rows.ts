/**
 * THE ROWS of the integrations view — `port-integrations` D8. One builder for `get_integrations` and the Studio panel,
 * so the two never disagree. Inputs are injected (the document's read result and the tenant file's values): core code
 * and tests never read `src/tenant/*` here.
 */
import { resolveRenderedGa, tenantBaseline, type ReadResult, type TenantDefaults } from './document.ts';
import { MODULES } from './registry.ts';

export type IntegrationRow = {
  readonly module: string;
  readonly label: string;
  readonly on: boolean;
  /** Where the effective state comes from: the content document, or the tenant's code file. */
  readonly source: 'content' | 'tenant';
  readonly fields: readonly { readonly key: string; readonly label: string; readonly help: string; readonly value: string | null }[];
};

export type IntegrationRows = {
  readonly rows: readonly IntegrationRow[];
  /** Read-only: Vercel Web Analytics (cookieless) stays in the tenant file (D3). */
  readonly vercelWebAnalytics: boolean;
  /** The document could not be read: the site keeps its last pages until it is fixed or replaced. */
  readonly unreadable: boolean;
};

export function integrationRows(read: ReadResult, tenant: TenantDefaults & { readonly vercelWebAnalytics: boolean }): IntegrationRows {
  const doc = read.state === 'present' ? read.doc : null;
  const rows = MODULES.map((m): IntegrationRow => {
    // v1 has one module; its effective state is what the page renders (an unreadable file reads as off)
    const eff = resolveRenderedGa(read, tenant);
    const entry = doc?.items[m.id] ?? (read.state === 'unreadable' ? { on: false, settings: {} } : tenantBaseline(m.id, tenant));
    return {
      module: m.id,
      label: m.label,
      on: eff.id !== null,
      source: eff.source,
      fields: m.fields.map((f) => ({ key: f.key, label: f.label, help: f.help, value: Object.hasOwn(entry.settings, f.key) ? entry.settings[f.key]! : null })),
    };
  });
  return { rows, vercelWebAnalytics: tenant.vercelWebAnalytics, unreadable: read.state === 'unreadable' };
}
