import type { ComponentType } from 'react';

import { BLOCK_COMPONENTS, type BlockComponentProps } from './solutionBlocks';

/**
 * THE TENANT'S OWN BLOCKS' RENDERER TABLE (`hosted-tenants` 5.4a, D22; `tema-karcsu` D8).
 *
 * The core's `BLOCK_COMPONENTS` is narrowed to the core `BlockType`; a tenant type does not fit it. A tenant's types
 * (declared in `src/tenant/tema.ts` `blokkTipusok`) stand in this separate table, and every page renderer asks
 * `blokkKomponens`: the core table first, then this one. The preset brings no tenant block, so the table is empty; a
 * theme (a catalogue theme or the lean theme run's block kit) fills it together with the declaration.
 */
// The props differ per type; the table shows the renderers one signature (the caller passes
// `props={block.props as never}`, as with the core table).
type AnyBlockComponent = ComponentType<BlockComponentProps<never>>;

export const BERLO_BLOCK_COMPONENTS: Readonly<Record<string, AnyBlockComponent>> = {};

/** The type's renderer: from the core table, else the tenant's; `undefined` for an unknown type. */
export function blokkKomponens(type: string): AnyBlockComponent | undefined {
  return (
    (BLOCK_COMPONENTS as Readonly<Record<string, AnyBlockComponent | undefined>>)[type] ??
    BERLO_BLOCK_COMPONENTS[type]
  );
}
