#!/usr/bin/env node
/**
 * The run record of the design recipe and the steps that hang on it (selfhost-design-recipe D1 step 1, D6, D7).
 *
 *   node scripts/design/run.mjs status
 *   node scripts/design/run.mjs start    --route vercel|server --site https://<the live site>
 *   node scripts/design/run.mjs snapshot --run <run folder> --content <checkout> --id <the Studio's snapshot id>
 *   node scripts/design/run.mjs live     --run <run folder> --content <checkout> [--server-current <commit>]
 *   node scripts/design/run.mjs finish   --run <run folder>
 *   node scripts/design/run.mjs undo     --run <run folder> --content <checkout> [--restore done|by-hand|none]
 *                                        [--accept <content path>]… [--words "<what the person said>"]
 *   [--root <the clone>] [--content-dir content] [--lang hu|en]
 *
 * - `status` looks for a run first (design D7): an open one is offered for going on or undoing, a finished one for
 *   undoing. It prints the step the run stands at, read from the record and the clone, never from memory. A finished
 *   run whose undo is under way is offered for going on with that undo (`design.runUndoOpen`), and the line names the
 *   branches the undo commit is already on (`undoPushed`) and the branch the next call runs on (`branch`).
 * - `start` refuses a NEW run in the source repository, while another run is open, on uncommitted changes, on `dev` ≠
 *   `main` (the Vercel route), when the checked-out commit is not the remote `main` (both routes: an unpushed commit
 *   never rides into a run) and on a failing `npm run check`; each refusal names its way out. Then it makes the run
 *   folder `.set/design/<run>/` (mode 0700), the branch `design/<run>`, the record, and `<run>/drafts/design/elo.json` with the
 *   block types of the code that is live now.
 * - `snapshot`, `live` and `undo` read what visitors are served from the content checkout, so they stop on a checkout
 *   that is behind its remote (`content-behind`, `design.contentBehind`: pull, then run again).
 * - `snapshot` records the Studio's snapshot the person's Claude took (`studio_create_site_snapshot`) with what
 *   visitors are served at that moment. It comes before the first content write (`drafts.mjs` refuses without it), and
 *   a resumed run keeps the first one.
 * - `live` removes `design/elo.json` only when the deployment of EXACTLY the pushed commit is confirmed (the removal is
 *   a commit of the content checkout, `contentCommit` on the result line; it is pushed with `push.mjs`): on Vercel the
 *   newest READY production deployment is of that commit; on a server `deploy.sh status` names it (`--server-current`
 *   takes its `current:` value). A 200 from the site proves nothing, the old build answers too. Not told: it stays.
 * - `finish` closes a run whose commit on the live branch is confirmed live and whose list is gone from the content
 *   (or an undo whose commit is on both branches), stops a preview that is still served and removes the preview's
 *   content copy. On the own-server route the
 *   first `live` comes before the content write and has no list to remove; the write lays it, and `live` once more
 *   takes it away.
 * - `undo` is design D6's one rule, steps 0 to 4 (step 5 is `push.mjs` and `live`):
 *   0. the paths the run changed are still as its last commit left them, else it stops before touching content. The
 *      last commit is the newest of the run: the later of its two pushes, and on an open run's own branch what the run
 *      itself committed since. A merge, a commit that is on the remote, or one outside the run's paths is not the
 *      run's: the undo stops and names the paths (or, where no path differs, says that a commit is not the run's own),
 *      and a core update that reached the branch stays.
 *      A FINISHED run owns no branch, so its undo begins only where nothing of the clone can be mistaken for the run's:
 *      on a local `main` that IS the remote live branch (`liveGround`; the run's old branch, a `main` behind or ahead
 *      of the remote and a detached commit are refused with `undo-not-live`, before anything is touched). That commit
 *      is recorded (`undo.from`). Whatever was on `main` then is live: it is judged once, by its paths (this step), is
 *      never taken back and stops no later call. Only what is committed on top of it afterwards is the undo's own: the
 *      fix a stopped undo asked for (it did not type-check, or its unpushed commit was refused), under the bound above;
 *   1.–2. what visitors are served must match the snapshot (pages, menu, frame, company data; hidden pages and publish
 *      times ignored). It names what differs; the restore is the person's yes in the Studio, and an item that cannot
 *      be put back goes on only with `--accept` and the person's words. Until then the code is left as it is;
 *   3. the run's untouched proposals are removed, and where no snapshot restore ran its untouched drafts and hidden
 *      pages too (`drafts.mjs` `removeRunContent`); a changed one is named and kept;
 *   4. one undo commit returns every look file to what it was before the run and leaves the block files as they are.
 *   Before any push the run's branch is just left, and the run ends: its preview is stopped and `<run>/preview/` removed.
 *
 * Block files (kept by an undo): the declarations and renderer table, the text limits, the generated extension
 * document, a NEW file under the tenant's `blocks/` folder, `styles/kit.css`, `styles/design-blocks.css` and the
 * import lines of those two in `globals.css`. Every other path the run changed is a look file. A look MODULE the run
 * created that a kept file imports is kept as well (an emptied module breaks the import); a style sheet in that place
 * is left empty. The undo type-checks its commit before it makes it (`commitUndo`): where the first plan does not pass,
 * a look module the run only changed is kept too where a kept file imports it, and it is named to the person; where
 * that does not pass either, nothing is made and nothing is touched. `push.mjs` checks the commit once more. An undo
 * commit that was refused before any push is planned again by the next `undo`, over the fix committed since, on an
 * open run and on a finished one. The plan is always over the paths the RUN changed: a file only the fix touched stays
 * as the fix left it. `live` confirms nothing for an undo that has no commit yet.
 *
 * The last stdout line is the closed JSON result `{"step", "exit", "key", ...}`: ids, counts and file names, never a
 * text of a page. Where the person must hear something, the line above it is the catalogue sentence (`design.<say>`).
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { CHECK_NOT_SPLIT, DESCRIPTOR_FILE, LOCALE_FILE, LOCALE_GATE, STORE_PATH_ENV, isRepoName, namesSecondLanguage } from '../setup/locale-gate.mjs';
import { npmCommand, childEnv, run as spawnRun, toolCommand } from '../setup/spawn.mjs';
import { checkGates } from '../setup/update.mjs';
import { EXIT } from '../studio-admin/exit.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { publicContentFiles, sha256 } from './content-paths.mjs';
import { readPass } from './compare.mjs';
import { DRAFT_SAY, DraftStop, RUN_DRAFTS, assertCheckoutCurrent, assertCleanCheckout, commitContent, readRecord, removeLiveTypes, removeRunContent } from './drafts.mjs';
import { assertRunFolder, endPreview, setFolderIgnored } from './preview.mjs';
import { readScreens } from './source.mjs';

const TAG = '[design-run]';
export const RUN_FILE = 'run.json';
export const RUNS_DIR = join('.set', 'design');
export const ROUTES = Object.freeze(['vercel', 'server']);
export const STUDIO_BRANCH = 'dev';
export const LIVE_BRANCH = 'main';
/** The file that only the source repository has (`scripts/setup/check-step.mjs` `SOURCE_MARKER`). */
const SOURCE_MARKER = join('services', 'provisioner', 'package.json');
/** The Studio restores at most this many documents in one go (`src/lib/studio/site-snapshot.ts` `RESTORE_MAX_CHANGES`). */
export const RESTORE_LIMIT = 100;

const LIVE_TYPES = 'design/elo.json';
const BLOCKS_DIR = 'src/tenant/layout/components/blocks/';
const STYLES_DIR = 'src/tenant/layout/styles/';
export const GLOBALS = `${STYLES_DIR}globals.css`;
/** The two style files that belong to block types; their import lines in `globals.css` stay with them. */
export const BLOCK_STYLES = Object.freeze([`${STYLES_DIR}kit.css`, `${STYLES_DIR}design-blocks.css`]);
/**
 * Declarations, the renderer table, the text limits, and the generated extension-point document. The lock file is not
 * among them, although the update flow commits it (`scripts/setup/update.mjs` `AFTER_FILES`): nothing in the recipe
 * changes a dependency, and a lock whose `resolved` address points elsewhere must not pass the push gate.
 */
export const DECLARATION_FILES = Object.freeze([
  'src/tenant/tema.ts',
  `${BLOCKS_DIR}berloBlocks.tsx`,
  'src/tenant/tartalmi-iranymutatas.ts',
  'src/tenant/extensions.ts',
  'docs/extension-points.md',
]);
/** Where a run may change code (design D1 step 4), beside the generated files above. */
const CODE_PATHS = Object.freeze([/^src\/tenant\//, /^public\/tema\//]);
export const isRunCodePath = (path) => CODE_PATHS.some((r) => r.test(path)) || DECLARATION_FILES.includes(path);

/**
 * A stop: `key` is the closed result key, `say` the catalogue key of the sentence, `detail` ids and file names.
 * `namespace`: the catalogue group of `say` when it is not `design` (a sentence the setup walks own).
 */
export class RunStop extends Error {
  constructor(key, { say = null, detail = {}, code = EXIT.REFUSED, namespace = 'design' } = {}) {
    super(key);
    this.key = key;
    this.say = say;
    this.detail = detail;
    this.code = code;
    this.namespace = namespace;
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const SHA = /^[0-9a-f]{40}$/;

function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

// ── the record ─────────────────────────────────────────────────────────────────────────────────

/** The record of a run, or `null` when the folder has none. An unreadable record is a stop, never "no run". */
export function readRun(runDir) {
  const file = join(runDir, RUN_FILE);
  if (!existsSync(file)) return null;
  let r;
  try {
    r = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new RunStop('run-record-unreadable', { code: EXIT.USAGE });
  }
  const ok = isObject(r) && r.v === 1 && typeof r.id === 'string' && ['open', 'finished', 'undone'].includes(r.state) && ROUTES.includes(r.route)
    && SHA.test(r.base ?? '') && typeof r.branch === 'string' && isObject(r.pushes) && Array.isArray(r.answers);
  if (!ok) throw new RunStop('run-record-unreadable', { code: EXIT.USAGE });
  return r;
}

export function writeRun(runDir, record) {
  writeAtomic(join(runDir, RUN_FILE), `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

/** Writes down what the person said at a step. It is their answer on record, not a lock. */
export function noteAnswer(record, step, words, now = new Date()) {
  return { ...record, answers: [...record.answers, { step, words: String(words).trim().slice(0, 2000), at: now.toISOString() }] };
}

/** Every run of the clone, newest first. */
export function listRuns(root) {
  const dir = join(root, RUNS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => ({ runDir: join(dir, e.name), record: readRun(join(dir, e.name)) }))
    .filter((r) => r.record !== null)
    .sort((a, b) => String(b.record.startedAt).localeCompare(String(a.record.startedAt)));
}

/** The last code commit of the run that left the machine, or `null` before any push. */
export const runHead = (record) => record.pushes.main ?? record.pushes.dev ?? null;

/**
 * The newest commit of the run, which is what an undo takes back to the run's base; `null` before any push.
 * - Of the two pushes it is the later one: `dev` may be ahead of `main` after a second round.
 * - While the run is open and the clone stands on the run's own branch, what the run committed there since the last
 *   push is the run's too (a fix after the second look). That holds only for commits the run can have made
 *   (`notOfTheRun`); with anything else among them the undo stops here, before it touches anything, and names the
 *   paths. An undo that took those back would remove a core update from the live branch.
 * - A finished run has no branch of its own any more, so nothing committed since is taken with it: its undo stands on
 *   the live commit instead (`liveGround`).
 */
export async function newestRunCommit(root, record, at) {
  const { dev, main } = record.pushes;
  let head = main ?? dev ?? null;
  if (head === null) return null;
  if (dev && main && dev !== main && (await isAncestor(root, main, dev))) head = dev;
  if (record.state !== 'open' || (await currentBranch(root)) !== record.branch) return head;
  if (at === head || !(await isAncestor(root, head, at))) return head;
  const foreign = await notOfTheRun(root, head, at);
  if (foreign === null) return at;
  throw notOwn(foreign);
}

/**
 * The stop for commits that are not the run's own. One that left no path different (an empty commit from the remote)
 * has no file to name.
 */
const notOwn = (files) => new RunStop('undo-path-changed', { say: files.length > 0 ? 'undoPathChanged' : 'undoCommitNotOwn', detail: { files } });

/**
 * Where the undo of a FINISHED run stands: the commit of the remote live branch, under the local `main` the clone is on.
 * `main` is not a branch the run owns, so the undo must never have to guess whose a commit there is:
 * - it BEGINS only when the checked-out `main` is exactly that commit. The run's old branch (where `finish` leaves the
 *   clone), a `main` that was not pulled, a detached commit, and a `main` with a commit of its own on top (the
 *   person's, another session's) are refused, before anything is touched (`undo-not-live`, `design.undoNotLive`: pull,
 *   or set the commit aside or let it go live first). The caller records the commit as `undo.from`;
 * - it GOES ON (a stopped undo, called again) while `main` still holds the live commit. What is on top of it was
 *   committed after the undo began, and must be the undo's own: the fix, or an undo commit that was refused
 *   (`notOfTheRun`), else it stops and names the paths. The live branch may have moved forward meanwhile (a core
 *   update, pulled or rebased under the fix): the undo then stands on the newer live commit, and `undo.from` follows.
 * Everything at or below the returned commit is live already: step 0 judges it by the run's paths, once, and no call
 * takes it back.
 */
async function liveGround(root, record, at) {
  const notLive = new RunStop('undo-not-live', { say: 'undoNotLive', detail: { branch: LIVE_BRANCH } });
  const heads = await remoteHeads(root);
  const live = heads[LIVE_BRANCH];
  if (live === null || (await currentBranch(root)) !== LIVE_BRANCH) throw notLive;
  // Vercel: the undo goes to `dev` first. A `dev` with a commit the live branch lacks would refuse that push, after the
  // content was already taken back. A commit this clone never fetched cannot be below `live`, so it counts too.
  const dev = record.route === 'vercel' ? heads[STUDIO_BRANCH] : null;
  if (dev && dev !== live && dev !== at && !(await isAncestor(root, dev, live))) {
    throw new RunStop('undo-branches-differ', { say: 'undoBranchesDiffer', detail: { branch: STUDIO_BRANCH } });
  }
  if (at === live) return live;
  const began = record.undo?.from ?? null;
  if (began === null || (await gitRaw(root, ['cat-file', '-e', `${live}^{commit}`])).code !== 0) throw notLive;
  if (!(await isAncestor(root, began, live)) || !(await isAncestor(root, live, at))) throw notLive;
  const foreign = await notOfTheRun(root, live, at);
  if (foreign !== null) throw notOwn(foreign);
  return live;
}

/**
 * The paths that `from..to` moved in a way the run cannot have; `null` when every commit there is the run's own. A
 * commit is the run's only when all three hold:
 * - none of the commits is a merge: the run commits one after another, a merge brings in somebody else's work;
 * - none of them is on the remote: the run's commits get there only through `push.mjs`, which records them, so `from`
 *   already is the newest of those. The remote's branches are asked of the remote itself and of what was fetched;
 * - each of them changed only paths a run may change (`isRunCodePath`).
 * The first two name every path that differs (none, when the commits left the tree as it was), the third the paths
 * outside.
 */
async function notOfTheRun(root, from, to) {
  const range = `${from}..${to}`;
  const differing = async () => lines(await git(root, ['diff', '--no-renames', '--name-only', from, to]));
  if (lines(await git(root, ['rev-list', '--merges', range])).length > 0) return differing();
  const known = [];
  for (const sha of Object.values(await remoteHeads(root))) {
    if (sha !== null && (await gitRaw(root, ['cat-file', '-e', `${sha}^{commit}`])).code === 0) known.push(sha);
  }
  const later = lines(await git(root, ['rev-list', range]));
  const onlyHere = lines(await git(root, ['rev-list', range, '--not', ...known, '--remotes=origin']));
  if (onlyHere.length !== later.length) return differing();
  const touched = lines(await git(root, ['log', '--no-renames', '--format=', '--name-only', range]));
  const outside = [...new Set(touched.filter((p) => !isRunCodePath(p)))].sort();
  return outside.length > 0 ? outside : null;
}

/**
 * The step a run stands at, from the record and two facts of the clone (design D7). A closed session loses nothing:
 * whatever was not recorded is done again from its start.
 */
export function nextStep(record, { head, passCommit, hasSource, contentWritten, listWritten = false }) {
  if (record.state === 'undone') return 'undone';
  if (record.undo) return 'undo';
  if (record.state === 'finished') return 'done';
  const pushed = runHead(record);
  if (pushed === null || pushed !== head) {
    if (!hasSource) return 'source';
    // no pass for this commit yet: a restart mid-build builds and compares again
    if (passCommit !== head) return 'build';
  }
  const content = contentWritten && record.pushes.content !== null;
  if (record.route === 'vercel') {
    if (record.pushes.dev !== head && record.pushes.main !== head) return 'dev';
    if (!record.snapshot || !content) return 'content';
    if (record.pushes.main !== head) return 'main';
  } else {
    if (!record.snapshot) return 'snapshot';
    if (record.pushes.main !== head) return 'main';
    if (!content) return 'content';
  }
  // `listWritten`: the run's list of live types is in the content (again): publishing waits for `live` to remove it.
  // And the commit confirmed live must be the newest one on the live branch: after a fix round's second push the
  // first round's confirmation says nothing about it (`finishRun` asks the same).
  if (!record.liveTypesRemoved || listWritten || record.live?.commit !== record.pushes.main) return 'confirm-live';
  return 'publish';
}

/**
 * The catalogue key of a step's name, for the sentence the person hears (`design.runOpen`). The result line keeps the
 * token; the person never reads one.
 */
export const STEP_SAY = Object.freeze({
  source: 'stepSource', build: 'stepBuild', dev: 'stepDev', content: 'stepContent', snapshot: 'stepSnapshot', main: 'stepMain',
  'confirm-live': 'stepConfirmLive', publish: 'stepPublish', undo: 'stepUndo',
});

// ── git ────────────────────────────────────────────────────────────────────────────────────────

/** `git -C root args` with the closed child environment. Returns `{code, out, err}`; never throws on a non-zero exit. */
export async function gitRaw(root, args) {
  const c = toolCommand('git', ['-C', root, ...args]);
  if (!c.file) throw new RunStop('git-missing', { code: EXIT.FAILED });
  const r = await spawnRun(c.file, c.args, { env: c.env });
  return { code: r.code, out: r.stdout, err: r.stderr };
}

export async function git(root, args) {
  const r = await gitRaw(root, args);
  if (r.code !== 0) {
    console.error(`${TAG} ERROR git ${args[0]} exit ${r.code}`);
    throw new RunStop('git-failed', { detail: { command: args[0] }, code: EXIT.FAILED });
  }
  return r.out;
}

const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
export const headOf = async (root) => (await git(root, ['rev-parse', 'HEAD'])).trim();
/** The checked-out branch's name; `HEAD` on a detached commit. */
const currentBranch = async (root) => (await git(root, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
export const isDirty = async (root) => (await git(root, ['status', '--porcelain'])).trim() !== '';
const isAncestor = async (root, a, b) => (await gitRaw(root, ['merge-base', '--is-ancestor', a, b])).code === 0;

/** The commits of `origin`'s branches, read from the remote itself: `{ dev: sha|null, main: sha|null }`. */
export async function remoteHeads(root) {
  const out = await git(root, ['ls-remote', 'origin', `refs/heads/${STUDIO_BRANCH}`, `refs/heads/${LIVE_BRANCH}`]);
  const heads = { [STUDIO_BRANCH]: null, [LIVE_BRANCH]: null };
  for (const l of lines(out)) {
    const [sha, ref] = l.split(/\s+/);
    if (ref === `refs/heads/${STUDIO_BRANCH}`) heads[STUDIO_BRANCH] = sha;
    if (ref === `refs/heads/${LIVE_BRANCH}`) heads[LIVE_BRANCH] = sha;
  }
  return heads;
}

// ── start ──────────────────────────────────────────────────────────────────────────────────────

/** The real transports of a clone. Tests pass their own `check`, `liveTypes` and `liveCommit`. */
export function defaultDeps(root) {
  return {
    /**
     * `npm run check` with the closed child environment; resolves whether it passed.
     *
     * One language: one child, as before. A second language (site-second-language-guided D5): the chain is split
     * (`checkGates`) and run one child per gate, in the chain's order, stopping at the first red one as `&&` does. A
     * `gh repo clone` child makes a shallow clone of the content repository the setup state names; the
     * `check:locale-content` child, and no other, gets its path, so the mirror check runs exactly as it does today
     * and the token never leaves `gh`. The clone is removed after the gates, pass or fail. A chain that cannot be
     * split stops before any child (`setup.siteLanguageCheckNotSplit`).
     */
    async check() {
      const npm = npmCommand();
      if (!npm.file) return false;
      const npmRun = async (args, extra) => (await spawnRun(npm.file, [...npm.prefixArgs, ...args], { env: childEnv('npm', extra ? { extra } : {}), cwd: root, stdio: ['ignore', 2, 2] })).code === 0;
      const text = (rel) => {
        try {
          return readFileSync(join(root, rel), 'utf8');
        } catch {
          return null;
        }
      };
      if (!namesSecondLanguage({ descriptorText: text(DESCRIPTOR_FILE), localeFileText: text(LOCALE_FILE) })) return npmRun(['run', 'check']);
      const gates = checkGates(text('package.json') ?? '');
      if (!gates) throw new RunStop('check-not-split', { say: CHECK_NOT_SPLIT, namespace: 'setup' });
      let repo = null;
      try {
        const { readState } = await import('../setup/state.mjs');
        repo = readState(root)?.ids?.contentRepo ?? null;
      } catch {
        repo = null;
      }
      // without a setup state the gate judges the tree by its own rules (a seed tree is its own store)
      const clone = isRepoName(repo) ? join(root, RUNS_DIR, `.locale-store-${process.pid}-${Date.now()}`) : null;
      try {
        if (clone) {
          const gh = toolCommand('gh', ['repo', 'clone', repo, clone, '--', '--depth', '1', '--quiet']);
          if (!gh.file) return false;
          // the clone holds the client's content: owner-only, parents included
          mkdirSync(clone, { recursive: true, mode: 0o700 });
          // gh's own lines name a failed clone (not signed in, no network); without the store the gate proves nothing
          if ((await spawnRun(gh.file, gh.args, { env: gh.env, cwd: root, stdio: ['ignore', 2, 2] })).code !== 0) return false;
        }
        for (const gate of gates) {
          if (!(await npmRun(['run', gate], clone && gate === LOCALE_GATE ? { [STORE_PATH_ENV]: clone } : undefined))) return false;
        }
        return true;
      } finally {
        if (clone) rmSync(clone, { recursive: true, force: true });
      }
    },
    /** The site's own type check (`tsc -p tsconfig.json --noEmit`, the compiler of the clone); resolves whether it passed. */
    async typecheck() {
      const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
      if (!existsSync(tsc)) return false;
      const r = await spawnRun(process.execPath, [tsc, '-p', 'tsconfig.json', '--noEmit'], { env: childEnv('npm'), cwd: root, stdio: ['ignore', 2, 2] });
      return r.code === 0;
    },
    /** The tenant block types of the code in the clone. At the start of a run that is the live code. */
    async liveTypes() {
      const [{ osszesBlokkTipus }, { isTenantName }] = await Promise.all([import('../../src/lib/blocks/berlo-tipusok.ts'), import('../../src/lib/blocks/tenant-names.ts')]);
      return osszesBlokkTipus().filter((t) => isTenantName(t)).sort();
    },
    /** Whether the newest READY production deployment on Vercel is of exactly `commit`. Any doubt is a no. */
    async liveCommit(commit) {
      try {
        const [{ readState }, vercel] = await Promise.all([import('../setup/state.mjs'), import('../setup/vercel.mjs')]);
        const ids = readState(root).ids;
        const client = vercel.createClient({ runner: vercel.cliRunner(root), project: ids.vercelProject, team: ids.vercelTeam ?? null });
        const data = await client.get('/v6/deployments', { projectId: client.project, target: 'production', limit: 100 });
        return liveDeploymentIs(data?.deployments, commit);
      } catch (e) {
        console.error(`${TAG} WARN the live deployment could not be read (${e?.key ?? e?.name ?? 'error'})`);
        return false;
      }
    },
    /** Triggers a Vercel Production deployment of `main` so Vercel does not skip `commit` due to `dev` SHA deduplication. */
    async triggerProductionDeploy() {
      try {
        const [{ readState }, vercel] = await Promise.all([import('../setup/state.mjs'), import('../setup/vercel.mjs')]);
        const ids = readState(root)?.ids;
        if (!ids?.vercelProject || !ids?.siteRepo) return { ok: true, skipped: true };
        const client = vercel.createClient({ runner: vercel.cliRunner(root), project: ids.vercelProject, team: ids.vercelTeam ?? null });
        return await vercel.triggerBranchDeploy(client, { repo: ids.siteRepo, ref: vercel.PRODUCTION_BRANCH });
      } catch (e) {
        return { ok: false, key: e?.key ?? 'setup.vercelFailed' };
      }
    },
  };
}

/** The newest READY production deployment of a Vercel list is of exactly `commit`. */
export function liveDeploymentIs(deployments, commit) {
  if (!Array.isArray(deployments) || !SHA.test(commit ?? '')) return false;
  const ready = deployments
    .filter((d) => (d?.readyState ?? d?.state) === 'READY' && d?.target === 'production')
    .sort((a, b) => Number(b.created ?? b.createdAt ?? 0) - Number(a.created ?? a.createdAt ?? 0));
  return ready.length > 0 && ready[0]?.meta?.githubCommitSha === commit;
}

/** What `deploy.sh status` printed as `current:` names `commit`: its full id or a prefix of at least 7 characters. */
export const serverCurrentIs = (current, commit) => typeof current === 'string' && /^[0-9a-f]{7,40}$/.test(current) && SHA.test(commit ?? '') && commit.startsWith(current);

function siteOrigin(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.pathname !== '/' || u.search || u.username || u.password) throw new Error('shape');
    return u.origin;
  } catch {
    throw new RunStop('site-invalid', { code: EXIT.USAGE });
  }
}

/**
 * Starts a new run, or refuses with the way out (design D1 step 1). The refusals apply to a NEW run only: an open
 * run is offered instead (`run-open`), and its own branch, commits and drafts are never a reason to refuse.
 */
export async function startRun({ root, route, site, deps = defaultDeps(root), now = new Date() }) {
  if (!ROUTES.includes(route)) throw new RunStop('usage', { code: EXIT.USAGE });
  const origin = siteOrigin(site);
  if (existsSync(join(root, SOURCE_MARKER))) throw new RunStop('source-repository', { say: 'startSourceRepo' });
  if (!setFolderIgnored(root)) throw new RunStop('set-folder-not-ignored', { say: 'setFolderNotIgnored', detail: { files: ['.gitignore'] } });
  const open = listRuns(root).find((r) => r.record.state === 'open');
  if (open) throw new RunStop('run-open', { say: 'runOpen', detail: { run: open.record.id } });
  if (await isDirty(root)) throw new RunStop('uncommitted-changes', { say: 'startDirty' });
  const heads = await remoteHeads(root);
  if (route === 'vercel' && (heads.dev === null || heads.main === null || heads.dev !== heads.main)) throw new RunStop('branches-differ', { say: 'startBranchesDiffer' });
  // The run begins at what is live. A commit that is only here (or a clone behind the live branch) would ride into
  // the run: the push gate judges paths from the run's base on, and the base's block types are written down as live.
  if (heads.main === null || (await headOf(root)) !== heads.main) throw new RunStop('head-not-live', { say: 'startNotLive' });
  if (!(await deps.check())) throw new RunStop('checks-fail', { say: 'startChecksFail' });

  const id = `${now.toISOString().slice(0, 10).replaceAll('-', '')}-${now.toISOString().slice(11, 19).replaceAll(':', '')}`;
  const runDir = join(root, RUNS_DIR, id);
  if (existsSync(runDir)) throw new RunStop('run-exists', { detail: { run: id }, code: EXIT.USAGE });
  const base = await headOf(root);
  const branch = `design/${id}`;
  const liveTypes = await deps.liveTypes();
  await git(root, ['switch', '--quiet', '-c', branch]);
  // The run folder will hold a copy of the content and the run's unpublished drafts: the person's alone (principle 4).
  // The mode is set again after the make, since a umask or an existing parent can change what `mkdir` gives.
  mkdirSync(runDir, { recursive: true, mode: 0o700 });
  chmodSync(runDir, 0o700);
  mkdirSync(join(runDir, RUN_DRAFTS, 'design'), { recursive: true });
  // design D6: before any content is written, the Studio's list holds the types of the code that is live
  writeAtomic(join(runDir, RUN_DRAFTS, 'design', 'elo.json'), `${JSON.stringify({ schema: 1, blokkTipusok: liveTypes }, null, 2)}\n`);
  const record = {
    v: 1, id, state: 'open', route, site: origin, branch, base, startedAt: now.toISOString(), liveTypes,
    pushes: { dev: null, main: null, content: null }, snapshot: null, live: null, liveTypesRemoved: false, undo: null, answers: [],
  };
  writeRun(runDir, record);
  return { runDir, record };
}

// ── the snapshot and what visitors are served ──────────────────────────────────────────────────

const SERVED = [/^pages\/[^/]+\.json$/, /^nav\.[a-z]{2}\.json$/, /^oldal-keret\.[a-z]{2}\.json$/, /^ceg\.json$/];

/**
 * What visitors are served from a content root, as `{ path: hash }` over the pages, the menu, the frame and the company
 * data. A hidden page is left out and a page's publish time is not part of its hash (design D6 step 2).
 */
export function servedMap(contentRoot) {
  const map = {};
  for (const path of publicContentFiles(contentRoot).filter((p) => SERVED.some((r) => r.test(p)))) {
    const bytes = readFileSync(join(contentRoot, ...path.split('/')));
    if (!path.startsWith('pages/')) {
      map[path] = sha256(bytes);
      continue;
    }
    try {
      const { publishAt, ...doc } = JSON.parse(bytes.toString('utf8'));
      if (publishAt === null) continue;
      map[path] = sha256(JSON.stringify(doc));
    } catch {
      map[path] = sha256(bytes);
    }
  }
  return map;
}

/** The items served differently now than at the snapshot: `[{ path, change: 'changed' | 'added' | 'removed' }]`. */
export function servedDiff(then, now) {
  const out = [];
  for (const path of [...new Set([...Object.keys(then), ...Object.keys(now)])].sort()) {
    if (!(path in now)) out.push({ path, change: 'removed' });
    else if (!(path in then)) out.push({ path, change: 'added' });
    else if (then[path] !== now[path]) out.push({ path, change: 'changed' });
  }
  return out;
}

/**
 * The content checkout holds what its remote holds, or the step stops and names the pull. The Studio publishes into the
 * remote: a snapshot, a live step or an undo judged on a checkout behind it would judge what nobody is served.
 */
export async function contentCurrent(checkout) {
  try {
    await assertCheckoutCurrent(checkout);
  } catch (e) {
    if (e instanceof DraftStop && DRAFT_SAY[e.key]) throw new RunStop(e.key, { say: DRAFT_SAY[e.key], detail: e.detail, code: e.code });
    throw e;
  }
}

/**
 * The content root of the checkout has no uncommitted change, or the step stops (`design.contentDirty`). A step that
 * judges the published content reads the files: with this and `contentCurrent` those files are the checkout's commit,
 * and that commit holds the remote's.
 */
export async function contentCommitted(checkout, contentDir) {
  try {
    await assertCleanCheckout(checkout, contentDir);
  } catch (e) {
    if (e instanceof DraftStop && DRAFT_SAY[e.key]) throw new RunStop(e.key, { say: DRAFT_SAY[e.key], detail: e.detail, code: e.code });
    throw e;
  }
}

/** Records the first snapshot of the run. A later call keeps the first: it holds neither the drafts nor the pages. */
export function recordSnapshot({ runDir, contentRoot, id, now = new Date() }) {
  const record = readRun(runDir);
  if (record === null) throw new RunStop('no-run', { code: EXIT.USAGE });
  if (record.snapshot) return { record, kept: true };
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(id)) throw new RunStop('usage', { code: EXIT.USAGE });
  // a snapshot taken after a write would hold the run's own drafts: that is not the state to go back to
  if (Object.keys(readRecord(runDir)).length > 0) throw new RunStop('snapshot-after-write', { say: 'snapshotAfterWrite' });
  return { record: writeRun(runDir, { ...record, snapshot: { id, at: now.toISOString(), served: servedMap(contentRoot) } }), kept: false };
}

// ── the live commit ────────────────────────────────────────────────────────────────────────────

/**
 * Removes the live-type list once the deployment of exactly the pushed commit is confirmed (design D6); otherwise it
 * stays. `confirmed` comes from Vercel's deployment list or from `deploy.sh status`, never from a 200 of the site.
 */
export async function confirmLive({ runDir, contentRoot, serverCurrent, deps, now = new Date() }) {
  const record = readRun(runDir);
  if (record === null) throw new RunStop('no-run', { code: EXIT.USAGE });
  // During an undo the commit waited for is the undo's, and the sentence says so (no word of new block types). An
  // undo that has no commit yet (`undo-types-fail`) has nothing to confirm: the design commit that is still live is
  // not "the old look".
  const commit = record.undo ? record.undo.commit : record.pushes.main;
  if (!commit || record.pushes.main !== commit) throw new RunStop('nothing-pushed', { say: record.undo ? 'undoLiveNotConfirmed' : 'liveNotConfirmed' });
  // the route decides who is asked: a value handed in on the Vercel route proves nothing
  const confirmed = record.route === 'server' ? serverCurrentIs(serverCurrent, commit) : await deps.liveCommit(commit);
  if (!confirmed) throw new RunStop('live-not-confirmed', { say: record.undo ? 'undoLiveNotConfirmed' : 'liveNotConfirmed', detail: { commit } });
  const { removed } = removeLiveTypes({ runDir, contentRoot });
  // On the own-server route the first call comes before the content write: it has no list to remove, and the write
  // lays one afterwards. So "removed" is true only while the run's write record holds no list (`nextStep` and
  // `finishRun` read that record too), and the caller hears whether any draft is written yet.
  const written = readRecord(runDir);
  writeRun(runDir, { ...record, live: { commit, at: now.toISOString() }, liveTypesRemoved: !(LIVE_TYPES in written) });
  return { commit, removed, contentWritten: Object.keys(written).some((p) => p !== LIVE_TYPES), undo: Boolean(record.undo) };
}

/**
 * The sentence of a confirmed `live` step. `contentCommit` is the commit that removed the list just now, or `null`.
 * - An undo has its own two: the question for that commit's push, or that the old look is live. The undo took the
 *   run's drafts back, so "the drafts come next" and "you may publish" would both be false there.
 * - Before any draft is written (own server: the deploy comes first) there is nothing to publish yet.
 * - When the list was removed just now, that removal is a content commit of this checkout: the Studio reads the
 *   remote, so the person may publish only after its push, and the push is asked first.
 * - Only with nothing left to push does the sentence say "publish".
 */
export function liveSay({ undo, contentWritten, contentCommit }) {
  if (undo) return contentCommit !== null ? 'askPushUndoListGone' : 'undoLiveConfirmed';
  if (!contentWritten) return 'liveConfirmedDraftsNext';
  return contentCommit !== null ? 'askPushListGone' : 'liveConfirmed';
}

// ── undo ───────────────────────────────────────────────────────────────────────────────────────

/** Whether an undo keeps `path` as the run left it. `status` is git's letter for the change since the run's base. */
export function isBlockFile(path, status) {
  return DECLARATION_FILES.includes(path) || BLOCK_STYLES.includes(path) || (path.startsWith(BLOCKS_DIR) && status === 'A');
}

const BLOCK_IMPORT = /^[ \t]*@import[ \t]+["']\.\/(?:kit|design-blocks)\.css["'][ \t]*;[ \t]*$/;

/** `globals.css` of before the run, with the import lines of the block styles the run added kept (design D6). */
export function globalsAfterUndo(before, after) {
  const have = new Set(before.split(/\r?\n/).filter((l) => BLOCK_IMPORT.test(l)).map((l) => l.trim()));
  const keep = [...new Set(after.split(/\r?\n/).filter((l) => BLOCK_IMPORT.test(l)).map((l) => l.trim()))].filter((l) => !have.has(l));
  if (keep.length === 0) return before;
  const all = before.split('\n');
  let at = -1;
  all.forEach((l, i) => {
    if (/^[ \t]*@import\b/.test(l)) at = i;
  });
  all.splice(at + 1, 0, ...keep);
  return all.join('\n');
}

/** What `from..to` changed, as `[{ status, path }]`; with `paths`, only among those. */
async function changedSince(root, from, to, paths = []) {
  return lines(await git(root, ['diff', '--no-renames', '--name-status', from, to, '--', ...paths])).map((l) => {
    const [status, ...rest] = l.split(/\s+/);
    return { status: status[0], path: rest.join(' ') };
  });
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isStyleSheet = (path) => /\.(?:css|scss|sass|less)$/i.test(path);

/** Whether one of the kept block files, as `at` holds them, imports the run-created file `path`. */
async function importedByKept(root, at, path, kept) {
  const name = path.split('/').at(-1);
  const stem = name.replace(/\.[^.]+$/, '');
  const ext = name.slice(stem.length);
  const re = new RegExp(`[/'"(]${escapeRe(stem)}(?:${escapeRe(ext)})?['")]`);
  for (const k of kept.filter((f) => /\.(?:tsx?|jsx?|mjs|cjs|css|scss|sass|less)$/.test(f))) {
    const r = await gitRaw(root, ['show', `${at}:${k}`]);
    if (r.code === 0 && r.out.split('\n').some((l) => /\bimport\b|@import|\bfrom\b|url\(|require\(/.test(l) && re.test(l))) return true;
  }
  return false;
}

/**
 * The undo of the run's code on top of `at` (which holds the run's paths as the run left them, or with the fix of a
 * stopped undo in them): every look file the run changed back to what it was at `base`, the block files untouched.
 * Returns `{ actions, kept, modules }`; an action is
 * `{ path, do: 'restore' | 'delete' | 'empty' | 'text', text? }`. With `keepModified` a look module the run only
 * CHANGED is kept as well where a kept file imports it (the plan the undo falls back to when the first one does not
 * type-check); `modules` names those, for the person.
 */
export async function planUndo(root, { base, head, at = head, keepModified = false }) {
  // The paths are the run's (`base..head`); what is to do on each is read from `at`. On a finished run a path that an
  // earlier, refused undo commit already took back is as before the run there, and needs nothing more.
  const paths = (await changedSince(root, base, head)).map((c) => c.path);
  const changed = paths.length === 0 ? [] : await changedSince(root, base, at, paths);
  const kept = changed.filter((c) => c.path !== GLOBALS && isBlockFile(c.path, c.status)).map((c) => c.path);
  // A module the run created and a kept file imports stays as the run left it: an emptied module breaks a named
  // import, and the build with it. What such a module imports stays too, so this is repeated until nothing is added.
  // Only a style sheet is emptied: an empty sheet breaks nothing.
  const candidates = changed.filter((c) => (c.status === 'A' || (keepModified && c.status === 'M')) && c.path !== GLOBALS && !kept.includes(c.path) && !isStyleSheet(c.path));
  const modules = [];
  for (let grew = true; grew; ) {
    grew = false;
    for (const { path, status } of candidates) {
      if (kept.includes(path) || !(await importedByKept(root, at, path, kept))) continue;
      kept.push(path);
      if (status === 'M') modules.push(path);
      grew = true;
    }
  }
  const actions = [];
  for (const c of changed) {
    if (kept.includes(c.path)) continue;
    if (c.path === GLOBALS) {
      // as `at` holds it: on a finished run the fix may stand on top of the run's own commit
      const after = await git(root, ['show', `${at}:${GLOBALS}`]);
      const before = c.status === 'A' ? '' : await git(root, ['show', `${base}:${GLOBALS}`]);
      const text = globalsAfterUndo(before, after);
      if (text === after) kept.push(GLOBALS);
      else if (text === '') actions.push({ path: GLOBALS, do: 'delete' });
      else if (c.status !== 'A' && text === before) actions.push({ path: GLOBALS, do: 'restore' });
      else actions.push({ path: GLOBALS, do: 'text', text });
    } else if (c.status === 'A') {
      // a look file the run created: gone, or (a style sheet) left empty where a kept file imports it
      actions.push({ path: c.path, do: isStyleSheet(c.path) && (await importedByKept(root, at, c.path, kept)) ? 'empty' : 'delete' });
    } else {
      actions.push({ path: c.path, do: 'restore' });
    }
  }
  return { actions, kept: kept.sort(), modules: modules.sort() };
}

/** Design D6 step 0: the paths the run changed that something else changed since its last commit. */
export async function pathsChangedSince(root, { base, head, at }) {
  const paths = (await changedSince(root, base, head)).map((c) => c.path);
  if (paths.length === 0) return [];
  return lines(await git(root, ['diff', '--no-renames', '--name-only', head, at, '--', ...paths]));
}

/**
 * Makes the undo commit on the checked-out branch, type-checked BEFORE it exists: the plan is laid on the working tree,
 * the site's own type check runs on it, and only a tree that passes is committed. The first plan takes back every look
 * file; when that does not type-check, the second also keeps the modified modules a kept file imports. When neither
 * passes, the tree is put back as it was and nothing is made (`undo-types-fail`).
 * Returns `{ commit, kept, changed, modules, keepModified }`; `commit` is the head itself when no file had to change.
 */
export async function commitUndo(root, record, deps = defaultDeps(root)) {
  const head = record.undo?.head ?? runHead(record);
  const at = await headOf(root);
  let narrow = null;
  for (const keepModified of [false, true]) {
    const { actions, kept, modules } = await planUndo(root, { base: record.base, head, at, keepModified });
    // the second plan is worth a type check only when it keeps something the first took back
    if (keepModified && modules.length === 0 && narrow !== null) break;
    narrow ??= actions;
    const paths = actions.map((a) => a.path);
    for (const a of actions) {
      const file = join(root, ...a.path.split('/'));
      if (a.do === 'restore') await git(root, ['checkout', '--quiet', record.base, '--', a.path]);
      else if (a.do === 'delete') rmSync(file, { force: true });
      else writeFileSync(file, a.do === 'empty' ? '' : a.text);
    }
    if (paths.length > 0) await git(root, ['add', '-A', '--', ...paths]);
    if (await deps.typecheck()) {
      // an undo planned again over its own earlier commit may have nothing left to change
      const changed = paths.length > 0 ? lines(await git(root, ['diff', '--cached', '--no-renames', '--name-only', '--', ...paths])) : [];
      if (changed.length > 0) await git(root, ['commit', '--quiet', '-m', `design: the look taken back, block types kept (${record.id})`, '--', ...paths]);
      return { commit: await headOf(root), kept, changed, modules, keepModified };
    }
    // not this plan: the index and the working tree go back to the commit they stood on
    if (paths.length > 0) await git(root, ['restore', '--quiet', `--source=${at}`, '--staged', '--worktree', '--', ...paths]);
  }
  throw new RunStop('undo-types-fail', { say: 'undoTypesFail' });
}

const EMPTY_BLOB = 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391';
const blobOf = async (root, commit, path) => {
  const r = await gitRaw(root, ['rev-parse', '--verify', '--quiet', `${commit}:${path}`]);
  return r.code === 0 ? r.out.trim() : null;
};

/**
 * Whether `commit` is exactly the run's undo: on top of the run's last commit with its paths untouched in between,
 * every look file as before the run, every block file as the run left it, and nothing else changed. Returns the
 * paths that break it (`[]` = verified). `push.mjs` asks this for every undo commit.
 */
export async function verifyUndo(root, record, commit) {
  // the run's last commit as the undo found it: a push of the undo commit moves `pushes`, never this
  const head = record.undo?.head;
  if (!record.undo || !head || record.undo.commit !== commit) return ['(not the recorded undo commit)'];
  const none = commit === record.undo.parent;
  const parent = record.undo.parent;
  if (!SHA.test(parent ?? '') || !(await isAncestor(root, head, parent))) return ['(not on top of the run)'];
  if (!none && (await git(root, ['rev-parse', `${commit}^`])).trim() !== parent) return ['(more than one commit)'];
  // a finished run's paths were judged up to the live commit its undo stands on; what is on top of that is the fix
  const from = record.undo.from ?? null;
  if (from !== null && !(SHA.test(from) && (await isAncestor(root, head, from)) && (await isAncestor(root, from, parent)))) return ['(not on top of the live commit)'];
  const stale = await pathsChangedSince(root, { base: record.base, head, at: from ?? parent });
  if (stale.length > 0) return stale;
  const { actions } = await planUndo(root, { base: record.base, head, at: parent, keepModified: record.undo.keepModified === true });
  const bad = [];
  const planned = new Set(actions.map((a) => a.path));
  if (!none) for (const p of lines(await git(root, ['diff', '--no-renames', '--name-only', parent, commit]))) if (!planned.has(p)) bad.push(p);
  for (const a of actions) {
    const blob = await blobOf(root, commit, a.path);
    if (a.do === 'restore' && blob !== (await blobOf(root, record.base, a.path))) bad.push(a.path);
    if (a.do === 'delete' && blob !== null) bad.push(a.path);
    if (a.do === 'empty' && blob !== EMPTY_BLOB) bad.push(a.path);
    if (a.do === 'text' && (blob === null || (await git(root, ['show', `${commit}:${a.path}`])) !== a.text)) bad.push(a.path);
  }
  return [...new Set(bad)].sort();
}

const RESTORES = Object.freeze(['done', 'by-hand', 'none']);

/**
 * The undo, steps 0 to 4 (see the header). One call goes as far as it may and says where it stands; it is safe to call
 * again. `restore` is what the person did about the published content, `accept` the items they agreed to leave.
 */
export async function undoRun({ root, runDir, checkout, contentDir = 'content', restore, accept = [], words, deps = defaultDeps(root), now = new Date() }) {
  let record = readRun(runDir);
  if (record === null) throw new RunStop('no-run', { code: EXIT.USAGE });
  if (record.state === 'undone') return { key: 'already-undone', say: 'undoDone' };
  if (restore !== undefined && !RESTORES.includes(restore)) throw new RunStop('usage', { code: EXIT.USAGE });
  if (accept.length > 0 && (typeof words !== 'string' || words.trim() === '')) throw new RunStop('answer-incomplete', { code: EXIT.USAGE });
  if (await isDirty(root)) throw new RunStop('uncommitted-changes', { say: 'undoTreeDirty' });
  const at = await headOf(root);
  // An undo commit that left the machine is final, and so is one the clone still stands on. One that was refused
  // before any push and has a commit on top of it (the fix the refusal asked for) is planned again from here; so is
  // an undo that has no commit yet. The run's newest commit is read again for both.
  const undoCommit = record.undo?.commit ?? null;
  const settled = undoCommit !== null && (undoCommit === at || [record.pushes.dev, record.pushes.main].includes(undoCommit));
  // a finished run: the live commit its undo stands on, or the stop before anything is touched (`liveGround`)
  const finished = record.state === 'finished';
  // The undo commit is on `dev` only and the live branch has moved on since: neither branch can take the other's
  // commit without a merge or a force, and the scripts make neither. Said by name, before anything is touched.
  if (finished && settled && record.route === 'vercel' && record.pushes.dev === undoCommit && record.pushes.main !== undoCommit) {
    const live = (await remoteHeads(root))[LIVE_BRANCH];
    if (live !== null && live !== undoCommit && live !== record.undo.from) {
      throw new RunStop('undo-live-moved', { say: 'undoLiveMoved', detail: { commit: undoCommit } });
    }
  }
  const from = finished && !settled ? await liveGround(root, record, at) : (record.undo?.from ?? null);
  const head = settled ? record.undo.head : await newestRunCommit(root, record, at);
  if (record.undo && !settled) record = { ...record, undo: { ...record.undo, commit: null, parent: null, head, keepModified: false, modules: [], ...(from ? { from } : {}) } };
  const contentRoot = checkout ? join(checkout, contentDir) : null;
  // what visitors are served is read from the checkout: it must not be behind the remote the Studio publishes into
  if (checkout) await contentCurrent(checkout);
  const written = Object.keys(readRecord(runDir)).length > 0 || record.snapshot !== null;
  if (written && contentRoot === null) throw new RunStop('usage', { code: EXIT.USAGE });

  // step 0, before anything is touched
  if (head) {
    // The clone stands on a commit that does not hold the run (another branch). Nobody changed anything: it is the
    // caller's to switch to `branch` and run again, so there is no sentence for the person here.
    if (!(await isAncestor(root, head, at))) throw new RunStop('undo-not-on-run', { detail: { branch: finished ? LIVE_BRANCH : record.branch } });
    // A finished run's paths are judged up to the live commit the undo stands on: what `main` holds on top is the fix.
    const stale = record.undo?.commit ? [] : await pathsChangedSince(root, { base: record.base, head, at: from ?? at });
    if (stale.length > 0) throw new RunStop('undo-path-changed', { say: 'undoPathChanged', detail: { files: stale } });
  }

  // steps 1 and 2: what visitors are served is the snapshot's, or the code stays
  const accepted = [...new Set([...(record.undo?.accepted ?? []), ...accept])].sort();
  restore ??= record.undo?.restore;
  if (record.snapshot) {
    const diff = servedDiff(record.snapshot.served, servedMap(contentRoot));
    const open = diff.filter((d) => !accepted.includes(d.path));
    if (open.length > 0) {
      const [key, say] = restore === undefined ? (diff.length > RESTORE_LIMIT ? ['undo-restore-by-hand', 'undoRestoreByHand'] : ['undo-restore-needed', 'undoRestoreNeeded'])
        : restore === 'none' ? ['undo-restore-declined', 'undoRestoreDeclined'] : ['undo-content-differs', 'undoItemDiffers'];
      throw new RunStop(key, { say, detail: { items: open, snapshot: record.snapshot.id, files: open.map((d) => d.path) } });
    }
  }
  if (accept.length > 0) record = noteAnswer(record, 'undo-accept', words, now);
  if (written) await assertCleanCheckout(checkout, contentDir);
  // `from` (a finished run only): the live commit this undo stands on, first written here and read by every later call
  record = writeRun(runDir, { ...record, undo: { ...(record.undo ?? { commit: null, parent: null, head, keepModified: false, modules: [], ...(from ? { from } : {}) }), restore: restore ?? 'none', accepted, at: now.toISOString() } });

  // Step 4 comes before step 3 here: the one undo commit is made and type-checked first, so an undo that cannot be
  // made stops with the code AND the run's content as they were. Nothing of either has left the machine yet.
  if (head && !record.undo.commit) {
    const made = await commitUndo(root, record, deps);
    record = writeRun(runDir, { ...record, undo: { ...record.undo, commit: made.commit, parent: made.changed.length > 0 ? at : made.commit, keepModified: made.keepModified, modules: made.modules } });
  }

  // step 3: the run's own untouched content
  let removed = [];
  let kept = [];
  let contentCommit = null;
  if (written) {
    ({ removed, kept } = removeRunContent({ runDir, contentRoot, scope: record.undo.restore === 'done' ? 'proposals' : 'all' }));
    contentCommit = await commitContent(checkout, contentDir, removed, `design: the run's untouched content taken back (${record.id})`);
  }

  // before any push the branch is just left
  if (!head) {
    if ((await currentBranch(root)) === record.branch) await git(root, ['switch', '--quiet', LIVE_BRANCH]);
    writeRun(runDir, { ...record, state: 'undone' });
    // The run ends here (`finish` refuses an undo that has no commit to push), so the preview ends here too: a served
    // state is stopped and the content copy goes (design, "Data at rest").
    await endPreview(runDir);
    return { key: 'undo-branch-left', say: 'undoBranchLeft', removed, kept, contentCommit };
  }

  // a modified module that stayed as the run left it is named to the person before the question (`note`)
  const modules = record.undo.modules ?? [];
  return {
    key: 'undo-commit-ready', say: kept.length > 0 ? 'undoKept' : 'askPushUndo', ...(modules.length > 0 ? { note: 'undoModulesKept' } : {}),
    commit: record.undo.commit, removed, kept, files: kept, modules, contentCommit,
  };
}

/**
 * Closes a run: finished once the commit on the live branch is confirmed live and its list is gone, undone once the undo
 * commit is on both branches and its list is gone. The preview ends with
 * the run: a state that is still served is asked to stop, then `<run>/preview/` goes (design, "Data at rest"). Without
 * the stop a served build would go on answering from a folder that is no longer there.
 */
export async function finishRun({ runDir }) {
  const record = readRun(runDir);
  if (record === null) throw new RunStop('no-run', { code: EXIT.USAGE });
  if (record.undo) {
    const { commit } = record.undo;
    const both = record.pushes.main === commit && (record.route === 'server' || record.pushes.dev === commit);
    if (!commit || !both) throw new RunStop('undo-not-pushed', { say: 'askPushUndo' });
    // the list is still in the content: it goes only once the undo commit is confirmed live (`live`)
    if (LIVE_TYPES in readRecord(runDir)) throw new RunStop('live-not-confirmed', { say: 'undoLiveNotConfirmed' });
    writeRun(runDir, { ...record, state: 'undone' });
    await endPreview(runDir);
    return { key: 'undone', say: 'undoDone' };
  }
  // the commit on the live branch is the one confirmed live, and no list of the run is left in the content: on the
  // own-server route the write lays the list AFTER the first `live`, and a second `live` must have taken it away
  const confirmed = record.liveTypesRemoved && isObject(record.live) && record.live.commit === record.pushes.main;
  if (!confirmed || LIVE_TYPES in readRecord(runDir)) throw new RunStop('live-not-confirmed', { say: 'liveNotConfirmed' });
  writeRun(runDir, { ...record, state: 'finished' });
  await endPreview(runDir);
  return { key: 'finished', say: 'runDone' };
}

// ── the command ────────────────────────────────────────────────────────────────────────────────

/** The run the skill should pick up, with the step it stands at: `{ key: 'no-run' | 'run-open' | 'run-finished', … }`. */
export async function runStatus(root) {
  const runs = listRuns(root);
  const open = runs.find((r) => r.record.state === 'open') ?? runs.find((r) => r.record.state === 'finished');
  if (!open) return { key: 'no-run' };
  const { record, runDir } = open;
  const step = nextStep(record, {
    head: await headOf(root),
    passCommit: readPass(runDir)?.commit ?? null,
    hasSource: readScreens(runDir) !== null,
    contentWritten: Object.keys(readRecord(runDir)).some((p) => p !== LIVE_TYPES),
    listWritten: LIVE_TYPES in readRecord(runDir),
  });
  const finished = record.state === 'finished';
  // An undo on record: the branches its commit is already on, so that a new session does not ask for a push again. A
  // finished run with one is not "finished, shall I undo it": the person said yes already, and the undo goes on.
  const undoPushed = record.undo ? [STUDIO_BRANCH, LIVE_BRANCH].filter((b) => record.undo.commit !== null && record.pushes[b] === record.undo.commit) : null;
  const say = !finished ? 'runOpen' : record.undo ? 'runUndoOpen' : 'runFinished';
  // `branch` is where the run's next call runs: its own branch while open, the live branch once finished (`liveGround`)
  return {
    key: finished ? 'run-finished' : 'run-open', say, vars: { run: record.id, step }, run: record.id, runDir, step, route: record.route,
    branch: finished ? LIVE_BRANCH : record.branch, ...(undoPushed ? { undoPushed } : {}),
  };
}

async function main(argv) {
  const [command, ...rest] = argv;
  const o = { '--accept': [] };
  const values = new Set(['--run', '--root', '--lang', '--route', '--site', '--content', '--content-dir', '--id', '--server-current', '--restore', '--words']);
  let lang = 'hu';
  const done = (exit, key, { say = null, namespace = 'design', vars = {}, ...more } = {}) => {
    const named = STEP_SAY[vars.step] ? { ...vars, step: msg(STEP_SAY[vars.step], {}, lang, 'design') } : vars;
    if (more.note) console.log(msg(more.note, { files: (more.modules ?? []).join(', ') }, lang, 'design'));
    if (say) console.log(msg(say, { files: (more.files ?? []).join(', '), ...named }, lang, namespace));
    console.log(JSON.stringify({ step: 'run', exit, key, ...(say ? { say } : {}), ...more }));
    process.exitCode = exit;
  };
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i];
    if (a === '--accept' && rest[i + 1] !== undefined) o['--accept'].push(rest[(i += 1)]);
    else if (values.has(a) && !(a in o) && rest[i + 1] !== undefined) o[a] = rest[(i += 1)];
    else return done(EXIT.USAGE, 'usage');
  }
  lang = o['--lang'] ?? 'hu';
  const contentDir = o['--content-dir'] ?? 'content';
  if (!['status', 'start', 'snapshot', 'live', 'finish', 'undo'].includes(command) || !['hu', 'en'].includes(lang) || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(contentDir)) {
    lang = 'hu';
    return done(EXIT.USAGE, 'usage');
  }
  const root = resolve(o['--root'] ?? process.cwd());
  try {
    if (command === 'status') {
      const s = await runStatus(root);
      return done(EXIT.OK, s.key, s);
    }
    if (command === 'start') {
      if (!o['--route'] || !o['--site']) return done(EXIT.USAGE, 'usage');
      const { runDir, record } = await startRun({ root, route: o['--route'], site: o['--site'] });
      return done(EXIT.OK, 'run-started', { say: 'runStarted', vars: { run: record.id, branch: record.branch }, run: record.id, runDir, branch: record.branch });
    }
    if (!o['--run']) return done(EXIT.USAGE, 'usage');
    const runDir = resolve(o['--run']);
    try {
      assertRunFolder(root, runDir);
    } catch (e) {
      return done(EXIT.USAGE, e?.key ?? 'usage', e?.detail ?? {});
    }
    const checkout = o['--content'] ? resolve(o['--content']) : null;
    const contentRoot = checkout ? join(checkout, contentDir) : null;
    if (command === 'snapshot') {
      if (!checkout || !o['--id']) return done(EXIT.USAGE, 'usage');
      await assertCleanCheckout(checkout, contentDir);
      await contentCurrent(checkout);
      const r = recordSnapshot({ runDir, contentRoot, id: o['--id'] });
      return done(EXIT.OK, r.kept ? 'snapshot-kept' : 'snapshot-recorded', { snapshot: r.record.snapshot.id });
    }
    if (command === 'live') {
      if (!checkout) return done(EXIT.USAGE, 'usage');
      await assertCleanCheckout(checkout, contentDir);
      await contentCurrent(checkout);
      const r = await confirmLive({ runDir, contentRoot, serverCurrent: o['--server-current'], deps: defaultDeps(root) });
      const commit = await commitContent(checkout, contentDir, r.removed, `design: the live block-type list removed (${runDir.split(/[\\/]/).at(-1)})`);
      return done(EXIT.OK, 'live-confirmed', { say: liveSay({ ...r, contentCommit: commit }), commit: r.commit, removed: r.removed, contentCommit: commit });
    }
    if (command === 'finish') {
      const r = await finishRun({ runDir });
      return done(EXIT.OK, r.key, { say: r.say });
    }
    const { key, say, ...more } = await undoRun({ root, runDir, checkout, contentDir, restore: o['--restore'], accept: o['--accept'], words: o['--words'] });
    done(EXIT.OK, key, { say, ...more });
  } catch (e) {
    if (e instanceof RunStop) return done(e.code, e.key, { say: e.say, namespace: e.namespace, ...e.detail });
    if (e instanceof DraftStop) return done(e.code, e.key, { say: DRAFT_SAY[e.key] ?? null, ...e.detail });
    console.error(`${TAG} ERROR ${e?.name ?? 'Error'}`);
    done(EXIT.FAILED, 'failed');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
