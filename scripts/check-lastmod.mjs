#!/usr/bin/env node
/**
 * check:lastmod — a sitemap-dátumok manifestjének FRISSESSÉG-kapuja.
 *
 * MIÉRT KAPU. A `src/data/lastmod.generated.json` commitolt adat: a build már
 * csak azt olvassa (l. src/lib/lastModified.ts). Egy commitolt dátumfájl
 * elavul, és elavulva CSENDBEN hazudik — a sitemap régi dátumot állít egy ma
 * átírt lapról, és a keresőnek pont azt mondja, hogy ne jöjjön vissza. Ez
 * rosszabb, mint a hiányzó mező, amit lecserélt. Ezért kapu, nem konvenció.
 *
 * PISZKOS MUNKAFÁN CSAK FIGYELMEZTET, és ez nem lazaság. Munka közben a fa
 * szinte mindig piszkos, és a még nem commitolt változásnak nincs commit-
 * dátuma, amit tükrözni lehetne — a `git log -1` a commit ELŐTTI állapotot
 * látja. Hibát csak TISZTA fán adunk, ahol az elavulás valódi és javítható:
 * `npm run lastmod`, majd a manifest commitolása.
 *
 * Sekély klónon (Vercel) KIHAGYJA magát: ott nincs fájl-történet, amiből mérni
 * lehetne, és egy kapu, ami a saját környezetét nem tudja megmérni, nem
 * blokkolhat. A frissesség garanciája a fejlesztő gépén és a CI-ban dől el.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const log = (level, msg) => console.log(`[check:lastmod] ${level} ${msg}`);

function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) return null;
  return r.stdout.trim();
}

const shallow = git(['rev-parse', '--is-shallow-repository']);
if (shallow === null) {
  log('INFO', 'nincs git — kihagyva (a manifest a commitolt állapotból él)');
  process.exit(0);
}
if (shallow !== 'false') {
  log('INFO', 'sekély klón — kihagyva (itt nincs fájl-történet, amiből mérni lehetne)');
  process.exit(0);
}

const dirty = (git(['status', '--porcelain']) ?? '') !== '';

const run = spawnSync('node', [join(ROOT, 'scripts/lastmod-manifest.mjs'), '--check'], {
  cwd: ROOT,
  encoding: 'utf8',
});
process.stdout.write(run.stdout ?? '');
process.stderr.write(run.stderr ?? '');

if (run.status === 0) process.exit(0);

if (dirty) {
  log('WARN', 'a manifest elavult, DE a munkafa piszkos — a még nem commitolt');
  log('WARN', 'változásnak nincs commit-dátuma. Commitold, majd: npm run lastmod');
  process.exit(0);
}

log('ERROR', 'a manifest elavult tiszta munkafán. Javítás: npm run lastmod && git add -A && git commit');
process.exit(1);
