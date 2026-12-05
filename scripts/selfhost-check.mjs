#!/usr/bin/env node
/**
 * The own-line check of a deployment's env list (studio-self-host-mode, design D5, D6).
 *
 *   npm run selfhost:check -- --target production|preview [--json] <env-list.json | ->
 *
 * Input: the Vercel project's env list as JSON, either `{envs:[…]}` (the REST answer) or a bare array.
 * Each row is read for `key`, `target` (a string or an array), `type` and `gitBranch` ONLY; every other
 * field, a value included, is ignored and never printed (aiplus-secret-store v2 rule 12: a hosted
 * secret is never read back). It checks presence and placement, not the values.
 *
 * Exit codes (aiplus-exit-codes v1, namespace cli): 0 OK (complete), 1 FAILED (a blocking finding),
 * 2 USAGE (bad arguments, unreadable input).
 *
 * Output is model- and developer-facing English with closed finding codes; the setup skill turns
 * them into Hungarian for the person (C12 F13).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { ROOT } from './env-leltar.mjs';
import { ownRequired, rowLine, scopeTargets, szerzodes } from './check-env.mjs';

export const EXIT = Object.freeze({ OK: 0, FAILED: 1, USAGE: 2 });
export const TARGETS = Object.freeze(['production', 'preview']);
/** The Studio's preview branch; a Preview row for another branch does not reach the Studio. */
const STUDIO_BRANCH = 'dev';
const NAME_SHAPE = /^[A-Z][A-Z0-9_]{0,63}$/;
/** Pairs the runtime requires together; `warn` pairs matter only for a value the check does not read. */
const PAIRS = Object.freeze([
  { names: ['STUDIO_WRITE_TOKEN', 'STUDIO_WRITE_EDITOR_ID'], level: 'error' },
  { names: ['STUDIO_RESEND_KEY', 'STUDIO_MAIL_FROM'], level: 'warning' },
]);
/**
 * A secret the hosting platform's own store binding writes is judged by the type and placement the
 * binding uses. Measured 2026-11-19 (task 5.3) on a Hobby project: connecting a Blob store with its
 * read-write token writes ONE `BLOB_READ_WRITE_TOKEN` row, type `sensitive` (the dialog's default),
 * for Production and every Preview branch; the connection dialog offers environments only, no
 * branch, and the value cannot be read back to split the row. So that row may reach every preview
 * branch, and only `sensitive` passes.
 */
const BINDINGS = Object.freeze({ BLOB_READ_WRITE_TOKEN: { types: ['sensitive'], everyPreviewBranch: true } });

/** The closed finding codes, each with its fixed sentence (the way out). */
export const FINDINGS = Object.freeze({
  missing: { level: 'error', fix: (n, t) => `Set ${n} for ${envLabel(t)}.` },
  operator_row: { level: 'error', fix: (n) => `Remove ${n}: it belongs to the operator line and must not be set on your own deployment.` },
  group_none: {
    level: 'error',
    fix: (g) =>
      `Set exactly one branch of the ${g} group. On your own deployment the setup's app step writes the App rows ` +
      '(STUDIO_CONTENT_GITHUB_APP_ID and STUDIO_CONTENT_GITHUB_APP_KEY: the read App in Production, the write App on branch dev); ' +
      'a site set up earlier keeps its personal access token row.',
  },
  // selfhost-github-app-setup D8: an App deployment without the marker is the hosted line's, never the person's own
  own_line_unmarked: {
    level: 'error',
    fix: () => 'Set STUDIO_OWN_LINE=true beside the App rows: without it your own App deployment is read as the operator line. Run the setup\'s app step again.',
  },
  group_many: { level: 'error', fix: (g) => `Set only one branch of the ${g} group; remove the rows of the others.` },
  pair_alone: { level: 'error', fix: (n, p) => `Set ${n} together with ${p}, or remove both.` },
  studio_on_production: {
    level: 'error',
    fix: () => 'Remove STUDIO_ENABLED from Production: the Studio would open on the public host. Set it for Preview, branch dev, only.',
  },
  preview_all_branches: {
    level: 'error',
    fix: (n) => `Limit the Preview row of ${n} to branch dev: as it is, it reaches every preview branch.`,
  },
  secret_not_sensitive: { level: 'error', fix: (n) => `Store ${n} as a sensitive variable (remove it and add it again with the sensitive type).` },
  unknown_name: { level: 'warning', fix: (n) => (n ? `${n} is not in the contract; remove it unless your own code reads it.` : 'One name that is not a variable name is set; open the project settings and remove it.') },
});

function envLabel(t) {
  return t === 'production' ? 'Production' : 'Preview, branch dev';
}

export class UsageError extends Error {}

/** Normalises the input to `{key, targets[], type, gitBranch}` rows; never keeps another field. */
export function readEnvList(json) {
  const list = Array.isArray(json) ? json : json && typeof json === 'object' && Array.isArray(json.envs) ? json.envs : null;
  if (!list) throw new UsageError('the input is neither an env array nor an object with an "envs" array');
  return list.map((r) => {
    const o = r && typeof r === 'object' ? r : {};
    const target = typeof o.target === 'string' ? [o.target] : Array.isArray(o.target) ? o.target.filter((x) => typeof x === 'string') : [];
    return {
      key: typeof o.key === 'string' ? o.key : null,
      targets: target,
      type: typeof o.type === 'string' ? o.type : null,
      gitBranch: typeof o.gitBranch === 'string' && o.gitBranch !== '' ? o.gitBranch : null,
    };
  });
}

/** Whether an env row reaches the given environment of the Studio deployment. */
function reaches(row, target) {
  if (!row.targets.includes(target)) return false;
  return target === 'production' || row.gitBranch === null || row.gitBranch === STUDIO_BRANCH;
}

/**
 * The check itself. Pure: `contract` is both parsed contracts, `rows` the normalised env list.
 * Returns `{target, complete, findings:[{code, level, name, fix}]}`.
 */
export function check({ mag, berlo, rows, target }) {
  if (!TARGETS.includes(target)) throw new UsageError(`unknown target (use ${TARGETS.join('|')})`);
  const contract = new Map();
  for (const b of [...mag.map((x) => ({ ...x, hol: 'mag' })), ...berlo.map((x) => ({ ...x, hol: 'berlo' }))])
    if (!b.hiba && !b.lineError) contract.set(b.nev, b);
  const findings = [];
  const add = (code, name, ...args) => findings.push({ code, level: FINDINGS[code].level, name, fix: FINDINGS[code].fix(...args) });

  const ours = rows.filter((r) => !(r.key && r.key.startsWith('VERCEL_')));
  const here = ours.filter((r) => r.key && reaches(r, target));
  const present = new Set(here.map((r) => r.key));
  const inTarget = (b) => scopeTargets(b.hatokor).includes(target);

  // operator rows, wherever they are set
  for (const key of [...new Set(ours.map((r) => r.key).filter(Boolean))].sort()) {
    const b = contract.get(key);
    if (b && rowLine(b) === 'operator') add('operator_row', key, key);
  }
  // exclusive groups (the own-line branch is the one whose members are `all`)
  const groups = new Map();
  for (const b of contract.values()) {
    if (!b.kizaro || !inTarget(b)) continue;
    const g = groups.get(b.kizaro.csoport) ?? new Map();
    g.set(b.kizaro.ag, [...(g.get(b.kizaro.ag) ?? []), b]);
    groups.set(b.kizaro.csoport, g);
  }
  const grouped = new Set();
  for (const [g, branches] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const set = [...branches].filter(([, members]) => members.some((m) => present.has(m.nev)));
    for (const members of branches.values()) for (const m of members) grouped.add(m.nev);
    if (set.length === 0) add('group_none', null, g);
    else if (set.length > 1) add('group_many', null, g);
  }
  // missing required own-line rows (a group's rows are covered by its group finding)
  for (const b of [...contract.values()].sort((a, c) => a.nev.localeCompare(c.nev))) {
    if (rowLine(b) !== 'all' || !inTarget(b) || !ownRequired(b) || grouped.has(b.nev)) continue;
    if (!present.has(b.nev)) add('missing', b.nev, b.nev, target);
  }
  for (const p of PAIRS) {
    const [a, c] = p.names;
    if (present.has(a) !== present.has(c)) {
      const [has, lacks] = present.has(a) ? [a, c] : [c, a];
      findings.push({ code: 'pair_alone', level: p.level, name: has, fix: FINDINGS.pair_alone.fix(has, lacks) });
    }
  }
  if (present.has('STUDIO_CONTENT_GITHUB_APP_ID') && present.has('STUDIO_CONTENT_GITHUB_APP_KEY') && !present.has('STUDIO_OWN_LINE')) {
    add('own_line_unmarked', 'STUDIO_OWN_LINE');
  }
  if (target === 'production' && present.has('STUDIO_ENABLED')) add('studio_on_production', 'STUDIO_ENABLED');
  if (target === 'preview') {
    const flagged = new Set();
    for (const r of ours) {
      if (!r.key || !r.targets.includes('preview') || r.gitBranch === STUDIO_BRANCH || flagged.has(r.key)) continue;
      const b = contract.get(r.key);
      if (BINDINGS[r.key]?.everyPreviewBranch && r.gitBranch === null) continue;
      if (r.key === 'STUDIO_ENABLED' || (b && (b.hatokor === 'preview:dev' || b.secret === true))) {
        flagged.add(r.key);
        add('preview_all_branches', r.key, r.key);
      }
    }
  }
  for (const key of [...present].sort()) {
    const b = contract.get(key);
    if (!b || b.secret !== true) continue;
    const ok = BINDINGS[key]?.types ?? ['sensitive'];
    if (here.filter((r) => r.key === key).some((r) => !ok.includes(r.type))) add('secret_not_sensitive', key, key);
  }
  // unknown names: a warning; a name is printed only if it has the shape of a variable name
  const unknown = [...new Set(ours.map((r) => r.key))].filter((k) => k === null || !contract.has(k));
  for (const k of unknown.filter((x) => x !== null && NAME_SHAPE.test(x)).sort()) add('unknown_name', k, k);
  const unreadable = unknown.filter((x) => x === null || !NAME_SHAPE.test(x)).length;
  for (let i = 0; i < unreadable; i++) add('unknown_name', null, null);

  return { target, complete: !findings.some((f) => f.level === 'error'), findings };
}

export function formatText(result) {
  const lines = [`[selfhost:check] ${envLabel(result.target)}: checks presence and placement of the env rows, not their values.`];
  for (const f of result.findings) lines.push(`${f.level === 'error' ? 'FAIL' : 'WARN'} ${f.code}${f.name ? ` ${f.name}` : ''}: ${f.fix}`);
  lines.push(result.complete ? '[selfhost:check] complete.' : '[selfhost:check] not complete: fix the FAIL lines above.');
  return lines.join('\n');
}

export function parseArgs(argv) {
  let target = null;
  let json = false;
  let file = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--target') target = argv[++i] ?? null;
    else if (a === '--json') json = true;
    else if (a.startsWith('--')) throw new UsageError(`unknown option ${a.slice(0, 40)}`);
    else if (file === null) file = a;
    else throw new UsageError('more than one input file');
  }
  if (!TARGETS.includes(target)) throw new UsageError(`--target must be ${TARGETS.join(' or ')}`);
  if (file === null) throw new UsageError('name the env-list JSON file, or - for stdin');
  return { target, json, file };
}

export function main(argv, { readInput = (f) => readFileSync(f === '-' ? 0 : f, 'utf8'), root = ROOT } = {}) {
  const usage = 'usage: npm run selfhost:check -- --target production|preview [--json] <env-list.json | ->';
  // install review round 3: --help prints the usage and does nothing else, like the setup scripts
  if (argv.includes('--help') || argv.includes('-h')) return { code: EXIT.OK, out: `${usage}\nChecks that the Vercel env list has every row of .env.example in the right place; it reads names, never values.`, err: '' };
  try {
    const { target, json, file } = parseArgs(argv);
    let text;
    try {
      text = readInput(file);
    } catch {
      throw new UsageError('the input file cannot be read');
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      // never the parser's message: it may quote the input
      throw new UsageError('the input is not valid JSON');
    }
    const contract = (f) => szerzodes(readFileSync(join(root, f), 'utf8'), f);
    const result = check({ mag: contract('.env.example'), berlo: contract('.env.berlo.example'), rows: readEnvList(parsed), target });
    return { code: result.complete ? EXIT.OK : EXIT.FAILED, out: json ? JSON.stringify(result, null, 2) : formatText(result), err: '' };
  } catch (e) {
    if (e instanceof UsageError) return { code: EXIT.USAGE, out: '', err: `[selfhost:check] ${e.message}\n${usage}` };
    return { code: EXIT.USAGE, out: '', err: `[selfhost:check] the check could not run\n${usage}` };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = main(process.argv.slice(2));
  if (r.out) console.log(r.out);
  if (r.err) console.error(r.err);
  process.exit(r.code);
}
