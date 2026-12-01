/**
 * A `check:upstream` MUTÁCIÓS BIZONYÍTÁSA — `hosted-tenants` 2.4 (`.claude/rules/mutation-proof.md`).
 *
 *   node scripts/check-upstream-mutacio.mjs
 *
 * Minden mutáció a CÉLZOTT hibasorra illeszt (`ERROR U<n> …`), nem a kilépési kódra; az alkalmazást
 * ellenőrzi; a végén visszaállít, és egy zöld futás igazolja. A git-beállítást NEM írja (a worktree-k
 * közös config-ja): az U2-t a folyamat saját környezetében (`GIT_CONFIG_*`) írja felül.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const MAG = 'src/lib/site-map.ts';
// A címke futáskor áll össze (l. check-upstream.mjs: a zárójeles „név:érték” literál Tailwind-osztály lenne).
const C = `[${'check:upstream'}] ERROR`;
const TOROLT = 'src/lib/blocks/types.ts';

function futtat(arg = [], env = {}) {
  try {
    const ki = execFileSync('node', [join(ROOT, 'scripts/check-upstream.mjs'), ...arg], {
      cwd: ROOT, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, ...env },
    });
    return { kod: 0, ki };
  } catch (h) {
    return { kod: h.status, ki: `${h.stdout ?? ''}${h.stderr ?? ''}` };
  }
}

let rossz = 0;
const nez = (nev, r, celzott) => {
  const sor = r.ki.split('\n').find((s) => s.startsWith(celzott));
  if (r.kod === 1 && sor) console.log(`✓ ${nev}: ${sor}`);
  else {
    rossz++;
    console.log(`✗ ${nev}: a célzott sor (${celzott}…) NEM jelent meg (kód ${r.kod})\n${r.ki}`);
  }
};

const elotte = futtat();
if (elotte.kod !== 0) {
  console.log(`✗ a kiinduló állapot nem zöld — a mutáció így nem mérne semmit:\n${elotte.ki}`);
  process.exit(1);
}

// U1/a: egy mag-fájl sora helyben módosítva.
const eredeti = readFileSync(join(ROOT, MAG), 'utf8');
try {
  const uj = `${eredeti}// helyi mag-javítás\n`;
  if (uj === eredeti) throw new Error('a mutáció nem alkalmazódott');
  writeFileSync(join(ROOT, MAG), uj);
  nez('U1 — mag-fájl helyben módosítva', futtat(), `${C} U1 ${MAG}: eltér`);
} finally {
  writeFileSync(join(ROOT, MAG), eredeti);
}

// U1/b: egy mag-fájl a munkafából eltűnt.
const felre = join(ROOT, `${TOROLT}.mutacio`);
try {
  renameSync(join(ROOT, TOROLT), felre);
  if (existsSync(join(ROOT, TOROLT))) throw new Error('a mutáció nem alkalmazódott');
  nez('U1 — mag-fájl hiányzik', futtat(), `${C} U1 ${TOROLT}: a munkafából hiányzik`);
} finally {
  if (existsSync(felre)) renameSync(felre, join(ROOT, TOROLT));
}

// U2: a merge-driver nincs beállítva (csak e folyamat környezetében).
nez('U2 — merge.ours.driver hiányzik', futtat([], { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'merge.ours.driver', GIT_CONFIG_VALUE_0: 'false' }), `${C} U2`);

// U0: nem létező kiadás.
nez('U0 — nincs ilyen kiadás', futtat(['--tag', 'v999.0.0']), `${C} U0`);

const utana = futtat();
if (utana.kod === 0) console.log('✓ visszaállítva: a check:upstream zöld');
else {
  rossz++;
  console.log(`✗ a visszaállítás után sem zöld:\n${utana.ki}`);
}
console.log(rossz ? `\n${rossz} eset rossz` : '\nminden eset rendben');
process.exit(rossz ? 1 : 0);
