/**
 * A bérlő mező-keret táblája (`hosted-tenants` 3.1, D6) — a feloldó és a mérő a magé
 * (`src/lib/tartalmi-iranymutatas.ts`), a tábla a bérlőé, mert a keret a bérlő layoutjáról szól.
 *
 * Ma a téma (asztalos) bérlő-saját blokkjának sorai állnak itt, SZÓ SZERINT a téma-csomag
 * `uj-blokkok.json`-jából (a mérés forrása a `forras` mezőben). A preset-blokkok keretei még
 * nincsenek bemérve: azokra a feloldó `null`-t ad (nincs keret, nincs figyelmeztetés).
 */
import type { IranymutatasTabla } from '../lib/tartalmi-iranymutatas.ts';

export const tartalmiIranymutatas: IranymutatasTabla = {
  blokkok: {
    'tenant-galeria': {
      title: {
        maxKarakter: 20,
        forras: 'mérés: Fooldal.dc.html#0/0/4 (a szakasz címe) 8 graféma × 1.25, 5-re kerekítve, min. 20',
        maxSor: 2,
        sortores: 'megengedett',
      },
      intro: {
        maxKarakter: 100,
        forras: 'mérés: Fooldal.dc.html#0/0/4 (opcionális bevezető bekezdés) 77 graféma × 1.25, 5-re kerekítve, min. 20',
      },
      'items/*/caption': {
        maxKarakter: 65,
        forras: 'mérés: Fooldal.dc.html#0/0/4 (a kép felirata) 51 graféma × 1.25, 5-re kerekítve, min. 20',
      },
      'items/*/alt': {
        maxKarakter: 65,
        forras: 'mérés: Fooldal.dc.html#0/0/4 (a kép alt-szövege) 51 graféma × 1.25, 5-re kerekítve, min. 20',
      },
    },
  },
};
