#!/usr/bin/env node
/**
 * check:upstream — a mag érintetlensége a fogyasztó repóban (studio-packaging D6, hosted-tenants 2.4).
 *
 * Minden mag-tulajdonú fájl (a `tulajdon.json` `mag` + `magEgyeb`, a `kivetMag`, a `generaltFajlok` és a
 * `package.json` nélkül — PONTOSAN a `scripts/studio-core/kiemel.mjs` választása) bájtra egyezik az
 * utoljára beolvasztott studio-core-kiadással — a KIADÁS pillanatában (hosted-tenants D17): a mag a
 * referencia-bérlő repójában fejlődik, és minden www-kiadás előtt kiemelés → `vX.Y.Z` → merge. Ezért ez a kapu a
 * dev → master lépést és a kiadást kapuzza, nem a mindennapi `npm run check`-et.
 *
 *   node scripts/check-upstream.mjs [--tag vX.Y.Z]
 *
 * A tag alapból a HEAD-ből elérhető legutóbbi `v*` tag (a `git merge -s ours vX.Y.Z` után ez a kiadás).
 *
 * Hibák:
 * - `ERROR U0`         nincs beolvasztott studio-core-tag a HEAD történetében
 * - `ERROR U1 <fájl>`  a mag-fájl eltér a kiadástól / a kiadásban nincs / a munkafából hiányzik
 * - `ERROR U2`         a `merge.ours.driver` nincs beállítva — a bérlő-utak egy merge-ben felülíródnának
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { globRe } from './env-leltar.mjs';

// A címke futáskor áll össze: a szögletes zárójelbe tett „név:érték” literál a Tailwind automatikus
// forrás-felderítésének tetszőleges-tulajdonság osztálya, és szemét-szabályt tenne a bérlő CSS-ébe
// (mérve 2026-10-04: check:azonossag 1 eltérés / 133 erőforrás, a CSS-ben).
const TAG = `[${'check:upstream'}]`;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const probal = (...a) => {
  try {
    return git(...a);
  } catch {
    return null;
  }
};

let hibak = 0;
const hiba = (kod, uzenet) => {
  hibak++;
  console.error(`${TAG} ERROR ${kod} ${uzenet}`);
};

// ── U2: a merge-driver ───────────────────────────────────────────────────────────────────
if (probal('config', 'merge.ours.driver') !== 'true') {
  hiba('U2', 'a merge.ours.driver nincs beállítva — futtasd: git config merge.ours.driver true (a bérlő-utak egy studio-core-merge-ben felülíródnának)');
}

// ── a kiadás ─────────────────────────────────────────────────────────────────────────────
const ai = process.argv.indexOf('--tag');
const tag = ai > 0 ? process.argv[ai + 1] : probal('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*', 'HEAD');
if (!tag || !probal('rev-parse', '--verify', '-q', `${tag}^{commit}`)) {
  hiba('U0', `nincs beolvasztott studio-core-tag a HEAD történetében${tag ? ` (${tag} nem létezik)` : ''} — git fetch upstream --tags && git merge vX.Y.Z`);
  console.error(`${TAG} ✗ ${hibak} hiba`);
  process.exit(1);
}

// ── U1: a mag-fájlok, a kiemelés választásával ───────────────────────────────────────────
const tulajdon = JSON.parse(readFileSync(join(ROOT, 'tulajdon.json'), 'utf8'));
const magRe = [...tulajdon.mag, ...tulajdon.magEgyeb].map(globRe);
const kivetRe = (tulajdon.kivetMag ?? []).map((k) => globRe(k.glob));
const generalt = new Set(tulajdon.generaltFajlok ?? []);
const magE = (f) => magRe.some((r) => r.test(f)) && !kivetRe.some((r) => r.test(f)) && !generalt.has(f) && f !== 'package.json';

const helyi = git('ls-files').split('\n').filter((f) => f && magE(f));
const kiadas = new Map(
  git('ls-tree', '-r', tag)
    .split('\n')
    .filter(Boolean)
    .map((sor) => {
      const [meta, ut] = sor.split('\t');
      return [ut, meta.split(' ')[2]];
    }),
);

for (const f of helyi) {
  const ut = join(ROOT, f);
  if (!existsSync(ut)) {
    hiba('U1', `${f}: a munkafából hiányzik (a ${tag} hordozza)`);
    continue;
  }
  const varas = kiadas.get(f);
  if (!varas) {
    hiba('U1', `${f}: mag-fájl, de a ${tag} nem hordozza — vágj kiadást: node scripts/studio-core/kiemel.mjs --elozo …, majd git merge vX.Y.Z`);
    continue;
  }
  if (git('hash-object', '--', f) !== varas) hiba('U1', `${f}: eltér a ${tag}-tól — a mag-változás még nincs kiadva: kiemelés --elozo → vX.Y.Z → git merge (git diff ${tag} -- ${f})`);
}
// A kiadás mag-fájlja, amit a fogyasztó törölt.
const helyiSet = new Set(helyi);
for (const f of kiadas.keys()) if (magE(f) && !helyiSet.has(f)) hiba('U1', `${f}: a ${tag} hordozza, a fogyasztóból hiányzik`);

if (hibak) {
  console.error(`${TAG} ✗ ${hibak} hiba (kiadás: ${tag})`);
  process.exit(1);
}
console.log(`${TAG} ✓ ${helyi.length} mag-fájl bájtra a ${tag} szerint; merge.ours.driver beállítva`);
