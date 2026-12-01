/**
 * A téma adata (`hosted-tenants` 5.9): az `asztalos` téma saját blokkja (galéria) és a keretei.
 * A renderelő a téma layoutjában: `layout/components/blocks/berloBlokkok.tsx`.
 */
import type { TemaAdat } from '../lib/tenant-szerzodes.ts';
import { tartalmiIranymutatas } from './tartalmi-iranymutatas.ts';

export const tema = {
  tartalmiIranymutatas,
  blokkTipusok: [{ tipus: 'berlo-galeria', cimke: 'Galéria', sablonok: ['l1-landing'] }],
  // Every gallery tile is an image slot, so `set_block_image` and the editor can place a picture on it
  // (measured 2026-11-04: without this a generated image reached the store but no tile). `BerloGaleria.tsx` draws it.
  kepMintak: { 'berlo-galeria': ['items/*/kep'] },
} satisfies TemaAdat;
