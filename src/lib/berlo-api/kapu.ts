/**
 * The part of the TENANT API loadable from Node — for the tenant's GATES (`scripts/berlo/kapuk/*.mjs`,
 * `tenant-extension-points`, tasks 3.4/3.7). Loads with `node --experimental-strip-types`: only relative imports
 * with extensions, no React, no `next/*`. A gate imports it like this:
 *
 *     const { siteMap, urlFor, bovitmenyekOlvas } = await import(new URL('../../../src/lib/berlo-api/kapu.ts', import.meta.url).href);
 *
 * The version and the breaking-change rule: `./index.ts`.
 */
export type { BerloBovitmenyek, BerloKapu, BerloLap, SiteNodeTipus } from './kapu-tipusok.ts';
export { nodeFor, siteMap, urlFor } from '../site-map.ts';
export { validatePage } from '../blocks/block-model.ts';
export { allowForBerlo, osszesBlokkTipus, osszesSablonKulcs } from '../blocks/berlo-tipusok.ts';
export { bovitmenyekOlvas } from '../bovitmenyek.ts';
/** The in-repo store mirror, relative to the root (`content-store-activation`): gates read content from here. */
export const TARTALOM_MAPPA = 'content';
