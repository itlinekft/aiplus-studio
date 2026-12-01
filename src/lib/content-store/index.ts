/**
 * A TÁR-RÉTEG nyilvános felszíne.
 *
 * Tézis: `openspec/changes/content-store-interface/` 3.3.
 *
 * ## ⚠ KÉZI DELEGÁLÁS, `export *` NÉLKÜL — és ez nem stílus
 *
 * Egy `export * from './store-git.ts'` FORDÍTÁSI IDŐBEN behúzná mindkét backendet
 * minden hívóba. Két következménye van, és mindkettő rossz:
 *
 *   1. A `file`-úton futó fejlesztés is magával vinné a git-kódot a bundle-ba.
 *   2. A backend-választás látszólag futásidejű maradna, valójában viszont a MODUL
 *      betöltése döntené el, mi van jelen — és a fail-closed szabály (D5) épp azon
 *      áll, hogy a hiányos konfiguráció DOBJON, ne „majdnem működjön".
 *
 * Ezért itt csak a SZERZŐDÉS és a feloldó jelenik meg. A konkrét backendet a
 * `resolveBackend` hozza, a hívó pedig sosem importálja közvetlenül.
 */
export {
  ContentStoreConflictError,
  type AssetStore,
  type CommitOptions,
  type ContentDoc,
  type ContentStore,
  type ContentVersion,
  type ContentWrite,
} from './contract.ts';

export {
  resolveBackend,
  type BackendKind,
  type ResolveEnv,
  type ResolveOptions,
  type ResolvedBackend,
} from './backend-resolve.ts';
