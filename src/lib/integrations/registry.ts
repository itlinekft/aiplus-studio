/**
 * THE INTEGRATION REGISTRY — `port-integrations` D2. A closed list of modules in core code; a site's settings for
 * them live in the content store (`integrations.json`, `document.ts`). Ported from the family's integrations as
 * content (a sibling site block of the family, its decision 0052); v1 has one module, `ga4`. The marketing modules wait for v2 (the
 * proposal says why). `studio-newsletter` adds the first SERVER module, `newsletter`: read only on the site's server.
 *
 * ⚠ Only PUBLIC identifiers are fields: a tag module's value sits in every page's HTML, and even a server module's
 *   settings are treated as public. A field whose key looks like a secret is a
 * registry defect (`integrations.test.ts` IN-01), and the document refuses any undeclared field.
 * ⚠ Imports RELATIVE with extensions: `next.config.ts` and Node tests load it.
 */

export type IntegrationField = {
  readonly key: string;
  readonly required: boolean;
  /** `studio-newsletter` D4: required while the module is on AND this holds for the entry's settings. */
  readonly requiredWhen?: (settings: Readonly<Record<string, string>>) => boolean;
  /** The effective value while the field is absent. It is never stored, so a document carries only a real choice. */
  readonly default?: string;
  readonly pattern: RegExp;
  readonly maxLength: number;
  /** Hungarian label and help, user-facing copy (Studio panel and tool answers). */
  readonly label: string;
  readonly help: string;
};

type ModuleBase = {
  readonly id: string;
  readonly label: string;
  readonly fields: readonly IntegrationField[];
};

/** A module whose tag loads in the visitor's browser, after consent (`port-integrations`). */
export type TagModule = ModuleBase & {
  readonly kind: 'tag';
  /** What the visitor's consent must cover before the tag loads. */
  readonly consent: 'analytics';
  /** The origins the tag needs, appended to the core CSP for every tenant (D5: the CSP is a static header). */
  readonly csp: { readonly script: readonly string[]; readonly connect: readonly string[] };
};

/**
 * A module read only on the site's server (`studio-newsletter` D4): no tag, no consent category for the bar, no CSP
 * origin. Its settings are still public values (IN-01); its secret, if any, is an environment variable.
 */
export type ServerModule = ModuleBase & { readonly kind: 'server' };

export type IntegrationModule = TagModule | ServerModule;

/** The live GA4 id rule of the consent module (`suti-hozzajarulas.ts` `GA_ID`), kept identical. */
export const GA4_ID = /^G-[A-Z0-9]+$/;

export const GA4: TagModule = {
  kind: 'tag',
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
    {
      // `analytics-lead-event` D4: stored only as `off`; an older core reads a document with this field as GA off
      key: 'leadEvents',
      required: false,
      default: 'on',
      pattern: /^(on|off)$/,
      maxLength: 3,
      label: 'Űrlap- és feliratkozás-esemény',
      help: 'on: ha a látogató elfogadta a mérést, a sikeres űrlapküldésről generate_lead, a hírlevél-feliratkozásról sign_up esemény megy az Analyticsbe, a beírt adatok nélkül (ez az alap). off: ilyen esemény nem megy.',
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

/** `studio-newsletter` D4: the doubleOptIn setting, absent = on. */
export const doubleOptInOn = (s: Readonly<Record<string, string>>): boolean => s.doubleOptIn !== 'off';

const POSITIVE_ID = /^[1-9][0-9]{0,8}$/;

export const NEWSLETTER: ServerModule = {
  kind: 'server',
  id: 'newsletter',
  label: 'Hírlevél',
  fields: [
    {
      key: 'provider',
      required: true,
      pattern: /^brevo$/,
      maxLength: 20,
      label: 'Szolgáltató',
      help: 'A hírlevél-szolgáltató, ahol a feliratkozók listája van. Most választható: brevo.',
    },
    {
      key: 'listId',
      required: true,
      pattern: POSITIVE_ID,
      maxLength: 9,
      label: 'Lista azonosítója',
      help: 'A szolgáltatónál létrehozott lista száma (például 7). A Brevóban: Contacts, Lists, a lista ID oszlopa.',
    },
    {
      key: 'doubleOptIn',
      required: false,
      pattern: /^(on|off)$/,
      maxLength: 3,
      label: 'Megerősítő levél',
      help: 'on: a feliratkozó megerősítő levelet kap, és csak a benne lévő linkre kattintva kerül a listára (ez az alap). off: rögtön a listára kerül.',
    },
    {
      key: 'doiTemplateId',
      required: false,
      requiredWhen: doubleOptInOn,
      pattern: POSITIVE_ID,
      maxLength: 9,
      label: 'Megerősítő levél sablonja',
      help: 'A szolgáltatónál elkészített megerősítő levél sablonjának száma (például 12). Megerősítő levéllel kötelező.',
    },
    {
      key: 'confirmPath',
      required: false,
      requiredWhen: doubleOptInOn,
      pattern: /^\/[a-z0-9][a-z0-9/-]{0,119}$/,
      maxLength: 121,
      label: 'Megerősítés utáni lap',
      help: 'Az oldal lapja, ahová a megerősítő link érkezik, nyelvi előtag nélkül (például /hirlevel-megerositve). Megerősítő levéllel kötelező.',
    },
    {
      key: 'trackingConsent',
      required: false,
      pattern: /^(ask|off)$/,
      maxLength: 3,
      label: 'Megnyitás-mérés hozzájárulás',
      help: 'ask: az űrlap külön, alapból üres jelölőnégyzettel kér hozzájárulást a levelek megnyitásának méréséhez (ez az alap). off: nincs ilyen jelölő, és senkinél nem rögzít hozzájárulást.',
    },
  ],
};

export const MODULES: readonly IntegrationModule[] = [GA4, NEWSLETTER];

export function moduleById(id: unknown): IntegrationModule | undefined {
  return typeof id === 'string' ? MODULES.find((m) => m.id === id) : undefined;
}

/** The registry's CSP origins, deduplicated against a list that already holds some (the tenant's own). */
export function registryCsp(kind: 'script' | 'connect', existing: readonly string[]): string[] {
  const out: string[] = [];
  for (const m of MODULES) if (m.kind === 'tag') for (const o of m.csp[kind]) if (!existing.includes(o) && !out.includes(o)) out.push(o);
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
