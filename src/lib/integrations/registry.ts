/**
 * THE INTEGRATION REGISTRY — `port-integrations` D2. A closed list of modules in core code; a site's settings for
 * them live in the content store (`integrations.json`, `document.ts`). Ported from the family's integrations as
 * content (a sibling site block of the family, its decision 0052); v1 has one module, `ga4`. The marketing modules wait for v2 (the
 * proposal says why).
 *
 * ⚠ Only PUBLIC identifiers are fields: a value sits in every page's HTML. A field whose key looks like a secret is a
 * registry defect (`integrations.test.ts` IN-01), and the document refuses any undeclared field.
 * ⚠ Imports RELATIVE with extensions: `next.config.ts` and Node tests load it.
 */

export type IntegrationField = {
  readonly key: string;
  readonly required: boolean;
  readonly pattern: RegExp;
  readonly maxLength: number;
  /** Hungarian label and help, user-facing copy (Studio panel and tool answers). */
  readonly label: string;
  readonly help: string;
};

export type IntegrationModule = {
  readonly id: string;
  /** What the visitor's consent must cover before the tag loads. */
  readonly consent: 'analytics';
  readonly label: string;
  readonly fields: readonly IntegrationField[];
  /** The origins the tag needs, appended to the core CSP for every tenant (D5: the CSP is a static header). */
  readonly csp: { readonly script: readonly string[]; readonly connect: readonly string[] };
};

/** The live GA4 id rule of the consent module (`suti-hozzajarulas.ts` `GA_ID`), kept identical. */
export const GA4_ID = /^G-[A-Z0-9]+$/;

export const GA4: IntegrationModule = {
  id: 'ga4',
  consent: 'analytics',
  label: 'Google Analytics 4',
  fields: [
    {
      key: 'measurementId',
      required: true,
      pattern: GA4_ID,
      maxLength: 20,
      label: 'Mérési azonosító',
      help: 'A Google Analytics 4 adatfolyam mérési azonosítója, G- kezdettel (például G-ABC123XYZ). Az Analytics felületén: Adminisztráció, Adatfolyamok.',
    },
  ],
  // The GA4 set the tenants carry today (`src/tenant/integraciok.ts`): the tag and its regional collectors.
  csp: {
    // gtag.js comes from googletagmanager.com only (security review: no extra script host)
    script: ['https://www.googletagmanager.com'],
    connect: [
      'https://www.google-analytics.com',
      'https://*.google-analytics.com',
      'https://*.analytics.google.com',
      'https://*.googletagmanager.com',
    ],
  },
};

export const MODULES: readonly IntegrationModule[] = [GA4];

export function moduleById(id: unknown): IntegrationModule | undefined {
  return typeof id === 'string' ? MODULES.find((m) => m.id === id) : undefined;
}

/** The registry's CSP origins, deduplicated against a list that already holds some (the tenant's own). */
export function registryCsp(kind: 'script' | 'connect', existing: readonly string[]): string[] {
  const out: string[] = [];
  for (const m of MODULES) for (const o of m.csp[kind]) if (!existing.includes(o) && !out.includes(o)) out.push(o);
  return out;
}

/** The core CSP's script and connect lists: the tenant's own origins first, then the registry's (D5), no duplicates. */
export function composeCsp<T extends { readonly script: readonly string[]; readonly connect: readonly string[] }>(tenant: T): T {
  return {
    ...tenant,
    script: [...tenant.script, ...registryCsp('script', tenant.script)],
    connect: [...tenant.connect, ...registryCsp('connect', tenant.connect)],
  };
}
