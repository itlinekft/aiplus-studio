/**
 * A FELTÖLTÖTT KÉP NEVE ÉS CÍME — `studio-images` D2. Semleges helyen, mert a NYILVÁNOS
 * renderelő (a blokk-komponensek) és a Studio is olvassa; a blokk-réteg a Studióból nem importál.
 */

/** CSAK a tár által képzett név olvasható vissza: 64 hex + raszter-kiterjesztés, prefix nélkül. */
export const ASSET_NAME_RE = /^[a-f0-9]{64}\.(png|jpg|gif|webp|avif)$/;

/** A saját címünk előtagja — a dokumentumban ez áll, nem a tár nyers címe. */
export const ASSET_URL_ELOTAG = '/api/assets/';

export const assetUrl = (name: string) => `${ASSET_URL_ELOTAG}${name}`;

/** Az URL-ből a név — CSAK a saját, formailag érvényes címre; minden másra `null`. */
export function assetNevUrlbol(url: string): string | null {
  if (!url.startsWith(ASSET_URL_ELOTAG)) return null;
  const nev = url.slice(ASSET_URL_ELOTAG.length);
  return ASSET_NAME_RE.test(nev) ? nev : null;
}
