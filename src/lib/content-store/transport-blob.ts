/**
 * A bináris tengely VERCEL BLOB-TRANSPORTJA — `content-store-activation` 2.2.
 *
 * Referencia: `a referencia `src/lib/content-store/store-blob.ts` (`fej`, `asset`).
 *
 * ## A munkamegosztás, és miért így
 *
 * A `store-blob.ts` viszi a SZABÁLYT — tartalom-hash nevet képez (`assetName`),
 * `HEAD`-del dedupol, és a prefixet kezeli. Ez a modul csak a HÁLÓZAT: egy
 * `request(method, name, init)`, ami státuszt és bájtokat ad vissza. A seam azért
 * ilyen szűk, hogy a `store-blob.test.ts` hálózat nélkül mérhesse a szabályt.
 *
 * ⚠ **A `put` NEM írhat felül.** A név tartalom-hash: ha a kulcs létezik, a bájtok
 * már a helyesek. A `addRandomSuffix: false` ugyanennek a másik fele — egy véletlen
 * utótag elrontaná a dedupot ÉS a visszaolvasást. Mindkettő a referenciából jön.
 *
 * ⚠ **A `read` NEM ad `null`-t letöltési hibára.** Ha a `head` szerint LÉTEZIK, de a
 * letöltés bukik, az hálózat vagy jogosultság — nem „nincs ilyen". A `null` ott vak
 * ÚJRA-FELTÖLTÉSRE csábítana, ami felülírással járna.
 */
import { head, put, BlobNotFoundError } from '@vercel/blob';

import type { BlobTransport } from './store-blob.ts';

export type BlobTransportConfig = {
  /** A Vercel Blob írási tokenje (`BLOB_READ_WRITE_TOKEN`). */
  readonly token: string;
};

export function createVercelBlobTransport(config: BlobTransportConfig): BlobTransport {
  const token = config.token?.trim();
  if (!token) {
    // Fail-closed (D5), és itt a legfontosabb: token nélkül a Blob-írás elhasalna,
    // a `file`-ág viszont a Vercel EFEMER lemezére írna — zölden, majd nyomtalanul.
    throw new Error('[content-store] a Blob-transporthoz token kell (BLOB_READ_WRITE_TOKEN).');
  }

  const headOrNull = async (name: string) => {
    try {
      return await head(name, { token });
    } catch (err) {
      if (err instanceof BlobNotFoundError) return null;
      throw err;
    }
  };

  return {
    async request(method, name, init) {
      if (method === 'HEAD') {
        return { status: (await headOrNull(name)) === null ? 404 : 200 };
      }

      if (method === 'GET') {
        const meta = await headOrNull(name);
        if (meta === null) return { status: 404 };
        const res = await fetch(meta.downloadUrl);
        if (!res.ok) {
          // ⚠ A `head` szerint létezik — l. a fájl fejlécét: ez NEM 404.
          throw new Error(
            `[content-store] a Blob-letöltés HTTP ${res.status}-at adott, pedig a HEAD szerint létezik: ${name}`,
          );
        }
        return { status: 200, bytes: new Uint8Array(await res.arrayBuffer()) };
      }

      // PUT
      await put(name, Buffer.from(init?.bytes ?? new Uint8Array()), {
        access: 'public',
        token,
        contentType: init?.contentType,
        addRandomSuffix: false,
        allowOverwrite: false,
      });
      return { status: 200 };
    },
  };
}
