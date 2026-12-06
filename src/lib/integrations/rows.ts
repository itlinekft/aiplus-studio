/**
 * THE ROWS of the integrations view — `port-integrations` D8. One builder for `get_integrations` and the Studio panel,
 * so the two never disagree. Inputs are injected (the document's read result and the tenant file's values): core code
 * and tests never read `src/tenant/*` here.
 */
import { newsletterState } from '../newsletter/state.ts';
import { resolveRenderedGa, tenantBaseline, type ReadResult, type TenantDefaults } from './document.ts';
import { MODULES } from './registry.ts';

export type IntegrationRow = {
  readonly module: string;
  readonly label: string;
  readonly on: boolean;
  /** Where the effective state comes from: the content document, or the tenant's code file. */
  readonly source: 'content' | 'tenant';
  readonly fields: readonly { readonly key: string; readonly label: string; readonly help: string; readonly value: string | null }[];
  /** `studio-newsletter` D4: a server module that is on but not ready names what is missing (field keys, the env NAME). */
  readonly missing?: readonly string[];
};

export type IntegrationRows = {
  readonly rows: readonly IntegrationRow[];
  /** Read-only: Vercel Web Analytics (cookieless) stays in the tenant file (D3). */
  readonly vercelWebAnalytics: boolean;
  /** The document could not be read: the site keeps its last pages until it is fixed or replaced. */
  readonly unreadable: boolean;
};

export function integrationRows(
  read: ReadResult,
  tenant: TenantDefaults & { readonly vercelWebAnalytics: boolean },
  /** The site's environment, REQUIRED (`studio-newsletter` D4): only the presence of the newsletter key is read. */
  env: Readonly<Record<string, string | undefined>>,
): IntegrationRows {
  const doc = read.state === 'present' ? read.doc : null;
  const rows = MODULES.map((m): IntegrationRow => {
    const entry = doc?.items[m.id] ?? (read.state === 'unreadable' ? { on: false, settings: {} } : tenantBaseline(m.id, tenant));
    const fields = m.fields.map((f) => ({ key: f.key, label: f.label, help: f.help, value: Object.hasOwn(entry.settings, f.key) ? entry.settings[f.key]! : (f.default ?? null) }));
    if (m.kind === 'server') {
      // the newsletter's own state (an unreadable file reads as off); `missing` only while it is on but not ready
      const st = newsletterState(read, env);
      return { module: m.id, label: m.label, on: st.state !== 'off', source: 'content', fields, ...(st.state === 'incomplete' ? { missing: st.missing } : {}) };
    }
    // the tag module's effective state is what the page renders (an unreadable file reads as off)
    const eff = resolveRenderedGa(read, tenant);
    return { module: m.id, label: m.label, on: eff.id !== null, source: eff.source, fields };
  });
  return { rows, vercelWebAnalytics: tenant.vercelWebAnalytics, unreadable: read.state === 'unreadable' };
}
