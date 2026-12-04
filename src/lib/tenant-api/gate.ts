/**
 * The part of the TENANT API loadable from Node — for the tenant's GATES (`scripts/tenant-gates/*.mjs`,
 * `tenant-extension-points`). Loads with `node --experimental-strip-types`: only relative imports
 * with extensions, no React, no `next/*`. A gate imports it like this:
 *
 *     const { siteMap, urlFor, readTenantExtensions } = await import(new URL('../../src/lib/tenant-api/gate.ts', import.meta.url).href);
 *
 * The version and the breaking-change rule: `./index.ts`.
 */
export type { TenantExtensions, TenantGate, TenantPage, SiteNodeType } from './gate-types.ts';
export { nodeFor, siteMap, urlFor } from '../site-map.ts';
export { validatePage } from '../blocks/block-model.ts';
export { allowForBerlo as allowForTenant, osszesBlokkTipus as allBlockTypes, osszesSablonKulcs as allTemplateKeys } from '../blocks/berlo-tipusok.ts';
export { readTenantExtensions } from '../tenant-extensions.ts';
/** The in-repo store mirror, relative to the root (`content-store-activation`): gates read content from here. */
export const CONTENT_DIR = 'content';
