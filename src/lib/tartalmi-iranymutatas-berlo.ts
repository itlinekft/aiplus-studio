/**
 * A FELOLDÓ A BÉRLŐ TÁBLÁJÁRA KÖTVE (`hosted-tenants` 3.1, D6) — amit az MCP-toolok, a Studio és
 * a keret-kapu hív (3.3/3.4). A tábla a bérlő-belépőn át jön (`berlo.tartalmiIranymutatas`); ha a
 * bérlő nem ad táblát, minden mező keret nélküli (`null`), és nincs figyelmeztetés.
 *
 * A tiszta feloldó és mérő a `tartalmi-iranymutatas.ts`; ez a modul csak a táblát köti hozzá.
 */
import { berlo } from '../tenant/index.ts';
import type { BerloAdat } from './tenant-szerzodes.ts';
import {
  feloldIranymutatas,
  lapLeletei,
  mezokFigyelmeztetesei,
  sablonIranymutatasai,
  type Iranymutatas,
  type IranymutatasFigyelmeztetes,
  type IranymutatasLap,
  type IranymutatasTabla,
  type IranymutatasValasz,
  type MezoLelet,
} from './tartalmi-iranymutatas.ts';

const URES: IranymutatasTabla = { blokkok: {} };

/** A bérlő keret-táblája, vagy egy üres tábla, ha nincs. */
export function berloIranymutatasTabla(): IranymutatasTabla {
  // A szerződés típusán át: egy bérlő, akinek nincs táblája (a friss bérlő), így is fordul.
  return (berlo as BerloAdat).tartalmiIranymutatas ?? URES;
}

/** Egy blokk egy mezőjének kerete a megadott sablonú lapon, vagy `null`. */
export function iranymutatas(blokkTipus: string, mezoUt: string, sablon?: string): Iranymutatas | null {
  return feloldIranymutatas(berloIranymutatasTabla(), blokkTipus, mezoUt, sablon);
}

/** Egy lap minden keret-lelete a bérlő tábláján. */
export function berloLapLeletei(lap: IranymutatasLap): { leletek: MezoLelet[]; mezoSzam: number } {
  return lapLeletei(berloIranymutatasTabla(), lap);
}

/** Az író toolok figyelmeztetései a bérlő tábláján. */
export function berloMezokFigyelmeztetesei(
  lap: IranymutatasLap,
  ertekek: Readonly<Record<string, string>>,
): IranymutatasFigyelmeztetes[] {
  return mezokFigyelmeztetesei(berloIranymutatasTabla(), lap, ertekek);
}

/** A bérlő teljes táblája egy sablonra feloldva (a Studio-számlálónak). */
export function berloSablonIranymutatasai(sablon?: string): Record<string, Record<string, IranymutatasValasz>> {
  return sablonIranymutatasai(berloIranymutatasTabla(), sablon);
}
