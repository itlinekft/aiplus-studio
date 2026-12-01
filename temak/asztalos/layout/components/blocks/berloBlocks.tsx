import type { ComponentType } from 'react';

import { BerloGaleriaBlock } from './BerloGaleria';
import { BLOCK_COMPONENTS, type BlockComponentProps } from './solutionBlocks';

/**
 * A BÉRLŐ-SAJÁT BLOKKOK RENDERELŐ-TÁBLÁJA (`hosted-tenants` 5.4a, D22).
 *
 * A mag `BLOCK_COMPONENTS`-táblája a mag `BlockType`-jára szűkített — bérlő-típus nem fér bele.
 * A bérlő típusai (a deklaráció: `src/tenant/index.ts` `blokkTipusok`) ezért ebben a KÜLÖN
 * táblában állnak, és a renderelők a `blokkKomponens`-en át kérik a komponenst: előbb a mag
 * táblája, utána ez — és csak ha egyikben sincs, akkor dobnak.
 *
 * ⚠ Egy deklarált, de itt nem szereplő típus a renderelőben ugyanúgy „nincs komponens" hiba,
 * mint egy ismeretlen: a deklaráció és a tábla együtt mozog.
 */
// A propok alakja típusonként más; a tábla a renderelő felé egységes aláírást mutat (a hívó
// `props={block.props as never}`-rel ad át, ugyanúgy, mint a mag táblájánál).
type AnyBlockComponent = ComponentType<BlockComponentProps<never>>;

export const BERLO_BLOCK_COMPONENTS: Readonly<Record<string, AnyBlockComponent>> = {
  'berlo-galeria': BerloGaleriaBlock,
};

/** A típus renderelője: a mag táblájából, különben a bérlőéből; ismeretlen típusra `undefined`. */
export function blokkKomponens(type: string): AnyBlockComponent | undefined {
  return (
    (BLOCK_COMPONENTS as Readonly<Record<string, AnyBlockComponent | undefined>>)[type] ??
    BERLO_BLOCK_COMPONENTS[type]
  );
}
