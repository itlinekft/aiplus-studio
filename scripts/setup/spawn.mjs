/**
 * Child processes of the self-host setup walk (studio-self-host-setup design D1).
 *
 * - `gh`, `git` and the opener are resolved from `PATH` only, never the current directory, to an absolute path
 *   (on Windows the `.exe`), and spawned with no shell.
 * - The opener (`xdg-open`, `open`, on Windows `rundll32.exe url.dll,FileProtocolHandler`) gets the URL as one argument
 *   and `stdio: 'ignore'`: a failing opener may print the URL, and nothing of it may reach an output. On `win32` only a
 *   spawn error is a failure (the exit code says nothing there); on POSIX a non-zero exit is a failure too.
 *   Not `explorer.exe`: it drops a URL with a query (`?token=`) silently, so the invitation never opened (measured on
 *   Windows 11 in the 9.6 person walk; a URL without a query opened, the same with `?token=` did not, exit 1 both).
 * - `npm`: on `win32` `process.execPath` plus Node's own `npm-cli.js`; on POSIX resolved from `PATH`.
 * - The Vercel CLI: installed from the committed lock (`scripts/setup/vercel-cli/package.json` and `package-lock.json`,
 *   copied into `.studio-setup/vercel-cli/`) with `npm ci --prefix .studio-setup/vercel-cli --ignore-scripts`, so its
 *   whole dependency tree is pinned with integrity hashes; the lock's `vercel` must equal the pin in
 *   `scripts/setup/vercel-cli.json`. It runs as `process.execPath` plus its `bin` entry everywhere.
 * - The core's own scripts run as `process.execPath` plus the file.
 * - Every child gets an allow-listed environment built per tool from the parent's (C6 rule 8).
 * - An argument that holds a line break or a NUL byte is never passed (C4 rule 12 `refused`): the error names its
 *   index only. A `.cmd` or `.bat` file is never spawned, so the C4 `escaped` vectors are out of reach.
 * - A secret goes to a child on stdin only (`runWithStdin`), never in argv.
 */
import { spawn } from 'node:child_process';
import { accessSync, chmodSync, constants, copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/** The Vercel CLI's install folder, relative to the clone's root. */
export const VERCEL_CLI_PREFIX = path.join('.studio-setup', 'vercel-cli');
/** The pin file, relative to the clone's root (written by task 5.2). */
export const VERCEL_PIN_FILE = path.join('scripts', 'setup', 'vercel-cli.json');
/** The committed lock of the CLI's install folder, relative to the clone's root. */
export const VERCEL_LOCK_DIR = path.join('scripts', 'setup', 'vercel-cli');
/** The lock folder's files copied into the install folder before `npm ci`. */
export const VERCEL_LOCK_FILES = Object.freeze(['package.json', 'package-lock.json']);

/** The tools a child environment is built for. */
export const TOOLS = Object.freeze(['gh', 'git', 'opener', 'npm', 'vercel', 'core', 'studioAdmin']);

const BASE_ENV = [
  'PATH', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SystemRoot', 'TEMP', 'TMP', 'LANG',
  // the proxy settings in both spellings, and a corporate CA bundle, so a child works behind the person's proxy
  'HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy', 'ALL_PROXY', 'all_proxy', 'NODE_EXTRA_CA_CERTS',
];
const KEYRING_ENV = ['DBUS_SESSION_BUS_ADDRESS', 'XDG_RUNTIME_DIR'];
/** The content store's settings `studio:admin --store-env` reads (design D3). */
export const STORE_ENV = Object.freeze(['STUDIO_CONTENT_BACKEND', 'STUDIO_CONTENT_REPO', 'STUDIO_CONTENT_BRANCH', 'STUDIO_CONTENT_DIR', 'STUDIO_CONTENT_GITHUB_TOKEN']);
/**
 * What a walk may hand one `npm` child, the `check:locale-content` gate (site-second-language-guided D5): the store
 * settings, or the path of a store clone. Never inherited from the parent's environment: only the walk's own `extra`
 * puts them there, so no other gate or dev tool of the chain sees a store or a credential.
 */
export const NPM_GATE_ENV = Object.freeze([...STORE_ENV, 'STUDIO_CONTENT_STORE_PATH']);

const TOOL_ENV = {
  gh: { allow: [...BASE_ENV, 'XDG_CONFIG_HOME', 'GH_CONFIG_DIR', ...KEYRING_ENV], fixed: { GH_NO_UPDATE_NOTIFIER: '1' } },
  git: { allow: [...BASE_ENV, 'XDG_CONFIG_HOME', 'GH_CONFIG_DIR', ...KEYRING_ENV], fixed: { GH_NO_UPDATE_NOTIFIER: '1' } },
  opener: { allow: [...BASE_ENV, 'DISPLAY', 'WAYLAND_DISPLAY', ...KEYRING_ENV], fixed: {} },
  npm: { allow: [...BASE_ENV, ...NPM_GATE_ENV], fixed: {}, fromExtraOnly: NPM_GATE_ENV },
  vercel: { allow: [...BASE_ENV, ...KEYRING_ENV], fixed: { VERCEL_TELEMETRY_DISABLED: '1' } },
  core: { allow: [...BASE_ENV], fixed: {} },
  // `studio:admin first-admin --invite` starts the opener itself, so it keeps the opener's display variables
  studioAdmin: { allow: [...BASE_ENV, ...STORE_ENV, 'DISPLAY', 'WAYLAND_DISPLAY', ...KEYRING_ENV], fixed: {}, fromExtraOnly: STORE_ENV },
};

/** A refusal of this module; `key` is a `setup` message key, `index` the refused argument's position. */
export class SpawnRefused extends Error {
  constructor(key, detail = {}) {
    super(`[setup/spawn] ${key}`);
    this.name = 'SpawnRefused';
    this.key = key;
    Object.assign(this, detail);
  }
}

/**
 * The child environment of `tool`, from `parent` (an object, normally `process.env`) and `extra` (values the walk
 * holds in memory, such as the store token for `studioAdmin`; only allow-listed names are taken from it too).
 * On `win32` names match case-insensitively, as Windows treats them.
 */
export function childEnv(tool, { parent = process.env, extra = {}, platform = process.platform } = {}) {
  const spec = TOOL_ENV[tool];
  if (!spec) throw new SpawnRefused('setup.unknownTool', { tool });
  const fold = (k) => (platform === 'win32' ? k.toUpperCase() : k);
  const allowed = new Map(spec.allow.map((k) => [fold(k), k]));
  const out = {};
  // names the walk passes from its memory only, never inherited from the parent's environment
  const extraOnly = new Set((spec.fromExtraOnly ?? []).map(fold));
  for (const [src, isParent] of [[parent, true], [extra, false]]) {
    for (const [k, v] of Object.entries(src ?? {})) {
      if (v === undefined || v === null) continue;
      if (isParent && extraOnly.has(fold(k))) continue;
      if (allowed.has(fold(k))) out[platform === 'win32' ? allowed.get(fold(k)) : k] = String(v);
    }
  }
  return { ...out, ...spec.fixed };
}

function pathApi(platform) {
  return platform === 'win32' ? path.win32 : path.posix;
}

function defaultIsExecutable(file, platform) {
  try {
    if (!statSync(file).isFile()) return false;
    if (platform !== 'win32') accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * The absolute path of `name` from `PATH` only. A relative or empty `PATH` entry (which would mean the current
 * directory) is skipped; on `win32` the name gets `.exe` unless it has it. `null` when not found.
 */
export function resolveOnPath(name, { env = process.env, platform = process.platform, isExecutable } = {}) {
  const p = pathApi(platform);
  const check = isExecutable ?? ((f) => defaultIsExecutable(f, platform));
  const pathValue = platform === 'win32' ? Object.entries(env).find(([k]) => k.toUpperCase() === 'PATH')?.[1] : env.PATH;
  const file = platform === 'win32' && !/\.exe$/i.test(name) ? `${name}.exe` : name;
  for (const raw of String(pathValue ?? '').split(platform === 'win32' ? ';' : ':')) {
    const dir = raw.trim().replace(/^"(.*)"$/, '$1');
    if (dir === '' || !p.isAbsolute(dir)) continue;
    if (platform === 'win32' && !/^[A-Za-z]:[\\/]|^\\\\/.test(dir)) continue;
    const candidate = p.join(dir, file);
    if (check(candidate)) return candidate;
  }
  return null;
}

/** C4 rule 12 `refused`: the index of the first argument a child must never get, or -1. */
export function refusedArgIndex(args) {
  return args.findIndex((a) => /[\r\n\0]/.test(String(a)));
}

/** The guard every spawn of this module passes: an absolute file, never a `.cmd`/`.bat`, no refused argument. */
export function checkSpawn(file, args) {
  if (!path.isAbsolute(file) && !path.win32.isAbsolute(file)) throw new SpawnRefused('setup.spawnNotAbsolute');
  if (/\.(cmd|bat)$/i.test(file)) throw new SpawnRefused('setup.spawnShim');
  const i = refusedArgIndex(args);
  if (i >= 0) throw new SpawnRefused('setup.argRefused', { index: i });
}

/**
 * Runs `file args` with no shell. Resolves `{code, signal, stdout, stderr}`; `input` (a string) goes on stdin; `timeout`
 * (ms) kills the child after that long (its `code` is then null).
 * A spawn error rejects with the error's code only.
 */
export function run(file, args, { env, cwd, input, stdio, timeout } = {}) {
  try {
    checkSpawn(file, args);
  } catch (e) {
    return Promise.reject(e);
  }
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { shell: false, windowsHide: true, env, cwd, stdio: stdio ?? ['pipe', 'pipe', 'pipe'], ...(timeout ? { timeout } : {}) });
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8').on('data', (c) => (stdout += c));
    child.stderr?.setEncoding('utf8').on('data', (c) => (stderr += c));
    child.on('error', (e) => reject(new SpawnRefused('setup.spawnFailed', { errno: e.code ?? 'error' })));
    child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr }));
    if (child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(input ?? '');
    }
  });
}

/**
 * Sends `body` (a secret, or a JSON body holding one) to a child on stdin. `secrets` names the secret values the body
 * holds (the body itself by default); an argument that holds any of them is refused, so a secret can never travel in
 * argv by mistake.
 */
export function runWithStdin(file, args, body, { secrets, ...opts } = {}) {
  const text = String(body);
  const values = (secrets ?? [text]).map(String).filter((s) => s.length > 0);
  if (args.some((a) => values.some((s) => String(a).includes(s)))) return Promise.reject(new SpawnRefused('setup.secretInArgv'));
  return run(file, args, { ...opts, input: text });
}

/** `gh` or `git`: `{file, args, env}` ready for `run`. `null` file when the tool is not on `PATH`. */
export function toolCommand(tool, args, { env = process.env, platform = process.platform, extra } = {}) {
  if (tool !== 'gh' && tool !== 'git') throw new SpawnRefused('setup.unknownTool', { tool });
  return { file: resolveOnPath(tool, { env, platform }), args, env: childEnv(tool, { parent: env, extra, platform }) };
}

/** The opener's name per platform. */
export function openerName(platform = process.platform) {
  if (platform === 'win32') return 'rundll32.exe';
  if (platform === 'darwin') return 'open';
  return 'xdg-open';
}

/** The opener's arguments for `url`: on `win32` the URL handler entry point of `url.dll` first. */
export function openerArgs(url, platform = process.platform) {
  return platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
}

/** Whether an opener run failed, by the platform's rule. */
export function openerFailed({ platform, spawnError, code }) {
  if (spawnError) return true;
  if (platform === 'win32') return false;
  return code !== 0;
}

/**
 * Opens `url` in the person's browser. Resolves `{ok, key}`: `ok: false` with `setup.openerMissing` or
 * `setup.openerFailed`. The opener's output goes nowhere (`stdio: 'ignore'`); the URL is never returned.
 * `resolve` is injectable for tests only; the walk uses `resolveOnPath`.
 */
export function openUrl(url, { platform = process.platform, env = process.env, resolve = resolveOnPath } = {}) {
  const file = resolve(openerName(platform), { env, platform });
  if (!file) return Promise.resolve({ ok: false, key: 'setup.openerMissing' });
  try {
    checkSpawn(file, openerArgs(url, platform));
  } catch {
    return Promise.resolve({ ok: false, key: 'setup.openerFailed' });
  }
  return new Promise((done) => {
    let settled = false;
    const finish = (failed) => {
      if (settled) return;
      settled = true;
      done(failed ? { ok: false, key: 'setup.openerFailed' } : { ok: true, key: 'setup.openerOk' });
    };
    let child;
    try {
      child = spawn(file, openerArgs(url, platform), { shell: false, stdio: 'ignore', windowsHide: true, env: childEnv('opener', { parent: env, platform }) });
    } catch {
      finish(true);
      return;
    }
    child.on('error', () => finish(true));
    child.on('close', (code) => finish(openerFailed({ platform, spawnError: false, code })));
  });
}

/**
 * How `npm` is run: on `win32` `execPath` plus `npm-cli.js` next to Node (`<node dir>\node_modules\npm\bin`); on POSIX
 * the `npm` found on `PATH` (Homebrew, nvm and the system layout alike). `{file, prefixArgs}`; `file` null if missing.
 */
export function npmCommand({ platform = process.platform, execPath = process.execPath, env = process.env, isExecutable } = {}) {
  if (platform === 'win32') {
    const cli = path.win32.join(path.win32.dirname(execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    const exists = isExecutable ?? ((f) => existsSync(f));
    return exists(cli) ? { file: execPath, prefixArgs: [cli] } : { file: null, prefixArgs: [] };
  }
  return { file: resolveOnPath('npm', { env, platform, isExecutable }), prefixArgs: [] };
}

/**
 * The pinned Vercel CLI version from `scripts/setup/vercel-cli.json` (`{version, source}`). Returns
 * `{ok: true, version}` or `{ok: false, key}`: `setup.vercelPinMissing` for an absent file, `setup.vercelPinInvalid`
 * for one that does not hold an exact version.
 */
export function readVercelPin(root) {
  const file = path.join(root, VERCEL_PIN_FILE);
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return { ok: false, key: e.code === 'ENOENT' ? 'setup.vercelPinMissing' : 'setup.vercelPinInvalid' };
  }
  const v = data?.version;
  if (typeof v !== 'string' || !/^\d+\.\d+\.\d+$/.test(v)) return { ok: false, key: 'setup.vercelPinInvalid' };
  return { ok: true, version: v };
}

/**
 * The committed lock's `vercel` version: `{ok: true, version}`, or `{ok: false, key}` (`setup.vercelLockMissing` for
 * an absent or unreadable lock).
 */
export function readVercelLock(root) {
  try {
    const lock = JSON.parse(readFileSync(path.join(root, VERCEL_LOCK_DIR, 'package-lock.json'), 'utf8'));
    const pkg = JSON.parse(readFileSync(path.join(root, VERCEL_LOCK_DIR, 'package.json'), 'utf8'));
    const version = lock?.packages?.['node_modules/vercel']?.version;
    if (typeof version !== 'string' || pkg?.dependencies?.vercel !== version) return { ok: false, key: 'setup.vercelLockMissing' };
    return { ok: true, version };
  } catch {
    return { ok: false, key: 'setup.vercelLockMissing' };
  }
}

/**
 * The install command of the pinned CLI: `{ok, file, args}` for `run`, or `{ok: false, key}`. Always `npm ci` from the
 * lock with `--ignore-scripts`, never `npm install`; a lock whose `vercel` is not the pin is `setup.vercelPinInvalid`.
 */
export function vercelInstallCommand(root, opts = {}) {
  const pin = readVercelPin(root);
  if (!pin.ok) return pin;
  const lock = readVercelLock(root);
  if (!lock.ok) return lock;
  if (lock.version !== pin.version) return { ok: false, key: 'setup.vercelPinInvalid' };
  const npm = npmCommand(opts);
  if (!npm.file) return { ok: false, key: 'setup.npmMissing' };
  return {
    ok: true,
    file: npm.file,
    args: [...npm.prefixArgs, 'ci', '--prefix', path.join(root, VERCEL_CLI_PREFIX), '--ignore-scripts', '--no-audit', '--no-fund'],
  };
}

/** Copies the committed lock into the install folder (created owner-only), ahead of `npm ci`. */
export function stageVercelLock(root) {
  const dir = path.join(root, VERCEL_CLI_PREFIX);
  mkdirSync(path.dirname(dir), { recursive: true, mode: 0o700 });
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const f of VERCEL_LOCK_FILES) {
    copyFileSync(path.join(root, VERCEL_LOCK_DIR, f), path.join(dir, f));
    chmodSync(path.join(dir, f), 0o600);
  }
}

/**
 * The installed CLI as `{ok, file: execPath, prefixArgs: [entry]}`, the entry named by its `package.json` `bin`.
 * `{ok: false, key: 'setup.vercelCliMissing'}` when it is not installed.
 */
export function vercelCommand(root, { execPath = process.execPath } = {}) {
  const pkgDir = path.join(root, VERCEL_CLI_PREFIX, 'node_modules', 'vercel');
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
  } catch {
    return { ok: false, key: 'setup.vercelCliMissing' };
  }
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.vercel;
  if (typeof bin !== 'string') return { ok: false, key: 'setup.vercelCliMissing' };
  const entry = path.resolve(pkgDir, bin);
  if (!entry.startsWith(pkgDir + path.sep) || !existsSync(entry)) return { ok: false, key: 'setup.vercelCliMissing' };
  return { ok: true, file: execPath, prefixArgs: [entry], version: pkg.version };
}

/** A core script: `{file: execPath, prefixArgs: [absolute script]}`. */
export function coreScript(root, relFile, { execPath = process.execPath } = {}) {
  return { file: execPath, prefixArgs: [path.resolve(root, relFile)] };
}
