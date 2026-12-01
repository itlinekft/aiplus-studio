/**
 * A FELTÖLTÖTT KÉP — bájt-szimat, plafon, név, cím (`studio-images` D2–D3).
 *
 * A referencia `src/lib/cms/assets.ts` portja, a helyi `AssetStore` szerződésén
 * (`content-store/contract.ts`): a tár paraméter, nem modul-szintű egyke, így a selftest
 * hálózat és lemez nélkül méri.
 *
 * ⚠ A KÉRÉS TÍPUSÁT NEM HISSZÜK EL. A típust a mágikus bájtok döntik el, és csak a raszter-
 * fehérlista mehet be. Az SVG SZÁNDÉKOSAN kimarad: szkriptet hordozó dokumentum, és a saját
 * origónkról kiszolgálva a feltöltőnek szkript-futtatást adna rajta.
 *
 * ⚠ A NÉV A TARTALOM-HASH (`store-blob.ts` `assetName`): ugyanaz a bájt ugyanaz a név, az
 * újratöltés no-op, a cím örökre gyorsítótárazható — és kitalálhatatlan, tehát egy DRAFT-hoz
 * csatolt kép nem szivárog egy bejárható URL-térben.
 */
import type { AssetStore } from '../content-store/contract.ts';
import { ASSET_NAME_RE, assetUrl } from '../content-store/asset-nev.ts';

export { ASSET_NAME_RE, ASSET_URL_ELOTAG, assetNevUrlbol, assetUrl } from '../content-store/asset-nev.ts';

/**
 * A PLATFORM kérés-payload plafonja. ⚠ NEM a mi döntésünk — a serverless függvény ennél nagyobb
 * testet EL SEM juttat a kódunkig, tehát efölött nem a mi hibaüzenetünk jön.
 */
export const PLATFORM_PAYLOAD_LIMIT_BYTES = 4.5 * 1024 * 1024;

/**
 * A feltöltés plafonja. ⚠ A platform ALATT kell lennie (a referencia 5 MB-ja fölötte volt, és
 * a 4,5–5 MB közti kép a `too_large` ágat el sem érte). Az invariánst teszt őrzi.
 */
export const MAX_ASSET_BYTES = 4 * 1024 * 1024;

/** A plafon MB-ban — a hibaüzenetek ebből számolnak, nem bekódolt számból. */
export const MAX_ASSET_MB = MAX_ASSET_BYTES / 1024 / 1024;

/** A base64-út korlátja: a bájt-plafon 4/3-a, plusz padding, sortörés és `data:` előtag. */
export const MAX_ASSET_BASE64_CHARS = Math.ceil(MAX_ASSET_BYTES * 1.4);

export const EXT_MIME: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
};

/** Az elfogadott típusok — a `create_image_upload` válasza ezt sorolja. */
export const ELFOGADOTT_TIPUSOK: readonly string[] = Object.values(EXT_MIME);

export type AssetInfo = { name: string; url: string; mimeType: string; bytes: number };

const kezdodik = (d: Uint8Array, sig: readonly number[], at = 0) =>
  d.length >= at + sig.length && sig.every((b, i) => d[at + i] === b);
const ascii = (d: Uint8Array, at: number, szoveg: string) => kezdodik(d, [...szoveg].map((c) => c.charCodeAt(0)), at);

/** A típus a vezető bájtokból. `null` minden nem fehérlistás tartalomra — az SVG-re és a HTML-re is. */
export function sniffImageExt(d: Uint8Array): string | null {
  if (kezdodik(d, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (kezdodik(d, [0xff, 0xd8, 0xff])) return 'jpg';
  if (kezdodik(d, [0x47, 0x49, 0x46, 0x38])) return 'gif';
  if (ascii(d, 0, 'RIFF') && ascii(d, 8, 'WEBP')) return 'webp';
  // ISO-BMFF: `ftyp` a 4-es offseten, utána a márka; az `avis` ugyanennek az animált változata.
  if (ascii(d, 4, 'ftyp') && (ascii(d, 8, 'avif') || ascii(d, 8, 'avis'))) return 'avif';
  return null;
}


/** A soron belül küldött base64 dekódolása (nyers vagy `data:` URL, sortöréssel is). Kép-e: a `saveAsset` szimatja dönti el. */
export function decodeBase64Image(raw: string): { ok: true; data: Uint8Array } | { ok: false; error: 'bad_base64' } {
  if (raw.length > MAX_ASSET_BASE64_CHARS) return { ok: false, error: 'bad_base64' };
  const payload = raw.replace(/^data:[^;,]*;base64,/, '').replace(/\s+/g, '');
  if (!payload || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return { ok: false, error: 'bad_base64' };
  const data = new Uint8Array(Buffer.from(payload, 'base64'));
  return data.byteLength === 0 ? { ok: false, error: 'bad_base64' } : { ok: true, data };
}

export type SaveAssetResult = { ok: true; asset: AssetInfo } | { ok: false; error: 'too_large' | 'unsupported_type' };

/** Bájtok a tárba, a referencia sorrendjében: méret → szimat → `put`. A típus a SZIMATÉ. */
export async function saveAsset(assets: AssetStore, data: Uint8Array): Promise<SaveAssetResult> {
  if (data.byteLength > MAX_ASSET_BYTES) return { ok: false, error: 'too_large' };
  const ext = sniffImageExt(data);
  if (ext === null) return { ok: false, error: 'unsupported_type' };
  const mimeType = EXT_MIME[ext];
  const name = await assets.put(data, mimeType);
  // ⚠ A tár a nevet a típusból képzi (`assetName`); ha a kettő elválna, a cím nem olvasható vissza.
  if (!ASSET_NAME_RE.test(name)) throw new Error(`[assets] the store returned an unexpected name: ${name}`);
  return { ok: true, asset: { name, url: assetUrl(name), mimeType, bytes: data.byteLength } };
}

/** Egy tárolt kép. `null` az ismeretlen vagy formailag rossz névre — a tárat ilyenkor nem kérdezzük. */
export async function readAsset(assets: AssetStore, name: string): Promise<{ data: Uint8Array; mimeType: string } | null> {
  if (!ASSET_NAME_RE.test(name)) return null;
  const data = await assets.read(name);
  return data === null ? null : { data, mimeType: EXT_MIME[name.slice(name.lastIndexOf('.') + 1)] };
}
