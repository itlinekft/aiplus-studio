/**
 * KAPU — A TÁR KÖNYVTÁR-KÉPÉNEK MÉRETE.
 *
 * Referencia: a referencia-oldal kód-repójának `scripts/gates/check-tar-kep-meret.mjs` kapuja.
 *
 * ## ⚠ MIÉRT VAN EZ A KAPU, ÉS MIÉRT NEM „MAJD ÉSZREVESSZÜK"
 *
 * A `git`-backend L2-je (Next Data Cache) KÖNYVTÁRANKÉNT cache-el egy „képet": a
 * könyvtár összes dokumentumát EGY bejegyzésben. A Vercel Data Cache bejegyzés-korlátja
 * **2 MB** — a fölötte lévő bejegyzés NEM kerül a cache-be.
 *
 * Ami ilyenkor történik, az a legrosszabb hibafajta: **semmi nem törik el.** Az olvasás
 * továbbra is működik, csak minden kérés végigmegy a GitHubon. A D6 mérése szerint ez
 * ~90 GitHub-hívás laponként, 5,6–6,5 s TTFB, és 500-as hiba, amikor a limit kimerül.
 * Vagyis a lap lassul és elkezd hibázni, miközben semmilyen hibaüzenet nem mondja meg,
 * MIÉRT. Ez a kapu azért van, hogy a küszöb ELŐTT szóljon, ne utána.
 *
 * ## A küszöbök, és honnan jönnek
 *
 *   1 000 000 B  FIGYELMEZTETÉS — 50 % tartalék a kihagyásig. Itt kell dönteni.
 *   1 500 000 B  BUKÁS — e fölött az L2 KIHAGYJA a képet (a szerializálás és a
 *                metaadat miatt a 2 MB-os gyártói korlátot előbb érnénk el, mint
 *                gondolnánk; a referencia ezt a 25 %-os tartalékot tartja).
 *
 * Mindkettő a referenciából, bájtra (`BUKAS_BAJT`, `FIGYELMEZTETES_BAJT`).
 *
 * ## ⚠ A KÖVETKEZŐ LÉPÉS, HA MEGSZÓLAL: NYELVENKÉNTI ALKÖNYVTÁR
 *
 * Nem véletlen ötlet — a referencia pontosan ezt tette. A referencia-tár
 * `4f9c683` (2026-09-21) a lapos `lapok/*.json`-t `lapok/{hu,en,de}/`-re bontotta,
 * miután a mérés (`meres-0.2.md`, 2026-09-14) a `lapok` képét **856 KB**-on találta 59
 * dokumentummal — vagyis ~8-10 új lapra a figyelmeztetéstől.
 *
 * Egy hosztolt bérlőn mérve 2026-09-24: **12 dokumentum, 120 KB** — a figyelmeztetés ~102
 * dokumentumnál szólalna meg. Ezért marad ma LAPOS a `pages/`, és ezért nem
 * találgatás ez: a kapu fogja megmondani, mikor változzon.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TAG = '[check:store-image]';

const info = (m) => console.log(`${TAG} INFO ${m}`);
const warn = (m) => console.warn(`${TAG} WARN ${m}`);
const error = (m) => console.error(`${TAG} ERROR ${m}`);

/** A referencia küszöbei, bájtra. */
export const FAIL_BYTES = 1_500_000;
export const WARN_BYTES = 1_000_000;

/** Nem tartalom: a `.assets` bináris, a `.history` pedig sosem kerül egy képbe. */
const EXCLUDED = new Set(['.assets', '.history', '.content-store-staging']);

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;

/**
 * Egy könyvtár képe, AHOGY AZ L2-BE MENNE.
 *
 * ⚠ A `JSON.stringify` alakja SZÁMÍT: a bájtszám nem a fájlok nyers összege, mert a
 * JSON-escape és a kulcsok is beleszámítanak. A referencián ez ~5 % különbség volt.
 */
function imageSize(dir) {
  const items = {};
  let files = 0;
  for (const name of readdirSync(dir)) {
    if (EXCLUDED.has(name)) continue;
    const full = join(dir, name);
    if (!statSync(full).isFile() || !name.endsWith('.json')) continue;
    items[name] = { text: readFileSync(full, 'utf8'), binary: false, type: 'blob' };
    files += 1;
  }
  return { bytes: Buffer.byteLength(JSON.stringify({ items }), 'utf8'), files };
}

/** A tartalom-gyökér és minden közvetlen alkönyvtára — egy kép mindegyikből. */
function directories(root) {
  const out = [root];
  for (const name of readdirSync(root)) {
    if (EXCLUDED.has(name)) continue;
    const full = join(root, name);
    if (statSync(full).isDirectory()) out.push(full);
  }
  return out;
}

const contentRoot = join(ROOT, process.env.STUDIO_CONTENT_DIR ?? 'content');

let failed = false;
let measured = 0;
for (const dir of directories(contentRoot)) {
  const { bytes, files } = imageSize(dir);
  if (files === 0) continue;
  measured += 1;
  const label = dir.slice(contentRoot.length + 1) || '(gyökér)';
  const pct = ((bytes / WARN_BYTES) * 100).toFixed(0);

  if (bytes >= FAIL_BYTES) {
    error(
      `"${label}" képe ${kb(bytes)} (${files} fájl) — a BUKÁSI küszöb ${kb(FAIL_BYTES)}. ` +
        'Az L2 ezt KIHAGYJA: az olvasás nem törik el, csak minden kérés végigmegy a ' +
        'GitHubon (~90 hívás/lap, 5,6-6,5 s TTFB, 500 a limit kimerülésekor). ' +
        'Következő lépés: NYELVENKÉNTI ALKÖNYVTÁR, ahogy a referencia tette.',
    );
    failed = true;
  } else if (bytes >= WARN_BYTES) {
    warn(
      `"${label}" képe ${kb(bytes)} (${files} fájl) — a figyelmeztetési küszöb ` +
        `${kb(WARN_BYTES)}, a bukási ${kb(FAIL_BYTES)}. ITT KELL DÖNTENI, még van tartalék. ` +
        'Következő lépés: nyelvenkénti alkönyvtár.',
    );
  } else {
    info(`"${label}": ${kb(bytes)} (${files} fájl) — a küszöb ${pct}%-a`);
  }
}

if (measured === 0) {
  error(`nincs mérhető könyvtár a tartalom-gyökér alatt: ${contentRoot}`);
  process.exit(1);
}
if (failed) process.exit(1);
info(`${measured} könyvtár-kép mérve — mind a ${kb(WARN_BYTES)} figyelmeztetési küszöb alatt`);
