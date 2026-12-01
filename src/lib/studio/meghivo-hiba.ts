/**
 * A MEGHÍVÓ-LAP HIBAKÓDJAI ÉS AZ ACTION VÁLASZA — `hosted-tenants` D20, 6.4b.
 *
 * Külön modul, mert a kliens-űrlap (`meghivo-urlap.tsx`) is importálja: itt NINCS `node:crypto`.
 *
 * ## ⚠⚠ A token SOHA nem kerül URL-be a POST után
 *
 * Az egyetlen tokenes URL a levélben kiküldött GET-link (a felállító szerződése). A POST
 * hibája ACTION-ÁLLAPOTként jön vissza (`useActionState`): az űrlap a rejtett mezőjében
 * megtartja a tokent, átirányítás nincs. A siker egyetlen átirányítása token NÉLKÜLI.
 */

/** A ZÁRT hibakód-halmaz.
 *
 * `studio-i18n-en` D2: az értékek KULCSOK (`studio.invite.error.*`, mindkét nyelven), nem
 * mondatok — a zárt halmaz (`Object.hasOwn`) a kulcsra való átérés előtt zár, ugyanúgy,
 * mint a `belepes-hiba.ts`-ben. A mondatokat a szerver (`resolveCopy`) vagy a kliens
 * (`useTranslations` a Studio providerében) mondja ki a nyelven, amiben a felület áll.
 */
export const MEGHIVO_HIBAK = {
  // ⚠⚠ EZ fed MINDEN meghívó-kudarcot: ismeretlen, lejárt, felhasznált, rossz állapot, hibás alak.
  ervenytelen: 'studio.invite.error.ervenytelen',
  'hianyzo-mezo': 'studio.invite.error.hianyzo-mezo',
  'nem-egyezik': 'studio.invite.error.nem-egyezik',
  'gyenge-jelszo': 'studio.invite.error.gyenge-jelszo',
  'tul-sok': 'studio.invite.error.tul-sok',
} as const;

export type MeghivoHiba = keyof typeof MEGHIVO_HIBAK;

/** A kód katalógus-kulcsa — `undefined`, ha a kód nem a halmaz SAJÁT eleme (`Object.hasOwn`, l. `belepes-hiba.ts`). */
export function meghivoHibaKod(kod: unknown): (typeof MEGHIVO_HIBAK)[MeghivoHiba] | undefined {
  if (typeof kod !== 'string' || !Object.hasOwn(MEGHIVO_HIBAK, kod)) return undefined;
  return MEGHIVO_HIBAK[kod as MeghivoHiba];
}

/** Az űrlap állapota a `useActionState`-ben. */
export type MeghivoAllapot = { readonly hiba: MeghivoHiba | null };

export const MEGHIVO_KEZDO_ALLAPOT: MeghivoAllapot = { hiba: null };

/** A siker egyetlen célja — token nélkül. */
export const MEGHIVO_SIKER_CEL = '/studio/';

export type MeghivoActionValasz =
  | { readonly kind: 'redirect'; readonly to: string }
  | { readonly kind: 'allapot'; readonly allapot: MeghivoAllapot };

/**
 * Mit tegyen az action a beváltás eredményével. Tiszta, hogy a selftest a Next NÉLKÜL mérje:
 * hiba ⇒ állapot (átirányítás NINCS), siker ⇒ átirányítás token nélküli célra.
 */
export function meghivoActionValasz(r: { readonly ok: true } | { readonly ok: false; readonly hiba: MeghivoHiba }): MeghivoActionValasz {
  if (r.ok) return { kind: 'redirect', to: MEGHIVO_SIKER_CEL };
  return { kind: 'allapot', allapot: { hiba: r.hiba } };
}
