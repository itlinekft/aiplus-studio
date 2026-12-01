/**
 * A LAP-KÉSZLET közös magjai az ajtón (`page-read-create` 5.2, ajtó 1.12.0) — a lap- ÉS a cikk-nézet
 * ugyanezt az objektumot köti be (`ajtoKezelo` / `cikkAjtoKezelo` `lapok`), tehát a két nézet nem
 * csúszhat szét. A műveletek nem a megnyitott tartalomra hatnak.
 */
import {
  kepMeresAjtonAction,
  kotegesAjtonAction,
  lapLetrehozAjtonAction,
  lapSzerkezetAjtonAction,
  nyelviValtozatAjtonAction,
  sablonLetrehozAjtonAction,
} from '@/app/[locale]/(studio)/studio/actions';
import type { AjtoKezelo } from '@/lib/studio/ajto';
import type { AjtoKezeloConfig, AjtoLapok } from '@/lib/studio/ajto-kezelo';

export const AJTO_LAPOK: AjtoLapok = {
  lapSzerkezet: (ut, nyelv) => lapSzerkezetAjtonAction(ut, nyelv),
  lapLetrehoz: (forras, ujUt, opciok) => lapLetrehozAjtonAction(forras, ujUt, opciok),
  nyelviValtozat: (utak, nyelvek, tervAzonosito) => nyelviValtozatAjtonAction(utak, nyelvek, tervAzonosito),
  sablonLetrehoz: (forras, ujUt, sablon, opciok) => sablonLetrehozAjtonAction(forras, ujUt, sablon, opciok),
};

/** A KÖTEGES életciklus (`batch-lifecycle-mezomutat`, ajtó 1.13.0) — szintén mindkét nézetben ugyanez. */
export const AJTO_KOTEGES: AjtoKezelo['koteges'] = (fajta, utak, tervAzonosito) => kotegesAjtonAction(fajta, utak, tervAzonosito);

/** A kép MÉRÉSE a szerveren (`studio-images` D8, ajtó 1.14.0) — a `kepBeallit` ezzel kapja a bájtok méretét. */
export const AJTO_KEP_MERES: AjtoKezeloConfig['kepMeres'] = (assetUrl) => kepMeresAjtonAction(assetUrl);
