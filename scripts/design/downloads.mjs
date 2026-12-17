/**
 * The person's real Downloads folder (selfhost-design-handover-fixes D6). On Windows it may be redirected to another
 * drive, so the Downloads *known folder* is read from the registry; everywhere else it is `~/Downloads`.
 *
 * `reg query` is a local read: a child with an argument list and `shell: false` (as `install-kit.mjs`), never a shell
 * line. `%VAR%` in the registry value is expanded from the injected `env` only; an unknown variable makes the value
 * unusable, and the fallback `%USERPROFILE%\Downloads` is taken.
 */
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';

const KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders';
/** The GUID of the Downloads known folder. */
const VALUE = '{374DE290-123F-4565-9164-39C4925E467B}';
const REG_LINE = /REG_(?:EXPAND_)?SZ\s+(.+)$/m;

/** The default `run`: `(command, args) → { status, stdout }`, no shell. */
export function runChild(command, args) {
  const r = spawnSync(command, args, { encoding: 'utf8', shell: false, windowsHide: true, timeout: 10_000 });
  return { status: r.status, stdout: r.stdout ?? '' };
}

/** Expands `%NAME%` from `env`; `null` when a name is not there (an unexpanded path is never used). */
function expand(text, env) {
  let missing = false;
  const out = text.replace(/%([^%]+)%/g, (_, name) => {
    const key = Object.keys(env).find((k) => k.toUpperCase() === name.toUpperCase());
    if (key === undefined || !env[key]) {
      missing = true;
      return '';
    }
    return env[key];
  });
  return missing ? null : out;
}

/**
 * The Downloads folder, or `null` when none can be named.
 * `platform`, `env` and `run` are injected by the tests; they default to this process.
 */
export function downloadsDir({ platform = process.platform, env = process.env, run = runChild } = {}) {
  if (platform !== 'win32') {
    const home = env.HOME || homedir();
    return home ? `${home.replace(/\/+$/, '')}/Downloads` : null;
  }
  try {
    const r = run('reg', ['query', KEY, '/v', VALUE]);
    if (r?.status === 0) {
      const m = REG_LINE.exec(String(r.stdout ?? '').replace(/\r/g, ''));
      const value = m ? expand(m[1].trim(), env) : null;
      if (value) return value;
    }
  } catch {
    // fall through to the default folder
  }
  const profile = expand('%USERPROFILE%', env);
  return profile ? `${profile}\\Downloads` : null;
}
