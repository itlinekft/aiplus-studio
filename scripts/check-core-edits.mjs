#!/usr/bin/env node
/**
 * check:core-edits — names every core file a site changed since the release it last merged (selfhost-update-path D3).
 *
 *   node scripts/check-core-edits.mjs
 *
 * A warning, never a failure: it always exits 0. The core is the set `check:upstream` U1 compares
 * (`scripts/setup/core-files.mjs`); an edit there merges silently and is carried by every later update until upstream
 * changes the same lines, and the update walk (`scripts/setup/update.mjs merge`) stops on it. The way out
 * is an extension home (`docs/extension-points.md`) or a change asked of upstream.
 *
 * In the source repository, where the core is developed, it does nothing.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { coreEdits, ownership, releaseInUse } from './setup/core-files.mjs';

// Built at run time: a bracketed "name:value" literal is a Tailwind arbitrary-property class (see check-upstream.mjs).
const TAG = `[${'check:core-edits'}]`;
const ROOT = path.resolve(import.meta.dirname, '..');
/** The source repository's marker (the setup walk's `SOURCE_MARKER`). */
const SOURCE_MARKER = path.join('services', 'provisioner', 'package.json');

const gitIn = (root) => async (args) => {
  try {
    return { code: 0, stdout: execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    return { code: e.status ?? 1, stdout: String(e.stdout ?? '') };
  }
};

/** The lines to print, for the tree at `root`. Never throws. */
export async function report(root = ROOT, git = gitIn(root)) {
  if (existsSync(path.join(root, SOURCE_MARKER))) return [`${TAG} INFO source repository, skipped: the core is developed here`];
  let tag;
  try {
    tag = await releaseInUse(git);
  } catch {
    tag = null;
  }
  if (!tag) return [`${TAG} INFO no merged release tag in this tree's history (git fetch upstream --tags), nothing compared`];
  let edits;
  try {
    edits = await coreEdits(git, tag, ownership(root).isCore);
  } catch {
    return [`${TAG} INFO git or the ownership file could not be read, nothing compared`];
  }
  if (edits.length === 0) return [`${TAG} OK no core file differs from ${tag}`];
  return [
    ...edits.map(({ file, kind }) => `${TAG} WARN ${file}: ${kind} since ${tag} — a core file; move the change to an extension home (docs/extension-points.md) or ask upstream; the next update stops on it`),
    `${TAG} WARN ${edits.length} core file(s) differ from ${tag} (a warning: this check never fails)`,
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const line of await report()) console.log(line);
  process.exit(0);
}
