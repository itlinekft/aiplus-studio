/**
 * A TARTALOM-KÉP alakja — a referencia `src/lib/cms/kep.ts` (`studio-images` D1). A blokk-rétegben él,
 * mert a nyilvános renderelő is ezzel dönti el, kirajzol-e.
 *
 * - `url` a SAJÁT route-unk (`/api/assets/<név>`), nem a tár nyers címe: a szolgáltató-csere
 *   (lemez ↔ Blob) a JSON-t nem érinti.
 * - `szelesseg`/`magassag` a MÉRT pixel-méret (`kep-meret.ts`) — az `<img>` `width`/`height`-ja,
 *   a layout-shift ellen. Nem a hívó mondja be.
 * - `alt` KÖTELEZŐ, és a tartalom része (nyelvenként a saját dokumentumában).
 * - `forras` a proveniencia (`feltoltes`, `generalt`, …) — a jogot nem pótolja.
 * - `ideiglenes` — helyőrző, amit később cserélnek.
 *
 * ⚠ A referencia `osztaly` jog-jelzője itt NINCS: design-slot nincs, minden kép a szerkesztőé.
 */
import { assetNevUrlbol } from '../content-store/asset-nev.ts';

export const KEP_MEZO = 'kep';

export type TartalomKep = {
  readonly url: string;
  readonly szelesseg: number;
  readonly magassag: number;
  readonly alt: string;
  readonly forras: string;
  readonly ideiglenes?: boolean;
};

const pozitivEgesz = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0;

/** Szerkezeti őr a JSON-ból jövő értékre, dobás nélkül. ⚠ Szigorúbb a referenciánál: a név-regex,
 *  a pozitív egész méret és a nem üres alt is kell — ez a mentés-őr (D9) alapja is. */
export function isTartalomKep(x: unknown): x is TartalomKep {
  if (x === null || typeof x !== 'object' || Array.isArray(x)) return false;
  const k = x as Record<string, unknown>;
  return (
    typeof k.url === 'string' &&
    assetNevUrlbol(k.url) !== null &&
    pozitivEgesz(k.szelesseg) &&
    pozitivEgesz(k.magassag) &&
    typeof k.alt === 'string' &&
    k.alt.trim() !== '' &&
    typeof k.forras === 'string' &&
    (k.ideiglenes === undefined || typeof k.ideiglenes === 'boolean')
  );
}
