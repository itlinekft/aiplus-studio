#!/usr/bin/env node
// TARTALOM-TÁR KAPU — a `src/lib/content-store/*.test.ts` selftestek.
//
// Tézis: `openspec/changes/content-store-interface/`.
//
// Miért külön kapu, és nem a `check:blocks` alá: a blokk-modell kapuja a
// `src/lib/blocks/` könyvtárra van szabva, és a lap-dokumentumokat is validálja.
// A tár más réteg — a selftest-halmaza külön nő, és külön is kell tudni futtatni.
//
// ⚠ AZ ÜRES HALMAZ NEM ZÖLD. Ha egyetlen selftest sem található, ez a kapu BUKIK,
// nem hallgat: a néma zöld pontosan az a hibaosztály, ami ellen a projekt `check:*`
// kapui születtek.

import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = join(ROOT, 'src', 'lib', 'content-store');
const TAG = '[check:content-store]';

const info = (m) => console.log(`${TAG} INFO ${m}`);
const error = (m) => console.error(`${TAG} ERROR ${m}`);

// ── 0. Node-verzió. A type-stripping 22.18+ kell, és a PATH-on v18 ül. ───────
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
  error(`A ${DIR} nem olvasható — a tár-réteg még nem létezik?`);
  process.exit(1);
}

if (tests.length === 0) {
  error('Egyetlen selftest sem található a src/lib/content-store/ alatt — a kapu nem mérne semmit.');
  process.exit(1);
}

// ⚠ TAP-riporter, nem az alapértelmezett: a `# pass N` sor szerződés, a `spec`
// riporter `ℹ pass N`-je verzióról verzióra mozdulhat. Enélkül a darabszám némán
// NaN lenne, és a kapu hazudna a saját lefedettségéről.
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
  error(`A tár selftestjei BUKTAK (${failed} hiba).`);
  process.stdout.write(run.stdout ?? '');
  process.stderr.write(run.stderr ?? '');
  process.exit(1);
}

info(`selftest zöld — ${passed} állítás, ${tests.length} fájl`);
