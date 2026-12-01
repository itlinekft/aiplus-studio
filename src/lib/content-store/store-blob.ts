/**
 * BINÁRIS TÁR — objektum-tár, tartalom-hash névvel.
 *
 * Tézis: `openspec/changes/content-store-interface/` 5.1–5.3, D5.
 *
 * ## Miért NEM megy a bináris gitbe (proposal)
 *
 * A git SZÖVEG-tár. A bináris se nem diffelhető, se nem visszavonható értelmesen, és a
 * repó méretét visszafordíthatatlanul növeli — egy törölt kép is örökre a historyban
 * marad. Ezért a kép az objektum-tárba megy, és a dokumentum csak a NEVÉT hordozza.
 *
 * ## A név a TARTALOMBÓL jön, és ez adja a no-opot ingyen (5.2)
 *
 * `name = sha256(bytes)`. Ugyanazok a bájtok ugyanazt a nevet adják, tehát az
 * „újratöltés" nem külön eset, amit el kell kapni: a `put` megnézi, létezik-e már, és ha
 * igen, visszaadja a nevet feltöltés NÉLKÜL. Nincs duplikátum, és nincs mit
 * összehangolni.
 *
 * ## Miért nincs `@vercel/blob` függőség
 *
 * Ez a modul a Blob REST API-val beszél, injektált transporttal — ugyanúgy, ahogy a
 * `store-git.ts` a GitHubbal (ott sincs `@octokit`). Két oka van, és egyik sem stílus:
 *
 *   1. A selftest HÁLÓZAT NÉLKÜL futhat, tehát a `check:content-store` nem flakyzik.
 *   2. Egy SDK a saját újrapróbálási és hibakezelési politikáját hozza, ami ütközik a
 *      D4/D5 fail-closed szabályaival — a csendes visszaesés épp az, amit tiltunk.
 */
import { createHash } from 'node:crypto';

import type { AssetStore } from './contract.ts';

/** A Blob REST felé menő EGY hívásforma, hogy a selftest mockolhassa. */
export type BlobTransport = {
  /** `method` + útvonal + opcionális bájtok. A válasz nyers, a hívó értelmezi. */
  request(
    method: 'GET' | 'PUT' | 'HEAD',
    name: string,
    init?: { bytes?: Uint8Array; contentType?: string },
  ): Promise<{ status: number; bytes?: Uint8Array }>;
};

export type BlobStoreConfig = {
  readonly transport: BlobTransport;
  /**
   * Kulcs-prefix. Nem kozmetika: egy Blob store több deploynak is szolgálhat, és a
   * prefix nélkül két környezet FELÜLÍRNÁ egymást — tartalom-hash névnél ez csendes,
   * mert a bájtok tényleg ugyanazok, a hozzáférés viszont nem.
   */
  readonly prefix?: string;
};

/**
 * Tartalom-típus → kiterjesztés. Szándékosan SZŰK lista.
 *
 * ⚠ Az ismeretlen típus NEM kap alapértelmezett kiterjesztést: kiterjesztés nélkül megy
 * be. Egy kitalált `.bin` később hamis biztonságot adna arról, mi van a fájlban.
 */
const EXT: Record<string, string> = {
  'image/avif': '.avif',
  'image/webp': '.webp',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'application/pdf': '.pdf',
  'video/mp4': '.mp4',
};

/**
 * A NÉV: `<sha256>.<ext>`, prefix NÉLKÜL (`studio-images` D2). A prefix a tár-KULCS része
 * (`prefix + név`), nem a névé: a név a `/api/assets/<név>` URL utolsó szegmense, és egy
 * `assets/` prefix `/`-t vinne bele — a route-szegmens és a név-regex ott megtörne.
 */
export function assetName(bytes: Uint8Array, contentType: string): string {
  const hash = createHash('sha256').update(bytes).digest('hex');
  return `${hash}${EXT[contentType] ?? ''}`;
}

export function createBlobAssetStore(config: BlobStoreConfig): AssetStore {
  const { transport } = config;
  const prefix = config.prefix ?? '';

  const kulcs = (name: string) => `${prefix}${name}`;

  const exists = async (name: string): Promise<boolean> => {
    const res = await transport.request('HEAD', kulcs(name));
    if (res.status === 200) return true;
    if (res.status === 404) return false;
    // ⚠ Se nem 200, se nem 404: NEM tudjuk. A `false` itt azt jelentené, hogy
    // „töltsd fel újra", és egy 403-at néma duplikálásra fordítanánk.
    throw new Error(`[asset-store] a létezés-ellenőrzés ${res.status}-t adott: ${name}`);
  };

  return {
    exists,

    async read(name: string): Promise<Uint8Array | null> {
      const res = await transport.request('GET', kulcs(name));
      if (res.status === 404) return null;
      if (res.status !== 200) {
        throw new Error(`[asset-store] az olvasás ${res.status}-t adott: ${name}`);
      }
      return res.bytes ?? new Uint8Array();
    },

    async put(bytes: Uint8Array, contentType: string): Promise<string> {
      const name = assetName(bytes, contentType);
      // 5.2: a no-op nem külön ág, hanem a tartalom-hash következménye.
      if (await exists(name)) return name;
      const res = await transport.request('PUT', kulcs(name), { bytes, contentType });
      if (res.status !== 200 && res.status !== 201) {
        throw new Error(`[asset-store] a feltöltés ${res.status}-t adott: ${name}`);
      }
      return name;
    },
  };
}
