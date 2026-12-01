#!/usr/bin/env node
// NAV-DOKUMENTUM KAPU — a `src/lib/nav/*.test.ts` selftestek.
//
// Tézis: `openspec/changes/menu-and-page-lifecycle/` 1.3–1.4, 2.6.
//
// Miért külön kapu, és nem a `check:sitemap` alá: a `check:sitemap` a FA és a
// NYILVÁNTARTÁS fedését méri (hét szabály, route-szinten). Ez a menü ALAKJÁT és a
// menü-műveleteket méri, ami külön réteg, és külön is kell tudni futtatni.
// A két forrás EGYEZÉSÉT viszont a `check:sitemap` R8 tartja — ott van a helye,
// mert az a szabály mulandó: a tömb kivezetésével magától kikopik.
//
// ⚠ AZ ÜRES HALMAZ NEM ZÖLD. Ha egyetlen selftest sem található, ez a kapu BUKIK,
// nem hallgat — ugyanaz az elv, mint a `check:content-store`-nál.

import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = join(ROOT, 'src', 'lib', 'nav');
const TAG = '[check:nav]';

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
  error(`A ${DIR} nem olvasható — a nav-réteg még nem létezik?`);
  process.exit(1);
}

if (tests.length === 0) {
  error('Egyetlen selftest sem található a src/lib/nav/ alatt — a kapu nem mérne semmit.');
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
  error(`A nav selftestjei BUKTAK (${failed} hiba).`);
  process.stdout.write(run.stdout ?? '');
  process.stderr.write(run.stderr ?? '');
  process.exit(1);
}

info(`selftest zöld — ${passed} állítás, ${tests.length} fájl`);
