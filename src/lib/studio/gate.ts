/**
 * A STUDIO-FA KAPUJA — `studio-ui` 1.2, 1.3; `studio-editor-identity` D6.
 *
 * ## ⚠ EDGE-EN FUT — ezért csak OLCSÓ ellenőrzés
 *
 * Ezt a modult a `src/proxy.ts` hívja, ami EDGE runtime. Itt nincs `node:crypto`, nincs
 * tár-olvasás, nincs jelszó-hash. Amit el tud dönteni: van-e flag, van-e session-titok,
 * és a kért útvonal a Studio-fába esik-e.
 *
 * A TELJES szerkesztő-feloldás (tár-olvasás, `tokenVersion`-egyeztetés) a route-ban
 * történik — `api-auth.ts`.
 *
 * ## ⚠⚠ A HÁROM ELUTASÍTÁS NEM MOSÓDIK ÖSSZE
 *
 *   • kikapcsolt flag        ⇒ **404** — nem árulja el, hogy a Studio egyáltalán létezik
 *   • hiányzó session-titok  ⇒ **503** — létezik, de ÜZEMELTETÉSI hiba
 *   • azonosítatlan kérés    ⇒ a route dönt (`studio-editor-identity`)
 *
 * Egy 503 kikapcsolt flagre kiszivárogtatná a felület létét; egy 404 hiányzó titokra
 * üzemeltetési hibát rejtene el javíthatatlanná.
 *
 * ⚠ A referencia itt ÖNMAGÁNAK mond ellent (`editor-identity` 404-et ír, `studio-ajto`
 * ugyanarra 503-at), ezért nem másolható — választani kellett, és indokolni (D5).
 *
 * ## ⚠ A LOCALE-LISTA A ROUTING CONFIGBÓL SZÁRMAZIK
 *
 * Mért csapda a referencián: egy KÉZZEL gépelt locale-felsorolás miatt a `/de/studio`
 * TELJESEN NYITVA állt — a kapu csak a felsorolt nyelveken futott. Ebben a fájlban
 * locale-literál NINCS; az egyetlen forrás a `routing.locales`.
 */
import { routing } from '../../i18n/routing.ts';

/** A Studio gyökér-szegmense. Egy helyen, hogy az útvonal se legyen szétszórva. */
export const STUDIO_SEGMENT = 'studio';

/**
 * A KÖRNYEZET ítélete — útvonal NÉLKÜL.
 *
 * ⚠⚠ Ez KÜLÖN típus a `StudioGateVerdict`-től, mert az API-felületnek NINCS
 * `not-studio` ága: egy `src/app/api/studio/**` route-ról a FÁJL HELYE mondja meg, hogy
 * Studio-felület, nem az útvonal illesztése. L. `api-kapu.ts`.
 */
export type StudioEnvVerdict =
  /** Kikapcsolt flag. */
  | { readonly kind: 'disabled'; readonly status: 404 }
  /** Be van kapcsolva, de hiányzik a session-titok. */
  | { readonly kind: 'misconfigured'; readonly status: 503; readonly reason: string }
  /** Átengedve — a route dönt az azonosításról. */
  | { readonly kind: 'pass' };

export type StudioGateVerdict =
  /** Nem a Studio-fa — a kapu nem szól bele. */
  | { readonly kind: 'not-studio' }
  | StudioEnvVerdict;

export type GateEnv = Record<string, string | undefined>;

/**
 * A Studio-fába esik-e az útvonal?
 *
 * ⚠ A locale-prefix OPCIONÁLIS (`localePrefix: 'as-needed'`): a `hu` a gyökéren is
 * kiszolgálódik, de `/hu/studio` alakban is elérhető lehet. Ezért az ELSŐ szegmenst
 * levágjuk, ha az egy ISMERT locale — a listát a routing config adja.
 */
export function isStudioPath(pathname: string): boolean {
  const segments = pathname.split('/').filter((s) => s !== '');
  if (segments.length === 0) return false;

  const locales: readonly string[] = routing.locales;
  const rest = locales.includes(segments[0] ?? '') ? segments.slice(1) : segments;

  return rest[0] === STUDIO_SEGMENT;
}

/** A meghívó-lap szegmense a Studio-fán belül — `hosted-tenants` D20, 6.4b. */
export const MEGHIVO_SEGMENT = 'meghivo';

/**
 * A meghívó-lap válaszfejlécei. ⚠ A token az URL-ben van: a `no-referrer` nem engedi, hogy
 * egy kimenő kérés (betűkészlet, kép, link) a `Referer`-ben magával vigye; a `no-store` nem
 * engedi, hogy a tokenes lap köztes vagy böngésző-gyorsítótárban maradjon.
 *
 * ⚠ MÉRVE 2026-10-04 (`next dev`): a `Referrer-Policy: no-referrer` egyetlen példányban jön ki
 * (a `next.config` általános értékét ez váltja). A `Cache-Control`-t a Next DEV-ben minden lapra
 * `no-cache, must-revalidate`-re írja felül; élesben a `send-payload` a már beállítottat
 * meghagyja, és ha mégsem, a dinamikus lap alapértéke (`private, no-cache, no-store, …`) is
 * `no-store`. Élesben mérendő (`curl -D -`).
 */
export const MEGHIVO_FEJLECEK: Readonly<Record<string, string>> = {
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

/** A `/studio/meghivo` (bármely ismert locale-prefixszel) útja-e? Ugyanaz a locale-levágás, mint fent. */
export function isStudioMeghivoPath(pathname: string): boolean {
  const segments = pathname.split('/').filter((s) => s !== '');
  const locales: readonly string[] = routing.locales;
  const rest = locales.includes(segments[0] ?? '') ? segments.slice(1) : segments;
  return rest[0] === STUDIO_SEGMENT && rest[1] === MEGHIVO_SEGMENT;
}

/**
 * A kapu döntése.
 *
 * ⚠ A flag-ellenőrzés van ELÖL: kikapcsolt Studio mellett a hiányzó titok NEM 503, mert
 * az elárulná, hogy a felület létezik, csak nincs beállítva.
 */
export function studioGate(pathname: string, env: GateEnv): StudioGateVerdict {
  if (!isStudioPath(pathname)) return { kind: 'not-studio' };
  return studioEnvGate(env);
}

/**
 * UGYANAZ A HÁZIREND, ÚTVONAL-ILLESZTÉS NÉLKÜL — a 2026-09-24 élő mérés következménye.
 *
 * ## ⚠⚠ Miért kellett kettéválasztani
 *
 * Mérve: `isStudioPath('/api/studio/mcp/')` → **false**. Az első szegmens `api`, nem egy
 * ismert locale és nem `studio`, tehát a fenti kapu az API-felületet nem csak azért nem
 * védi, mert a proxy matchere kizárja az `api`-t — hanem azért sem, mert az ÚTVONAL-ÁG
 * maga sem illeszkedne rá. Két független hiány, ugyanazon a felületen.
 *
 * A következménye élőn is mérhető volt (`a dev-hoszton`, `STUDIO_ENABLED` hiányzik):
 * `/api/studio/mcp/` **500**, `/api/studio/belepes/` **500**, `/api/studio/oauth/token/`
 * **400 `unsupported_grant_type`** — vagyis a protokoll szintjén VÁLASZOLT —, és
 * `/api/studio/belepes/valto/` **307**. Egy kikapcsolt Studio teljes API-felülete élt.
 *
 * ⚠ A HÁZIREND NEM ÚJ, és itt nem is születik új döntés: a 404/503 szétválasztását a fenti
 * fejléc már kimondta és megindokolta. Ami hiányzott, az KIZÁRÓLAG az, hogy az API-felület
 * is megkapja. Ezért NEM másolat: ugyanaz a függvénytörzs, egy hívóval több.
 */
export function studioEnvGate(env: GateEnv): StudioEnvVerdict {
  // ⚠ SZERVER-OLDALI flag, NEM `NEXT_PUBLIC_`. Egy `NEXT_PUBLIC_` változó a kliens
  // bundle-jébe sül bele, tehát bárki kiolvashatja, hogy a Studio létezik-e — pont azt
  // szivárogtatná ki, amit a 404 elrejt. (A referencia `NEXT_PUBLIC_`-ot használ; ez
  // szándékos eltérés, nem elnézés.)
  if (env.STUDIO_ENABLED?.trim() !== 'true') return { kind: 'disabled', status: 404 };

  if ((env.STUDIO_SESSION_SECRET ?? '').trim() === '') {
    return {
      kind: 'misconfigured',
      status: 503,
      reason:
        'STUDIO_SESSION_SECRET is missing — no session can be written or verified. ' +
        'This is an OPERATIONS fault, not a permission one: a 404 would hide it, a 403 would mislead.',
    };
  }

  return { kind: 'pass' };
}
