/**
 * KÉTRÉTEGŰ OLVASÁSI CACHE — L1 in-process + L2 keretrendszer-adatcache.
 *
 * Tézis: `openspec/changes/content-store-interface/` 4.1–4.3, D6.
 *
 * ## ⚠ A CACHE NEM KÉNYELEM. Mérve (a referencia-implementáción, 2026-09-13/14)
 *
 *   cache NÉLKÜL:  ~90 GitHub GraphQL hívás LAPONKÉNT · TTFB 5,6–6,5 s ·
 *                  és az órás limit (5000/5000) kimerülésekor a `/hu` **500-at adott**
 *   cache-sel:     50 lapkérés = **2** GitHub hívás · TTFB medián 0,80 s
 *
 * Tehát a cache nélküli út nem „lassabb", hanem ELÉRHETETLEN. Ezért a réteg kötelező, és
 * ezért van a `commit()` útjába is bekötve.
 *
 * ## KÉT KULCS-OSZTÁLY, és a különbség lényegi (4.2)
 *
 *   - **A FEJ** (`head:`) rövid TTL-lel és MUTÁLHATÓAN. Ez az egyetlen dolog, ami
 *     változik anélkül, hogy tudnánk róla — ezért itt az idő a helyes eszköz.
 *   - **A dokumentumok** (`doc:<oid>:<path>`) a fej oid-jával kulcsozva, IMMUTÁBILISAN.
 *     Egy adott commitban egy útvonal tartalma soha nem változik, tehát nincs mit
 *     lejáratni. Ha a fej mozdul, a kulcs is más lesz — a régi bejegyzés nem rossz,
 *     csak elérhetetlen.
 *
 * Ez az a szerkezet, ami miatt a hívásszám a FEJ frissítéséhez kötött, nem a
 * kérésszámhoz.
 *
 * ## KULCS-PREFIX KÖTELEZŐ (D6)
 *
 * A Vercel Data Cache Hobby/Pro terven CSAPAT-SZINTEN osztott, és a csapatban
 * már fut a `bb-tar:` prefixű referencia-cache. A miénk `<bérlő-id>-tar:` (`tenant-nevek.ts`). Prefix
 * nélkül két deploy egymás bejegyzéseit olvasná — és tartalom-cache-nél ez NEM hasal el,
 * hanem MÁS OLDAL TARTALMÁT szolgálja ki, meggyőzően.
 */
import type { ContentDoc, ContentStore, ContentVersion } from './contract.ts';
import { NEVEK } from '../tenant-nevek.ts';

export const CACHE_PREFIX = NEVEK.cachePrefix;

/**
 * A tár-olvasások CÍMKÉJE. A webhook ezt érvényteleníti (`revalidateTag`), mert a Next
 * Data Cache kulcsonként nem ejthető.
 *
 * ⚠ A LIB-ben lakik, nem a route-ban: a `l2-next.ts` először a route-ból importálta, ami
 * megfordította a függési irányt (lib → app). Egy címke-konstansért egy route-modult
 * behúzni azt jelenti, hogy a route mellékhatásai (`force-dynamic`, `revalidateTag`) egy
 * könyvtári importtal is megjelennek.
 */
export const CONTENT_TAG = NEVEK.contentTag;

/** ⚠ A referencia prefixe. Itt csak azért áll, hogy az ütközés-teszt hivatkozhasson rá. */
export const FOREIGN_PREFIX = 'bb-tar:';

/**
 * Az L2 SEAM. A produkciós megvalósítás a Next `unstable_cache`-e; a selftest egy Map.
 *
 * Miért seam: a `next/cache` a Next futásidejéhez kötött, `node --test` alatt nem
 * értelmes. Seam nélkül a cache-réteg vagy mérhetetlen lenne, vagy csak integrációs
 * teszttel — és épp ez az a réteg, ami hibásan a legcsúnyábban viselkedik (régi
 * tartalmat szolgál, meggyőzően).
 */
export type L2Cache = {
  wrap<T>(key: string, ttlSeconds: number | false, load: () => Promise<T>): Promise<T>;
  /**
   * EGY kulcs eldobása.
   *
   * ⚠ MÉRT HIÁNY VOLT. Először csak `wrap` állt itt, és az `invalidateHead()` kizárólag
   * az L1-et törölte — a fej ezért az L2-ből JÖTT VISSZA elavultan, és a webhook
   * gyakorlatilag nem tett semmit. A selftest találta meg (a 4.2 immutabilitás-teszt),
   * nem az olvasás. Ez pontosan az a hibafajta, amit a D6 „régi tartalmat szolgál,
   * meggyőzően" sorral ír le.
   */
  invalidate?(key: string): void;
};

/** L2 KIKAPCSOLVA — `STUDIO_TAR_L2=off`. Minden olvasás a forrásig megy (4.3). */
export const L2_OFF: L2Cache = {
  async wrap(_key, _ttl, load) {
    return load();
  },
  invalidate() {
    /* nincs mit eldobni */
  },
};

export type CacheConfig = {
  readonly l2?: L2Cache;
  /**
   * A kulcs-prefix. Alapból `CACHE_PREFIX` (`<bérlő-id>-tar:`); a produkció az ágat is beleteszi
   * (`<bérlő-id>-tar:<ág>:`, `public-read-cache` D3), mert a fej kulcsa oid nélküli — ág nélkül két, más
   * ágat olvasó deploy egymás fejét kapná.
   */
  readonly prefix?: string;
  /** A fej-kép TTL-je másodpercben. Rövid: ez az egyetlen mutálható bejegyzés. */
  readonly headTtlSeconds?: number;
  /** Az óra, injektálva — hogy a TTL MÉRHETŐ legyen valódi várakozás nélkül. */
  readonly now?: () => number;
};

const DEFAULT_HEAD_TTL = 10;

/**
 * A dokumentum L2-alakja — `public-read-cache` D2.
 *
 * ⚠⚠ MÉRT HIBA, A BEKÖTÉS ELŐTT TALÁLVA (2026-10-23). A Next Data Cache JSON-ként tárol, a `ContentDoc.bytes`
 * pedig `Uint8Array`: a JSON-körút után `{"0":…,"1":…}` objektum lenne belőle, és minden lap eltörne. Ezért az
 * L2-be base64 megy, és kifelé visszaalakul. A selftest L2-je JSON-körutat tesz, hogy ez a hibafajta hálózat
 * nélkül is kiderüljön.
 */
type DocL2 = { readonly oid: string; readonly b64: string } | null;

function docKodol(d: ContentDoc | null): DocL2 {
  return d === null ? null : { oid: d.version.oid, b64: Buffer.from(d.bytes).toString('base64') };
}

/**
 * ⚠⚠ ELCSÚSZOTT FEJ — mérve 2026-10-24 (független review, reprodukálva). A kulcs a CACHE fejéből készül
 * (`doc:<oid>:<út>`), a betöltés viszont a burkolt tár SAJÁT fejéből olvas (a `store-git` 2 mp-ig tartja). Ha
 * a kettő eltér, a régi bájtok az ÚJ oid kulcsa alá kerülnének, lejárat nélkül — minden példány a régi
 * szöveget szolgálná az új commitként. Ezért ilyenkor a betöltő DOB, a dobás nem kerül cache-be, és a
 * dokumentum cache nélkül megy vissza.
 */
class ElcsuszottFej extends Error {
  readonly ertek: unknown;
  constructor(ertek: unknown) {
    super('[content-store] a forrás feje eltér a cache fejétől — nem cache-elek');
    this.ertek = ertek;
  }
}

/** Az L1 plafonja: efölött ürül (minden fej-mozdulás új kulcskészletet hoz). */
const L1_PLAFON = 2000;

function docDekodol(x: DocL2): ContentDoc | null {
  return x === null ? null : { bytes: new Uint8Array(Buffer.from(x.b64, 'base64')), version: { oid: x.oid } };
}

export type CachedStore = {
  readonly store: ContentStore;
  /** A fej-kép eldobása. A webhook és a saját `commit()` is ezt hívja (D7). */
  invalidateHead(): void;
  /** Csak méréshez: hány hívás ment a BURKOLT tárhoz. */
  readonly stats: { headLoads: number; docLoads: number };
};

/** A head as the store answers it: an object with a non-empty string `oid`. */
function ervenyesFej(v: unknown): v is ContentVersion {
  return typeof v === 'object' && v !== null && typeof (v as { oid?: unknown }).oid === 'string' && (v as { oid: string }).oid.length > 0;
}

/**
 * Az L2 feloldása a környezetből. Az `off` az EGYETLEN kikapcsoló érték, és ez
 * szándékos: bármi más értéknél a cache BEKAPCSOLVA marad, mert a cache kikapcsolása
 * olyan lépés, amit ki kell mondani.
 */
export function resolveL2(env: Record<string, string | undefined>, l2: L2Cache): L2Cache {
  return env.STUDIO_TAR_L2?.trim().toLowerCase() === 'off' ? L2_OFF : l2;
}

export function createCachedStore(inner: ContentStore, config: CacheConfig = {}): CachedStore {
  const l2 = config.l2 ?? L2_OFF;
  const headTtl = config.headTtlSeconds ?? DEFAULT_HEAD_TTL;
  const now = config.now ?? Date.now;
  const prefix = config.prefix ?? CACHE_PREFIX;

  const stats = { headLoads: 0, docLoads: 0 };

  // L1: in-process. A fej idő-alapú, a dokumentumok oid-kulcsosak és örökre érvényesek.
  let headEntry: { version: ContentVersion; expiresAt: number } | null = null;
  const docL1 = new Map<string, ContentDoc | null>();
  // Bumped by invalidateHead(): a head read that started before a drop must not write its (older) answer back.
  let headGeneration = 0;

  const loadHead = async (): Promise<ContentVersion> => {
    if (headEntry && headEntry.expiresAt > now()) return headEntry.version;
    const startedAt = headGeneration;
    // ⚠ A fej kulcsa NEM tartalmaz oid-ot (hiszen épp azt keressük), tehát ez az
    // egyetlen bejegyzés, ami MUTÁLHATÓ — és ezért van TTL-je.
    let version = await l2.wrap(`${prefix}head`, headTtl, async () => {
      stats.headLoads += 1;
      return inner.head();
    });
    // A cache only buys speed (principle 2): an entry that is not a head (measured 2026-11-29: a Vercel build's
    // prerender got `undefined` from the shared data cache, and the build failed on `.oid`) is dropped and the source
    // is asked directly.
    if (!ervenyesFej(version)) {
      l2.invalidate?.(`${prefix}head`);
      stats.headLoads += 1;
      version = await inner.head();
      // the source itself gave no head: a named error, never an invalid head kept for the TTL
      if (!ervenyesFej(version)) throw new Error('[content-store] a tár feje nem olvasható (nincs oid)');
    }
    // A drop landed while this read was in flight: the answer may be the old head, so it is returned but not kept.
    if (startedAt === headGeneration) headEntry = { version, expiresAt: now() + headTtl * 1000 };
    return version;
  };

  return {
    stats,

    invalidateHead() {
      // Csak a FEJ dől el. A dokumentum-bejegyzések oid-kulcsosak, tehát nem
      // érvénytelenek — egyszerűen nem lesznek megcímezve többé.
      //
      // ⚠ MINDKÉT RÉTEG. Az L1 egyedül nem elég: a fej az L2-ből jönne vissza elavultan.
      headGeneration += 1;
      headEntry = null;
      l2.invalidate?.(`${prefix}head`);
    },

    store: {
      head: loadHead,

      async read(path: string): Promise<ContentDoc | null> {
        const version = await loadHead();
        const key = `${prefix}doc:${version.oid}:${path}`;
        if (docL1.has(key)) return docL1.get(key) ?? null;
        // `false` TTL = IMMUTÁBILIS. Egy adott commitban egy útvonal tartalma nem változik — de csak akkor
        // kerül a kulcs alá, ha a bájtok TÉNYLEG ebből a commitból jöttek (`ElcsuszottFej`).
        let doc: ContentDoc | null;
        try {
          doc = docDekodol(
            await l2.wrap(key, false, async () => {
              stats.docLoads += 1;
              // content-store-rate-limit D2: at the head just resolved, so the source is not asked for it again
              const d = inner.readAtVersion ? await inner.readAtVersion(path, version) : await inner.read(path);
              if (d !== null && d.version.oid !== version.oid) throw new ElcsuszottFej(d);
              return docKodol(d);
            }),
          );
        } catch (e) {
          if (e instanceof ElcsuszottFej) return e.ertek as ContentDoc;
          throw e;
        }
        if (docL1.size >= L1_PLAFON) docL1.clear();
        docL1.set(key, doc);
        return doc;
      },

      async list(listPrefix: string) {
        const version = await loadHead();
        const key = `${prefix}list:${version.oid}:${listPrefix}`;
        try {
          const lista = await l2.wrap(key, false, async () => {
            stats.docLoads += 1;
            // content-store-rate-limit D2: a list at the head just resolved needs no second head read
            if (inner.listAtVersion) return inner.listAtVersion(listPrefix, version);
            const lista = await inner.list(listPrefix);
            // a lista nem visz verziót: a forrás feje a listázás UTÁN (a `store-git` ugyanazt a cache-elt fejet adja)
            if ((await inner.head()).oid !== version.oid) throw new ElcsuszottFej(lista);
            return lista;
          });
          // same rule as the head: a cache entry that is not a list is dropped, the source is listed directly
          if (Array.isArray(lista) && lista.every((x) => typeof x === 'string')) return lista;
          l2.invalidate?.(key);
          stats.docLoads += 1;
          return inner.listAtVersion ? await inner.listAtVersion(listPrefix, version) : await inner.list(listPrefix);
        } catch (e) {
          if (e instanceof ElcsuszottFej) return e.ertek as readonly string[];
          throw e;
        }
      },

      async commit(writes, options) {
        const version = await inner.commit(writes, options);
        // A SAJÁT írás maga invalidál (D7) — enélkül a szerkesztő a mentés után a régi
        // tartalmat látná vissza, ami a legmeggyőzőbb fajta hiba. MINDKÉT réteget.
        headEntry = null;
        l2.invalidate?.(`${prefix}head`);
        return version;
      },
      // `page-version-history` D1: the optional history is forwarded unchanged; dropping it would silently turn a
      // git store into one that answers `nincs_elozmeny_tar`. History reads are not cached (they name their oid).
      ...(inner.history !== undefined ? { history: inner.history } : {}),
    },
  };
}
