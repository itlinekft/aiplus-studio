/**
 * A `check:iranymutatas` MUTÁCIÓS BIZONYÍTÁSA — `hosted-tenants` 3.4 (`.claude/rules/mutation-proof.md`).
 *
 *   node --experimental-strip-types scripts/check-iranymutatas-mutacio.mjs
 *
 * Minden mutáció a CÉLZOTT hibasorra illeszt (`ERROR I1 …`, `ERROR I2 …`), nem a kilépési kódra;
 * az alkalmazást ellenőrzi; a végén visszaállít, és egy zöld futás igazolja.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const LAP = 'content/pages/ai-fejlesztes.hu.json';
const BAZIS = 'src/tenant/tartalmi-iranymutatas-alap.json';

function futtat(...arg) {
  try {
    const ki = execFileSync('node', ['--experimental-strip-types', join(ROOT, 'scripts/check-tartalmi-iranymutatas.mjs'), ...arg], {
      cwd: ROOT, encoding: 'utf8', stdio: 'pipe',
    });
    return { kod: 0, ki };
  } catch (h) {
    return { kod: h.status, ki: `${h.stdout ?? ''}${h.stderr ?? ''}` };
  }
}

/** Az első keretes (string `title`-ű) blokk címét 600 grafémára nyújtja. */
function hosszuCim(eredeti) {
  const d = JSON.parse(eredeti);
  const b = d.blocks.find((x) => x.props && typeof x.props.title === 'string');
  if (!b) throw new Error(`a minta NEM illeszkedik — nincs string title a ${LAP}-ben`);
  b.props.title = 'x'.repeat(600);
  return { szoveg: JSON.stringify(d, null, 2), celzott: `ERROR I1 ai-fejlesztes.hu.json ${b.id}/title maxKarakter 600/` };
}

let rossz = 0;
const nez = (nev, r, celzott) => {
  const sor = r.ki.split('\n').find((s) => s.startsWith(celzott));
  if (r.kod === 1 && sor) console.log(`✓ ${nev}: ${sor}`);
  else {
    console.log(`✗ ${nev}: a célzott sor (${celzott}) NEM bukott (kilépés ${r.kod})\n${r.ki.slice(-600)}`);
    rossz++;
  }
};

// I1 — új lelet a tartalomban
{
  const ut = join(ROOT, LAP);
  const eredeti = readFileSync(ut, 'utf8');
  const { szoveg, celzott } = hosszuCim(eredeti);
  if (szoveg === eredeti) throw new Error('a mutáció nem változtatott');
  writeFileSync(ut, szoveg);
  let r;
  let bazisUtana;
  try {
    r = futtat();
    // a --baseline NEM ad hozzá: az új lelet a szűkítés után sincs a bázisban
    futtat('--baseline');
    bazisUtana = JSON.parse(readFileSync(join(ROOT, BAZIS), 'utf8')).leletek;
  } finally {
    writeFileSync(ut, eredeti);
  }
  nez('I1 — túl hosszú cím a tartalomban', r, celzott);
  if (bazisUtana.length === 0) console.log('✓ a --baseline nem vette fel az új leletet (a bázis csak fogyhat)');
  else {
    console.log(`✗ a --baseline FELVETTE: ${bazisUtana.join(', ')}`);
    rossz++;
  }
}

// I2 — elavult bázis-sor
{
  const ut = join(ROOT, BAZIS);
  const eredeti = readFileSync(ut, 'utf8');
  const d = JSON.parse(eredeti);
  d.leletek = [...d.leletek, 'nincs.hu.json#b0/title:maxKarakter'];
  writeFileSync(ut, `${JSON.stringify(d, null, 2)}\n`);
  let r;
  try {
    r = futtat();
  } finally {
    writeFileSync(ut, eredeti);
  }
  nez('I2 — a bázisban olyan sor, ami már nem lelet', r, 'ERROR I2 nincs.hu.json#b0/title:maxKarakter');
}

const vissza = futtat();
if (vissza.kod === 0) console.log('✓ visszaállítva: a check:iranymutatas zöld');
else {
  console.log(`✗ a visszaállítás után nem zöld\n${vissza.ki.slice(-600)}`);
  rossz++;
}
process.exit(rossz === 0 ? 0 : 1);
