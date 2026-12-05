/**
 * The setup walk's state file and its single-writer lock (studio-self-host-setup design D2).
 *
 * `.studio-setup/state.json` (gitignored) is a hint, not proof: on resume every passed step's check runs again, and
 * the walk restarts at the first one that fails. Its shape is closed: an unknown field is refused, and so is any string
 * shaped like a token, so no secret value can be stored here by mistake. The origin URL is stored with any userinfo
 * stripped.
 *
 * The lock (`.studio-setup/lock`, holding the pid) lives for one script call. The pid is written into a temp file of
 * this call's own first, which is then hard-linked to `lock` (EEXIST: held), so the lock is never seen without its
 * holder. A lock whose pid is gone is taken over, with a log line (principle 5): it is renamed to a name of this call's
 * own and read again, and only when it still holds the dead holder is it removed. That narrows the race between walks
 * that find the same stale lock; it does not close every window (three walks interleaving the rename, the read and the
 * put-back can still meet), and the state file stays a hint that resume checks again.
 */
import { randomUUID } from 'node:crypto';
import { closeSync, linkSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs';
import path from 'node:path';

export const STATE_DIR = '.studio-setup';
export const STATE_FILE = 'state.json';
export const LOCK_FILE = 'lock';

/**
 * The steps in the walk's order (design D2's table). `app` replaced `tokens` (selfhost-github-app-setup D6): a state
 * file that still names `tokens` is read as `app` (`migrateState`).
 */
export const STEPS = Object.freeze(['prereq', 'signin', 'repos', 'author', 'vercel', 'site', 'app', 'seed', 'env', 'admin', 'connect', 'golive']);

const IDS = ['siteId', 'siteRepo', 'contentRepo', 'vercelTeam', 'vercelProject', 'devAlias', 'productionHost', 'githubApp'];
const APP_ROLES = ['read', 'write'];
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const positiveInt = (v) => Number.isSafeInteger(v) && v > 0;

/** A refusal of the state layer; `key` is a `setup` message key, `field` the offending path (never a value). */
export class StateError extends Error {
  constructor(key, field = '') {
    super(`[setup/state] ${key}${field ? ` (${field})` : ''}`);
    this.name = 'StateError';
    this.key = key;
    this.field = field;
  }
}

/** Token shapes (GitHub, Vercel, generic bearer) that never belong in the state file. */
const SECRET_SHAPE = /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|vercel_[A-Za-z0-9]{16,}|Bearer\s+\S+)/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The empty state. */
export function emptyState() {
  return { v: 1, steps: {}, answers: {}, ids: {} };
}

/** `url` with any userinfo removed (`https://user:token@host/…` → `https://host/…`, `user@host:path` → `host:path`). */
export function stripUserinfo(url) {
  const s = String(url).trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      u.username = '';
      u.password = '';
      return u.toString();
    } catch {
      return s.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^@/]*@/i, '$1');
    }
  }
  return s.replace(/^[^@/:]+@([^:/]+:)/, '$1');
}

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

function onlyKeys(obj, allowed, at) {
  if (!isObject(obj)) throw new StateError('setup.stateInvalid', at);
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) throw new StateError('setup.stateUnknownField', `${at}.${k}`);
}

function plainString(v, at, { max = 300, pattern } = {}) {
  if (typeof v !== 'string' || v.length === 0 || v.length > max) throw new StateError('setup.stateInvalid', at);
  if (SECRET_SHAPE.test(v)) throw new StateError('setup.stateSecretRefused', at);
  if (pattern && !pattern.test(v)) throw new StateError('setup.stateInvalid', at);
  return v;
}

/**
 * `ids.githubApp` (selfhost-github-app-setup D6): numbers and names only, never a key.
 * `{owner, ownerType: 'User'|'Organization', ownerId, read?: {id, slug, installation?}, write?: {…}}`.
 */
function validateGithubApp(g) {
  const at = 'state.ids.githubApp';
  onlyKeys(g, ['owner', 'ownerType', 'ownerId', ...APP_ROLES], at);
  plainString(g.owner, `${at}.owner`, { max: 39, pattern: LOGIN });
  if (g.ownerType !== 'User' && g.ownerType !== 'Organization') throw new StateError('setup.stateInvalid', `${at}.ownerType`);
  if (!positiveInt(g.ownerId)) throw new StateError('setup.stateInvalid', `${at}.ownerId`);
  for (const role of APP_ROLES) {
    if (!(role in g)) continue;
    onlyKeys(g[role], ['id', 'slug', 'installation'], `${at}.${role}`);
    if (!positiveInt(g[role].id)) throw new StateError('setup.stateInvalid', `${at}.${role}.id`);
    plainString(g[role].slug, `${at}.${role}.slug`, { max: 64, pattern: SLUG });
    if ('installation' in g[role] && !positiveInt(g[role].installation)) throw new StateError('setup.stateInvalid', `${at}.${role}.installation`);
  }
}

/**
 * `appReplace` (selfhost-github-app-setup, merge review round 2): an `app --replace` under way.
 * `{roles: ('read'|'write')[], orphans: slug[], unnamed?: true}`: the roles still to make, the Apps to name for deletion
 * once both branches are rebuilt, and whether a replaced App had no record (the owner's Apps page is named then).
 */
function validateAppReplace(r) {
  const at = 'state.appReplace';
  onlyKeys(r, ['roles', 'orphans', 'unnamed'], at);
  if (!Array.isArray(r.roles) || r.roles.some((x) => !APP_ROLES.includes(x)) || new Set(r.roles).size !== r.roles.length) throw new StateError('setup.stateInvalid', `${at}.roles`);
  if (!Array.isArray(r.orphans) || r.orphans.length > 16 || new Set(r.orphans).size !== r.orphans.length) throw new StateError('setup.stateInvalid', `${at}.orphans`);
  r.orphans.forEach((x, i) => plainString(x, `${at}.orphans.${i}`, { max: 64, pattern: SLUG }));
  if ('unnamed' in r && r.unnamed !== true) throw new StateError('setup.stateInvalid', `${at}.unnamed`);
}

/** A state written before the `app` step (selfhost-github-app-setup D6): its `tokens` mark is read as `app`. */
export function migrateState(s) {
  if (!isObject(s) || !isObject(s.steps) || !('tokens' in s.steps)) return s;
  const { tokens, ...rest } = s.steps;
  return { ...s, steps: { ...rest, ...(rest.app ? {} : { app: tokens }) } };
}

/**
 * Validates and returns a state object of the closed shape:
 * `{v: 1, steps: {<step>: {passedAt, check}}, answers: {business?, paid?, plan?}, tokenExpiry?, originUrl?, appMove?: 'pending', appReplace?,
 *   ids: {siteId?, siteRepo?, contentRepo?, vercelTeam?, vercelProject?, devAlias?, productionHost?, githubApp?},
 *   denyAdded?: {settingsPath, rules: string[]}}`.
 * Throws StateError naming the field, never its value.
 */
export function validateState(s) {
  onlyKeys(s, ['v', 'steps', 'answers', 'tokenExpiry', 'originUrl', 'ids', 'denyAdded', 'appMove', 'appReplace'], 'state');
  if (s.v !== 1) throw new StateError('setup.stateInvalid', 'state.v');
  onlyKeys(s.steps, STEPS, 'state.steps');
  for (const [id, step] of Object.entries(s.steps)) {
    onlyKeys(step, ['passedAt', 'check'], `state.steps.${id}`);
    plainString(step.passedAt, `state.steps.${id}.passedAt`, { pattern: ISO_TIME });
    plainString(step.check, `state.steps.${id}.check`, { max: 80, pattern: /^[a-z][a-zA-Z0-9-]*$/ });
  }
  onlyKeys(s.answers, ['business', 'paid', 'plan'], 'state.answers');
  for (const k of ['business', 'paid']) if (k in s.answers && typeof s.answers[k] !== 'boolean') throw new StateError('setup.stateInvalid', `state.answers.${k}`);
  if ('plan' in s.answers && s.answers.plan !== 'hobby' && s.answers.plan !== 'pro') throw new StateError('setup.stateInvalid', 'state.answers.plan');
  if ('tokenExpiry' in s) plainString(s.tokenExpiry, 'state.tokenExpiry', { pattern: DATE });
  // selfhost-github-app-setup merge review: an older site's move whose PAT rows went before its redeploy finished
  if ('appMove' in s && s.appMove !== 'pending') throw new StateError('setup.stateInvalid', 'state.appMove');
  if ('appReplace' in s) validateAppReplace(s.appReplace);
  if ('originUrl' in s) {
    plainString(s.originUrl, 'state.originUrl', { max: 500 });
    if (stripUserinfo(s.originUrl) !== s.originUrl) throw new StateError('setup.stateSecretRefused', 'state.originUrl');
  }
  onlyKeys(s.ids, IDS, 'state.ids');
  for (const [k, v] of Object.entries(s.ids)) {
    if (k === 'githubApp') validateGithubApp(v);
    else plainString(v, `state.ids.${k}`, { max: 200, pattern: /^[A-Za-z0-9._/:-]+$/ });
  }
  if ('denyAdded' in s) {
    onlyKeys(s.denyAdded, ['settingsPath', 'rules'], 'state.denyAdded');
    plainString(s.denyAdded.settingsPath, 'state.denyAdded.settingsPath', { max: 1000 });
    if (!Array.isArray(s.denyAdded.rules)) throw new StateError('setup.stateInvalid', 'state.denyAdded.rules');
    s.denyAdded.rules.forEach((r, i) => plainString(r, `state.denyAdded.rules.${i}`, { max: 500 }));
  }
  return s;
}

const dirOf = (root) => path.join(root, STATE_DIR);

/** Reads the state of the clone at `root`; an absent file is the empty state. */
export function readState(root) {
  let text;
  try {
    text = readFileSync(path.join(dirOf(root), STATE_FILE), 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return emptyState();
    throw new StateError('setup.stateUnreadable');
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new StateError('setup.stateInvalid', 'state');
  }
  return validateState(migrateState(data));
}

/** Writes `text` to `file` atomically (a temp file in the same folder, then a rename), owner-only. */
export function writeAtomic(file, text, mode = 0o600) {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = openSync(tmp, 'w', mode);
  try {
    writeSync(fd, text);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, file);
}

/** Validates and writes the state; the origin URL is stored without userinfo. */
export function writeState(root, state) {
  const s = structuredClone(state);
  if (typeof s.originUrl === 'string') s.originUrl = stripUserinfo(s.originUrl);
  validateState(s);
  mkdirSync(dirOf(root), { recursive: true, mode: 0o700 });
  writeAtomic(path.join(dirOf(root), STATE_FILE), `${JSON.stringify(s, null, 2)}\n`);
  return s;
}

/** Read, change (`fn` returns the new state) and write. Call it while holding the lock. */
export function updateState(root, fn) {
  return writeState(root, fn(readState(root)));
}

/** Marks `step` passed by the check named `check`. */
export function markPassed(state, step, check, now = new Date()) {
  if (!STEPS.includes(step)) throw new StateError('setup.stateUnknownField', `state.steps.${step}`);
  return { ...state, steps: { ...state.steps, [step]: { passedAt: now.toISOString(), check } } };
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/**
 * Takes the single-writer lock for one script call. Returns `{release()}`. A lock held by a live pid is a
 * StateError `setup.lockHeld`; one whose pid is gone (or unreadable) is taken over, and `log` gets one line.
 */
export function acquireLock(root, { pid = process.pid, isAlive = pidAlive, log = (line) => console.error(line) } = {}) {
  mkdirSync(dirOf(root), { recursive: true, mode: 0o700 });
  const file = path.join(dirOf(root), LOCK_FILE);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    // the pid goes into a file of this call's own first; the link makes it the lock in one step, already holding it
    const pending = `${file}.new-${pid}-${randomUUID()}`;
    let linked = false;
    try {
      const fd = openSync(pending, 'wx', 0o600);
      try {
        writeSync(fd, `${pid}\n`);
      } finally {
        closeSync(fd);
      }
      linkSync(pending, file);
      linked = true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw new StateError('setup.lockUnwritable');
    } finally {
      rmSync(pending, { force: true });
    }
    if (linked) {
      return {
        release() {
          try {
            if (readFileSync(file, 'utf8').trim() === String(pid)) rmSync(file, { force: true });
          } catch {
            /* already gone */
          }
        },
      };
    }
    let seen;
    try {
      seen = readFileSync(file, 'utf8');
    } catch {
      continue; // vanished meanwhile: retry
    }
    const holder = Number.parseInt(seen.trim(), 10);
    if (Number.isInteger(holder) && holder > 0 && holder !== pid && isAlive(holder)) throw new StateError('setup.lockHeld');
    // claim the stale lock under a name of our own, then check it is still the one we judged dead (this narrows the
    // race with another walk taking it over; it does not close every window)
    const claim = `${file}.stale-${pid}-${randomUUID()}`;
    try {
      renameSync(file, claim);
    } catch {
      continue; // another walk moved it first: retry
    }
    let claimed = null;
    try {
      claimed = readFileSync(claim, 'utf8');
    } catch {
      claimed = null;
    }
    if (claimed !== seen) {
      // another walk took the stale lock over and wrote its own meanwhile: put that one back and stand aside
      try {
        linkSync(claim, file);
      } catch {
        /* a newer lock is already there */
      }
      rmSync(claim, { force: true });
      throw new StateError('setup.lockHeld');
    }
    rmSync(claim, { force: true });
    log(`[setup/state] taking over a stale lock (pid ${Number.isInteger(holder) ? holder : 'unknown'} is gone)`);
  }
  throw new StateError('setup.lockHeld');
}

/** Runs `fn` under the lock and releases it afterwards. */
export async function withLock(root, fn, opts) {
  const lock = acquireLock(root, opts);
  try {
    return await fn();
  } finally {
    lock.release();
  }
}

/**
 * Resume: runs the check of every passed step again, in the walk's order (`checks[step]` is an async function that
 * resolves true on pass). Returns `{state, next, failed}`: `failed` the passed steps whose check failed now (their
 * marks removed), `next` the first step to run (the first failed or not-passed one), or null when all passed.
 */
export async function resume(state, checks) {
  const steps = { ...state.steps };
  const failed = [];
  for (const id of STEPS) {
    if (!(id in steps)) continue;
    const check = checks[id];
    let ok = false;
    try {
      ok = typeof check === 'function' && (await check()) === true;
    } catch {
      ok = false;
    }
    if (!ok) {
      failed.push(id);
      delete steps[id];
    }
  }
  const next = STEPS.find((id) => !(id in steps)) ?? null;
  return { state: { ...state, steps }, next, failed };
}
