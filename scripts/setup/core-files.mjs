/**
 * Which paths are the core's and which are the tenant's (selfhost-update-path design D2).
 *
 * One rule for `check:upstream` (U1), `check:core-edits` and the update walk (`update.mjs`): a core path is in
 * `ownership.json` `core` or `coreOther`, and not in `coreExceptions`, not a generated file and not `package.json` (each
 * site adds its own dependencies); a tenant path is in `tenant`. The ownership keys are read here only.
 *
 * v0.14 compatibility (english-public-names D5): a tree, or a commit, from before v0.14 holds `tulajdon.json` with the
 * Hungarian keys (`mag`, `magEgyeb`, `kivetMag`, `generaltFajlok`, `berlo`). Both are read, the English file first,
 * so the update walk across v0.14 reads the rule from either side of the merge. Removed in v0.15.
 *
 * Node built-ins and `env-leltar.mjs` only: the walk loads it before `npm ci`.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { globRe } from '../env-leltar.mjs';

export const OWNERSHIP_FILE = 'ownership.json';
/** The pre-v0.14 name of the ownership file (Hungarian keys); read when the English one is absent. Removed in v0.15. */
export const LEGACY_OWNERSHIP_FILE = 'tulajdon.json';

/**
 * The tenant homes under their pre-v0.14 names (english-public-names D12). The v0.14 release renames them, so a merge
 * across it can report "deleted by them" on the person's own files there; counting them as the tenant's keeps the walk
 * from treating them as core files or as unowned. `tenant:migrate-names` then moves them. Removed in v0.15.
 */
export const LEGACY_TENANT_HOMES = Object.freeze([
  'src/app/[locale]/(berlo)/**',
  'src/app/(berlo)/**',
  'src/app/api/berlo/**',
  'scripts/berlo/kapuk/**',
  'plugin-berlo/skills/**',
  'messages/berlo/**',
  'docs/bovitesi-pontok.md',
]);

/** The ownership data in the English shape, from either file's parsed object (English keys win when both are set). */
export function normalizeOwnership(data) {
  return {
    core: data.core ?? data.mag ?? [],
    coreOther: data.coreOther ?? data.magEgyeb ?? [],
    coreExceptions: data.coreExceptions ?? data.kivetMag ?? [],
    generatedFiles: data.generatedFiles ?? data.generaltFajlok ?? [],
    tenant: data.tenant ?? data.berlo ?? [],
  };
}

/** The ownership file's text in the tree at `root`: `ownership.json`, else the legacy `tulajdon.json`. */
export function readOwnershipText(root) {
  for (const f of [OWNERSHIP_FILE, LEGACY_OWNERSHIP_FILE]) {
    const p = path.join(root, f);
    if (existsSync(p)) return readFileSync(p, 'utf8');
  }
  throw Object.assign(new Error(`neither ${OWNERSHIP_FILE} nor ${LEGACY_OWNERSHIP_FILE} in ${root}`), { code: 'ENOENT' });
}

/** The ownership predicates of the tree at `root`, or of an already parsed ownership object (either shape). */
export function ownership(rootOrData) {
  const data = normalizeOwnership(typeof rootOrData === 'string' ? JSON.parse(readOwnershipText(rootOrData)) : rootOrData);
  const core = [...data.core, ...data.coreOther].map(globRe);
  const carvedOut = data.coreExceptions.map((k) => globRe(k.glob));
  const generated = new Set(data.generatedFiles);
  const tenant = data.tenant.map(globRe);
  const legacy = LEGACY_TENANT_HOMES.map(globRe);
  const isLegacyTenant = (f) => legacy.some((r) => r.test(f));
  const isCore = (f) => core.some((r) => r.test(f)) && !carvedOut.some((r) => r.test(f)) && !generated.has(f) && f !== 'package.json' && !isLegacyTenant(f);
  const isTenant = (f) => tenant.some((r) => r.test(f)) || isLegacyTenant(f);
  return { isCore, isTenant, generated: [...generated] };
}

const KIND = Object.freeze({ M: 'edited', T: 'edited', A: 'added', D: 'deleted' });

/**
 * The core paths whose working-tree state differs from release `tag`: `[{file, kind}]`, kind `edited`, `added` or
 * `deleted`, sorted by path. `git(args)` resolves `{code, stdout}`. Git's own comparison is used (it honours
 * `core.autocrlf`); untracked core paths count as added.
 */
export async function coreEdits(git, tag, isCore) {
  const diff = await git(['diff', '--name-status', '--no-renames', '-z', tag, '--']);
  if (diff.code !== 0) throw Object.assign(new Error('git diff failed'), { key: 'setup.updateGitFailed' });
  const out = new Map();
  const parts = diff.stdout.split('\0');
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const status = parts[i].charAt(0);
    const file = parts[i + 1];
    if (file && isCore(file) && KIND[status]) out.set(file, KIND[status]);
  }
  const untracked = await git(['ls-files', '--others', '--exclude-standard', '-z']);
  if (untracked.code !== 0) throw Object.assign(new Error('git ls-files failed'), { key: 'setup.updateGitFailed' });
  for (const file of untracked.stdout.split('\0')) if (file && isCore(file)) out.set(file, 'added');
  return [...out.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([file, kind]) => ({ file, kind }));
}

/** The newest `vX.Y.Z` tag reachable from `rev`, or null. */
export async function releaseInUse(git, rev = 'HEAD') {
  const r = await git(['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*', rev]);
  const tag = r.code === 0 ? r.stdout.trim() : '';
  return RELEASE_TAG.test(tag) ? tag : null;
}

/** A release tag's closed shape. */
export const RELEASE_TAG = /^v(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;

/** Numeric order of two release tags: negative, zero or positive. */
export function compareReleases(a, b) {
  const x = RELEASE_TAG.exec(a).slice(1).map(Number);
  const y = RELEASE_TAG.exec(b).slice(1).map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
