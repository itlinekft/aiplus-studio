import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadFigures } from './figures.ts';

/**
 * SELFTEST — AZ ÁBRÁK BETÖLTÉSE — `studio-native-articles` 2.5, 6.1.
 *
 * ⚠ A `markdown.test.ts` fidelitás-mérése MAGA olvassa az ábrákat a lemezről, tehát ezt a
 * modult megkerüli. Emiatt a MIGRÁCIÓ óta senki nem mérte: a négy ábra a lapon a
 * `loadFigures`-ön át jut be, a bizonyíték viszont egy másik olvasó útján állt elő.
 * Ez a fájl zárja be azt a rést.
 */

/** A két cikk, aminek MÉRTEN van ábrája (2×2). */
const ABRAS = ['claude-4-7-vs-4-6-orchestration', 'spec-to-merged-anatomy'];

test('⚠⚠ az ábrák `currentColor`-ral rajzolnak — EZÉRT nem lehetnek `<img>`', () => {
  /*
   * Mérve a négy fájlon: 12/15/46/37 `currentColor` előfordulás. `<img src="fig-1.svg">`
   * alakban ez az SVG SAJÁT gyökeréhez oldódna fel, feketére — sötét felületen akár
   * olvashatatlanul, és NÉMÁN: a fájl betöltődik, a kapu zöld.
   *
   * ⚠ Ha egy ábra egyszer `currentColor` nélkül érkezne, ez az állítás pirosodik — és az
   * a helyes pillanat eldönteni, hogy a beágyazás indoka még áll-e.
   */
  for (const slug of ABRAS) {
    for (const [n, fig] of Object.entries(loadFigures(slug))) {
      assert.match(fig.svg, /<svg/, `${slug}/${n}: nem SVG`);
      assert.match(fig.svg, /currentColor/, `${slug}/${n}: nincs benne currentColor`);
    }
  }
});

test('⚠ a feliratok külön fájlból jönnek, és megvannak', () => {
  for (const slug of ABRAS) {
    for (const [n, fig] of Object.entries(loadFigures(slug))) {
      assert.ok(
        fig.caption !== undefined && fig.caption.length > 0,
        `${slug}/${n}: nincs felirat — a lapon felirat nélkül állna az ábra`,
      );
    }
  }
});

test('⚠ a HIÁNYZÓ könyvtár üres objektumot ad, nem dobást', () => {
  // A cikkek TÖBBSÉGÉNEK nincs ábrája (négy a hatból). Egy dobás itt minden ábra nélküli
  // cikk buildjét elvinné.
  assert.deepEqual(loadFigures('nincs-ilyen-cikk'), {});
});
