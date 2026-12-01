/**
 * The `prereq` step's deny-rule merge (studio-self-host-setup design D1, principle 10).
 *
 * The deny list ships as data (`scripts/setup/claude-deny.json`). The merge takes the target settings path as a
 * parameter (in use: the clone's gitignored `.claude/settings.local.json`):
 * - entries already there are kept, missing ones added at the end of `permissions.deny`;
 * - a malformed file is refused, and nothing is written;
 * - a timestamped backup of an existing file is kept under the clone's gitignored `.studio-setup/` folder (0700), never
 *   next to the settings file, so no `git add` of the settings folder can pick it up; only the newest backup is kept;
 * - the file is written atomically;
 * - the entries it added are recorded in the state's `denyAdded`, so `undoDenyRules` removes exactly those.
 */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

import { STATE_DIR, updateState, writeAtomic } from './state.mjs';

const DENY_FILE = path.join(import.meta.dirname, 'claude-deny.json');

/** A refusal; `key` is a `setup` message key. The message never holds the file's content. */
export class DenyMergeError extends Error {
  constructor(key) {
    super(`[setup/deny] ${key}`);
    this.name = 'DenyMergeError';
    this.key = key;
  }
}

/** The shipped deny list. */
export function denyRules(file = DENY_FILE) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(data.deny) || !data.deny.every((r) => typeof r === 'string' && r.length > 0)) throw new DenyMergeError('setup.denyListInvalid');
  return [...new Set(data.deny)];
}

/** The settings file, parsed and checked: `{exists, settings}`. A malformed file is a DenyMergeError. */
function readSettings(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return { exists: false, settings: {} };
    throw new DenyMergeError('setup.settingsUnreadable');
  }
  let settings;
  try {
    settings = JSON.parse(text);
  } catch {
    throw new DenyMergeError('setup.settingsMalformed');
  }
  const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!isObject(settings)) throw new DenyMergeError('setup.settingsMalformed');
  if ('permissions' in settings) {
    if (!isObject(settings.permissions)) throw new DenyMergeError('setup.settingsMalformed');
    const deny = settings.permissions.deny;
    if (deny !== undefined && !(Array.isArray(deny) && deny.every((r) => typeof r === 'string'))) throw new DenyMergeError('setup.settingsMalformed');
  }
  return { exists: true, settings };
}

const stamp = (now) => now.toISOString().replace(/[:.]/g, '-');

/**
 * Copies `file` to `<root>/.studio-setup/<its name>.bak-<stamp>`, the folder created owner-only if missing. Only the
 * newest backup is kept: the older backups of the same file are removed once the new one is written.
 */
function backup(root, file, now) {
  const dir = path.join(path.resolve(root), STATE_DIR);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const prefix = `${path.basename(file)}.bak-`;
  const name = `${prefix}${stamp(now)}`;
  const to = path.join(dir, name);
  copyFileSync(file, to);
  for (const old of readdirSync(dir)) {
    if (old.startsWith(prefix) && old !== name) rmSync(path.join(dir, old), { force: true });
  }
  return to;
}

/**
 * Merges `rules` into `settingsPath`. Returns `{added, backup}` (`backup` null when the file did not exist or nothing
 * was added). `root` is the clone whose state records `denyAdded`.
 */
export function mergeDenyRules({ root, settingsPath, rules = denyRules(), now = new Date() }) {
  const target = path.resolve(settingsPath);
  const { exists, settings } = readSettings(target);
  const have = settings.permissions?.deny ?? [];
  const added = rules.filter((r) => !have.includes(r));
  let saved = null;
  if (added.length > 0) {
    if (exists) saved = backup(root, target, now);
    const next = { ...settings, permissions: { ...(settings.permissions ?? {}), deny: [...have, ...added] } };
    writeAtomic(target, `${JSON.stringify(next, null, 2)}\n`);
  }
  updateState(root, (s) => {
    const before = s.denyAdded?.settingsPath === target ? s.denyAdded.rules : [];
    const all = [...before, ...added.filter((r) => !before.includes(r))];
    return all.length > 0 ? { ...s, denyAdded: { settingsPath: target, rules: all } } : s;
  });
  return { added, backup: saved };
}

/**
 * Removes exactly the entries the merge recorded in the state, from the settings path it recorded, and clears the
 * record. Entries the person had, or added later, stay. Returns `{removed, backup}`.
 */
export function undoDenyRules({ root, now = new Date() }) {
  let removed = [];
  let saved = null;
  updateState(root, (s) => {
    if (!s.denyAdded) return s;
    const target = s.denyAdded.settingsPath;
    const { exists, settings } = readSettings(target);
    if (exists) {
      const have = settings.permissions?.deny ?? [];
      removed = have.filter((r) => s.denyAdded.rules.includes(r));
      if (removed.length > 0) {
        saved = backup(root, target, now);
        const next = { ...settings, permissions: { ...settings.permissions, deny: have.filter((r) => !s.denyAdded.rules.includes(r)) } };
        writeAtomic(target, `${JSON.stringify(next, null, 2)}\n`);
      }
    }
    const { denyAdded: _gone, ...rest } = s;
    void _gone;
    return rest;
  });
  return { removed, backup: saved };
}
