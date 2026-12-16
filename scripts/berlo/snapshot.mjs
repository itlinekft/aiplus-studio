#!/usr/bin/env node
/**
 * A LOCAL CONTENT SNAPSHOT for developing a tenant without its store credentials — `tenant-extension-points`,
 * task 3.9 (D3): so that anyone can develop against a tenant locally.
 *
 *   npm run tenant:snapshot -- --tar <the content repo: a local path, a git URL, or a .zip of it>
 *   npm run studio:dev                       # a throwaway Studio store seeded from it
 *
 * What it does:
 *   1. Gets the content repo: a directory is read in place (never written); a git URL is cloned shallow into a
 *      temporary directory; a .zip is unpacked into a fresh, empty temporary directory (untrusted data: nothing
 *      in it is executed). The store root is the directory that holds `content/` (a zip's top folder is fine).
 *   2. Copies ONLY the allow-listed trees (`SNAPSHOT_FAK`: what the site serves, the company data and the copy
 *      rules) into `.set/berlo-snapshot/content/`. `editors.json` (the editors' password hashes), drafts,
 *      archives and anything else are left behind and named in the log.
 *   3. Scans every copied file for secrets (`TITOK_MINTAK`: password hashes, private keys, API tokens). One hit
 *      refuses the whole snapshot — `ERROR S1 <file>:<line>` — and nothing reaches `content/`.
 *   4. Runs `content-sync` from the snapshot: the repo's `content/` mirror and its manifest
 *      (`src/data/content-sync.generated.json`) are refreshed, so `check:content-mirror` stays green.
 *      `studio:dev` seeds its throwaway store from `content/` plus the snapshot's non-mirrored files.
 *
 * Never sends anything anywhere and never writes into the source.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { MIRRORED, NEVER_MIRRORED } from '../content-sync.mjs';

const TAG = `[${'tenant'}:snapshot]`;
const ROOT = resolve(import.meta.dirname, '..', '..');
export const SNAPSHOT = join('.set', 'berlo-snapshot');

/** What a snapshot may carry, relative to the store's `content/`: what the site serves + company data + copy rules. */
export const SNAPSHOT_FAK = [...MIRRORED, 'ceg.json', 'szabalyok'];
/** Never, whatever the allow list says. */
export const SOHA = ['editors.json', ...NEVER_MIRRORED];

/** Secret-shaped content. A hit refuses the snapshot (S1). */
export const TITOK_MINTAK = [
  { nev: 'a password hash', re: /"hash"\s*:\s*"[^"]{16,}"|\bscrypt[:$]|\$(?:2[aby]|argon2(?:id|i|d))\$/ },
  { nev: 'a private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { nev: 'an API token', re: /\b(?:ghp_|gho_|github_pat_|glpat-|sk-ant-|sk-|xox[abp]-|re_)[A-Za-z0-9_-]{16,}|\bAKIA[0-9A-Z]{16}\b/ },
  { nev: 'a secret-named field with a value', re: /"(?:password|jelszo|secret|titok|token|apiKey|api_key|clientSecret)"\s*:\s*"[^"]{8,}"/i },
];

const alatt = (rel, fa) => rel === fa || rel.startsWith(`${fa}/`);
const posix = (p) => p.split(sep).join('/');

function fajlok(gyoker, d = gyoker) {
  if (!existsSync(d)) return [];
  return readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const ut = join(d, e.name);
    if (e.isSymbolicLink()) return []; // an untrusted archive may carry links out of itself: never followed
    return e.isDirectory() ? (e.name === '.git' ? [] : fajlok(gyoker, ut)) : [posix(relative(gyoker, ut))];
  });
}

/**
 * Pure: which files of a store's `content/` go into the snapshot, and which stay behind. `SOHA` wins over any
 * allow list, so widening `fak` later can never let `editors.json` or a draft through.
 */
export function valogat(relek, fak = SNAPSHOT_FAK) {
  const be = [];
  const kimarad = [];
  for (const r of relek) {
    if (SOHA.some((s) => alatt(r, s))) kimarad.push(r);
    else if (fak.some((f) => alatt(r, f))) be.push(r);
    else kimarad.push(r);
  }
  return { be, kimarad };
}

/** Pure: every secret-shaped line, as `ERROR S1 <file>:<line> …`. */
export function titokKeres(rel, szoveg) {
  const hibak = [];
  szoveg.split('\n').forEach((sor, i) => {
    for (const m of TITOK_MINTAK) if (m.re.test(sor)) hibak.push(`ERROR S1 ${rel}:${i + 1} looks like ${m.nev} — the snapshot is refused (remove it from the source, or report a false positive)`);
  });
  return hibak;
}

/** The store root (the directory holding `content/`) under `d`, at most two levels down; `null` if none. */
export function tarGyoker(d) {
  if (existsSync(join(d, 'content')) && statSync(join(d, 'content')).isDirectory()) return d;
  for (const e of readdirSync(d, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name === '.git') continue;
    const r = join(d, e.name);
    if (existsSync(join(r, 'content'))) return r;
  }
  return null;
}

/** On Windows, Git Bash puts GNU tar ahead of Windows' built-in bsdtar, breaking `.zip` flags. */
export const winTar = (env = process.env) => join(env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');

/** Gets the source; returns `{ gyoker, takarit, leiras }`. */
function forras(tar) {
  const tmp = () => mkdtempSync(join(tmpdir(), 'berlo-snapshot-'));
  if (/\.zip$/i.test(tar)) {
    const d = tmp();
    if (process.platform === 'win32') {
      execFileSync(winTar(), ['-xf', resolve(tar), '-C', d], { stdio: ['ignore', 'ignore', 'inherit'] });
    } else {
      execFileSync('unzip', ['-q', resolve(tar), '-d', d], { stdio: ['ignore', 'ignore', 'inherit'] });
    }
    return { gyoker: tarGyoker(d), takarit: () => rmSync(d, { recursive: true, force: true }), leiras: `zip ${tar}` };
  }
  if (/^(https?:\/\/|git@|ssh:\/\/|file:\/\/)/.test(tar) || (tar.endsWith('.git') && !existsSync(tar))) {
    const d = tmp();
    execFileSync('git', ['clone', '--quiet', '--depth', '1', tar, join(d, 'tar')], { stdio: ['ignore', 'inherit', 'inherit'] });
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: join(d, 'tar'), encoding: 'utf8' }).trim();
    return { gyoker: join(d, 'tar'), takarit: () => rmSync(d, { recursive: true, force: true }), leiras: `git ${tar} @ ${head.slice(0, 7)}` };
  }
  if (!existsSync(tar)) throw new Error(`${tar}: no such path, and not a git URL or a .zip`);
  return { gyoker: tarGyoker(resolve(tar)), takarit: () => {}, leiras: `path ${tar}` };
}

/** The snapshot itself; returns what it did. Throws on a refusal (nothing reaches the repo's `content/`). */
export function snapshot({ tar, gyoker = ROOT, sync = true, naplo = console.log }) {
  const f = forras(tar);
  try {
    if (!f.gyoker) throw new Error(`${f.leiras}: no content/ directory in it — is this the tenant's content repo?`);
    const { be, kimarad } = valogat(fajlok(join(f.gyoker, 'content')));
    const hibak = be.flatMap((r) => titokKeres(r, readFileSync(join(f.gyoker, 'content', r), 'utf8')));
    if (hibak.length) {
      const e = new Error(hibak.join('\n'));
      e.hibak = hibak;
      throw e;
    }
    const cel = join(gyoker, SNAPSHOT);
    rmSync(cel, { recursive: true, force: true });
    for (const r of be) {
      mkdirSync(dirname(join(cel, 'content', r)), { recursive: true });
      copyFileSync(join(f.gyoker, 'content', r), join(cel, 'content', r));
    }
    writeFileSync(join(cel, 'forras.json'), `${JSON.stringify({ forras: f.leiras, fajlok: be.length, kimaradt: kimarad }, null, 2)}\n`);
    naplo(`${TAG} INFO ${be.length} file(s) from ${f.leiras} → ${SNAPSHOT}/content`);
    if (kimarad.length) naplo(`${TAG} INFO left behind (${kimarad.length}): ${kimarad.slice(0, 12).join(', ')}${kimarad.length > 12 ? ', …' : ''}`);
    if (sync) {
      const r = spawnSync(process.execPath, [join(gyoker, 'scripts', 'content-sync.mjs')], { cwd: gyoker, env: { ...process.env, STUDIO_CONTENT_STORE_PATH: cel }, encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`content-sync failed (exit ${r.status}):\n${r.stdout}${r.stderr}`);
      naplo(`${TAG} INFO ${r.stdout.trim().split('\n').at(-1)}`);
    }
    return { be, kimarad, cel };
  } finally {
    f.takarit();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf('--tar');
  const tar = i > 0 ? process.argv[i + 1] : undefined;
  if (!tar) {
    console.error(`${TAG} usage: npm run tenant:snapshot -- --tar <content repo path | git URL | .zip>`);
    process.exit(2);
  }
  try {
    snapshot({ tar });
    console.log(`${TAG} INFO done — next: npm run studio:dev (a throwaway store from content/ and ${SNAPSHOT})`);
  } catch (e) {
    console.error(e.hibak ? e.message : `${TAG} ERROR ${e.message}`);
    if (e.hibak) console.error(`${TAG} ERROR ${e.hibak.length} secret-shaped line(s) — nothing was written`);
    process.exit(1);
  }
}
