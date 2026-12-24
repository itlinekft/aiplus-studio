#!/usr/bin/env node
/**
 * The one way a design run's commits leave the machine (selfhost-design-recipe D6). It never forces.
 *
 *   node scripts/design/push.mjs --run <run folder> --target dev|main --content <checkout> --words "<what the person said>"
 *   node scripts/design/push.mjs --run <run folder> --target content --content <checkout> --words "…"
 *   [--root <the clone>] [--content-dir content] [--lang hu|en]
 *
 * A code push (`dev`, the Studio branch; `main`, the live site) goes only when the checked-out commit is one of:
 * - a commit with a recorded pass: `pass.json` names exactly this commit, the newest sheet still passes against the
 *   recorded answers, the run's drafts are the ones the sheet covered, and the published content in `--content`
 *   (which must have no uncommitted change and hold what its remote holds) still gives the sheet's fingerprint: a
 *   yes holds only for what was seen;
 * - the run's own undo commit, verified: every look file as before the run, every block file as the run left it,
 *   nothing else changed (`run.mjs` `verifyUndo`), and `npm run check` and the site's type check pass on it.
 * It also refuses a commit that changed a path outside the tenant layer since the run began, a dirty tree, `main`
 * before `dev` on the Vercel route, and a remote branch that is not behind the commit (a fast-forward only: the
 * person's later work is never overwritten).
 *
 * A content push sends the content checkout's own branch, only after the snapshot is on record, and it judges the
 * content, not only the paths: every path is on the content writer's closed list (`content-paths.mjs` `WRITE_LIST`);
 * every added or changed file is byte for byte what the run wrote (`<run>/content-written.json`); a deleted file is one
 * the run wrote and took back itself; a published page (`publishAt` not null) is never changed or deleted; and
 * `design/elo.json` is deleted only after the live commit was confirmed (`run.mjs live`).
 *
 * `--words` is what the person answered to this step's question; it is written into the run record. That record is
 * their answer written down, not a lock: the hard stop is the permission prompt on this command.
 * The last stdout line is the closed JSON result `{"step", "exit", "key", ...}`; the line above it is the sentence.
 */
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { EXIT } from '../studio-admin/exit.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { hiddenPage, publishedState, sha256, writeKind } from './content-paths.mjs';
import { holdingPass } from './compare.mjs';
import { DraftStop, readRecord, readRemoved } from './drafts.mjs';
import { assertRunFolder } from './preview.mjs';
import { LIVE_BRANCH, RunStop, STUDIO_BRANCH, contentCommitted, contentCurrent, defaultDeps, git, gitRaw, headOf, isDirty, isRunCodePath, noteAnswer, readRun, verifyUndo, writeRun } from './run.mjs';

const TAG = '[design-push]';
export const TARGETS = Object.freeze([STUDIO_BRANCH, LIVE_BRANCH, 'content']);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
const isAncestor = async (root, a, b) => (await gitRaw(root, ['merge-base', '--is-ancestor', a, b])).code === 0;

/** The commit a remote branch stands at, read from the remote itself, or `null` when it has no such branch. */
async function remoteCommit(root, branch) {
  const out = await git(root, ['ls-remote', 'origin', `refs/heads/${branch}`]);
  return lines(out)[0]?.split(/\s+/)[0] ?? null;
}

/** A push without force. A rejected one is reported, never retried another way. */
async function pushCommit(root, commit, branch) {
  const remote = await remoteCommit(root, branch);
  if (remote !== null && remote !== commit) {
    // the remote commit must be known here and behind ours: a fast-forward only
    const known = (await gitRaw(root, ['cat-file', '-e', `${remote}^{commit}`])).code === 0;
    if (!known || !(await isAncestor(root, remote, commit))) throw new RunStop('push-not-fast-forward', { say: 'pushNotFastForward', detail: { target: branch } });
  }
  if (remote === commit) return false;
  const r = await gitRaw(root, ['push', '--quiet', 'origin', `${commit}:refs/heads/${branch}`]);
  if (r.code !== 0) {
    const rejected = /\[rejected\]|non-fast-forward|fetch first/.test(r.err);
    console.error(`${TAG} ERROR git push exit ${r.code}`);
    throw new RunStop(rejected ? 'push-not-fast-forward' : 'push-failed', { say: rejected ? 'pushNotFastForward' : 'pushFailed', detail: { target: branch }, code: EXIT.FAILED });
  }
  return true;
}

/** Whether `commit` has a pass that still holds: named by `pass.json`, re-judged now, over the drafts as they are. */
export const passHolds = (runDir, commit) => holdingPass(runDir)?.commit === commit;

/**
 * Pushes the checked-out commit of the clone to `dev` or `main`, or refuses. `deps.check` runs `npm run check` and
 * `deps.typecheck` the site's type check (asked for an undo commit only: a pass commit was built and compared). A pass commit also needs the content checkout: the
 * yes was said over the published content of the sheet, so the checkout must hold what its remote holds and still give
 * the fingerprint of the pass (`published-state-changed` sends the run back to the comparison).
 */
export async function pushCode({ root, runDir, target, words, checkout = null, contentDir = 'content', deps = defaultDeps(root), now = new Date() }) {
  if (![STUDIO_BRANCH, LIVE_BRANCH].includes(target) || typeof words !== 'string' || words.trim() === '') throw new RunStop('usage', { code: EXIT.USAGE });
  let record = readRun(runDir);
  if (record === null) throw new RunStop('no-run', { code: EXIT.USAGE });
  if (await isDirty(root)) throw new RunStop('uncommitted-changes', { say: 'pushRefusedNoPass' });
  const commit = await headOf(root);

  const undo = record.undo?.commit === commit;
  if (undo) {
    const broken = await verifyUndo(root, record, commit);
    if (broken.length > 0) throw new RunStop('undo-not-verified', { say: 'undoNotVerified', detail: { files: broken } });
    if (!(await deps.check())) throw new RunStop('checks-fail', { say: 'undoChecksFail' });
    // `npm run check` type-checks the tests' project only: a look module taken back under a kept block's import
    // would get through to the build. The site's own type check must pass on the undo commit too.
    if (!(await deps.typecheck())) throw new RunStop('undo-types-fail', { say: 'undoChecksFail' });
  } else {
    if (record.undo) throw new RunStop('undo-not-verified', { say: 'undoNotVerified', detail: { files: ['(not the recorded undo commit)'] } });
    if (!checkout) throw new RunStop('usage', { code: EXIT.USAGE });
    const pass = holdingPass(runDir);
    if (pass === null || pass.commit !== commit) throw new RunStop('no-pass', { say: 'pushRefusedNoPass' });
    // the fingerprint is read from the files: they must be the checkout's commit (no uncommitted change), and that
    // commit must hold what the remote holds. Old bytes laid back on disk are not what visitors are served.
    await contentCommitted(checkout, contentDir);
    await contentCurrent(checkout);
    if (pass.publishedState !== publishedState(join(checkout, contentDir))) throw new RunStop('published-state-changed', { say: 'publishedChanged' });
  }
  // design D1 step 4: a run changes the tenant layer and the generated files, nothing else. The undo of a finished run
  // stands on the live commit it began on (`undo.from`, `run.mjs` `liveGround`): what is below that is live already (a
  // core update since the run) and not this push's to judge, so only what the undo put on top of it is read.
  const since = undo && record.undo.from ? record.undo.from : record.base;
  const outside = lines(await git(root, ['diff', '--no-renames', '--name-only', since, commit])).filter((p) => !isRunCodePath(p));
  if (outside.length > 0) throw new RunStop('paths-outside', { say: 'pushOutsidePaths', detail: { files: outside } });
  if (target === LIVE_BRANCH && record.route === 'vercel' && record.pushes.dev !== commit) throw new RunStop('dev-first', { say: 'pushDevFirst' });

  const sent = await pushCommit(root, commit, target);
  if (target === LIVE_BRANCH && record.route === 'vercel' && typeof deps.triggerProductionDeploy === 'function') {
    const dep = await deps.triggerProductionDeploy();
    if (!dep?.ok) {
      console.error(`${TAG} ERROR vercel production deploy trigger failed (${dep?.key ?? 'error'})`);
      throw new RunStop('vercel-deploy-failed', { say: 'pushFailed', detail: { target, vercelKey: dep?.key ?? 'setup.vercelFailed' }, code: EXIT.FAILED });
    }
  }
  record = noteAnswer(record, `push-${target}`, words, now);
  writeRun(runDir, { ...record, pushes: { ...record.pushes, [target]: commit } });
  return { commit, target, sent, undo };
}

const LIVE_TYPES = 'design/elo.json';

/** The bytes of `path` at `commit`, or `null` when it is not a readable file there. */
async function blobAt(checkout, commit, path) {
  const r = await gitRaw(checkout, ['cat-file', 'blob', `${commit}:${path}`]);
  return r.code === 0 ? Buffer.from(r.out, 'utf8') : null;
}

/**
 * The changes between the content remote and `commit` that the run did not make (`[]` = every one is the run's own).
 * A file added or changed must hash to the run's write record; a deleted one to what the run wrote and removed itself.
 * A page that visitors are served on either side is never the run's to change, the live-type list goes only once
 * the live commit is confirmed, and new or changed content never goes without that list.
 */
async function notRunWritten(checkout, { remote, commit, prefix, runDir, record }) {
  const written = readRecord(runDir);
  const removed = readRemoved(runDir);
  const liveConfirmed = isObject(record.live) && record.live.commit === record.pushes.main;
  const foreign = [];
  let content = false;
  for (const line of lines(await git(checkout, ['diff', '--no-renames', '--name-status', remote, commit]))) {
    const [status, ...rest] = line.split(/\s+/);
    const path = rest.join(' ');
    const rel = path.slice(prefix.length);
    const was = status[0] === 'A' ? null : await blobAt(checkout, remote, path);
    const now = status[0] === 'D' ? null : await blobAt(checkout, commit, path);
    const page = writeKind(rel) === 'hidden-page';
    let own;
    if (status[0] === 'D') own = was !== null && (removed[rel] ?? []).includes(sha256(was)) && (rel !== LIVE_TYPES || liveConfirmed);
    else own = now !== null && written[rel] === sha256(now) && (!page || hiddenPage(now));
    if (page && status[0] !== 'A' && (was === null || !hiddenPage(was))) own = false;
    if (!own) foreign.push(path);
    if (status[0] !== 'D' && rel !== LIVE_TYPES) content = true;
  }
  // the writer's own rule (`drafts.mjs` `live-types-missing`), asked again here: drafts never reach the Studio
  // without the list of the live block types beside them, however the list went missing on the way
  const list = `${prefix}${LIVE_TYPES}`;
  if (content && (await blobAt(checkout, commit, list)) === null) foreign.push(list);
  return [...new Set(foreign)].sort();
}

/** Pushes the content checkout's branch: the run's own writes on the closed write list, after the snapshot. */
export async function pushContent({ runDir, checkout, contentDir = 'content', words, now = new Date() }) {
  if (typeof words !== 'string' || words.trim() === '') throw new RunStop('usage', { code: EXIT.USAGE });
  let record = readRun(runDir);
  if (record === null) throw new RunStop('no-run', { code: EXIT.USAGE });
  if (!record.snapshot) throw new RunStop('snapshot-missing', { say: 'snapshotFirst' });
  if (await isDirty(checkout)) throw new RunStop('content-checkout-dirty', { code: EXIT.USAGE });
  const branch = (await git(checkout, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  if (branch === 'HEAD') throw new RunStop('content-not-on-a-branch', { code: EXIT.USAGE });
  const commit = await headOf(checkout);
  const remote = await remoteCommit(checkout, branch);
  if (remote === null) throw new RunStop('content-remote-missing', { code: EXIT.USAGE });
  if ((await gitRaw(checkout, ['cat-file', '-e', `${remote}^{commit}`])).code !== 0 || !(await isAncestor(checkout, remote, commit))) {
    throw new RunStop('push-not-fast-forward', { say: 'pushNotFastForward', detail: { target: 'content' } });
  }
  const prefix = `${contentDir}/`;
  const outside = lines(await git(checkout, ['diff', '--no-renames', '--name-only', remote, commit])).filter((p) => !p.startsWith(prefix) || writeKind(p.slice(prefix.length)) === null);
  if (outside.length > 0) throw new RunStop('paths-outside', { say: 'pushOutsidePaths', detail: { files: outside } });
  let foreign;
  try {
    foreign = await notRunWritten(checkout, { remote, commit, prefix, runDir, record });
  } catch (e) {
    // an unreadable write record judges nothing: nothing leaves
    if (e instanceof DraftStop) throw new RunStop(e.key, { detail: e.detail, code: e.code });
    throw e;
  }
  if (foreign.length > 0) throw new RunStop('content-not-run-written', { say: 'pushContentNotOwn', detail: { files: foreign } });
  const sent = await pushCommit(checkout, commit, branch);
  record = noteAnswer(record, 'push-content', words, now);
  writeRun(runDir, { ...record, pushes: { ...record.pushes, content: commit } });
  return { commit, target: 'content', sent };
}

async function main(argv) {
  const o = {};
  const values = new Set(['--run', '--root', '--lang', '--target', '--content', '--content-dir', '--words']);
  let lang = 'hu';
  const done = (exit, key, { say = null, namespace = 'design', ...more } = {}) => {
    if (say) console.log(msg(say, { files: (more.files ?? []).join(', ') }, lang, namespace));
    console.log(JSON.stringify({ step: 'push', exit, key, ...(say ? { say } : {}), ...more }));
    process.exitCode = exit;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    // `--force` and its kin are not flags of this command: there is no way to ask for one
    if (values.has(a) && !(a in o) && argv[i + 1] !== undefined) o[a] = argv[(i += 1)];
    else return done(EXIT.USAGE, 'usage');
  }
  const contentDir = o['--content-dir'] ?? 'content';
  if (!o['--run'] || !TARGETS.includes(o['--target']) || !o['--words'] || !['hu', 'en'].includes(o['--lang'] ?? 'hu') || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(contentDir)) return done(EXIT.USAGE, 'usage');
  lang = o['--lang'] ?? 'hu';
  const root = resolve(o['--root'] ?? process.cwd());
  const runDir = resolve(o['--run']);
  try {
    try {
      assertRunFolder(root, runDir);
    } catch (e) {
      return done(EXIT.USAGE, e?.key ?? 'usage', e?.detail ?? {});
    }
    const checkout = o['--content'] ? resolve(o['--content']) : null;
    if (o['--target'] === 'content') {
      if (!checkout) return done(EXIT.USAGE, 'usage');
      const r = await pushContent({ runDir, checkout, contentDir, words: o['--words'] });
      return done(EXIT.OK, 'pushed', r);
    }
    const r = await pushCode({ root, runDir, checkout, contentDir, target: o['--target'], words: o['--words'] });
    done(EXIT.OK, 'pushed', r);
  } catch (e) {
    if (e instanceof RunStop) return done(e.code, e.key, { say: e.say, namespace: e.namespace, ...e.detail });
    console.error(`${TAG} ERROR ${e?.name ?? 'Error'}`);
    done(EXIT.FAILED, 'failed');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
