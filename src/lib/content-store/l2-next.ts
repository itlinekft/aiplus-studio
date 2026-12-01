/**
 * AZ L2 NEXT-MEGVALÓSÍTÁSA — a `l2-cache.ts` seamjének produkciós fele.
 *
 * Tézis: `openspec/changes/content-store-interface/` 4.1, 4.3, D6.
 *
 * ⚠ MIÉRT KÜLÖN FÁJLBAN. A `next/cache` a Next futásidejéhez kötött; `node --test` alatt
 * nem értelmes importálni. A `l2-cache.ts` ezért csak a SEAMET ismeri, és ez a fájl az
 * egyetlen hely, ahol a keretrendszer megjelenik. Így a cache-logika mérhető marad
 * hálózat és Next-runtime nélkül — és épp ez az a réteg, ami hibásan a legcsúnyábban
 * viselkedik (régi tartalmat szolgál, meggyőzően).
 *
 * A bejegyzések a `CONTENT_TAG` címkét viszik, mert a webhook `revalidateTag`-gel ejti
 * őket (D7) — a `revalidateTag` kulcsonként nem tud törölni.
 */
// ⚠ A `.js` szándékos: a `content-store/server.ts` importálja ezt a modult, és azt `node --test` is betölti;
// a puszta `next/cache` ott nem oldható fel (a csomagnak nincs exports-térképe), a `next/cache.js` igen.
import { unstable_cache } from 'next/cache.js';

import { CONTENT_TAG, type L2Cache } from './l2-cache.ts';

export const nextL2: L2Cache = {
  async wrap(key, ttlSeconds, load) {
    // `false` TTL = IMMUTÁBILIS bejegyzés (oid-kulcsos). A Next `revalidate: false`-t kér.
    const cached = unstable_cache(load, [key], {
      revalidate: ttlSeconds === false ? false : ttlSeconds,
      tags: [CONTENT_TAG],
    });
    return cached();
  },
  // A Next Data Cache kulcsonként nem ejthető; a webhook a CÍMKÉT érvényteleníti.
  // Ezért itt NINCS `invalidate` — a hiánya szándékos, és a `l2-cache.ts` optional
  // hívása (`l2.invalidate?.()`) épp ezt engedi meg. Az L1 ilyenkor is dől.
};
