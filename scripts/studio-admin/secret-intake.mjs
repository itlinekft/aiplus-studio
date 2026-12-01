/**
 * The editor tool's secret intake, per aiplus-secret-store v2 (C6) rules 5–8 (studio-self-host-mode D8).
 *
 * Implemented here, in the core, not copied from the family kit: the core goes public (owner decision), and
 * nothing from the base goes into a public repo. The rules' vector groups (`read`, `widened-read`,
 * `symlink-read`, `argv`, `placeholder`, `scrub`) run against these functions in the conformance script
 * kept operator-side.
 *
 * - rule 5, a checked read: opened without following a link; on the descriptor a regular file owned by
 *   this user; group or other bits re-tightened to 0600 and the old mode reported; values trimmed, blank
 *   means absent; any error other than "absent" is reported.
 * - rule 6, a checked intake: a typed secret is checked against the family placeholder list.
 * - rule 7, channels: a secret given as an argument is refused, naming the flag.
 * - rule 8: the values go to the store as an object and are never written into `process.env`.
 */
import { closeSync, constants, fchmodSync, fstatSync, openSync, readFileSync } from 'node:fs';

/** A secret file or argument the tool refuses; `reason` is a closed code, the message names no value. */
export class IntakeRefused extends Error {
  constructor(reason, message) {
    super(message);
    this.name = 'IntakeRefused';
    this.reason = reason;
  }
}

/**
 * Rule 5. Reads one file without following a link. Returns `{text, warning}`, `warning` being
 * `{code: 'widened', oldMode}` when the file had group or other bits (now 0600), else null.
 * `null` text: the file is absent.
 */
export function checkedRead(path, { platform = process.platform, uid = process.getuid?.() } = {}) {
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  } catch (e) {
    if (e.code === 'ENOENT') return { text: null, warning: null };
    if (e.code === 'ELOOP' || e.code === 'EMLINK') throw new IntakeRefused('symlink', 'the secret file is a symbolic link; it is never followed');
    throw new IntakeRefused('unreadable', `the secret file cannot be opened (${e.code ?? 'error'})`);
  }
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) throw new IntakeRefused('not-a-file', 'the secret file is not a regular file');
    let warning = null;
    if (platform !== 'win32') {
      if (uid !== undefined && st.uid !== uid) throw new IntakeRefused('owner', 'the secret file is not owned by this user');
      const mode = st.mode & 0o777;
      if (mode & 0o077) {
        fchmodSync(fd, 0o600);
        warning = { code: 'widened', oldMode: `0${mode.toString(8)}` };
      }
    }
    return { text: readFileSync(fd, 'utf8'), warning };
  } finally {
    closeSync(fd);
  }
}

/** Rule 5's value rule: trimmed; blank means no secret. */
export function trimSecret(text) {
  if (text === null || text === undefined) return null;
  const v = String(text).trim();
  return v === '' ? null : v;
}

/** Rule 6: the family placeholder list (docs and example values). */
export function isPlaceholder(value) {
  const v = String(value).trim();
  if (v.length === 0) return false;
  const flat = v.toLowerCase().replace(/[-_\s]+/g, '');
  if (flat.startsWith('changeme')) return true;
  if (flat === 'yourkeyhere' || flat === 'yourapikeyhere') return true;
  if (/^(.)\1*$/su.test(v)) return true;
  if (v.length >= 2 && v.startsWith('<') && v.endsWith('>')) return true;
  if (v === '...') return true;
  if (/^sk-.*\.\.\.$/i.test(v)) return true;
  if (/^x+\.*$/i.test(v)) return true;
  return ['test', 'dummy', 'placeholder', 'secret', 'password'].includes(v.toLowerCase());
}

/**
 * Rule 7: refuses a secret given on the command line. `flags` are the secret flags' long forms;
 * long flags compare case-insensitively, `--flag value` and `--flag=value` alike. Returns the flag
 * that was refused, or null. A `<flag>-file` option is not the flag.
 */
export function secretFlagIn(argv, flags) {
  const want = flags.map((f) => f.toLowerCase());
  for (const a of argv) {
    const name = String(a).split('=')[0].toLowerCase();
    if (want.includes(name)) return name;
  }
  return null;
}

/** Rule 7, best effort only (never the only guard): scrubs what could be a secret from text. */
export function scrubSecrets(text) {
  return String(text)
    .replace(/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/("?(?:password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret)"?\s*[:=]\s*"?)[^\s"',;}&]+/gi, '$1[redacted]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, '[redacted]')
    .replace(/([?&](?:api[_-]?key|key|token|access_token|refresh_token|secret|password|pwd|sig|signature)=)[^&#\s]+/gi, '$1[redacted]')
    .replace(/\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abprs])[-_][A-Za-z0-9_-]{12,}/g, '[redacted]')
    .replace(/[0-9a-fA-F]{32,}/g, '[redacted]')
    .replace(/[A-Za-z0-9+/=_-]{40,}/g, '[redacted]');
}

/** Scrubs by value first (every value read from the env file), by pattern second. */
export function scrubWith(values, text) {
  let out = String(text);
  for (const v of [...values].filter((x) => typeof x === 'string' && x.length >= 4).sort((a, b) => b.length - a.length)) {
    for (const form of [v, encodeURIComponent(v), JSON.stringify(v).slice(1, -1), Buffer.from(v).toString('hex')]) out = out.split(form).join('[redacted]');
  }
  return scrubSecrets(out);
}

/** The env file's secret rows: typed secrets that get the placeholder check (rule 6). */
export const TYPED_SECRETS = Object.freeze([
  'STUDIO_CONTENT_GITHUB_TOKEN',
  'STUDIO_CONTENT_TOKEN_SECRET',
  'BLOB_READ_WRITE_TOKEN',
]);

/**
 * Parses a dotenv-shaped file: `NAME=value` lines, `#` comments and blank lines skipped, one pair of
 * surrounding quotes removed, values trimmed, blank = absent. Unknown line shapes are refused by line
 * number only, never echoed.
 */
export function parseEnvText(text) {
  const env = {};
  String(text)
    .split(/\r?\n/)
    .forEach((line, i) => {
      const t = line.trim();
      if (t === '' || t.startsWith('#')) return;
      const m = /^(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=(.*)$/.exec(t);
      if (!m) throw new IntakeRefused('shape', `line ${i + 1} of the env file is not NAME=value`);
      let v = m[2].trim();
      if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) v = v.slice(1, -1);
      const val = trimSecret(v);
      if (val !== null) env[m[1]] = val;
    });
  return env;
}

/**
 * Reads the env file per rules 5, 6 and 8: a checked read, then the placeholder check on every typed
 * secret present. Returns `{env, warning}`; `env` is a plain object, never `process.env`.
 */
export function readEnvFile(path, opts = {}) {
  const { text, warning } = checkedRead(path, opts);
  if (text === null) throw new IntakeRefused('absent', 'the env file does not exist');
  const env = parseEnvText(text);
  for (const name of TYPED_SECRETS) {
    if (env[name] !== undefined && isPlaceholder(env[name])) {
      throw new IntakeRefused('placeholder', `${name} in the env file looks like a placeholder, not a real credential`);
    }
  }
  return { env, warning };
}
