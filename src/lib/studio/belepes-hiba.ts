/**
 * A BELÉPŐ LAP HIBAKÓDJAI — ZÁRT halmaz — `studio-password-login` 3.4, D3.
 *
 * ⚠⚠ A szerver SOHA nem tesz szabad szöveget az átirányítás URL-jébe: csak EGY kód
 * ebből a halmazból, és a lap fordítja mondattá. Egy visszatükrözött szerver-szöveg
 * reflected injection volna.
 *
 * ⚠ A lap csak SAJÁT kulcsot fogad el (`Object.hasOwn`) — egy `in`-próba a prototípus
 * kulcsait (`toString`, `constructor`) is elfogadná, és a lap egy FÜGGVÉNYT próbálna
 * kirajzolni. `studio-i18n-en` 2.2: a kód CSAK ezután térhet át a `studio.signIn.error.*`
 * kulcsra — egy URL-ből érkező `?hiba=mcp.instructions` vagy `?hiba=__proto__` nem lesz
 * kulcs, a lap az általános felületet mutatja (selftest méri).
 *
 * Külön modul, mert a `belepes/actions.ts` `'use server'` fájl: ott minden export egy
 * kliensből hívható végpont, konstanst nem exportálhat.
 *
 * `studio-i18n-en` D2: a mondat a katalógusban él (`studio.signIn.error.*`, mindkét nyelven);
 * a szerver-oldal (`resolveCopy`) a belépő lap nyelvén mondja ki.
 */
export const BELEPES_HIBAK = {
  // A magic link ágai (`api/studio/belepes/valto/route.ts`).
  'hianyzo-token': 'studio.signIn.error.hianyzo-token',
  'ervenytelen-link': 'studio.signIn.error.ervenytelen-link',
  // A jelszavas ág (`studio/belepes/actions.ts`).
  // ⚠⚠ A `nincs-belepes` SZÁNDÉKOSAN fed négy okot: ismeretlen cím · visszavont · nincs
  // jelszó · rossz jelszó. Bármelyik megkülönböztetése címlistát adna (D4).
  'nincs-belepes': 'studio.signIn.error.nincs-belepes',
  'hianyzo-mezo': 'studio.signIn.error.hianyzo-mezo',
} as const;

export type BelepesHiba = keyof typeof BELEPES_HIBAK;

/** A kód katalógus-kulcsa — `undefined`, ha a kód nem a halmaz SAJÁT eleme. */
export function belepesHibaKod(kod: unknown): (typeof BELEPES_HIBAK)[BelepesHiba] | undefined {
  if (typeof kod !== 'string' || !Object.hasOwn(BELEPES_HIBAK, kod)) return undefined;
  return BELEPES_HIBAK[kod as BelepesHiba];
}
