import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { VoiceLista } from './voice.ts';

/**
 * A SZÓLISTÁK OLVASÁSA A MUNKAMAPPÁBÓL — `studio-native-articles` 4.2.
 *
 * A motor (`voice.ts`) paraméterben kapja a listákat; ez a modul az, ami TUDJA, hol
 * vannak. A kettő azért áll külön, hogy a motort egy kitalált listával lehessen mérni —
 * egy motor, amit csak a valódi adatán lehet tesztelni, a saját adatát is „bizonyítja".
 *
 * ## ⚠⚠ A HIÁNYZÓ KÖNYVTÁR DOB, nem üres listát ad
 *
 * Ugyanaz az elv, mint a nav-dokumentumnál (`lib/nav/nav-read.ts`): egy üres lista
 * csendben ZÖLD kaput adna. A hangnem-mérés ilyenkor nem „elnéző" lenne, hanem NEM
 * LÉTEZNE — és kívülről a kettő pontosan egyformán néz ki.
 *
 * ## ⚠ ÉS EZÉRT KELL A `next.config.ts`-BE IS EGY SOR
 *
 * A `cikk_audit` tool FUTÁSIDŐBEN hív ide, szerver-környezetben. A Next a függvény-csomagba
 * csak azt teszi bele, amit a fordító lát — egy `process.cwd()`-ből olvasott adatfájlt nem
 * lát. Ezért áll a `voice/` az `outputFileTracingIncludes`-ban; enélkül a kapu LOKÁLISAN
 * zöld, ÉLESBEN pedig dobna. A kettő összetartozását a `voice.test.ts` méri, nem a
 * fegyelem.
 */

/** Ahol a listák állnak. ⚠ A teszt ezt írja felül — a valódi listák a repó `voice/`-ában. */
export function voiceDir(): string {
  return process.env.STUDIO_VOICE_PATH ?? join(process.cwd(), 'voice');
}

/**
 * Egy lista-fájl feldolgozása.
 *
 * ⚠ A `#`-os sor MEGJEGYZÉS, és ez nem kényelmi funkció: a lista minden során ott KELLENE
 * álljon, miért került fel. Ha a formátum nem engedne megjegyzést, az indok egy másik
 * fájlba kerülne — és ott avulna el.
 */
export function parseVoiceLista(kategoria: string, tartalom: string): VoiceLista {
  const kifejezesek = tartalom
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s !== '' && !s.startsWith('#'))
    // ⚠ Kisbetűsítve TÁROLJUK, hogy az azonosság egyértelmű legyen; az illesztés maga
    // amúgy is kis-nagybetű-érzéketlen (`voice.ts`).
    .map((s) => s.toLowerCase());
  // Ismétlődés kiszűrve, a SORREND megtartásával — a duplikátum két azonos megállapítást
  // adna ugyanarra a fordulatra.
  return { kategoria, kifejezesek: [...new Set(kifejezesek)] };
}

/**
 * A `voice/` könyvtár minden `.txt`-je, ábécésorrendben.
 *
 * ⚠ A KATEGÓRIÁK IS ADATOK: a lista a KÖNYVTÁRBÓL jön, nem egy beégetett
 * kategória-felsorolásból. Egy új `voice/<valami>.txt` ettől attól kezdve mér — kód nélkül.
 */
export function readVoiceListak(dir: string = voiceDir()): readonly VoiceLista[] {
  let fajlok: string[];
  try {
    fajlok = readdirSync(dir).filter((f) => f.endsWith('.txt')).sort();
  } catch (err) {
    throw new Error(
      `[voice] the word lists cannot be read: ${dir} (${(err as Error).message}). ` +
        'This THROWS instead of returning an empty list: a silent empty list would show a green tone check ' +
        'although nothing was measured. ' +
        'If the working directory is not the repo root, set STUDIO_VOICE_PATH=<path>.',
    );
  }

  const listak = fajlok.map((f) => parseVoiceLista(f.replace(/\.txt$/, ''), readFileSync(join(dir, f), 'utf8')));
  const osszes = listak.reduce((n, l) => n + l.kifejezesek.length, 0);
  if (osszes === 0) {
    throw new Error(
      `[voice] the word lists are EMPTY (${dir}, ${fajlok.length} files). This is the same fault ` +
        'as a missing directory: the gate would show green without measuring.',
    );
  }
  return listak;
}
