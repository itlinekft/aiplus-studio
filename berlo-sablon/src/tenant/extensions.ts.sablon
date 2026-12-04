/**
 * THE TENANT'S EXTENSION MANIFEST — a tenant entry point (`tenant-extension-points`, D3). The contract is
 * `TenantExtensions` (`src/lib/tenant-szerzodes.ts`); every point is explained, with an example, in
 * `docs/bovitesi-pontok.md`.
 *
 * Every place where the tenant's OWN code connects to the core is declared here: block types, templates,
 * pages, endpoints, gates, skills. `npm run check:extensions` checks that the declaration and the tree agree
 * (every declared file exists, every file in an extension home is declared, no core route is shadowed) and
 * that `docs/bovitesi-pontok.md` is fresh (`npm run tenant:extensions -- --doc`).
 *
 * A new tenant has no extensions of its own: every list is empty. The theme's block types (`tema.ts`) arrive
 * through `berlo.blockTypes`, and the core reads them together with `blockTypes` below.
 * ⚠ Plain data, loadable from Node: no `@/` import, no React.
 */
import type { TenantExtensions } from '../lib/tenant-szerzodes.ts';
import { hosztok } from './hosztok.ts';
import { integraciok } from './integraciok.ts';

export const extensions = {
  blockTypes: [],
  templates: [],
  pages: [],
  endpoints: [],
  gates: [],
  skills: [],
  helpers: [],
  integrations: integraciok,
  hosts: hosztok,
} satisfies TenantExtensions;
