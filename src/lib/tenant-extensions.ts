/**
 * THE READER OF THE TENANT'S EXTENSION MANIFEST — `tenant-extension-points`, task 3.1 (D3).
 *
 * The core reads the tenant's manifest (`src/tenant/extensions.ts`) in ONE place: here. Missing lists are
 * empty (an older tenant's manifest may carry fewer fields), and the two sources of block types — the theme's
 * `berlo.blockTypes` (`tema.ts`, `hosted-tenants` D22) and the manifest's `blockTypes` — give ONE list.
 * The same type in both places is an error that names the type (otherwise the order would decide, silently).
 *
 * The manifest has no old-key compatibility path (`english-public-names` D5): it is an object literal checked with
 * `satisfies TenantExtensions`, so an old key is a compile error, and `npm run tenant:migrate-names` moves it.
 *
 * ⚠ Import ONLY on the server and from Node scripts (like `berlo-tipusok.ts`): the manifest refers to the
 * tenant's `integrations`, which must not reach the client bundle.
 * ⚠ No gate name with a colon here: Tailwind scans `src/` for class candidates.
 */
import { berlo } from '../tenant/index.ts';
import { extensions as manifest } from '../tenant/extensions.ts';
import type { BerloAdat, TenantBlockType, TenantExtensions } from './tenant-szerzodes.ts';

const LABEL = '[tenant-extensions]';

/** The manifest filled in: every list present (empty when absent). */
export type TenantExtensionsFull = Required<TenantExtensions>;

/**
 * Pure: the manifest's normal form. `themeTypes` is `berlo.blockTypes` (the theme's types); they come
 * BEFORE the manifest's own. A type name declared in both sources throws.
 */
export function normalizeExtensions(m: TenantExtensions, themeTypes: readonly TenantBlockType[] = []): TenantExtensionsFull {
  const own = m.blockTypes ?? [];
  const both = own.filter((t) => themeTypes.some((x) => x.type === t.type)).map((t) => t.type);
  if (both.length > 0) {
    throw new Error(
      `${LABEL} ${both.join(', ')}: declared by the theme (berlo.blockTypes, tema.ts) AND by the manifest (extensions.ts) — declare it in one place.`,
    );
  }
  return {
    blockTypes: [...themeTypes, ...own],
    templates: m.templates ?? [],
    pages: m.pages ?? [],
    endpoints: m.endpoints ?? [],
    gates: m.gates ?? [],
    skills: m.skills ?? [],
    helpers: m.helpers ?? [],
    integrations: m.integrations,
    hosts: m.hosts,
    redirects: m.redirects ?? [],
    rewrites: m.rewrites ?? [],
  };
}

let cache: TenantExtensionsFull | null = null;

/** The installed tenant's manifest in normal form (computed on the first call; throws on a fault). */
export function readTenantExtensions(): TenantExtensionsFull {
  cache ??= normalizeExtensions(manifest, (berlo as BerloAdat).blockTypes ?? []);
  return cache;
}
