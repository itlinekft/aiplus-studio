/**
 * Az elérhetőségi figyelmeztetés MENÜ-JAVASLATA — `reachability-notice` 3.2.
 *
 * ⚠ Külön fájl, mert a művelet-sáv KLIENS-komponens: az `elerhetoseg.ts` a nav-dokumentumon át a
 * `node:fs`-t húzná a böngésző-csomagba (ugyanaz a hiba-osztály, amit a `nav-model.ts` fejléce mér).
 * A szerver ezt a mondatot fűzi a sikerüzenethez; a sáv erről ismeri fel, hogy a Menü panelre
 * vezető linket mutasson.
 *
 * `studio-i18n-en` D3: the sentence is a catalogue key now. The server resolves it in the UI language into the
 * success message, and the bar resolves the same key with `useTranslations` to recognise it.
 */
export const MENU_JAVASLAT_KOD = 'studio.door.reachability.menuHint';
