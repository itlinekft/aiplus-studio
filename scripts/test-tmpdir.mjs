// Global setup for `node --test` (`--test-global-setup=scripts/test-tmpdir.mjs`).
//
// Every test run gets its own temp root: `globalSetup` creates `<os tmp>/itstudio-test-run-XXXXXX` and points
// TMPDIR/TMP/TEMP at it, so every `os.tmpdir()` in the test files (each runs in a child process that inherits the
// environment) and in the processes they spawn lands inside it. `globalTeardown` removes it. A run that was killed
// before its teardown leaves its root behind; the next run sweeps this prefix when it is older than two hours, so a
// run still in progress in another session is never touched.
//
// Why: the tests created a temp dir per case and never removed it — about 33,000 dirs in /tmp were measured on
// 2026-12-05 (12,703 `setup-step-*` alone) while the root filesystem stood at 96%.

import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const RUN_PREFIX = 'itstudio-test-run-';
const STALE_MS = 2 * 60 * 60 * 1000;
const ENV_KEYS = ['TMPDIR', 'TMP', 'TEMP'];

let runRoot;
let saved;

/** Removes `<base>/<RUN_PREFIX>*` dirs whose mtime is older than `staleMs`. Never throws. */
export function sweepStaleRuns(base, now = Date.now(), staleMs = STALE_MS) {
  let removed = 0;
  let names = [];
  try {
    names = readdirSync(base);
  } catch {
    return 0;
  }
  for (const name of names) {
    if (!name.startsWith(RUN_PREFIX)) continue;
    const path = join(base, name);
    try {
      if (now - statSync(path).mtimeMs < staleMs) continue;
      rmSync(path, { recursive: true, force: true });
      removed += 1;
    } catch {
      // Another run may be removing it at the same moment; a failed sweep never fails the tests.
    }
  }
  return removed;
}

export async function globalSetup() {
  const base = tmpdir();
  sweepStaleRuns(base);
  runRoot = mkdtempSync(join(base, RUN_PREFIX));
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) process.env[k] = runRoot;
}

export async function globalTeardown() {
  if (saved) {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
  if (runRoot) rmSync(runRoot, { recursive: true, force: true });
  runRoot = undefined;
}
