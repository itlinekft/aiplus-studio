/**
 * A TARTALOM-ÍRÓ ÚT HATÓKÖRE — `studio-editor-identity` 1.5, D2.
 *
 * ## ⚠⚠ EZ AZ EGYETLEN DOLOG, AMI A SZEREP-EMELÉST MEGAKADÁLYOZZA
 *
 * A szerkesztő-tár (`editors.json`) UGYANABBAN a tartalom-tárban él, ahol a lapok —
 * tulajdonosi döntés, 2026-09-24. A döntés azon áll, hogy a `content.write` képesség
 * NEM ér el odáig.
 *
 * A támadás egyetlen lépés: egy `content.write` képességű alany a szerkesztő-tár
 * kulcsára ír, és a saját szerepét `admin`-ra emeli. Ekkor a szerep→képesség tábla
 * ÖNMAGÁT nem védi — a jogosultsági modell a tartalom egy darabja lenne.
 *
 * ⚠ A referenciában ez a védelem NINCS MEG. Ott az `editors.json` szintén
 * gyökér-dokumentum a tartalom-tárban, és a change kockázat-listája a tár
 * LÁTHATÓSÁGÁT és a hash-erősséget tárgyalja — az eszkalációt nem. A privát
 * láthatóság a nyilvánosság ellen véd; ez ellen nem.
 *
 * ## Miért a KULCSBAN, és nem a hívók fegyelmében
 *
 * Egy szabály, amit minden hívónak be kell tartania, annyit ér, amennyit a legutolsó
 * hívó. Itt a tiltás az ellenőrzésben él: aki a tartalom-író úton ír, ezen átmegy.
 *
 * ## FAIL-CLOSED normalizálás
 *
 * A tiltás akkor is fogjon, ha a kulcs kerülőúton írja le ugyanazt: `./editors.json`,
 * `pages/../editors.json`, vezető `/`, hátsó szóköz, `\` elválasztó, eltérő
 * kis/nagybetű, eltérő Unicode-normálforma. ⚠ A kis/nagybetű-érzéketlen egyezés
 * SZÁNDÉKOSAN túl-tilt: egy `Editors.json` nevű TARTALMI dokumentum elutasítása
 * kellemetlenség, egy case-insensitive fájlrendszeren átcsúszó írás viszont a modell
 * bukása.
 */

import { PLUGIN_VERZIO_UT } from './plugin-marker.ts';

/** The auto-connect setting's key (`studio-auto-connect` D4). Declared here so this module imports nothing from the writer. */
const AUTO_CONNECT_KEY = 'studio/auto-connect.json';

/**
 * A szerkesztő-tár kulcsa a tár gyökerében.
 *
 * ⚠ Ez a tár-gyökérhez képest értendő (a `git` backend `root`-ja alatt), ugyanúgy, mint
 * a `nav.hu.json` és a `pages/*`.
 */
export const EDITORS_KEY = 'editors.json';

/**
 * The keys DENIED on the content write path:
 * - the editor store (`editors.json`), above;
 * - the auto-connect setting (`studio/auto-connect.json`, `studio-auto-connect` D4): it names the Claude issuers whose
 *   assertions sign an editor in, so a content write that set it could trust an issuer of its choice. Only the admin's
 *   own path (`auto-connect.ts`, `editors.manage`) writes it;
 * - the plugin marker (`studio/plugin.json`): its `path: "shared"` turns the article gate's named-client
 *   warning into a refusal, so a content write that rewrote or deleted it would silently weaken the gate. Only the
 *   provisioner writes it, in the content repo (`plugin-path`), and its watch reports a marker that drifted from the ledger.
 */
const CONTENT_WRITE_DENIED: readonly string[] = [EDITORS_KEY, PLUGIN_VERZIO_UT, AUTO_CONNECT_KEY];

/**
 * Kulcs → összehasonlítható alak.
 *
 * ⚠ A `..` feloldása FONTOS, és nem kozmetika: `pages/../editors.json` ugyanaz a fájl,
 * de nyersen összehasonlítva nem egyezne. Ha a feloldás a gyökér FÖLÉ lépne, a kulcs
 * eleve érvénytelen — azt is tiltjuk.
 */
export function normalizeStoreKey(raw: string): string {
  const unified = raw.normalize('NFC').trim().replace(/\\/g, '/');
  const segments: string[] = [];
  let escaped = false;

  for (const part of unified.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (segments.pop() === undefined) escaped = true;
      continue;
    }
    segments.push(part);
  }

  // A gyökér fölé lépő kulcs nem oldódik fel értelmesen. Megjelöljük, hogy a hívó
  // NE tudja véletlenül egy ártalmatlan relatív útként olvasni.
  return (escaped ? '\u0000escaped/' : '') + segments.join('/').toLowerCase();
}

/** Tiltott-e ez a kulcs a TARTALOM-író úton? */
export function isDeniedForContentWrite(key: string): boolean {
  const normalized = normalizeStoreKey(key);
  return CONTENT_WRITE_DENIED.some((denied) => normalizeStoreKey(denied) === normalized);
}

/**
 * Hiba, ha a tartalom-író út a szerkesztő-tárat érintené.
 *
 * ⚠ A hibaüzenet megnevezi a kilábalást: a szerkesztő-tár `editors.manage` képességgel,
 * a saját útján írható. Egy puszta „tiltva" a hívót találgatásra kényszerítené.
 */
export class ContentScopeError extends Error {
  readonly deniedPaths: readonly string[];

  constructor(deniedPaths: readonly string[]) {
    super(
      `[studio] the content write path may not write these keys: ${deniedPaths.join(', ')}. ` +
        'The editor store changes only through its own path, with the "editors.manage" capability — ' +
        'otherwise a content operation could raise a role. The auto-connect setting (studio/auto-connect.json) changes ' +
        "only through its own admin path (editors.manage). The plugin marker (studio/plugin.json) is written only by " +
        "the operator's provisioner (`plugin-path`).",
    );
    this.name = 'ContentScopeError';
    this.deniedPaths = deniedPaths;
  }
}

/**
 * A tartalom-író út KAPUJA. Minden `commit()` előtt ezen megy át az írás-lista.
 *
 * ⚠ A `dependentPaths` is ide tartozik: egy tartalom-írás nem HIVATKOZHAT horgonyként
 * a szerkesztő-tárra. Nem írná, de a tár-fej mozgásával versenyezve befolyásolhatná,
 * mikor bukik egy szerkesztő-művelet — és ez a szerkesztő-tár felőli oldalcsatorna.
 */
export function assertContentWriteScope(paths: readonly string[]): void {
  const denied = paths.filter((p) => isDeniedForContentWrite(p));
  if (denied.length > 0) throw new ContentScopeError(denied);
}
