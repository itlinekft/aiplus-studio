/**
 * A KÉP-FELTÖLTÉS MAGJA — `POST /api/studio/assets` (`studio-images` D5).
 *
 * A route vékony burok (létezés-kapu + függőségek); a döntések itt vannak, hogy a selftest
 * `Request`-tel, hálózat nélkül mérje őket.
 *
 * A hitelesítés sorrendje a referenciáé: a feltöltő-JEGY előbb (az agent `curl`-lel jön, a
 * bájt nem megy át a kontextuson), minden más a szokott kapun — munkamenet vagy bearer,
 * `content.write`-tal. ⚠ A jegy CSAK sikeres tárolás után ég el: egy MIME-hiba ne égessen jegyet.
 *
 * ⚠ A feltöltés BÁJTOT TÁROL, semmi mást. A referencia `slug`-ága (cikkbe szúrás) itt nem épül;
 * a mezőt kifejezetten elutasítjuk, hogy a hívó ne higgye, hogy valahová került a kép.
 */
import type { AssetStore } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { MAX_ASSET_BYTES, MAX_ASSET_MB, saveAsset } from './assets.ts';
import type { Subject } from './types.ts';
import { readUploadTicket, spendUploadTicket } from './upload-ticket.ts';

const CIMKE = '[studio/assets]';

export type FeltoltesFuggosegek = {
  assets: AssetStore;
  /** A jegy aláíró titka (`STUDIO_OAUTH_SIGNING_SECRET`). */
  titok: string | undefined;
  /** A nem-jegyes út: alany `content.write`-tal, vagy DOB (401 / 403). */
  kapu: (request: Request) => Promise<Subject>;
  /** A kapu dobásának válasza (`kapuHibaValasz`). */
  kapuHiba: (err: unknown) => Response;
  lang?: CopyLang;
};

const valasz = (status: number, torzs: Record<string, unknown>) => Response.json(torzs, { status });
const hiba = (status: number, error: string, message: string) => valasz(status, { ok: false, error, message });

function bearerOf(request: Request): string | null {
  const h = request.headers.get('authorization');
  const m = h === null ? null : /^Bearer\s+(.+)$/i.exec(h.trim());
  return m === null ? null : m[1].trim();
}

export async function feltoltes(request: Request, f: FeltoltesFuggosegek): Promise<Response> {
  const lang = f.lang;
  const jegy = await readUploadTicket(bearerOf(request), f.titok);
  let ki: string;
  if (jegy !== null) {
    ki = `jegy:${jegy.jti.slice(0, 8)}`;
  } else {
    try {
      const s = await f.kapu(request);
      ki = `${s.origin}:${s.editor.id}`;
    } catch (err) {
      return f.kapuHiba(err);
    }
  }

  let urlap: FormData;
  try {
    urlap = await request.formData();
  } catch {
    return hiba(400, 'bad_request', resolveCopy('studio.upload.multipartRequired', null, lang));
  }
  if (urlap.has('slug')) {
    return hiba(400, 'bad_request', resolveCopy('studio.upload.slugRejected', null, lang));
  }
  const file = urlap.get('file');
  if (!(file instanceof Blob) || file.size === 0) return hiba(400, 'empty', resolveCopy('studio.upload.emptyFile', null, lang));
  // A méretet a beolvasás ELŐTT is nézzük: a plafon fölötti bájtot fölösleges memóriába húzni.
  // ⚠ Viselkedésre EGYENÉRTÉKŰ a `saveAsset` saját ágával (mutációval mérve 2026-09-29: ennek
  // kivétele zöld marad) — ez takarékosság, nem védelem; a védelem a `saveAsset`-é.
  if (file.size > MAX_ASSET_BYTES) return hiba(413, 'too_large', resolveCopy('studio.upload.tooLarge', { maxMb: MAX_ASSET_MB }, lang));

  const v = await saveAsset(f.assets, new Uint8Array(await file.arrayBuffer()));
  if (!v.ok) {
    console.warn(`${CIMKE} elutasítva (${ki}): ${v.error}, ${file.size} bájt`);
    return v.error === 'too_large'
      ? hiba(413, 'too_large', resolveCopy('studio.upload.tooLarge', { maxMb: MAX_ASSET_MB }, lang))
      : hiba(415, 'unsupported_type', resolveCopy('studio.upload.unsupportedType', null, lang));
  }
  if (jegy !== null) spendUploadTicket(jegy);
  console.info(`${CIMKE} tárolva (${ki}): ${v.asset.name}, ${v.asset.bytes} bájt`);
  return valasz(200, { ok: true, asset: v.asset });
}
