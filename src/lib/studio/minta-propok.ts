/**
 * MINTA-PROPOK BLOKKTÍPUSONKÉNT — `studio-ui` 3.1.
 *
 * Amiből az ajtó és a felület új blokkot vesz fel. A tárban álló lapokból gyűjtjük:
 * minden típusból az ELSŐ előfordulás propjai a minta.
 *
 * ⚠ MIÉRT A TÁRBÓL, ÉS NEM SÉMÁBÓL — az indok ennek a telepítésnek a saját mérése, nem másolt. A
 * `BlockPropsByType` FORDÍTÁSI idejű típus-térkép: futásidőben nincs belőle prop-séma,
 * tehát nincs miből propokat szintetizálni. Minta nélkül a felvétel mező-neveket
 * TALÁLNA KI, és a mentés a séma-ellenőrzésen bukna — a felület viszont már felajánlotta
 * volna. A referencia ugyanerre jutott (1.4.0), de az ő indokuk a séma teljes hiánya volt.
 *
 * ⚠ AMIT EZ NEM AD: olyan típust, amiből a tárban EGY példány sincs. Ez nem hiányosság,
 * hanem a fenti következménye, és a felület ki is mondja — a letiltott felvétel mellé
 * odaírja, hogy nincs miből.
 *
 * `block-type-sample` D3: the one exception is a type the tenant declares with the lean kit's renderer. For it, the
 * core's kit sample stands in (`withKitSamples`). An instance on the site still wins.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import { isKitRenderer, KIT_BLOCK_SAMPLES } from '../blocks/kit-samples.ts';
import type { BerloBlokkTipus } from '../tenant-szerzodes.ts';

export type MintaPropok = Readonly<Record<string, Record<string, unknown>>>;

/**
 * A minták kigyűjtése a megadott dokumentumokból.
 *
 * Determinisztikus: a dokumentumok sorrendje dönt, és azon belül a blokk-sorrend.
 * Ugyanarra a tárra ugyanazt adja — enélkül a `felvehetoTipusok` futásonként más
 * sorrendben állna, és a felület látszólag ok nélkül mozogna.
 */
export function gyujtMintaPropokat(dokumentumok: readonly PageDocument[]): MintaPropok {
  const ki: Record<string, Record<string, unknown>> = {};
  for (const doc of dokumentumok) {
    for (const blokk of doc.blocks) {
      if (ki[blokk.type] !== undefined) continue;
      ki[blokk.type] = blokk.props;
    }
  }
  return ki;
}

/**
 * The collected samples plus a kit sample for each declared kit-rendered type the site holds no instance of
 * (`block-type-sample` D3). A type declared with another renderer, or not declared, gains nothing. Pure.
 */
export function withKitSamples(
  collected: MintaPropok,
  declared: readonly Pick<BerloBlokkTipus, 'tipus' | 'renderelo'>[],
): MintaPropok {
  const extra: Record<string, Record<string, unknown>> = {};
  for (const t of declared) {
    if (collected[t.tipus] !== undefined || extra[t.tipus] !== undefined) continue;
    // own keys only: a declared name such as `constructor` must not reach the prototype
    const sample = Object.hasOwn(KIT_BLOCK_SAMPLES, t.tipus) ? KIT_BLOCK_SAMPLES[t.tipus] : undefined;
    if (sample === undefined || !isKitRenderer(t.renderelo)) continue;
    extra[t.tipus] = structuredClone(sample) as Record<string, unknown>;
  }
  return Object.keys(extra).length === 0 ? collected : { ...collected, ...extra };
}
