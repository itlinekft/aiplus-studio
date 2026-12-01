import { getMessages } from 'next-intl/server';

// Mi megy át a KLIENSRE az i18n-katalógusból — és mi nem.
//
// ⚠ A HIBA, AMIT EZ JAVÍT (MÉRVE 2026-08-29, publikálás előtti ellenőrzésen).
// A `<NextIntlClientProvider>` `messages` prop NÉLKÜL futott, ami a next-intl
// v4-ben azt jelenti, hogy a TELJES katalógust átörökli a szerver-kontextusból
// és beleszerializálja a kliens-payloadba. Ettől minden lap HTML-je vitte mind
// a 30 namespace-t, 41,8 KB-ot — köztük olyanokat, amiknek a saját lapja
// SZÁNDÉKOSAN `index: false`, mert jóváhagyásra vár:
//
//   · az esettanulmány-névtér — nevesített ügyfél-esettanulmány, teljes szöveggel
//   · `mondayDashboard`, `emailOrderIntake`, `setPage`, `slop`, `services`
//
// A `noindex` a LAPOT védi, a stringeket nem: azok a főoldal, az /oktatas és
// minden más indexelhető lap forrásában ott álltak. A 00-dontesek.md §7 és a
// ⚠ JAVÍTVA 2026-09-24: a brief §13.5-ét FELÜLÍRTA a 2026-08-27 esti döntés — megbízót
// EGYÁLTALÁN nem nevezünk meg (`docs/knowledge/megoldas-agak.md`). A szabály így
// némán sérült — nem a láthatóság szintjén, hanem a forráskódéban.
//
// A SZABÁLY MOSTANTÓL: a gyökér-layout csak azt adja át, ami MINDEN lapon kell
// (`nav` a fejlécnek, `error` a hibalapnak). Amelyik lapnak több kell, az a
// saját fájljában kéri — így egy új namespace nem kerül ki magától mindenhova.
//
// The gates (`studio-i18n-en` D2): `src/i18n/namespaces.test.ts` (the global list is `nav` and `error` only) and
// `tests/e2e/payload.spec.ts` · MOTION-PAYLOAD-001 (`/` and `/en` carry none of the `studio` and `mcp` keys).

import { GLOBAL_CLIENT_NAMESPACES, pickNamespaces } from './namespaces.ts';

export { GLOBAL_CLIENT_NAMESPACES, pickNamespaces };

/**
 * A kliensre szánt katalógus: a globális namespace-ek, plusz amit a hívó lap
 * kifejezetten kér.
 *
 * ⚠ A lap-specifikus namespace-t a LAP adja meg, nem a layout. A layout nem
 * tudja, melyik útvonalon jár, és egy „biztos, ami biztos" globális lista
 * pontosan az az állapot, amit ez a fájl megszüntetett.
 */
export async function clientMessages(extra: readonly string[] = []) {
  const messages = await getMessages();
  return pickNamespaces(messages, [...GLOBAL_CLIENT_NAMESPACES, ...extra]);
}
