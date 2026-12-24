/**
 * WHICH CONTENT STORE `check:locale-content` READS — `site-second-language-guided`, design D5 step 2.
 *
 * The gate proves a second language against the store the following build will read, so the store is chosen in one
 * fixed order, and the gate prints which one it read:
 *
 *   1. `git-env`      `STUDIO_CONTENT_BACKEND=git` with its coordinates and exactly one credential branch;
 *   2. `file-env`     `STUDIO_CONTENT_BACKEND=file` with `STUDIO_CONTENT_DIR`, not the tree's own `content/`;
 *   3. `store-clone`  an explicit `STUDIO_CONTENT_STORE_PATH` that is a directory (never `content:sync`'s default);
 *   4. `setup-state`  a setup state that names the content repository; the token comes from `gh auth token`;
 *   5. `own-tree`     the source repository, or a seed tree (the sample descriptor's id): the tree is its own store;
 *   6. `none`         refused: a site with a second language and no readable store is not proven.
 *
 * It fails closed (principle 2): a declared `git` backend that is half set or has two credential branches is `none`
 * with the variable names, never a fall-through to a lower choice; a read error never falls through either.
 *
 * Secrets (C6, `aiplus-secret-store` v2): a credential is held in an object only. It is in no spawned command's
 * arguments, no child gets it (`gh` runs under `childEnv('gh')`), and every line the gate prints passes `makeScrub`.
 * A refusal names variables and codes, never a value and never a remote body.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads the `.ts` modules.
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';

import { GIT_AUTH_APP, GIT_AUTH_PAT, GIT_AUTH_SZOLGALTATAS, GitAuthConflictError, contentDir, gitCoordinates } from '../src/lib/content-store/backend-resolve.ts';
import { createFileStore } from '../src/lib/content-store/store-file.ts';
import { createGitStore } from '../src/lib/content-store/store-git.ts';
import { createGitHubTransport } from '../src/lib/content-store/transport-github.ts';
import { isSourceRepo } from './check-mag-brand.mjs';
import { isRepoName } from './setup/locale-gate.mjs';
import { storeContentRoot } from './content-sync.mjs';
import { run, toolCommand } from './setup/spawn.mjs';

/** The sample descriptor's id (`berlo-sablon/pelda.berlo.json`, compared by a test): a tree that carries it is a seed tree. */
export const SEED_DESCRIPTOR_ID = 'pelda';

export const STORE_CHOICES = Object.freeze(['git-env', 'file-env', 'store-clone', 'setup-state', 'own-tree', 'none']);

/** The variables a `git` store needs besides one credential branch. */
const GIT_COORDINATES = ['STUDIO_CONTENT_REPO', 'STUDIO_CONTENT_BRANCH'];
const CREDENTIAL_BRANCHES = [GIT_AUTH_PAT, GIT_AUTH_APP, GIT_AUTH_SZOLGALTATAS];
/** Every variable whose value is a credential of the store. */
export const SECRET_ENV = Object.freeze(['STUDIO_CONTENT_GITHUB_TOKEN', 'STUDIO_CONTENT_GITHUB_APP_KEY', 'STUDIO_CONTENT_TOKEN_SECRET']);

const set = (env, name) => Boolean(env[name]?.trim());

const defaultProbe = {
  isDirectory: (dir) => {
    try {
      return statSync(dir).isDirectory();
    } catch {
      return false;
    }
  },
  isSourceRepo,
  /** The root `berlo.json`'s `id`, or null when the file is absent or unreadable. */
  descriptorId: (root) => {
    try {
      const id = JSON.parse(readFileSync(path.join(root, 'berlo.json'), 'utf8'))?.id;
      return typeof id === 'string' ? id : null;
    } catch {
      return null;
    }
  },
};

const real = (dir) => {
  try {
    return existsSync(dir) ? realpathSync(dir) : dir;
  } catch {
    return dir;
  }
};

/** The names a half-set `git` environment still lacks. Names only. */
function missingGitNames(env) {
  const missing = GIT_COORDINATES.filter((k) => !set(env, k));
  const started = CREDENTIAL_BRANCHES.filter((branch) => branch.some((k) => set(env, k)));
  if (started.length === 0) missing.push(`one credential: ${CREDENTIAL_BRANCHES.map((b) => b.join(' + ')).join(', or ')}`);
  else for (const branch of started) missing.push(...branch.filter((k) => !set(env, k)));
  return missing;
}

/**
 * The store to read, with why. Pure but for the injected `probe` (directory and source-repository tests, the
 * descriptor's id). The result never holds a credential: `git-env` and `setup-state` are opened by `openReader`.
 *
 * `{ choice, why }` plus: `dir` (`file-env`, `store-clone`, `own-tree`: the content root), `repo` (`setup-state`),
 * and for `none` a `reason` (`git-env-incomplete` with `missing`, `git-env-conflict` with `names`, `no-store`).
 */
export function chooseStore({ env = {}, setupState = null, root, probe = {} }) {
  const p = { ...defaultProbe, ...probe };
  const backend = env.STUDIO_CONTENT_BACKEND?.trim();

  if (backend === 'git') {
    try {
      const { repo, branch } = gitCoordinates(env);
      return { choice: 'git-env', why: 'STUDIO_CONTENT_BACKEND=git with its coordinates and one credential in the environment', repo, branch };
    } catch (e) {
      if (e instanceof GitAuthConflictError) {
        const names = CREDENTIAL_BRANCHES.flat().filter((k) => set(env, k));
        return { choice: 'none', reason: 'git-env-conflict', names, why: 'STUDIO_CONTENT_BACKEND=git with more than one credential branch set' };
      }
      // the resolver's own text is not echoed: the names are computed here
      return { choice: 'none', reason: 'git-env-incomplete', missing: missingGitNames(env), why: 'STUDIO_CONTENT_BACKEND=git with missing settings' };
    }
  }

  const ownContent = path.join(root, 'content');

  if (backend === 'file' && set(env, 'STUDIO_CONTENT_DIR')) {
    const dir = path.resolve(root, env.STUDIO_CONTENT_DIR.trim());
    // the tree's own content/ is judged by the own-tree rule, not accepted here
    if (real(dir) !== real(ownContent)) return { choice: 'file-env', why: 'STUDIO_CONTENT_BACKEND=file with STUDIO_CONTENT_DIR', dir };
  }

  if (set(env, 'STUDIO_CONTENT_STORE_PATH')) {
    const clone = path.resolve(root, env.STUDIO_CONTENT_STORE_PATH.trim());
    if (p.isDirectory(clone)) return { choice: 'store-clone', why: 'STUDIO_CONTENT_STORE_PATH names a content clone', dir: storeContentRoot(clone) };
  }

  const repo = setupState?.ids?.contentRepo;
  // the name reaches `gh` as an argument: only a well-formed owner/name does
  if (isRepoName(repo)) {
    return { choice: 'setup-state', why: 'the setup state names the content repository', repo };
  }

  if (p.isSourceRepo(root)) return { choice: 'own-tree', why: 'the source repository is its own store', dir: ownContent };
  if (p.descriptorId(root) === SEED_DESCRIPTOR_ID) return { choice: 'own-tree', why: 'a seed tree (the sample descriptor) is its own store', dir: ownContent };

  return { choice: 'none', reason: 'no-store', why: 'no store setting, no setup state, and the tree is not its own store' };
}

/**
 * A function that replaces every form of the given secret values in a text with `[redacted]`: plain, URL-encoded,
 * base64 (and base64url), JSON-escaped, and each line of a multi-line value. Values shorter than 6 characters are
 * ignored (a short value would redact ordinary words).
 */
export function makeScrub(values) {
  const forms = new Set();
  const add = (v) => {
    if (typeof v !== 'string' || v.length < 6) return;
    forms.add(v);
    forms.add(encodeURIComponent(v));
    forms.add(JSON.stringify(v).slice(1, -1));
    const bytes = Buffer.from(v, 'utf8');
    forms.add(bytes.toString('base64'));
    forms.add(bytes.toString('base64').replace(/=+$/, ''));
    forms.add(bytes.toString('base64url'));
  };
  for (const raw of values ?? []) {
    if (typeof raw !== 'string') continue;
    for (const v of new Set([raw, raw.trim()])) {
      add(v);
      if (/[\r\n]/.test(v)) for (const line of v.split(/\r?\n/)) if (line.trim().length >= 16) add(line.trim());
    }
  }
  // longest first, so a form that contains another is replaced whole
  const ordered = [...forms].filter((f) => f.length >= 6).sort((a, b) => b.length - a.length);
  return (text) => {
    let out = String(text);
    for (const f of ordered) out = out.split(f).join('[redacted]');
    return out;
  };
}

/** The credential values an environment object holds, for `makeScrub`. */
export const envSecrets = (env = {}) => SECRET_ENV.map((k) => env[k]).filter((v) => typeof v === 'string' && v !== '');

/**
 * What a failed read is called in a log line: an HTTP status, an errno, or the error's class. Never its message: a
 * transport error quotes the remote body, which is foreign text and may echo a credential.
 */
export function readErrorCode(e) {
  if (Number.isInteger(e?.status)) return `HTTP ${e.status}`;
  if (typeof e?.code === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(e.code)) return e.code;
  if (typeof e?.cause?.code === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(e.cause.code)) return e.cause.code;
  const name = typeof e?.name === 'string' && /^[A-Za-z]{1,40}$/.test(e.name) ? e.name : 'Error';
  return name === 'Error' ? 'read failed' : name;
}

/** The read-scope transport of a resolved credential branch (`scripts/studio-admin/store.mjs` builds the write one). */
function readTransport(auth, repo) {
  if (auth.kind === 'pat') return createGitHubTransport({ token: auth.token });
  if (auth.kind === 'app') return createGitHubTransport({ app: { appId: auth.appId, privateKey: auth.privateKey, repo, scope: 'read' } });
  return createGitHubTransport({ tokenService: { url: auth.url, secret: auth.secret, repo, scope: 'read' } });
}

/** A `ContentRead` over a store: the document's bytes, or null when it is not there. A failed read rejects. */
const readerOf = (store) => async (key) => (await store.read(key))?.bytes ?? null;

function gitReader(settings, gitTransport) {
  const coords = gitCoordinates(settings);
  const store = createGitStore({
    repo: coords.repo,
    branch: coords.branch,
    transport: gitTransport ?? readTransport(coords.auth, coords.repo),
    root: contentDir(settings.STUDIO_CONTENT_DIR),
  });
  return { store, read: readerOf(store), describe: `${coords.repo}@${coords.branch}` };
}

/**
 * `gh` for the gate: resolved from `PATH` only, no shell, and its environment is `childEnv('gh')` of `env` (the gh
 * config and keyring variables; no store setting and no credential). `runFn` is injected by the tests.
 */
export function ghRunner({ env = process.env, root, runFn = run, platform = process.platform } = {}) {
  return async (args) => {
    const c = toolCommand('gh', args, { env, platform });
    if (!c.file) throw Object.assign(new Error('[check:locale-content] gh is not on PATH'), { key: 'setup.ghMissing' });
    return runFn(c.file, c.args, { env: c.env, cwd: root });
  };
}

/**
 * Opens the chosen store for reading.
 *
 * `{ ok: true, store, read, describe, scrub }` (`store` is for `site:language`, which only reads it), or `{ ok: false, reason, code?, scrub }` with `reason` one of `gh-missing`,
 * `gh-not-signed-in`, `gh-failed` (`setup-state` only) or `open-failed`. `scrub` covers every credential this call
 * held; the credential itself is not returned.
 *
 * `deps`: `gh` (args → `{code, stdout, stderr}`), `gitTransport` (a transport instead of GitHub's), both for tests.
 */
export async function openReader(chosen, { env = {}, root, deps = {} } = {}) {
  let scrub = makeScrub(envSecrets(env));
  try {
    if (chosen.choice === 'git-env') {
      return { ok: true, ...gitReader(env, deps.gitTransport), scrub };
    }
    if (chosen.choice === 'file-env' || chosen.choice === 'store-clone' || chosen.choice === 'own-tree') {
      const store = createFileStore(chosen.dir);
      return { ok: true, store, read: readerOf(store), describe: chosen.dir, scrub };
    }
    if (chosen.choice === 'setup-state') {
      const gh = deps.gh ?? ghRunner({ env, root });
      // the walk's own builders, imported when this choice is taken: a one-language build loads none of the walk
      const [{ storeSettings }, { defaultBranch }] = await Promise.all([import('./setup/check-step.mjs'), import('./setup/github.mjs')]);
      let settings;
      try {
        const branch = await defaultBranch(gh, chosen.repo);
        settings = await storeSettings(gh, chosen.repo, branch);
      } catch (e) {
        if (e?.key === 'setup.ghMissing') return { ok: false, reason: 'gh-missing', scrub };
        if (e?.key === 'setup.ghLoginMissing') return { ok: false, reason: 'gh-not-signed-in', scrub };
        return { ok: false, reason: 'gh-failed', code: typeof e?.code === 'string' && /^[a-z0-9_]{1,40}$/.test(e.code) ? e.code : null, scrub };
      }
      scrub = makeScrub([...envSecrets(env), ...envSecrets(settings)]);
      return { ok: true, ...gitReader(settings, deps.gitTransport), scrub };
    }
  } catch (e) {
    return { ok: false, reason: 'open-failed', code: readErrorCode(e), scrub };
  }
  return { ok: false, reason: 'open-failed', code: 'no store chosen', scrub };
}
