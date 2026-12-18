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
 *
 * `live-block-types` D6: a type may also declare its OWN sample per language (`TenantBlockType.samples`). For the
 * page's language it beats a collected instance and the kit (`withDeclaredSamples`), and it is inserted unemptied.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import { isKitRenderer, KIT_BLOCK_SAMPLES } from '../blocks/kit-samples.ts';
import { LEGACY_TENANT_PREFIX, TENANT_PREFIX } from '../blocks/tenant-names.ts';
import type { Locale } from '../../i18n/routing.ts';
import type { TenantBlockType } from '../tenant-szerzodes.ts';

const mapTenantToLegacy = (t: string): string => (t.startsWith(TENANT_PREFIX) ? `${LEGACY_TENANT_PREFIX}${t.slice(TENANT_PREFIX.length)}` : t);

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
  declared: readonly Pick<TenantBlockType, 'type' | 'renderer'>[],
): MintaPropok {
  const extra: Record<string, Record<string, unknown>> = {};
  for (const t of declared) {
    if (!isKitRenderer(t.renderer) || extra[t.type] !== undefined) continue;
    const have = collected[t.type];
    // a kit-rendered picture block carries the map slot (`embed`), so the person can add a map alone. An
    // instance on the site still wins, except that it gains the empty slot when it has none; an old kit copy ignores it.
    if (have !== undefined) {
      if (isPictureType(t.type) && !Object.hasOwn(have, 'embed')) extra[t.type] = { ...have, embed: '' };
      continue;
    }
    // own keys only: a declared name such as `constructor` must not reach the prototype. The kit table is keyed by the
    // kit's own type names, which carry the `berlo-` spelling until the design service emits `tenant-` (read both).
    const key = [t.type, mapTenantToLegacy(t.type)].find((k) => Object.hasOwn(KIT_BLOCK_SAMPLES, k));
    const sample = key === undefined ? undefined : KIT_BLOCK_SAMPLES[key];
    if (sample === undefined) continue;
    const clone = structuredClone(sample) as Record<string, unknown>;
    extra[t.type] = isPictureType(t.type) ? { ...clone, embed: '' } : clone;
  }
  return Object.keys(extra).length === 0 ? collected : { ...collected, ...extra };
}

/** The kit's picture block, under either spelling of its type name. */
const isPictureType = (type: string): boolean => type === 'tenant-image' || type === 'berlo-image';

/**
 * The samples the Studio offers for a page of `locale` (`live-block-types` D6): the declared sample of that locale >
 * a collected instance (emptied on insert) > the kit sample. Returns the merged samples and the types whose sample is
 * declared for the locale, which the insert uses as written. A type with no sample for the locale behaves as
 * `withKitSamples` says. Pure; the declared sample is cloned, so the type's own object is never aliased.
 */
export function withDeclaredSamples(
  collected: MintaPropok,
  declared: readonly Pick<TenantBlockType, 'type' | 'renderer' | 'samples'>[],
  locale: Locale,
): { samples: MintaPropok; declaredTypes: readonly string[] } {
  const base = withKitSamples(collected, declared);
  const own: Record<string, Record<string, unknown>> = {};
  for (const t of declared) {
    const sample = t.samples !== undefined && Object.hasOwn(t.samples, locale) ? t.samples[locale] : undefined;
    if (sample === undefined || own[t.type] !== undefined) continue;
    own[t.type] = structuredClone(sample);
  }
  const declaredTypes = Object.keys(own);
  return { samples: declaredTypes.length === 0 ? base : { ...base, ...own }, declaredTypes };
}
