#!/usr/bin/env node
// LAP-ÉLETCIKLUS KAPU — a `src/lib/pages/*.test.ts` selftestek.
//
// Tézis: `openspec/changes/menu-and-page-lifecycle/` 3. csoport.
//
// Miért külön kapu, és nem a `check:nav` alá: a nav-réteg a MENÜ alakját méri, ez
// a LAP életciklusát (terv/megerősítés, klónozás, közzététel, nyelvi változat).
// Két külön réteg, két külön növekvő selftest-halmaz — és külön is kell tudni
// futtatni, amikor az egyikben dolgozol.
//
// ⚠ AZ ÜRES HALMAZ NEM ZÖLD. Ha egyetlen selftest sem található, ez a kapu BUKIK,
// nem hallgat — ugyanaz az elv, mint a `check:content-store`-nál.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { KIMENET as UTAK_FAJL, kodbeliUtak, sorosit } from './statikus-utak.mjs';
import { routeHosted } from './route-hosted.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = join(ROOT, 'src', 'lib', 'pages');
const TAG = '[check:pages]';

const info = (m) => console.log(`${TAG} INFO ${m}`);
const error = (m) => console.error(`${TAG} ERROR ${m}`);

// ── 0. Node-verzió. A type-stripping 22.18+ kell, és a PATH-on v18 ülhet. ────
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  error(`Ehhez a kapuhoz Node >= 22.18 kell (type-stripping), a futó: ${process.versions.node}.`);
  error(`Javítás:  export PATH="$HOME/.nvm/versions/node/v24.15.0/bin:$PATH"`);
  process.exit(1);
}

let tests = [];
try {
  tests = readdirSync(DIR)
    .filter((f) => f.endsWith('.test.ts'))
    .sort()
    .map((f) => join(DIR, f));
} catch {
  error(`A ${DIR} nem olvasható — a lap-réteg még nem létezik?`);
  process.exit(1);
}

if (tests.length === 0) {
  error('Egyetlen selftest sem található a src/lib/pages/ alatt — a kapu nem mérne semmit.');
  process.exit(1);
}

// ⚠ TAP-riporter, nem az alapértelmezett: a `# pass N` sor szerződés, a `spec`
// riporter kimenete verzióról verzióra mozdulhat. Enélkül a darabszám némán NaN
// lenne, és a kapu hazudna a saját lefedettségéről.
const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...tests], {
  cwd: ROOT,
  encoding: 'utf8',
});
const passed = Number(/^# pass (\d+)$/m.exec(run.stdout ?? '')?.[1] ?? NaN);
const failed = Number(/^# fail (\d+)$/m.exec(run.stdout ?? '')?.[1] ?? NaN);

if (Number.isNaN(passed)) {
  error('A selftest-riport nem értelmezhető: nincs "# pass N" sor a TAP kimenetben.');
  error(`Ez NEM zöld — a kapu nem tudja, futott-e bármi. Node: ${process.versions.node}`);
  process.stdout.write(run.stdout ?? '');
  process.exit(1);
}
if (run.status !== 0) {
  error(`A lap-életciklus selftestjei BUKTAK (${failed} hiba).`);
  process.stdout.write(run.stdout ?? '');
  process.stderr.write(run.stderr ?? '');
  process.exit(1);
}

info(`selftest zöld — ${passed} állítás, ${tests.length} fájl`);

// ── ÚT-ÜTKÖZÉS: tárbeli lap × statikus route — `store-page-catch-all` 2.4, D1 ────────────
//
// A tár lapjait a `[locale]/[...rest]` rendereli, a legalacsonyabb elsőbbséggel. Ha egy tárbeli
// dokumentum útja egy STATIKUS route-éval egyezik, a statikus nyer, és a dokumentum NÉMÁN
// árnyékolva marad: a Studióban szerkeszthető, a látogató soha nem látja. Név szerint bukik.
// A bejárás a `statikus-utak.mjs`-é — ugyanaz a forrás, amiből a Studio út-őre futásidőben dönt.
const kodbeli = kodbeliUtak();
const statikus = new Set(kodbeli.statikus);

// ⚠ A GENERÁLT LISTA FRISSESSÉGE (`studio-page-create` 1.1). Ha egy új kódbeli route után a
// fájl nem frissül, a Studio olyan tár-lapot engedne létrehozni, amit az új route árnyékol.
let generalt = '';
try {
  generalt = readFileSync(UTAK_FAJL, 'utf8').replace(/\r\n/g, '\n');
} catch {
  error(`A ${UTAK_FAJL} hiányzik. Javítás: npm run pages:utak`);
  process.exit(1);
}
if (generalt !== sorosit(kodbeli)) {
  error(`ELAVULT a kódbeli route-lista (${UTAK_FAJL}) — a src/app fa változott. Javítás: npm run pages:utak`);
  process.exit(1);
}
info(`kódbeli route-lista friss — ${kodbeli.statikus.length} statikus út, ${kodbeli.dinamikusElotagok.length} dinamikus előtag`);
// ⚠ A KÓD-ROUTE ÁLTAL RENDERELT dokumentumok (`landing` → `/`, `mcp` → `/mcp`) SZÁNDÉKOSAN
// egyeznek egy statikus route-tal: az a route OLVASSA őket. Nem ütközés — de a route-juknak
// léteznie KELL, különben a dokumentumot senki nem rendereli (`content-pages-wave3` 3.1).
const hosted = routeHosted(ROOT);
const tarKulcsok = readdirSync(join(ROOT, 'content', 'pages'))
  .map((f) => /^(.+)\.[a-z]{2}\.json$/.exec(f)?.[1])
  .filter(Boolean)
  .map((b) => b.replaceAll('__', '/'));
for (const [kulcs, ut] of hosted) {
  // A gyökeret a bejárás szándékosan kihagyja (`statikus-utak.mjs`), ezért azt a fájl méri.
  const vanRoute = ut === '/' ? existsSync(join(ROOT, 'src', 'app', '[locale]', 'page.tsx')) : statikus.has(ut);
  if (tarKulcsok.includes(kulcs) && !vanRoute) {
    error(`KÓD-ROUTE HIÁNYZIK ${ut} — a(z) "${kulcs}" dokumentumot egy route-nak kellene renderelnie, de nincs ilyen route.`);
    process.exit(1);
  }
}
const tarUtak = new Set(tarKulcsok.filter((k) => !hosted.has(k)).map((k) => `/${k}`));
// Only an EMPTY folder is a broken mirror. A one-page site whose only documents are the route-rendered ones (`/`,
// `/mcp`) has nothing that could collide — measured 2026-10-31: a client tenant after its sample page was archived.
if (tarKulcsok.length === 0) {
  error('ÜTKÖZÉS-mérés: a content/pages üres — a kapu nem mérne semmit.');
  process.exit(1);
}
if (tarUtak.size === 0) {
  info(`út-ütközés nincs — csak kód-route által renderelt dokumentum van (${tarKulcsok.length}), nincs mit ütköztetni`);
  process.exit(0);
}
const utkozik = [...tarUtak].filter((u) => statikus.has(u)).sort();
for (const u of utkozik) {
  error(`ÜTKÖZÉS ${u} — tárbeli dokumentuma VAN, de egy statikus route (src/app/[locale]${u}/page.tsx) árnyékolja; a látogató soha nem látja.`);
}
if (utkozik.length > 0) process.exit(1);
info(`út-ütközés nincs — ${tarUtak.size} tárbeli út, ${statikus.size} statikus route`);
