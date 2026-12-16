/**
 * WHICH SITE A STUDIO IS — `shared-studio-plugin` 3.1 and 3.6 (design D2).
 *
 * One shared editor plugin serves every tenant, so a skill learns the site from the connector it calls, not from text
 * baked into the plugin. `studio_allapot` answers `site: {id, host, name}`, and every social post view carries
 * `site: {id, host}`, so the local helpers can pin a post to the site it came from.
 *
 * - `id` is the tenant id the provisioner rendered into `src/tenant/identity.ts` from the ledger id.
 * - `host` is the host of the Studio origin (`upload-ticket.ts` `feltoltesEredet`): the `STUDIO_PUBLIC_ORIGIN` host
 *   when set, otherwise the host the request reached. The same origin builds `uploadUrl` and every `studioUrl`, so
 *   the three always agree.
 * - `name` is the company name from the company details.
 *
 * Pure: the tenant id is a parameter. Only the call sites (`studio-core.ts`, `social-mcp.ts`) read it from
 * `src/tenant/*`, so this module and its tests hold in every tenant tree and pass an invented id (3.5).
 */
import { feltoltesEredet } from './upload-ticket.ts';

export type SiteRef = { readonly id: string; readonly host: string };
export type StudioSite = SiteRef & { readonly name: string };
export type DeploymentMode = 'self-hosted' | 'hosted';
export type StudioCapabilities = {
  readonly locales?: readonly string[];
  readonly defaultLocale?: string;
  readonly deploymentMode?: DeploymentMode;
};

/**
 * `{id, host}` from the Studio origin of this request. An origin that is not a URL gives an empty host, never a throw:
 * a helper pinned to a site never matches it, so it fails closed without breaking the answer.
 */
export function siteRef(origin: string, id: string): SiteRef {
  let host = '';
  try {
    host = new URL(origin).host;
  } catch {
    /* not a URL: empty host */
  }
  return { id, host };
}

/** `{id, host, name}`: what `studio_allapot` answers under `site`. */
export function studioSite(origin: string, name: string, id: string): StudioSite {
  return { ...siteRef(origin, id), name };
}

/** The closed `studio_allapot` answer (principle 12): `{transport, allapot, ir, site, ...capabilities}`. */
export function studioStatusAnswer(
  site: StudioSite,
  capabilities?: StudioCapabilities,
): {
  readonly transport: 'studio';
  readonly allapot: 'el';
  readonly ir: true;
  readonly site: StudioSite;
  readonly locales?: readonly string[];
  readonly defaultLocale?: string;
  readonly deploymentMode?: DeploymentMode;
} {
  return {
    transport: 'studio',
    allapot: 'el',
    ir: true,
    site: { id: site.id, host: site.host, name: site.name },
    ...(capabilities?.locales ? { locales: [...capabilities.locales] } : {}),
    ...(capabilities?.defaultLocale ? { defaultLocale: capabilities.defaultLocale } : {}),
    ...(capabilities?.deploymentMode ? { deploymentMode: capabilities.deploymentMode } : {}),
  };
}

/**
 * The whole `studio_allapot` handler body (3.1): the origin from the request's headers (`feltoltesEredet`), the name from
 * `readName`. The probe never fails on content: a throwing or malformed company-details read answers `name: ''`, as an
 * origin that is no URL answers an empty host (merge review 3.7).
 */
export async function studioStatusFromRequest(
  extra: { http?: { req?: { headers?: Headers } } } | undefined,
  deps: {
    readonly id: string;
    /** The site's own URL, the last-resort origin. */
    readonly siteUrl: string;
    readonly readName: () => Promise<unknown>;
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly locales?: readonly string[];
    readonly defaultLocale?: string;
    readonly deploymentMode?: DeploymentMode;
  },
): Promise<ReturnType<typeof studioStatusAnswer>> {
  const headers = extra?.http?.req?.headers;
  const origin = feltoltesEredet(headers ? Object.fromEntries(headers.entries()) : undefined, deps.siteUrl, deps.env);
  let name = '';
  try {
    const n = await deps.readName();
    if (typeof n === 'string') name = n;
  } catch {
    /* a store hiccup or a malformed ceg.json: the transport and the credential are fine, so the probe still answers */
  }
  return studioStatusAnswer(studioSite(origin, name, deps.id), {
    locales: deps.locales,
    defaultLocale: deps.defaultLocale,
    deploymentMode: deps.deploymentMode,
  });
}
