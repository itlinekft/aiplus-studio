#!/usr/bin/env node
/**
 * The update walk of a self-hosted site (selfhost-update-path design D4–D10).
 *
 *     node scripts/setup/update.mjs status  [--lang hu|en]
 *     node scripts/setup/update.mjs merge   [--tag vX.Y.Z] [--core-edits keep] [--lang hu|en]
 *     node scripts/setup/update.mjs resolve [--lang hu|en]
 *     node scripts/setup/update.mjs abort   [--lang hu|en]
 *     node scripts/setup/update.mjs after   [--lang hu|en]
 *     node scripts/setup/update.mjs push    --target preview|production [--lang hu|en]
 *     node scripts/setup/update.mjs --help
 *
 * - `status` fetches the upstream release tags and names the release in use, the newest one, the core edits, the
 *   tenant-owned files whose upstream change a merge would not bring, a missing merge driver and a dirty tree.
 * - `merge` merges a newer release into `main`: only on a clean tree that is not behind `origin/main`, only a tag whose
 *   SSH signature verifies against the key line of the release in use's own `SECURITY.md` (D6), and only with no core
 *   edit unless the person chose `--core-edits keep` (D5). It sets a missing `merge.ours.driver` first.
 * - `resolve` takes upstream's side of a conflicted core file and the person's side of a tenant-owned one, and commits
 *   the merge when none of the person's own files is left unmerged (D8). `abort` is `git merge --abort`.
 * - `after` runs `npm install`, regenerates the generated files and the extension-point document and commits only those
 *   and the lock until they settle, then runs every gate of `npm run check` one by one (a plain `npm run` chain is
 *   split, so a red gate hides none after it) and the type check on that commit, names every red gate with its own
 *   failure lines, and records the commit when all pass (D9; `tenant-extension-gaps` U2, U3).
 * - `push` sends only the checked commit, never forced: `preview` to `dev` (the Studio branch), then `production` to `main` (D10).
 *
 * Like `check-step.mjs`: every person-facing line is a `setup` catalogue key (`messages/mag/<lang>.json`), the last
 * line is the closed result `{"step", "exit", "key"}`, the codes are `exit.mjs` `EXIT`, and every transport is
 * injected through `deps`. Its own state is `.studio-setup/update.json` (tags and commit ids only, 0600).
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { EXIT } from '../studio-admin/exit.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { tokenShapedArg } from '../studio-admin/store-env.mjs';
import { SOURCE_MARKER, StepError, resultLine, storeSettings } from './check-step.mjs';
import { defaultBranch } from './github.mjs';
import { LEGACY_OWNERSHIP_FILE, OWNERSHIP_FILE, RELEASE_TAG, compareReleases, coreEdits, ownership } from './core-files.mjs';
import { DESCRIPTOR_FILE, LOCALE_FILE, LOCALE_GATE, isRepoName, namesSecondLanguage } from './locale-gate.mjs';
import { childEnv, npmCommand, run, toolCommand } from './spawn.mjs';
import { STATE_DIR, withLock, writeAtomic } from './state.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

export const COMMANDS = Object.freeze(['status', 'merge', 'resolve', 'abort', 'after', 'push']);
export const UPDATE_FILE = 'update.json';
export const SIGNERS_FILE = 'allowed_signers';
/** The branch the person develops on and the live site deploys from, and the Studio branch (the walk's `repos`). */
export const MAIN = 'main';
export const PREVIEW = 'dev';
export const TARGETS = Object.freeze({ preview: PREVIEW, production: MAIN });
/** The lines of a failed command's output shown to the person's Claude. */
export const TAIL_LINES = 60;
/** How long one npm command of `after` may run before it is stopped (a failed check). */
export const NPM_TIMEOUT_MS = 20 * 60 * 1000;
/** The version of `.studio-setup/update.json`'s shape. */
export const STATE_VERSION = 1;
/**
 * The release merge's strategy options (english-public-names D12): rename detection off, so a moved tenant home
 * surfaces as delete + add, never as a silent rename. `-s recursive`: git before 2.50 ignores `-X no-renames` under
 * its default `ort` strategy (measured on 2.34.1 with a tenant clone). The provisioner merges the same way
 * (`MERGE_OPTIONS` in services/provisioner/src/kliens/kiadas-fa.ts). `deps.mergeOptions` replaces it in a test only.
 */
export const MERGE_OPTIONS = Object.freeze(['-s', 'recursive', '-X', 'no-renames']);
/** The files `after` may commit: the lock (`merge=ours`, rebuilt) and the generated extension-point document. */
export const AFTER_FILES = Object.freeze(['package-lock.json', 'docs/extension-points.md']);
/** Generated `merge=ours` files rebuilt by `after`, so their upstream churn is never a real dropped tenant change. */
const REBUILT_BY_AFTER = new Set([
  'package-lock.json',
  'docs/extension-points.md',
  'src/data/lastmod.generated.json',
  'src/data/content-sync.generated.json',
  'src/lib/pages/statikus-utak.generated.json',
]);
/** `after`'s npm commands: `[shown command, npm arguments, failure key]`. */
const INSTALL = ['npm install', ['install', '--no-audit', '--no-fund'], 'setup.updateInstallFailed'];
/** The generators a core merge leaves stale (the extension-point document's "Core upgrades" steps). */
const GENERATORS = Object.freeze([
  ['npm run lastmod', ['run', '-s', 'lastmod'], 'setup.updateChecksFailed'],
  ['npm run pages:utak', ['run', '-s', 'pages:utak'], 'setup.updateChecksFailed'],
  ['npm run tenant:extensions -- --doc', ['run', '-s', 'tenant:extensions', '--', '--doc'], 'setup.updateChecksFailed'],
]);
const CHECKS = Object.freeze([
  ['npm run check', ['run', '-s', 'check'], 'setup.updateChecksFailed'],
  ['npm exec -- tsc --noEmit -p .', ['exec', '--', 'tsc', '--noEmit', '-p', '.'], 'setup.updateChecksFailed'],
]);
/** `lastmod` stamps HEAD and the time, so its bytes never settle; its check compares the route dates only. */
const LASTMOD_CHECK_COMMAND = 'npm run lastmod -- --check';
const LASTMOD_CHECK = Object.freeze(['run', '-s', 'lastmod', '--', '--check']);
/** How many generate-and-commit rounds `after` runs before it gives up on the generated files settling. */
export const SETTLE_ROUNDS = 3;

const VALUE_FLAGS = Object.freeze(['--tag', '--core-edits', '--target', '--lang']);
const CLOSED = Object.freeze({ '--core-edits': ['keep'], '--target': Object.keys(TARGETS), '--lang': ['hu', 'en'] });

/** The command line, parsed: `{command, flags, lang}`. Throws StepError (USAGE). */
export function parseArgs(argv) {
  if (tokenShapedArg(argv)) throw new StepError('setup.secretOnArgv', EXIT.USAGE);
  const [command, ...rest] = argv;
  if (!command || command.startsWith('-')) throw new StepError('setup.updateUsage', EXIT.USAGE);
  if (!COMMANDS.includes(command)) throw new StepError('setup.stepUnknown', EXIT.USAGE, { position: 1 });
  const flags = {};
  for (let i = 0; i < rest.length; i += 2) {
    const a = rest[i];
    if (!VALUE_FLAGS.includes(a)) throw new StepError('setup.flagUnknown', EXIT.USAGE, { position: i + 2 });
    if (a in flags) throw new StepError('setup.flagRepeated', EXIT.USAGE, { flag: a });
    const v = rest[i + 1];
    if (v === undefined || v.startsWith('--')) throw new StepError('setup.flagValueMissing', EXIT.USAGE, { flag: a });
    if (CLOSED[a] && !CLOSED[a].includes(v)) throw new StepError('setup.flagInvalid', EXIT.USAGE, { flag: a, values: CLOSED[a].join('|') });
    if (a === '--tag' && !RELEASE_TAG.test(v)) throw new StepError('setup.flagInvalid', EXIT.USAGE, { flag: a, values: 'vX.Y.Z' });
    flags[a] = v;
  }
  if (command === 'push' && !flags['--target']) throw new StepError('setup.flagMissing', EXIT.USAGE, { flag: '--target' });
  for (const [flag, only] of [['--tag', 'merge'], ['--core-edits', 'merge'], ['--target', 'push']]) {
    if (flags[flag] !== undefined && command !== only) throw new StepError('setup.flagUnknown', EXIT.USAGE, { position: rest.indexOf(flag) + 2 });
  }
  return { command, flags, lang: flags['--lang'] ?? 'hu' };
}

// ── the signing key (D6) ───────────────────────────────────────────────────────────────────────────────────────────

const SIGNER_LINE = /^[^\s]{1,200} (?:ssh-ed25519|ecdsa-sha2-nistp256|ssh-rsa) [A-Za-z0-9+/]{16,1000}={0,2}$/;

/**
 * The `allowed_signers` lines of a release's `SECURITY.md`: every non-empty line of the first fenced block after the
 * `## Verifying a release` heading, each in its closed shape. Returns `[]` if the block is missing, empty, or holds
 * any malformed line.
 */
export function signerLines(securityMd) {
  const lines = String(securityMd ?? '').split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim() === '## Verifying a release');
  if (at < 0) return [];
  let i = at + 1;
  while (i < lines.length && !/^```/.test(lines[i]) && !/^## /.test(lines[i])) i += 1;
  if (i >= lines.length || !/^```/.test(lines[i])) return [];
  const out = [];
  for (i += 1; i < lines.length && !/^```/.test(lines[i]); i += 1) {
    const l = lines[i].trim();
    if (l === '') continue;
    if (!SIGNER_LINE.test(l)) return [];
    out.push(l);
  }
  return out;
}

/**
 * The first `allowed_signers` line of a release's `SECURITY.md`, or null. Kept for callers expecting a single line.
 */
export function signerLine(securityMd) {
  return signerLines(securityMd)[0] ?? null;
}

// ── git helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

const lines0 = (s) => String(s ?? '').split('\0').filter(Boolean);

async function g(deps, args) {
  const r = await deps.git(args);
  return { code: r.code, out: String(r.stdout ?? '').trim(), raw: String(r.stdout ?? ''), err: String(r.stderr ?? '') };
}

async function must(deps, args, key = 'setup.updateGitFailed') {
  const r = await g(deps, args);
  if (r.code !== 0) throw new StepError(key);
  return r;
}

const mergeInProgress = async (deps) => (await g(deps, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).code === 0;
const dirty = async (deps) => (await must(deps, ['status', '--porcelain', '-z'])).raw !== '';
const head = async (deps) => (await must(deps, ['rev-parse', 'HEAD'])).out;

/**
 * The releases upstream publishes, oldest first: the `vX.Y.Z` tags `upstream` lists whose local tag object is the same
 * one, fetched first. A tag the person made in their own repository is never a release (plan review: it would make a
 * file of theirs the trust anchor of D6).
 */
async function upstreamReleases(deps) {
  const listed = await g(deps, ['ls-remote', '--tags', '--refs', 'upstream']);
  if (listed.code !== 0) throw new StepError('setup.updateFetchFailed', EXIT.FAILED, { remote: 'upstream' });
  if ((await g(deps, ['fetch', '--quiet', '--tags', '--no-recurse-submodules', 'upstream'])).code !== 0) throw new StepError('setup.updateFetchFailed', EXIT.FAILED, { remote: 'upstream' });
  const out = [];
  for (const line of listed.out.split('\n')) {
    const m = /^([0-9a-f]{40,64})\trefs\/tags\/(v\d{1,6}\.\d{1,6}\.\d{1,6})$/.exec(line.trim());
    if (!m) continue;
    const local = await g(deps, ['rev-parse', '-q', '--verify', `refs/tags/${m[2]}`]);
    if (local.code === 0 && local.out === m[1]) out.push(m[2]);
  }
  return out.sort(compareReleases);
}

/** The release in use: the newest upstream release that `HEAD` contains, or null. */
async function releaseFrom(deps, releases) {
  for (let i = releases.length - 1; i >= 0; i -= 1) {
    if ((await g(deps, ['merge-base', '--is-ancestor', releases[i], 'HEAD'])).code === 0) return releases[i];
  }
  return null;
}

async function driverSet(deps) {
  const r = await g(deps, ['config', '--local', '--get', 'merge.ours.driver']);
  return r.code === 0 && r.out === 'true';
}

/**
 * D7: the tenant-owned (`merge=ours`) paths both upstream (`from`..`to`) and the person (`from`..`mine`) changed,
 * without the lock (rebuilt by `after`) and without a path whose content at `merged` already equals `to`'s.
 */
export async function droppedFiles(deps, { from, to, mine, merged }) {
  const names = async (a, b) => new Set(lines0((await must(deps, ['diff', '--name-only', '--no-renames', '-z', a, b, '--'])).raw));
  const upstream = await names(from, to);
  const person = await names(from, mine);
  const both = [...upstream].filter((f) => person.has(f) && !REBUILT_BY_AFTER.has(f)).sort();
  if (both.length === 0) return [];
  const attr = lines0((await must(deps, ['check-attr', '-z', 'merge', '--', ...both])).raw);
  const ours = new Set();
  for (let i = 0; i + 2 < attr.length; i += 3) if (attr[i + 2] === 'ours') ours.add(attr[i]);
  const out = [];
  for (const f of both.filter((x) => ours.has(x))) {
    const a = await g(deps, ['rev-parse', '-q', '--verify', `${merged}:${f}`]);
    const b = await g(deps, ['rev-parse', '-q', '--verify', `${to}:${f}`]);
    if (a.code === 0 && b.code === 0 && a.out === b.out) continue;
    out.push(f);
  }
  return out;
}

/** D8: the unmerged paths, by owner. */
export async function conflictGroups(deps, own) {
  const files = lines0((await must(deps, ['diff', '--name-only', '--diff-filter=U', '-z'])).raw).sort();
  const groups = { core: [], tenant: [], own: [] };
  for (const f of files) {
    if (own.isCore(f)) groups.core.push(f);
    else if (own.isTenant(f) || (await attrOurs(deps, f))) groups.tenant.push(f);
    else groups.own.push(f);
  }
  return groups;
}

async function attrOurs(deps, f) {
  const a = lines0((await must(deps, ['check-attr', '-z', 'merge', '--', f])).raw);
  return a[2] === 'ours';
}

const list = (files) => files.join(', ');

/** The kind of a core edit in the person's language: `edited`, `added` or `deleted`. */
const KIND_KEYS = Object.freeze({ edited: 'setup.updateKindEdited', added: 'setup.updateKindAdded', deleted: 'setup.updateKindDeleted' });
const kindWord = (ctx, kind) => {
  try {
    return msg(KIND_KEYS[kind].replace(/^setup\./, ''), {}, ctx.lang, 'setup');
  } catch {
    return kind;
  }
};
const editList = (ctx, edits) => list(edits.map((e) => `${e.file} (${kindWord(ctx, e.kind)})`));

// ── the commands ─────────────────────────────────────────────────────────────────────────────────────────────────

const pass = (key, vars, findings = []) => ({ ok: true, key, vars, findings });
const fail = (key, exit = EXIT.FAILED, vars = {}, findings = [], output = []) => ({ ok: false, key, exit, vars, findings, output });

/** One line per dropped upstream change: after a merge it happened, before one (`status`) it would. */
function droppedLines(from, to, files, key = 'setup.updateDroppedFile') {
  return files.map((file) => ({ key, vars: { file, command: `git diff ${from} ${to} -- ${file}` } }));
}

async function status(ctx) {
  const { deps } = ctx;
  const tags = await upstreamReleases(deps);
  const from = await releaseFrom(deps, tags);
  if (!from) return fail('setup.updateNoBaseTag', EXIT.USAGE);
  const newest = tags[tags.length - 1];
  const findings = [];
  const edits = await coreEdits(deps.git, from, ctx.own.isCore);
  if (edits.length) findings.push({ key: 'setup.updateCoreEdits', vars: { files: editList(ctx, edits) } });
  if (!(await driverSet(deps))) findings.push({ key: 'setup.updateDriverMissing' });
  if (await mergeInProgress(deps)) findings.push({ key: 'setup.updateMergeInProgress' });
  else if (await dirty(deps)) findings.push({ key: 'setup.updateTreeDirty' });
  if (compareReleases(newest, from) <= 0) return pass('setup.updateUpToDate', { current: from }, findings);
  findings.push(...droppedLines(from, newest, await droppedFiles(deps, { from, to: newest, mine: 'HEAD', merged: 'HEAD' }), 'setup.updateDroppedFilePreview'));
  return pass('setup.updateAvailable', { current: from, newest }, findings);
}

async function merge(ctx) {
  const { deps, flags } = ctx;
  if (await mergeInProgress(deps)) return fail('setup.updateMergeInProgress', EXIT.REFUSED);
  if (await dirty(deps)) return fail('setup.updateTreeDirty', EXIT.REFUSED);
  const branch = (await g(deps, ['symbolic-ref', '--short', '-q', 'HEAD'])).out;
  if (branch !== MAIN) return fail('setup.updateNotOnMain', EXIT.REFUSED, { branch: branch || 'HEAD' });
  if ((await g(deps, ['fetch', '--quiet', '--no-recurse-submodules', 'origin', MAIN])).code !== 0) return fail('setup.updateFetchFailed', EXIT.FAILED, { remote: 'origin' });
  const behind = await g(deps, ['rev-list', '--count', `HEAD..refs/remotes/origin/${MAIN}`]);
  if (behind.code === 0 && Number(behind.out) > 0) return fail('setup.updateBehindOrigin', EXIT.REFUSED);
  const tags = await upstreamReleases(deps);
  const from = await releaseFrom(deps, tags);
  if (!from) return fail('setup.updateNoBaseTag', EXIT.USAGE);
  const to = flags['--tag'] ?? tags[tags.length - 1];
  if (!tags.includes(to)) return fail('setup.updateTagUnknown', EXIT.USAGE, { tag: to ?? '' });
  if (compareReleases(to, from) <= 0) return fail('setup.updateTagNotNewer', EXIT.REFUSED, { tag: to, current: from });

  // D6: the tag object is pinned by id; it must name itself `to` and verify against the key line of the release in
  // use (its committed SECURITY.md, never the working tree); there is no way around it
  const tagObject = (await must(deps, ['rev-parse', '--verify', `refs/tags/${to}`])).out;
  const object = await g(deps, ['cat-file', 'tag', tagObject]);
  // the name is read from the object's header only (the lines before the first blank one), never from its message
  const header = object.raw.split('\n\n')[0].split('\n');
  if (object.code !== 0 || !header.includes(`tag ${to}`)) return fail('setup.updateTagUnverified', EXIT.REFUSED, { tag: to });
  const security = await g(deps, ['show', `${from}:SECURITY.md`]);
  const signers = security.code === 0 ? signerLines(security.raw) : [];
  if (signers.length === 0) return fail('setup.updateSignerMissing', EXIT.REFUSED, { current: from });
  const signersPath = deps.writeSigners(`${signers.join('\n')}\n`);
  if ((await g(deps, ['-c', `gpg.ssh.allowedSignersFile=${signersPath}`, 'verify-tag', tagObject])).code !== 0) {
    // a release that rotates the key is signed with the old one (D6), so a person further behind steps through it
    const next = tags.find((t) => compareReleases(t, from) > 0);
    const hint = next && next !== to ? [{ key: 'setup.updateTagStepHint', vars: { next } }] : [];
    return fail('setup.updateTagUnverified', EXIT.REFUSED, { tag: to }, hint);
  }
  const toCommit = (await must(deps, ['rev-parse', '--verify', `${tagObject}^{commit}`])).out;
  if ((await g(deps, ['merge-base', '--is-ancestor', toCommit, 'HEAD'])).code === 0) return fail('setup.updateTagNotNewer', EXIT.REFUSED, { tag: to, current: from });

  const edits = await coreEdits(deps.git, from, ctx.own.isCore);
  if (edits.length && flags['--core-edits'] !== 'keep') {
    return fail('setup.updateCoreEditsRefused', EXIT.REFUSED, { files: editList(ctx, edits) });
  }
  const notes = [];
  if (!(await driverSet(deps))) {
    await must(deps, ['config', '--local', 'merge.ours.driver', 'true']);
    notes.push({ key: 'setup.updateDriverSet' });
  }
  const preMergeHead = await head(deps);
  ctx.state = { from, to, preMergeHead };
  deps.writeUpdate(ctx.state);
  const m = await g(deps, ['merge', '--no-ff', '--no-edit', ...(deps.mergeOptions ?? MERGE_OPTIONS), '-m', `studio update: ${from} -> ${to}`, toCommit]);
  if (m.code !== 0) {
    if (!(await mergeInProgress(deps))) {
      // git refused to start (an untracked file in the way, for example): nothing changed
      ctx.state = {};
      deps.writeUpdate(ctx.state);
      return fail('setup.updateMergeFailed', EXIT.FAILED, {}, notes, tail({ stdout: m.raw, stderr: m.err }));
    }
    const c = await conflictGroups(deps, ctx.own);
    return fail('setup.updateConflicts', EXIT.FAILED, { core: list(c.core) || '-', tenant: list(c.tenant) || '-', own: list(c.own) || '-' }, notes);
  }
  const dropped = await droppedFiles(deps, { from, to, mine: preMergeHead, merged: 'HEAD' });
  return pass('setup.updateMerged', { from, to }, [...notes, ...droppedLines(from, to, dropped)]);
}

/**
 * The ownership rule of the committed tree (D2): the release being merged while a merge is open (the working-tree
 * ownership file may hold conflict markers then), otherwise HEAD's; the working tree only when neither has the file.
 */
async function loadOwnership(deps) {
  const rev = (await mergeInProgress(deps)) ? 'MERGE_HEAD' : 'HEAD';
  // the English file first; a commit from before v0.14 holds the legacy one (removed in v0.15)
  for (const file of [OWNERSHIP_FILE, LEGACY_OWNERSHIP_FILE]) {
    const r = await g(deps, ['show', `${rev}:${file}`]);
    if (r.code === 0) return ownership(JSON.parse(r.raw));
  }
  return deps.ownership();
}

async function resolve(ctx) {
  const { deps } = ctx;
  if (!(await mergeInProgress(deps))) return fail('setup.updateNoMergeInProgress', EXIT.REFUSED);
  const { from, to, preMergeHead } = ctx.state;
  if (!from || !to || !preMergeHead) return fail('setup.updateMergeNotOurs', EXIT.REFUSED);
  // the merge in progress must be the one `merge` started: its MERGE_HEAD is the release's commit
  const mergeHead = (await g(deps, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).out;
  const toCommit = (await g(deps, ['rev-parse', '-q', '--verify', `refs/tags/${to}^{commit}`])).out;
  if (!mergeHead || mergeHead !== toCommit) return fail('setup.updateMergeNotOurs', EXIT.REFUSED);
  const c = await conflictGroups(deps, ctx.own);
  const findings = [];
  // a core file takes upstream's side (deleted when upstream deleted it); a tenant-owned file keeps the person's
  for (const [files, side, rev] of [[c.core, '--theirs', 'MERGE_HEAD'], [c.tenant, '--ours', 'HEAD']]) {
    for (const f of files) {
      if ((await g(deps, ['cat-file', '-e', `${rev}:${f}`])).code === 0) {
        await must(deps, ['checkout', side, '--', f]);
        await must(deps, ['add', '--', f]);
      } else {
        await must(deps, ['rm', '-q', '--', f]);
      }
    }
  }
  if (c.core.length) findings.push({ key: 'setup.updateCoreTookUpstream', vars: { files: list(c.core) } });
  if (c.tenant.length) findings.push({ key: 'setup.updateTenantKept', vars: { files: list(c.tenant) } });
  if (c.own.length) return fail('setup.updateOwnConflictsLeft', EXIT.FAILED, { files: list(c.own) }, findings);
  const left = lines0((await must(deps, ['diff', '--name-only', '--diff-filter=U', '-z'])).raw);
  if (left.length) return fail('setup.updateOwnConflictsLeft', EXIT.FAILED, { files: list(left) }, findings);
  if ((await g(deps, ['commit', '--no-edit', '--quiet'])).code !== 0) return fail('setup.updateCommitFailed', EXIT.FAILED, {}, findings);
  const dropped = await droppedFiles(deps, { from, to, mine: preMergeHead, merged: 'HEAD' });
  return pass('setup.updateResolved', { from, to }, [...findings, ...droppedLines(from, to, dropped)]);
}

async function abort(ctx) {
  const { deps } = ctx;
  if (!(await mergeInProgress(deps))) return fail('setup.updateNoMergeInProgress', EXIT.REFUSED);
  if ((await g(deps, ['merge', '--abort'])).code !== 0) return fail('setup.updateAbortFailed');
  ctx.state = {};
  deps.writeUpdate(ctx.state);
  return pass('setup.updateAborted');
}

function tail(r) {
  const text = `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\r/g, '').trimEnd().split('\n');
  return text.slice(-TAIL_LINES);
}

/**
 * The gates of the merged tree's `check` script, one by one (`tenant-extension-gaps`, U3): run as one `&&` chain, the
 * first red gate hid every gate after it. Only a chain of plain `npm run <name>` steps is split; anything else (or no
 * readable script) returns null and the whole `npm run check` runs as before.
 */
export function checkGates(pkgText) {
  try {
    const chain = JSON.parse(pkgText)?.scripts?.check;
    if (typeof chain !== 'string' || !chain.trim()) return null;
    const names = chain.split('&&').map((s) => /^npm run ([A-Za-z0-9:._-]+)$/.exec(s.trim())?.[1]);
    return names.every(Boolean) ? names : null;
  } catch {
    return null;
  }
}

/** A failure line worth showing: a test runner's `not ok`, a gate's ERROR/FAIL, a type error. */
const FAILURE_LINE = /(^|\s)(not ok\b|ERROR\b|FAIL\b|✖|✗|error TS\d+)/;
/** How many failure lines of one gate are shown, and how many closing lines beside them. */
export const GATE_FAILURE_LINES = 25;
export const GATE_TAIL_LINES = 5;

/**
 * The output of every failed gate, each under its own heading (`tenant-extension-gaps`, U2): a 60-line tail of the last
 * output hid which gate failed and its `not ok` lines. A gate with failure lines shows those and its last lines; one
 * without shows its tail.
 */
export function failureReport(failed) {
  if (failed.length === 1 && !failed[0].lines.some((l) => FAILURE_LINE.test(l))) return failed[0].lines.slice(-TAIL_LINES);
  const out = [];
  for (const { command, code, lines } of failed) {
    out.push(`── ${command} (exit ${code})`);
    const hits = lines.filter((l) => FAILURE_LINE.test(l));
    if (!hits.length) {
      out.push(...lines.slice(-TAIL_LINES));
      continue;
    }
    out.push(...hits.slice(0, GATE_FAILURE_LINES));
    if (hits.length > GATE_FAILURE_LINES) out.push(`… ${hits.length - GATE_FAILURE_LINES} more failure line(s)`);
    out.push(...lines.slice(-GATE_TAIL_LINES).filter((l) => !hits.slice(0, GATE_FAILURE_LINES).includes(l)));
  }
  return out;
}

/** `git status --porcelain -z` entries as paths (a rename's old path is skipped). */
async function changedPaths(deps) {
  const parts = lines0((await must(deps, ['status', '--porcelain', '-z', '--untracked-files=all'])).raw);
  const out = [];
  for (let i = 0; i < parts.length; i += 1) {
    out.push(parts[i].slice(3));
    if (/^[RC]/.test(parts[i])) i += 1;
  }
  return out;
}

async function after(ctx) {
  const { deps } = ctx;
  if (await mergeInProgress(deps)) return fail('setup.updateMergeInProgress', EXIT.REFUSED);
  const { to } = ctx.state;
  if (!to || (await g(deps, ['merge-base', '--is-ancestor', to, 'HEAD'])).code !== 0) return fail('setup.updateNothingMerged', EXIT.REFUSED);
  if (await dirty(deps)) return fail('setup.updateTreeDirty', EXIT.REFUSED);
  ctx.state = { ...ctx.state, checkedHead: undefined, previewHead: undefined };
  deps.writeUpdate(ctx.state);
  const step = async ([command, args, key]) => {
    const r = await deps.npm(args);
    return r.code === 0 ? null : fail(key, EXIT.FAILED, { command }, [], tail(r));
  };
  const stopped = await step(INSTALL);
  if (stopped) return stopped;
  // the generators run and their output is committed until it settles; `lastmod` dates routes from git, so the commit
  // that carries the generated files can make its own dates stale, and a later round commits them (D9)
  const allowed = new Set([...AFTER_FILES, ...ctx.own.generated]);
  let settled = false;
  for (let round = 1; round <= SETTLE_ROUNDS && !settled; round += 1) {
    if (round > 1 && (await deps.npm(LASTMOD_CHECK)).code === 0) break;
    for (const s of GENERATORS) {
      const r = await step(s);
      if (r) return r;
    }
    const changed = await changedPaths(deps);
    const other = changed.filter((f) => !allowed.has(f));
    if (other.length) return fail('setup.updateLeftChanges', EXIT.FAILED, { files: list(other) });
    if (!changed.length) settled = true;
    else {
      await must(deps, ['add', '--', ...changed]);
      if ((await g(deps, ['commit', '--quiet', '-m', `studio update: lock and generated files for ${to}`, '--', ...changed])).code !== 0) return fail('setup.updateCommitFailed');
      if (round === SETTLE_ROUNDS && (await deps.npm(LASTMOD_CHECK)).code !== 0) return fail('setup.updateChecksFailed', EXIT.FAILED, { command: LASTMOD_CHECK_COMMAND });
    }
  }
  // the checks run on the committed tree, so the commit recorded is the one they passed on; a check never writes.
  // Every gate runs, so a red one does not hide the rest (U3), and each red gate is named with its own lines (U2).
  const pkg = await g(deps, ['show', 'HEAD:package.json']);
  const gates = pkg.code === 0 ? checkGates(pkg.raw) : null;
  // site-second-language-guided D5: on a site with a second language the locale gate needs the store, and only that
  // gate may get it. A chain that cannot be split would run as one child, which cannot be given a store without
  // handing it to every gate: the walk stops before the check and starts no child. One language: as before.
  const shown = async (file) => {
    const r = await g(deps, ['show', `HEAD:${file}`]);
    return r.code === 0 ? r.raw : null;
  };
  const secondLanguage = namesSecondLanguage({ descriptorText: await shown(DESCRIPTOR_FILE), localeFileText: await shown(LOCALE_FILE) });
  if (!gates && secondLanguage) return fail('setup.siteLanguageCheckNotSplit', EXIT.REFUSED);
  const checks = gates ? [...gates.map((n) => [`npm run ${n}`, ['run', '-s', n], 'setup.updateChecksFailed']), CHECKS[1]] : CHECKS;
  const failed = [];
  for (const [command, args] of checks) {
    // the store settings, the token taken by the walk's own `gh` child (it keeps the gh config and keyring variables,
    // which an `npm` child does not): for this one gate's child, in its environment only
    let extra;
    if (gates && secondLanguage && args[2] === LOCALE_GATE) {
      try {
        extra = (await deps.localeStoreSettings?.()) ?? undefined;
      } catch {
        // the store settings could not be read: this gate is red (nothing proves the content), the others still run;
        // the error's text is not shown, it may carry the token's source
        failed.push({ command, code: 1, lines: ['[check:locale-content] ERROR the store settings could not be read. To fix: sign in with `gh auth login`, then run the update again'] });
        continue;
      }
    }
    const r = extra ? await deps.npm(args, extra) : await deps.npm(args);
    if (r.code === 0) continue;
    const text = `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\r/g, '').trimEnd();
    failed.push({ command, code: r.code, lines: text ? text.split('\n') : [] });
  }
  if (failed.length) {
    return fail('setup.updateChecksFailed', EXIT.FAILED, { command: list(failed.map((f) => f.command)) }, [], failureReport(failed));
  }
  if (await dirty(deps)) return fail('setup.updateLeftChanges', EXIT.FAILED, { files: list(await changedPaths(deps)) });
  ctx.state = { ...ctx.state, checkedHead: await head(deps) };
  deps.writeUpdate(ctx.state);
  return pass('setup.updateChecksOk', { to });
}

async function push(ctx) {
  const { deps, flags } = ctx;
  const target = flags['--target'];
  const { checkedHead, previewHead } = ctx.state;
  if (!checkedHead || (await mergeInProgress(deps)) || (await head(deps)) !== checkedHead || (await dirty(deps))) return fail('setup.updateNotChecked', EXIT.REFUSED);
  if (target === 'production' && previewHead !== checkedHead) return fail('setup.updatePreviewFirst', EXIT.REFUSED);
  const r = await g(deps, ['push', '--quiet', 'origin', `${checkedHead}:refs/heads/${TARGETS[target]}`]);
  if (r.code !== 0) return fail(/\[rejected\]|non-fast-forward|fetch first/.test(r.err) ? 'setup.updatePushRejected' : 'setup.updatePushFailed', EXIT.FAILED, { target });
  if (target === 'preview') {
    ctx.state = { ...ctx.state, previewHead: checkedHead };
    deps.writeUpdate(ctx.state);
  }
  if (target === 'production' && typeof deps.triggerProductionDeploy === 'function') {
    const dep = await deps.triggerProductionDeploy();
    if (!dep?.ok) return fail(dep?.key ?? 'setup.vercelApiFailed', dep?.exit ?? EXIT.FAILED);
  }
  return pass('setup.updatePushed', { target });
}

const TABLE = Object.freeze({ status, merge, resolve, abort, after, push });

// ── the transports and the start ─────────────────────────────────────────────────────────────────────────────────

/** The real transports of the clone at `root`. Tests pass their own. */
export function defaultDeps(root = ROOT) {
  const dir = path.join(root, STATE_DIR);
  const file = path.join(dir, UPDATE_FILE);
  return {
    root,
    exists: (rel) => existsSync(path.join(root, rel)),
    git: async (args) => {
      const c = toolCommand('git', args);
      if (!c.file) throw new StepError('setup.gitMissing');
      return run(c.file, c.args, { env: c.env, cwd: root });
    },
    /** `extra`: what the walk hands this one child (the locale gate's store settings); nothing is inherited. */
    npm: async (args, extra) => {
      const n = npmCommand();
      if (!n.file) throw new StepError('setup.npmMissing');
      return run(n.file, [...n.prefixArgs, ...args], { env: childEnv('npm', extra ? { extra } : {}), cwd: root, timeout: NPM_TIMEOUT_MS });
    },
    /**
     * The store settings for the locale gate's child, or `null` when no setup state names a content repository (the
     * gate then judges the tree by its own rules). The token comes from the walk's own `gh auth token` child, into an
     * object only: never printed, never in argv, never on disk.
     */
    localeStoreSettings: async () => {
      let repo;
      try {
        const { readState } = await import('./state.mjs');
        repo = readState(root)?.ids?.contentRepo;
      } catch {
        return null;
      }
      if (!isRepoName(repo)) return null;
      const gh = async (args) => {
        const c = toolCommand('gh', args);
        if (!c.file) throw new StepError('setup.ghMissing', EXIT.UNAVAILABLE);
        return run(c.file, c.args, { env: c.env, cwd: root });
      };
      return storeSettings(gh, repo, await defaultBranch(gh, repo));
    },
    ownership: () => ownership(root),
    /** The state as stored, `{}` when there is none, `null` when it cannot be read. */
    readUpdate: () => {
      let text;
      try {
        text = readFileSync(file, 'utf8');
      } catch (e) {
        return e.code === 'ENOENT' ? {} : null;
      }
      try {
        const s = JSON.parse(text);
        return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
      } catch {
        return null;
      }
    },
    writeUpdate: (s) => {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeAtomic(file, `${JSON.stringify(cleanState(s), null, 2)}\n`);
    },
    writeSigners: (text) => {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const p = path.join(dir, SIGNERS_FILE);
      writeAtomic(p, text);
      return p;
    },
    /**
     * Triggers a Vercel Production deployment of `main` when `.studio-setup/state.json` names a Vercel project.
     * Needed because `push --target preview` already built the same commit SHA on `dev`, and Vercel's GitHub
     * webhook skips Production builds for an already-built SHA. Returns `{ ok: true, skipped: true }` on non-Vercel sites.
     */
    triggerProductionDeploy: async () => {
      let ids;
      try {
        const { readState } = await import('./state.mjs');
        ids = readState(root)?.ids;
      } catch {
        return { ok: true, skipped: true };
      }
      if (!ids?.vercelProject || !ids?.siteRepo) return { ok: true, skipped: true };
      const { PRODUCTION_BRANCH, cliRunner, createClient, triggerBranchDeploy } = await import('./vercel.mjs');
      const client = createClient({ runner: cliRunner(root), project: ids.vercelProject, team: ids.vercelTeam ?? null });
      return triggerBranchDeploy(client, { repo: ids.siteRepo, ref: PRODUCTION_BRANCH });
    },
    withLock: (fn) => withLock(root, fn),
  };
}

const SHA = /^[0-9a-f]{40,64}$/;
/** The state's closed shape: release tags and commit ids only. */
export function cleanState(s) {
  const out = { v: STATE_VERSION };
  for (const k of ['from', 'to']) if (typeof s?.[k] === 'string' && RELEASE_TAG.test(s[k])) out[k] = s[k];
  for (const k of ['preMergeHead', 'checkedHead', 'previewHead']) if (typeof s?.[k] === 'string' && SHA.test(s[k])) out[k] = s[k];
  return out;
}

const toFinding = (e) => {
  if (e instanceof StepError) return { key: e.key, exit: e.exit, vars: e.vars };
  if (e?.key && typeof e.key === 'string' && e.key.startsWith('setup.')) return { key: e.key, exit: Number.isInteger(e.exit) ? e.exit : EXIT.FAILED, vars: {} };
  return { key: 'setup.stepFailed', exit: EXIT.FAILED, vars: {} };
};

/** Runs one command. Returns `{code, lines}`: the person-facing lines and, last, the result line. */
export async function main(argv, deps = defaultDeps()) {
  const lines = [];
  let lang = 'hu';
  const say = (key, vars = {}) => {
    let text;
    try {
      text = msg(key.replace(/^setup\./, ''), vars, lang, 'setup');
    } catch {
      text = key;
    }
    lines.push(text);
  };
  const finish = (step, exit, key) => {
    lines.push(resultLine(`update-${step}`, exit, key));
    return { code: exit, lines };
  };
  const langAt = argv.indexOf('--lang');
  if (langAt >= 0 && CLOSED['--lang'].includes(argv[langAt + 1])) lang = argv[langAt + 1];
  if ((argv.includes('--help') || argv.includes('-h')) && !tokenShapedArg(argv)) {
    say('setup.updateHelp', { commands: COMMANDS.join(', ') });
    return finish('help', EXIT.OK, 'setup.updateHelp');
  }
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (e) {
    const f = toFinding(e);
    say(f.key, f.vars);
    return finish(COMMANDS.includes(argv[0]) ? argv[0] : 'usage', f.exit, f.key);
  }
  lang = parsed.lang;
  const { command } = parsed;
  const ctx = { deps, flags: parsed.flags, state: {}, own: null, lang };
  const work = async () => {
    if (deps.exists(SOURCE_MARKER)) return fail('setup.sourceRepoRefused', EXIT.REFUSED);
    if ((await g(deps, ['remote', 'get-url', 'upstream'])).code !== 0) return fail('setup.updateNoUpstream', EXIT.USAGE);
    // `abort` needs no ownership rule, so a conflicted ownership file never blocks the way back
    if (command !== 'abort') ctx.own = await loadOwnership(deps);
    // a state of another shape (an older or newer script wrote it) is not guessed at
    const stored = deps.readUpdate();
    if (stored === null || (Object.keys(stored).length > 0 && stored.v !== STATE_VERSION)) return fail('setup.updateStateUnknown', EXIT.USAGE);
    ctx.state = cleanState(stored);
    return TABLE[command](ctx);
  };
  try {
    const outcome = command === 'status' ? await work() : await deps.withLock(work);
    for (const x of outcome.findings ?? []) say(x.key, x.vars ?? {});
    say(outcome.key, outcome.vars ?? {});
    // a failed command's output is data for the person's Claude, quoted, never a sentence of ours
    for (const l of outcome.output ?? []) lines.push(`  | ${l}`);
    return finish(command, outcome.ok ? EXIT.OK : outcome.exit, outcome.key);
  } catch (e) {
    const f = toFinding(e);
    say(f.key, f.vars);
    return finish(command, f.exit, f.key);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const command = COMMANDS.includes(process.argv[2]) ? process.argv[2] : 'usage';
  process.on('SIGINT', () => {
    console.log(resultLine(`update-${command}`, EXIT.INTERRUPTED, 'setup.interrupted'));
    process.exit(EXIT.INTERRUPTED);
  });
  const r = await main(process.argv.slice(2));
  for (const l of r.lines) console.log(l);
  process.exit(r.code);
}
