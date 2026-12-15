/**
 * A MEZŐ-KERETEK KAPUJA — `hosted-tenants` 3.4 (a referencia-termék `check-tartalmi-iranymutatas` mintájára).
 *
 *   npm run check:iranymutatas                 # mér; az ÚJ lelet piros
 *   npm run check:iranymutatas -- --baseline   # a bázis SZŰKÍTÉSE: csak elvesz, ami már nem áll fenn
 *
 * Minden publikált lap-dokumentum (`content/pages/*.json`, a tár tükre) minden keretes mezőjét a
 * bérlő keret-táblájával (`src/tenant/tartalmi-iranymutatas.ts`) méri, a mag mérőjével
 * (`src/lib/tartalmi-iranymutatas.ts` → `lapLeletei`).
 *
 * A bázis (`src/tenant/tartalmi-iranymutatas-alap.json`, bérlő-adat) a MÁR ISMERT leleteket sorolja;
 * a kapu csak az újra piros. A bázis CSAK FOGYHAT: a `--baseline` mód kizárólag elvesz belőle, és egy
 * elavult bázis-sor (ami már nem lelet) maga is piros — különben a javítás nyoma eltűnne, és a hely
 * csendben újra elromolhatna. Mérve 2026-10-04: a mai tartalmon 0 lelet, tehát a bázis üres.
 *
 * Kimenet:
 *   `ERROR I1 <dokumentum> <blokk-id>/<mező> <szabály> <mért>/<határ>`  új lelet (nincs a bázisban)
 *   `ERROR I2 <kulcs>`                                                a bázis-sor már nem lelet — szűkíts
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { lapLeletei } from '../src/lib/tartalmi-iranymutatas.ts';
import { berloIranymutatasTabla } from '../src/lib/tartalmi-iranymutatas-berlo.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const LAPOK = join(ROOT, 'content', 'pages');
const BAZIS = join(ROOT, 'src', 'tenant', 'tartalmi-iranymutatas-alap.json');
// ⚠ A címke darabokból áll: a Tailwind a `scripts/`-et is olvassa (l. check-mag.mjs).
const TAG = `[${'check'}:iranymutatas]`;
const szukit = process.argv.includes('--baseline');

const tabla = berloIranymutatasTabla();
const kulcs = (dok, l) => `${dok}#${l.blokkId}/${l.mezo}:${l.szabaly}`;

const leletek = new Map();
let mezoSzam = 0;
let dokSzam = 0;
for (const f of readdirSync(LAPOK).filter((x) => x.endsWith('.json')).sort()) {
  const lap = JSON.parse(readFileSync(join(LAPOK, f), 'utf8'));
  const r = lapLeletei(tabla, lap);
  dokSzam++;
  mezoSzam += r.mezoSzam;
  for (const l of r.leletek) leletek.set(kulcs(f, l), { dok: f, ...l });
}

const bazis = existsSync(BAZIS) ? JSON.parse(readFileSync(BAZIS, 'utf8')) : { leletek: [] };
const bazisKulcsok = new Set(bazis.leletek);

if (szukit) {
  const marad = bazis.leletek.filter((k) => leletek.has(k));
  writeFileSync(BAZIS, `${JSON.stringify({ ...bazis, leletek: marad }, null, 2)}\n`);
  console.log(`${TAG} INFO bázis szűkítve: ${bazis.leletek.length} → ${marad.length} (hozzá nem ad)`);
  process.exit(0);
}

let hibak = 0;
for (const [k, l] of leletek) {
  if (bazisKulcsok.has(k)) continue;
  console.error(`ERROR I1 ${l.dok} ${l.blokkId}/${l.mezo} ${l.szabaly} ${l.mert}/${l.hatar}`);
  hibak++;
}
for (const k of bazisKulcsok) {
  if (leletek.has(k)) continue;
  console.error(`ERROR I2 ${k}: a bázis-sor már nem lelet — futtasd: npm run check:iranymutatas -- --baseline`);
  hibak++;
}

if (hibak > 0) {
  console.error(`${TAG} ${hibak} hiba — ${dokSzam} dokumentum, ${mezoSzam} keretes mező`);
  process.exit(1);
}
console.log(
  `${TAG} INFO a mező-keretek tartanak: ${dokSzam} dokumentum, ${mezoSzam} keretes mező, ${leletek.size} lelet (mind a bázisban: ${bazisKulcsok.size})`,
);
