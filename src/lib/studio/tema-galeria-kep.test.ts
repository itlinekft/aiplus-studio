/**
 * The `asztalos` theme's gallery tiles are image slots (`items/<n>/kep`).
 *
 * Measured 2026-11-04 on a demo tenant: a generated image reached the store, but `set_block_image`
 * found no slot on the gallery, so no tile could take it. The theme now declares the pattern; these
 * tests hold the declaration against the core's own checker and slot finder.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ellenorizKepMintakat } from '../blocks/berlo-tipusok.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import type { TartalomKep } from '../blocks/kep.ts';
import { irKepAtLapba, kepSlotok } from './lap-kep.ts';

// Loaded at runtime: the theme's own imports resolve only inside a tenant repo, so the typecheck must not follow it.
const TEMA_UT = '../../../temak/asztalos/tenant/tema.ts';
const { tema } = (await import(TEMA_UT)) as {
  tema: { kepMintak: Record<string, readonly string[]>; blokkTipusok: Parameters<typeof ellenorizKepMintakat>[1] };
};

const galeriaLap = (): PageDocument =>
  ({
    blocks: [
      {
        id: 'galeria',
        type: 'berlo-galeria',
        props: {
          title: 'Munkáink',
          items: [
            { key: 'egy', src: '/tema/egy.svg', alt: 'Első', caption: 'Első' },
            { key: 'ket', src: '', alt: 'fotó hamarosan', caption: 'Második' },
          ],
        },
      },
    ],
  }) as unknown as PageDocument;

const kep: TartalomKep = {
  url: '/api/assets/e077d126c0fff2311bc9bb9a58dfe682ddf417c4cdb1f1ac220391f6ff197a98.jpg',
  szelesseg: 1200,
  magassag: 896,
  alt: 'Nyomógép a műhelyben',
  forras: 'generalt',
} as TartalomKep;

test('TG1: the theme declaration passes the core checker', () => {
  assert.deepEqual(ellenorizKepMintakat(tema.kepMintak, tema.blokkTipusok), { 'berlo-galeria': ['items/*/kep'] });
});

test('TG2: every tile is a slot, even before any tile has a kep', () => {
  const slotok = kepSlotok(galeriaLap(), tema.kepMintak).map((s) => s.ut);
  assert.deepEqual(slotok, ['galeria.items/0/kep', 'galeria.items/1/kep']);
});

test('TG3: an image is written to the chosen tile only, src and caption untouched', () => {
  const r = irKepAtLapba(galeriaLap(), 'galeria.items/1/kep', kep, tema.kepMintak);
  assert.ok(r.ok);
  const items = (r.lap.blocks[0].props as { items: Record<string, unknown>[] }).items;
  assert.deepEqual(items[1].kep, kep);
  assert.equal(items[1].src, '');
  assert.equal(items[1].caption, 'Második');
  assert.equal('kep' in items[0], false);
});

test('TG4: without the theme patterns the gallery has no slot (the measured failure)', () => {
  assert.deepEqual(kepSlotok(galeriaLap(), {}), []);
});
