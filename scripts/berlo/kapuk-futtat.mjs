#!/usr/bin/env node
/**
 * THE TENANT'S GATES — `tenant-extension-points`, task 3.7 (D3).
 *
 *   node scripts/berlo/kapuk-futtat.mjs [--gyoker <repo root>]      # part of `npm run check:tenant`
 *
 * Runs every `scripts/tenant-gates/<name>.mjs` (a tenant gate: exit 0 is green) and then every
 * `scripts/tenant-gates/<name>.test.mjs` with `node --test`, from the repo root, one by one, and fails if any
 * fails. Which gates SHOULD exist is the manifest's business (`check:extensions` BV1/BV2: declared ↔ present);
 * this runner runs what is there, so a gate cannot be skipped by forgetting to declare it.
 *
 * A fresh tenant has no gate: that is a green run, said out loud (`INFO 0 tenant gates`), not a silent one.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const TAG = `[${'check'}:tenant kapuk]`;
export const KAPUK = join('scripts', 'tenant-gates');

/** The gates and tests in the home (top level only; subdirectories are support files). */
export function kapuLista(gyoker) {
  const d = join(gyoker, KAPUK);
  if (!existsSync(d)) return { kapuk: [], tesztek: [] };
  const mjs = readdirSync(d, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.mjs')).map((e) => e.name).sort();
  return { kapuk: mjs.filter((n) => !n.endsWith('.test.mjs')), tesztek: mjs.filter((n) => n.endsWith('.test.mjs')) };
}

/** Runs them; returns `{ ok, eredmenyek: [{ nev, kod, ms }] }`. Output streams through. */
export function kapukFuttat(gyoker, { csend = false } = {}) {
  const { kapuk, tesztek } = kapuLista(gyoker);
  const eredmenyek = [];
  // ⚠ Without NODE_TEST_CONTEXT: under a parent `node --test` the child would report to the parent and exit 0
  // even when its tests fail (measured: KF-03 green on a failing test file before this line).
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  const futtat = (nev, args) => {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, args, { cwd: gyoker, env, stdio: csend ? 'pipe' : 'inherit', encoding: 'utf8' });
    const kod = r.status ?? 1;
    eredmenyek.push({ nev, kod, ms: Date.now() - t0 });
    const sor = `${TAG} ${kod === 0 ? 'INFO ✓' : 'ERROR ✗'} ${nev} (exit ${kod}${r.signal ? `, signal ${r.signal}` : ''}, ${Date.now() - t0} ms)`;
    if (!csend) (kod === 0 ? console.log : console.error)(sor);
  };
  for (const k of kapuk) futtat(`${KAPUK}/${k}`, ['--experimental-strip-types', '--no-warnings', join(KAPUK, k)]);
  for (const t of tesztek) futtat(`${KAPUK}/${t}`, ['--experimental-strip-types', '--no-warnings', '--test', join(KAPUK, t)]);
  return { ok: eredmenyek.every((e) => e.kod === 0), eredmenyek };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf('--gyoker');
  const gyoker = resolve(i > 0 ? process.argv[i + 1] : join(import.meta.dirname, '..', '..'));
  const { ok, eredmenyek } = kapukFuttat(gyoker);
  const bukott = eredmenyek.filter((e) => e.kod !== 0);
  if (!ok) {
    console.error(`${TAG} ERROR ${bukott.length} of ${eredmenyek.length} tenant gate run(s) failed: ${bukott.map((e) => e.nev).join(', ')}`);
    process.exit(1);
  }
  console.log(`${TAG} INFO ${eredmenyek.length} tenant gate run(s) green${eredmenyek.length === 0 ? ' — 0 tenant gates in scripts/tenant-gates/ (none declared)' : ''}`);
}
