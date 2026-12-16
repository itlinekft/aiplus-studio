/**
 * The setup walk's Vercel helper (studio-self-host-setup design D2 `vercel` and `env`, D3, D8; task 6.1).
 *
 * Every call goes through the pinned CLI's `api` command (`scripts/setup/vercel-cli.json`, task 5.2), a JSON body
 * always on stdin (`--input -`), never in an argument. What task 5.2 measured and this module follows:
 * - the CLI prints an agent warning banner to stdout ahead of the JSON, and some write responses do not parse at all,
 *   so a write's stdout is never parsed: every write is read back with a GET, and a GET's JSON is taken from the first
 *   line that opens a JSON value;
 * - a DELETE without a TTY is refused unless it passes `--dangerously-skip-permissions`;
 * - `POST /v10/projects/<id>/env?upsert=true` of one key on Production and on Preview `dev` keeps two rows, each with
 *   its own `target` and `gitBranch`, so every row is an upsert and a re-run is idempotent;
 * - a Sensitive row reads back `type: sensitive` and no value; the Blob binding's row may be Sensitive on Development
 *   too, and D3's fallback (Production and Preview only) is accepted as well;
 * - `POST /v13/deployments` with `gitSource.ref` builds a branch; deleting the deployment the `dev` alias points at
 *   leaves the alias at 404, so the cleanup keeps it, and the newest READY one.
 *
 * Nothing here prints. Person-facing lines are returned as `setup` message keys only (their text is task 12.1's);
 * a failure is reduced to `{key, status, code}`: the CLI's output never leaves this module, and a secret value never
 * appears in an argument, a result or an error.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { EXIT } from '../studio-admin/exit.mjs';
import { ownLineSet, scopeTargets, szerzodes } from '../check-env.mjs';
import { readEnvList } from '../selfhost-check.mjs';
import { childEnv, run, runWithStdin, vercelCommand } from './spawn.mjs';

/** The Studio's branch: its Preview rows are limited to it, and its alias is the editing host. */
export const STUDIO_BRANCH = 'dev';
export const PRODUCTION_BRANCH = 'main';

/** The D8 notice the skill shows before it passes the person's yes (`--protection-off yes`). */
export const PROTECTION_NOTICE_KEY = 'setup.protectionNotice';

/** The claude.ai connector's OAuth client, the value of `STUDIO_OAUTH_CLIENTS` on the own line (design D3). */
export const CLAUDE_AI_OAUTH_CLIENT = 'aiplus-studio-claude=https://claude.ai/api/mcp/auth_callback';

/**
 * Design D3's table: how each own-line row is filled. `scope` limits the targets the contract gives (a contract
 * scope, read through `scopeTargets`); `source`:
 * - `plain`: a fixed value or one from an earlier step (`input` names it), written by the walk;
 * - `generated`: a secret the walk generates in memory, written Sensitive;
 * - `person`: the content token the person pastes into Vercel's own form; never written here;
 * - `binding`: the Blob store binding's row; never written here;
 * - `app`: the person's own content App rows and the own-line marker (selfhost-github-app-setup D4): written only by
 *   the `app` step, after the App is proven, with `{allow: APP_ROWS}`; `buildRows` never builds them.
 */
export const ROW_MAP = Object.freeze({
  STUDIO_CONTENT_BACKEND: { source: 'plain', value: 'git', scope: 'mind' },
  STUDIO_CONTENT_REPO: { source: 'plain', input: 'contentRepo', scope: 'mind' },
  STUDIO_CONTENT_BRANCH: { source: 'plain', input: 'contentBranch', scope: 'mind' },
  STUDIO_CONTENT_GITHUB_TOKEN: { source: 'person', scope: 'mind' },
  STUDIO_CONTENT_GITHUB_APP_ID: { source: 'app', scope: 'mind' },
  STUDIO_CONTENT_GITHUB_APP_KEY: { source: 'app', scope: 'mind' },
  STUDIO_OWN_LINE: { source: 'app', scope: 'mind' },
  STUDIO_TAR_WEBHOOK_SECRET: { source: 'generated', scope: 'mind' },
  BLOB_READ_WRITE_TOKEN: { source: 'binding', scope: 'mind' },
  STUDIO_SITE_URL: { source: 'plain', input: 'siteUrl', optionalInput: true, scope: 'production' },
  STUDIO_ENABLED: { source: 'plain', value: 'true', scope: 'preview:dev' },
  STUDIO_SESSION_SECRET: { source: 'generated', scope: 'preview:dev' },
  STUDIO_OAUTH_SIGNING_SECRET: { source: 'generated', scope: 'preview:dev' },
  STUDIO_OAUTH_CLIENTS: { source: 'plain', value: CLAUDE_AI_OAUTH_CLIENT, scope: 'preview:dev' },
  // `studio-auto-connect` 8.5: the audience of an identity assertion is pinned on this line too (the Studio's own `dev` alias).
  STUDIO_PUBLIC_ORIGIN: { source: 'plain', input: 'studioOrigin', optionalInput: true, scope: 'preview:dev' },
});

/** Rows `upsertRows` refuses unless the caller allows them: the content tokens (the person's), the Blob binding's, the App rows. */
export const NEVER_WRITTEN = Object.freeze(Object.keys(ROW_MAP).filter((k) => ['person', 'binding', 'app'].includes(ROW_MAP[k].source)));
/** The `app` step's rows (selfhost-github-app-setup D4); only that step passes them as `allow`. */
export const APP_ROWS = Object.freeze(Object.keys(ROW_MAP).filter((k) => ROW_MAP[k].source === 'app'));
/** The App rows' names. */
export const APP_ID = 'STUDIO_CONTENT_GITHUB_APP_ID';
export const APP_KEY = 'STUDIO_CONTENT_GITHUB_APP_KEY';
export const OWN_LINE = 'STUDIO_OWN_LINE';
export const PAT = 'STUDIO_CONTENT_GITHUB_TOKEN';
/** The generated secrets. The webhook secret is set again on every `env` run (design D2, `env` on resume). */
export const GENERATED = Object.freeze(Object.keys(ROW_MAP).filter((k) => ROW_MAP[k].source === 'generated'));
export const WEBHOOK_SECRET = 'STUDIO_TAR_WEBHOOK_SECRET';

/** A refusal or failure of this module: `key` a `setup` message key, `exit` an `EXIT` code; never a value. */
export class VercelError extends Error {
  constructor(key, { exit = EXIT.FAILED, status = null, code = null, name = null } = {}) {
    super(`[setup/vercel] ${key}${status ? ` status ${status}` : ''}${code ? ` code ${code}` : ''}`);
    this.name = 'VercelError';
    this.key = key;
    this.exit = exit;
    this.status = status;
    this.code = code;
    if (name) this.row = name;
  }
}

/** The result shape every exported step returns on failure: `{ok: false, key, exit, status?, code?, name?}`. */
export function failure(e) {
  if (e instanceof VercelError) {
    return { ok: false, key: e.key, exit: e.exit, ...(e.status ? { status: e.status } : {}), ...(e.code ? { code: e.code } : {}), ...(e.row ? { name: e.row } : {}) };
  }
  return { ok: false, key: 'setup.vercelFailed', exit: EXIT.FAILED };
}

// ── the CLI's output ────────────────────────────────────────────────────────────────────────────────────────────

/** A GET's JSON: from the first line that opens a JSON value (a banner may precede it). `null` when none parses. */
export function parseCliJson(stdout) {
  const text = String(stdout ?? '');
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i].trimStart();
    if (!t.startsWith('{') && !t.startsWith('[')) continue;
    const rest = lines.slice(i).join('\n').trim();
    try {
      return JSON.parse(rest);
    } catch {
      const close = rest.lastIndexOf(rest.startsWith('{') ? '}' : ']');
      try {
        if (close > 0) return JSON.parse(rest.slice(0, close + 1));
      } catch {
        /* the next candidate line */
      }
    }
  }
  return null;
}

const LOGIN_MISSING = /no existing credentials|not logged in|please run [`'"]?vercel login|invalid_token|token is not valid|the specified token/i;
const CODE_SHAPE = /^[a-z][a-z0-9_]{0,63}$/i;

/**
 * The CLI's failure reduced to `{status, code}`: an HTTP status and Vercel's error code (`error.code` of a JSON body,
 * or a known refusal), each of a closed shape. The output's text never leaves this function.
 */
export function reduceError(stdout, stderr) {
  const text = `${stdout ?? ''}\n${stderr ?? ''}`;
  let code = null;
  const body = parseCliJson(stdout) ?? parseCliJson(stderr);
  const c = body?.error?.code ?? body?.code;
  if (typeof c === 'string' && CODE_SHAPE.test(c)) code = c;
  if (!code && !body) {
    // a JSON error body inside an error line (`Error: {...} (403)`): only its code is taken
    const inline = /"code"\s*:\s*"([a-z][a-z0-9_]{0,63})"/i.exec(text);
    if (inline) code = inline[1];
  }
  if (!code && /require[s]? confirmation/i.test(text) && /--dangerously-skip-permissions/.test(text)) code = 'confirmation_required';
  if (!code && LOGIN_MISSING.test(text)) code = 'login_missing';
  let status = null;
  const s = body?.error?.status ?? body?.status;
  if (Number.isInteger(s) && s >= 100 && s <= 599) status = s;
  if (!status) {
    const m = /\b(?:status|HTTP)\s*(?:code)?\s*[:=]?\s*([1-5]\d\d)\b/i.exec(text) ?? /\(([45]\d\d)\)/.exec(text);
    if (m) status = Number(m[1]);
  }
  if (!code && status === 401) code = 'login_missing';
  return { status, code };
}

// ── the client ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The default runner: the pinned CLI at `root`, as `process.execPath` plus its `bin` entry, with the Vercel child
 * environment (D1). `runner(args, {input, secrets})` resolves `{code, stdout, stderr}`.
 */
export function cliRunner(root, { env = process.env } = {}) {
  return async (args, { input, secrets } = {}) => {
    const cli = vercelCommand(root);
    if (!cli.ok) throw new VercelError(cli.key);
    const opts = { env: childEnv('vercel', { parent: env }), cwd: root };
    const all = [...cli.prefixArgs, ...args];
    return input === undefined ? run(cli.file, all, opts) : runWithStdin(cli.file, all, input, { ...opts, secrets: secrets && secrets.length ? secrets : [input] });
  };
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

function withQuery(p, params) {
  const q = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (q.length === 0) return p;
  return `${p}${p.includes('?') ? '&' : '?'}${q.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')}`;
}

const ID_SHAPE = /^[A-Za-z0-9_-]{1,100}$/;
const HOST_SHAPE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const REGION_SHAPE = /^[a-z]{3}\d$/;
const REPO_SHAPE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * A client of the project `project` (its id) in team `team` (its id, or none for a personal account).
 * `runner` is injectable (tests); `sleep`, `pollMs` and `maxPolls` pace the READY wait.
 */
export function createClient({ runner, project, team = null, sleep = sleepMs, pollMs = 5000, maxPolls = 180 }) {
  if (typeof runner !== 'function') throw new VercelError('setup.vercelCliMissing');
  if (typeof project !== 'string' || !ID_SHAPE.test(project)) throw new VercelError('setup.vercelProjectMissing', { exit: EXIT.USAGE });
  if (team !== null && (typeof team !== 'string' || !ID_SHAPE.test(team))) throw new VercelError('setup.vercelTeamInvalid', { exit: EXIT.USAGE });
  const scoped = (p, params = {}) => withQuery(p, { ...params, teamId: team ?? undefined });

  /** One `vercel api` call. `body` (an object) goes on stdin; `secrets` are values no argument may hold. */
  async function api(method, apiPath, { body, secrets = [] } = {}) {
    const args = ['api', apiPath, '-X', method];
    let input;
    if (body !== undefined) {
      input = JSON.stringify(body);
      args.push('--input', '-');
    }
    if (method === 'DELETE') args.push('--dangerously-skip-permissions');
    if (method === 'GET') args.push('--raw');
    const values = secrets.filter((s) => typeof s === 'string' && s.length > 0);
    if (args.some((a) => values.some((s) => a.includes(s)))) throw new VercelError('setup.secretInArgv');
    let out;
    try {
      out = await runner(args, input === undefined ? {} : { input, secrets: values });
    } catch (e) {
      if (e instanceof VercelError) throw e;
      throw new VercelError(e?.key === 'setup.secretInArgv' ? 'setup.secretInArgv' : 'setup.vercelCliFailed');
    }
    if (out.code !== 0) {
      const { status, code } = reduceError(out.stdout, out.stderr);
      if (code === 'login_missing') throw new VercelError('setup.vercelLoginMissing', { status, code });
      throw new VercelError('setup.vercelApiFailed', { status, code });
    }
    return out;
  }

  /** A GET, its JSON read past any banner. */
  async function get(apiPath, params) {
    const out = await api('GET', scoped(apiPath, params));
    const data = parseCliJson(out.stdout);
    if (data === null || typeof data !== 'object') throw new VercelError('setup.vercelOutputUnreadable');
    return data;
  }

  /** A write; its stdout is never read (5.2). */
  async function write(method, apiPath, body, { params, secrets } = {}) {
    await api(method, scoped(apiPath, params), { body, secrets });
  }

  return { api, get, write, project, team, sleep, pollMs, maxPolls, runner };
}

// ── login ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Whether the CLI is signed in (`whoami`); the account name is not returned. A missing login names its way out. */
export async function checkLogin(runner) {
  let out;
  try {
    out = await runner(['whoami']);
  } catch (e) {
    return failure(e instanceof VercelError ? e : new VercelError('setup.vercelCliFailed'));
  }
  if (out.code === 0) return { ok: true, key: 'setup.vercelLoginOk', exit: EXIT.OK };
  return { ok: false, key: 'setup.vercelLoginMissing', exit: EXIT.FAILED };
}

// ── region and protection (D8) ──────────────────────────────────────────────────────────────────────────────────

/** The project's settings that matter here, read back: `{region, protectionOff}`. */
export async function readProject(client) {
  const p = await client.get(`/v9/projects/${client.project}`);
  const regions = p?.resourceConfig?.functionDefaultRegions;
  const region = typeof p?.serverlessFunctionRegion === 'string' ? p.serverlessFunctionRegion : Array.isArray(regions) && typeof regions[0] === 'string' ? regions[0] : null;
  // design D2's check: `ssoProtection: null`; an absent field is not proof
  return { region, protectionOff: p?.ssoProtection === null };
}

/** Sets the functions' region, read back. `region` is a Vercel region id (`fra1` by default, design D8). */
export async function setRegion(client, region = 'fra1') {
  try {
    if (typeof region !== 'string' || !REGION_SHAPE.test(region)) throw new VercelError('setup.regionInvalid', { exit: EXIT.USAGE });
    await client.write('PATCH', `/v9/projects/${client.project}`, { serverlessFunctionRegion: region });
    const back = await readProject(client);
    if (back.region !== region) throw new VercelError('setup.regionNotSet');
    return { ok: true, key: 'setup.regionSet', exit: EXIT.OK, region };
  } catch (e) {
    return failure(e);
  }
}

/**
 * Turns Deployment Protection off after the D8 notice (`PROTECTION_NOTICE_KEY`), which the skill shows first.
 * `confirmed` is the person's yes. Without it, or when the setting stays on, the step is refused with 4 and its way
 * out (`setup.protectionLeftOn`: turn it off in the project's settings, or use a hosted service).
 */
export async function turnProtectionOff(client, { confirmed }) {
  const refused = { ok: false, key: 'setup.protectionLeftOn', exit: EXIT.REFUSED, notice: PROTECTION_NOTICE_KEY };
  if (confirmed !== true) return refused;
  try {
    await client.write('PATCH', `/v9/projects/${client.project}`, { ssoProtection: null });
  } catch (e) {
    if (e instanceof VercelError && e.key === 'setup.vercelLoginMissing') return failure(e);
    return { ...refused, ...(e?.status ? { status: e.status } : {}), ...(e?.code ? { code: e.code } : {}) };
  }
  try {
    const back = await readProject(client);
    return back.protectionOff ? { ok: true, key: 'setup.protectionOff', exit: EXIT.OK } : refused;
  } catch (e) {
    return failure(e);
  }
}

// ── deployments ─────────────────────────────────────────────────────────────────────────────────────────────────

const refOf = (d) => d?.meta?.githubCommitRef ?? d?.gitSource?.ref ?? null;
const stateOf = (d) => d?.readyState ?? d?.state ?? null;
const uidOf = (d) => (typeof d?.uid === 'string' ? d.uid : typeof d?.id === 'string' ? d.id : null);

/** The project's deployments of `ref` (newest first): `[{uid, state, created, target}]`. */
export async function listDeployments(client, ref) {
  const data = await client.get('/v6/deployments', { projectId: client.project, limit: 100 });
  const list = Array.isArray(data?.deployments) ? data.deployments : [];
  return list
    .filter((d) => uidOf(d) && (ref === undefined || refOf(d) === ref))
    .map((d) => ({ uid: uidOf(d), state: stateOf(d), created: Number(d.created ?? d.createdAt ?? 0), target: d.target ?? null, ref: refOf(d) }))
    .sort((a, b) => b.created - a.created);
}

/**
 * Starts a deployment of `ref` from the site repo (`owner/name`) without waiting for READY.
 * Used after pushing `main` when the same commit SHA was already built on `dev`, because Vercel's
 * GitHub webhook deduplicates by commit SHA and silently skips the Production build.
 */
export async function triggerBranchDeploy(client, { repo, ref }) {
  try {
    if (typeof repo !== 'string' || !REPO_SHAPE.test(repo)) throw new VercelError('setup.siteRepoMissing', { exit: EXIT.USAGE });
    if (ref !== STUDIO_BRANCH && ref !== PRODUCTION_BRANCH) throw new VercelError('setup.branchInvalid', { exit: EXIT.USAGE });
    const [org, name] = repo.split('/');
    await client.write('POST', '/v13/deployments', {
      name: client.project,
      project: client.project,
      gitSource: { type: 'github', org, repo: name, ref },
      ...(ref === PRODUCTION_BRANCH ? { target: 'production' } : {}),
    });
    return { ok: true, exit: EXIT.OK, ref };
  } catch (e) {
    return failure(e);
  }
}

/**
 * Starts a deployment of `ref` from the site repo (`owner/name`) and waits until it is READY. The new deployment is
 * the one of `ref` that the list did not hold before the request (the write's stdout is not read). Returns
 * `{ok, key, exit, uid, aliases}`; ERROR, CANCELED or BLOCKED, or no READY within the wait, fails with its key.
 */
export async function deployBranch(client, { repo, ref }) {
  try {
    if (typeof repo !== 'string' || !REPO_SHAPE.test(repo)) throw new VercelError('setup.siteRepoMissing', { exit: EXIT.USAGE });
    if (ref !== STUDIO_BRANCH && ref !== PRODUCTION_BRANCH) throw new VercelError('setup.branchInvalid', { exit: EXIT.USAGE });
    const before = new Set((await listDeployments(client, ref)).map((d) => d.uid));
    const [org, name] = repo.split('/');
    await client.write('POST', '/v13/deployments', {
      name: client.project,
      project: client.project,
      gitSource: { type: 'github', org, repo: name, ref },
      ...(ref === PRODUCTION_BRANCH ? { target: 'production' } : {}),
    });
    let uid = null;
    for (let i = 0; i < client.maxPolls && uid === null; i += 1) {
      const fresh = (await listDeployments(client, ref)).find((d) => !before.has(d.uid));
      if (fresh) uid = fresh.uid;
      else await client.sleep(client.pollMs);
    }
    if (uid === null) throw new VercelError('setup.deployNotFound');
    for (let i = 0; i < client.maxPolls; i += 1) {
      const d = await client.get(`/v13/deployments/${uid}`);
      const state = stateOf(d);
      if (state === 'READY') {
        const aliases = Array.isArray(d.alias) ? d.alias.filter((a) => typeof a === 'string' && HOST_SHAPE.test(a)) : [];
        return { ok: true, key: 'setup.deployReady', exit: EXIT.OK, uid, ref, aliases };
      }
      if (state === 'BLOCKED') throw new VercelError('setup.deployBlocked', { code: 'blocked' });
      if (state === 'ERROR' || state === 'CANCELED') throw new VercelError('setup.deployFailed', { code: state.toLowerCase() });
      await client.sleep(client.pollMs);
    }
    throw new VercelError('setup.deployTimeout');
  } catch (e) {
    return failure(e);
  }
}

/** The deployment the alias points at (`/v4/aliases/<alias>`), or null. */
export async function aliasTarget(client, alias) {
  const a = await client.get(`/v4/aliases/${alias}`);
  return typeof a?.deploymentId === 'string' ? a.deploymentId : typeof a?.alias?.deploymentId === 'string' ? a.alias.deploymentId : null;
}

/**
 * The production host: the project's own `vercel.app` domain that serves Production (no branch, no redirect), or,
 * failing that, its first such domain. `null` when the project has none.
 */
export async function productionHost(client) {
  const data = await client.get(`/v9/projects/${client.project}/domains`);
  const list = (Array.isArray(data?.domains) ? data.domains : []).filter((d) => typeof d?.name === 'string' && HOST_SHAPE.test(d.name) && !d.gitBranch && !d.redirect);
  return (list.find((d) => d.name.endsWith('.vercel.app')) ?? list[0])?.name ?? null;
}

/**
 * The `vercel` step's deployment part (design D2): the `dev` deployment, waited until READY; then the `dev` alias
 * (`<project>-git-dev-<scope>.vercel.app`, 5.2), checked to point at it, and the production host.
 * Returns `{ok, key, exit, devAlias, productionHost, uid}`.
 */
export async function deployDevAndReadHosts(client, { repo }) {
  const dep = await deployBranch(client, { repo, ref: STUDIO_BRANCH });
  if (!dep.ok) return dep;
  try {
    const devAlias = dep.aliases.find((a) => a.includes(`-git-${STUDIO_BRANCH}-`)) ?? null;
    if (!devAlias) throw new VercelError('setup.devAliasMissing');
    if ((await aliasTarget(client, devAlias)) !== dep.uid) throw new VercelError('setup.devAliasNotReady');
    const host = await productionHost(client);
    if (!host) throw new VercelError('setup.productionHostMissing');
    return { ok: true, key: 'setup.vercelHostsRead', exit: EXIT.OK, uid: dep.uid, devAlias, productionHost: host };
  } catch (e) {
    return failure(e);
  }
}

/**
 * The project's hosts read from Vercel again (group 13.4): the `dev` alias of the newest READY `dev` deployment, and
 * the production host. The walk compares them with the recorded ones before a credential is sent to either.
 * Returns `{ok, key, exit, devAlias, productionHost}`.
 */
export async function readHosts(client) {
  try {
    const ready = (await listDeployments(client, STUDIO_BRANCH)).find((d) => d.state === 'READY');
    if (!ready) throw new VercelError('setup.devAliasMissing');
    const d = await client.get(`/v13/deployments/${ready.uid}`);
    const aliases = Array.isArray(d?.alias) ? d.alias.filter((a) => typeof a === 'string' && HOST_SHAPE.test(a)) : [];
    const devAlias = aliases.find((a) => a.includes(`-git-${STUDIO_BRANCH}-`)) ?? null;
    if (!devAlias) throw new VercelError('setup.devAliasMissing');
    const host = await productionHost(client);
    if (!host) throw new VercelError('setup.productionHostMissing');
    return { ok: true, key: 'setup.vercelHostsRead', exit: EXIT.OK, devAlias, productionHost: host };
  } catch (e) {
    return failure(e);
  }
}

/**
 * Removes the older `dev` deployments (design D8): only after a successful redeploy (`keep` is its uid), never the
 * one the alias points at, never a Production one. Each DELETE passes `--dangerously-skip-permissions` (no TTY,
 * 5.2) and is read back with the list. Returns `{ok, key, exit, removed}` (a count).
 */
export async function pruneDevDeployments(client, { keep, devAlias }) {
  try {
    if (typeof keep !== 'string' || !ID_SHAPE.test(keep)) throw new VercelError('setup.pruneWithoutRedeploy', { exit: EXIT.USAGE });
    if (typeof devAlias !== 'string' || !HOST_SHAPE.test(devAlias)) throw new VercelError('setup.devAliasMissing', { exit: EXIT.USAGE });
    const pointed = await aliasTarget(client, devAlias);
    if (pointed === null) throw new VercelError('setup.devAliasMissing');
    const list = await listDeployments(client, STUDIO_BRANCH);
    if (!list.some((d) => d.uid === keep && d.state === 'READY')) throw new VercelError('setup.pruneWithoutRedeploy');
    const gone = list.filter((d) => d.uid !== keep && d.uid !== pointed && d.target !== 'production').map((d) => d.uid);
    for (const uid of gone) await client.write('DELETE', `/v13/deployments/${uid}`);
    const left = new Set((await listDeployments(client, STUDIO_BRANCH)).filter((d) => d.state !== 'DELETED').map((d) => d.uid));
    if (gone.some((uid) => left.has(uid))) throw new VercelError('setup.pruneNotDone');
    if (!left.has(keep) || !left.has(pointed)) throw new VercelError('setup.pruneNotDone');
    return { ok: true, key: 'setup.devDeploymentsPruned', exit: EXIT.OK, removed: gone.length };
  } catch (e) {
    return failure(e);
  }
}

/**
 * The redeploy an env change needs (design D2 `env`): `main` and `dev`, each waited until READY; then the older
 * `dev` deployments removed. Returns `{ok, key, exit, removed}`.
 */
export async function redeployAndPrune(client, { repo, devAlias }) {
  const main = await deployBranch(client, { repo, ref: PRODUCTION_BRANCH });
  if (!main.ok) return main;
  const dev = await deployBranch(client, { repo, ref: STUDIO_BRANCH });
  if (!dev.ok) return dev;
  const pruned = await pruneDevDeployments(client, { keep: dev.uid, devAlias });
  if (!pruned.ok) return pruned;
  return { ok: true, key: 'setup.redeployed', exit: EXIT.OK, removed: pruned.removed };
}

// ── env rows (D3) ───────────────────────────────────────────────────────────────────────────────────────────────

/** The core's own-line contract, parsed from the clone at `root` (the walk's default; tests pass their own). */
export function loadOwnLineSet(root) {
  const read = (f) => szerzodes(readFileSync(path.join(root, f), 'utf8'), f);
  return ownLineSet({ mag: read('.env.example'), berlo: read('.env.berlo.example') });
}

/** 32 random bytes, base64url: a generated secret, held in memory only. */
export function generateSecret() {
  return randomBytes(32).toString('base64url');
}

/** One Vercel row per target: Production with no branch, Preview limited to `dev`. */
const rowTarget = (t) => (t === 'production' ? { target: 'production', gitBranch: null } : { target: 'preview', gitBranch: STUDIO_BRANCH });

/**
 * The rows the walk writes, from the own-line set (`ownLineSet`'s output): `[{name, target, gitBranch, sensitive,
 * value}]`. A row's targets are where the contract puts it, limited by the map's scope (`scopeTargets`). A required
 * row the map does not name stops it (`setup.envRowUnmapped`, with the name), so a row the core adds later is never
 * skipped silently. Generated rows are built only for the names `generated` holds (the caller decides which secrets
 * to set again); the content token and Blob rows never.
 */
export function buildRows(set, { inputs = {}, generated = {} } = {}) {
  const where = new Map();
  for (const t of ['production', 'preview']) {
    for (const kind of ['required', 'optional']) {
      for (const r of set?.[t]?.[kind] ?? []) {
        const e = where.get(r.name) ?? { targets: new Set(), required: false, secret: false };
        e.targets.add(t);
        e.required ||= kind === 'required';
        e.secret ||= r.secret === true;
        where.set(r.name, e);
      }
    }
  }
  for (const [name, e] of where) if (e.required && !ROW_MAP[name]) throw new VercelError('setup.envRowUnmapped', { name });
  for (const name of Object.keys(generated)) if (!GENERATED.includes(name)) throw new VercelError('setup.envRowNotGenerated', { exit: EXIT.USAGE, name });
  const rows = [];
  for (const [name, spec] of Object.entries(ROW_MAP)) {
    const e = where.get(name);
    if (!e || spec.source === 'person' || spec.source === 'binding' || spec.source === 'app') continue;
    let value;
    if (spec.source === 'generated') {
      if (!(name in generated)) continue;
      value = generated[name];
      if (typeof value !== 'string' || value.length < 32) throw new VercelError('setup.generatedSecretInvalid', { exit: EXIT.USAGE, name });
    } else if (spec.input) {
      value = inputs[spec.input];
      if (value === undefined || value === null || value === '') {
        if (spec.optionalInput) continue;
        throw new VercelError('setup.envInputMissing', { exit: EXIT.USAGE, name });
      }
      value = String(value);
    } else value = spec.value;
    const allowed = scopeTargets(spec.scope);
    for (const t of ['production', 'preview']) {
      if (!e.targets.has(t) || !allowed.includes(t)) continue;
      rows.push({ name, ...rowTarget(t), sensitive: spec.source === 'generated' || e.secret, value });
    }
  }
  return rows;
}

/** The project's env rows, reduced to `{key, targets, type, gitBranch}` (a value is never kept). */
export async function readRows(client) {
  return readEnvList(await client.get(`/v10/projects/${client.project}/env`));
}

const matches = (r, row) => r.key === row.name && r.targets.length === 1 && r.targets[0] === row.target && r.gitBranch === row.gitBranch;

/**
 * The forms of a secret no argument may hold (C6 `argv`): the value, its JSON-escaped form (the body carries it so),
 * and each of its lines long enough to be a part of a key (a PEM's base64 lines).
 */
export function secretForms(value) {
  const v = String(value);
  const escaped = JSON.stringify(v).slice(1, -1);
  const lines = v.split('\n').map((l) => l.trim()).filter((l) => l.length >= 16);
  return [...new Set([v, escaped, ...lines])];
}

/**
 * Upserts each row (`?upsert=true`, the body on stdin), then reads the list back: each row present once, with its
 * `target`, `gitBranch` and type. Returns `{ok, key, exit, written: [{name, target}]}`: names and targets only.
 * `allow` names rows of `NEVER_WRITTEN` this caller may write (the `app` step's `APP_ROWS`, nothing else).
 */
export async function upsertRows(client, rows, { allow = [] } = {}) {
  try {
    const secrets = rows.filter((r) => r.sensitive).flatMap((r) => secretForms(r.value));
    for (const row of rows) {
      if (NEVER_WRITTEN.includes(row.name) && !(allow.includes(row.name) && APP_ROWS.includes(row.name))) throw new VercelError('setup.envRowNeverWritten', { exit: EXIT.USAGE, name: row.name });
      const body = { key: row.name, value: row.value, type: row.sensitive ? 'sensitive' : 'encrypted', target: [row.target], ...(row.gitBranch ? { gitBranch: row.gitBranch } : {}) };
      await client.write('POST', `/v10/projects/${client.project}/env`, body, { params: { upsert: 'true' }, secrets });
    }
    const back = await readRows(client);
    for (const row of rows) {
      const found = back.filter((r) => matches(r, row));
      if (found.length === 0) throw new VercelError('setup.envRowMissing', { name: row.name });
      if (found.length > 1) throw new VercelError('setup.envRowDuplicated', { name: row.name });
      if (found[0].type !== (row.sensitive ? 'sensitive' : 'encrypted')) throw new VercelError(row.sensitive ? 'setup.secretNotSensitive' : 'setup.envRowTypeWrong', { name: row.name });
    }
    return { ok: true, key: 'setup.envRowsWritten', exit: EXIT.OK, written: rows.map((r) => ({ name: r.name, target: r.target })) };
  } catch (e) {
    return failure(e);
  }
}

/**
 * The project's rows with their ids (`removeRows` needs them): `[{id, key, targets, gitBranch}]`. No value is kept.
 */
export async function readRowIds(client) {
  const json = await client.get(`/v10/projects/${client.project}/env`);
  const list = Array.isArray(json) ? json : Array.isArray(json?.envs) ? json.envs : null;
  if (!list) throw new VercelError('setup.vercelOutputUnreadable');
  return list
    .map((o) => ({
      id: typeof o?.id === 'string' && ID_SHAPE.test(o.id) ? o.id : null,
      key: typeof o?.key === 'string' ? o.key : null,
      targets: typeof o?.target === 'string' ? [o.target] : Array.isArray(o?.target) ? o.target.filter((x) => typeof x === 'string') : [],
      gitBranch: typeof o?.gitBranch === 'string' && o.gitBranch !== '' ? o.gitBranch : null,
    }))
    .filter((r) => r.id && r.key);
}

/**
 * Removes every row named in `names` (an older site's PAT rows, selfhost-github-app-setup D4), then reads the list back:
 * none may be left. Returns `{ok, key, exit, removed}` (a count).
 */
export async function removeRows(client, names) {
  try {
    const rows = (await readRowIds(client)).filter((r) => names.includes(r.key));
    for (const r of rows) await client.write('DELETE', `/v9/projects/${client.project}/env/${r.id}`);
    const left = (await readRows(client)).filter((r) => names.includes(r.key));
    if (left.length > 0) throw new VercelError('setup.envRowNotRemoved', { name: left[0].key });
    return { ok: true, key: 'setup.envRowsRemoved', exit: EXIT.OK, removed: rows.length };
  } catch (e) {
    return failure(e);
  }
}

/**
 * The Vercel project's env page (selfhost-github-app-setup D9): `https://vercel.com/<team slug or user name>/<project
 * name>/settings/environment-variables`. The slug is read from the project's `accountId` (`/v2/teams/<id>`); an account
 * that answers no team falls back to `/v2/user`'s `username`. Null when neither answers a safe name.
 */
export async function envPageUrl(client, projectName) {
  const NAME = /^[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/i;
  if (!NAME.test(String(projectName))) return null;
  let slug = null;
  try {
    const p = await client.get(`/v9/projects/${client.project}`);
    const accountId = typeof p?.accountId === 'string' && ID_SHAPE.test(p.accountId) ? p.accountId : null;
    if (accountId) {
      try {
        const t = await client.get(`/v2/teams/${accountId}`);
        if (typeof t?.slug === 'string' && NAME.test(t.slug)) slug = t.slug;
      } catch {
        slug = null;
      }
    }
    if (!slug) {
      const u = await client.get('/v2/user');
      const name = u?.user?.username ?? u?.username;
      if (typeof name === 'string' && NAME.test(name)) slug = name;
    }
  } catch {
    return null;
  }
  return slug ? `https://vercel.com/${slug}/${projectName}/settings/environment-variables` : null;
}

/**
 * Which generated secrets an `env` run sets (design D2): the webhook secret always (a Sensitive value cannot be read
 * back, so its hook is set again with it); the session and OAuth-signing secrets only when their row is missing or
 * not Sensitive, or when `rotate` names them, so a retry signs no editor out and leaves the connector alone.
 */
export function planGeneratedSecrets(rows, { rotate = [] } = {}) {
  const preview = rowTarget('preview');
  return GENERATED.filter((name) => {
    if (name === WEBHOOK_SECRET || rotate.includes(name)) return true;
    const r = rows.find((x) => matches(x, { name, ...preview }));
    return !r || r.type !== 'sensitive';
  });
}

/** The `env` write: the planned secrets generated in memory, the rows built and upserted. Never returns a value. */
export async function writeEnvRows(client, { set, inputs, rotate = [] }) {
  try {
    const plan = planGeneratedSecrets(await readRows(client), { rotate });
    const generated = Object.fromEntries(plan.map((n) => [n, generateSecret()]));
    const rows = buildRows(set, { inputs, generated });
    const r = await upsertRows(client, rows);
    return r.ok ? { ...r, generated: plan } : r;
  } catch (e) {
    return failure(e);
  }
}

/**
 * The secret rows read back (design D2 `tokens` and `env`; D3): for each secret row of the own-line set and each
 * target, one row with the right `target` and `gitBranch` and `type: sensitive`. The Blob binding's row is one row
 * for Production and every Preview branch, with Development or without it (D3's fallback). Returns `{ok, key, exit,
 * findings: [{key, name, target}]}`; `only` limits the check to some names (the `tokens` step).
 */
export async function checkSecretRows(client, { set, only } = {}) {
  try {
    const rows = await readRows(client);
    const findings = [];
    const secret = new Map();
    for (const t of ['production', 'preview']) {
      for (const r of [...(set?.[t]?.required ?? []), ...(set?.[t]?.optional ?? [])]) {
        const spec = ROW_MAP[r.name];
        if (!(r.secret || spec?.source === 'generated' || spec?.source === 'person' || spec?.source === 'binding')) continue;
        if (only && !only.includes(r.name)) continue;
        if (spec && !scopeTargets(spec.scope).includes(t)) continue;
        const e = secret.get(r.name) ?? { targets: new Set(), required: false };
        e.targets.add(t);
        e.required ||= set[t].required.includes(r);
        secret.set(r.name, e);
      }
    }
    for (const [name, e] of secret) {
      if (ROW_MAP[name]?.source === 'binding') {
        const blob = rows.filter((r) => r.key === name && r.gitBranch === null && r.targets.includes('production') && r.targets.includes('preview'));
        if (blob.length === 0) {
          if (e.required) findings.push({ key: 'setup.blobRowMissing', name, target: 'production' });
        } else if (!blob.every((r) => r.type === 'sensitive')) findings.push({ key: 'setup.secretNotSensitive', name, target: 'production' });
        continue;
      }
      for (const t of e.targets) {
        const want = { name, ...rowTarget(t) };
        const found = rows.filter((r) => matches(r, want));
        if (found.length === 0) {
          if (e.required) findings.push({ key: 'setup.secretRowMissing', name, target: t });
        } else if (found.length > 1) findings.push({ key: 'setup.envRowDuplicated', name, target: t });
        else if (found[0].type !== 'sensitive') findings.push({ key: 'setup.secretNotSensitive', name, target: t });
      }
    }
    return findings.length === 0
      ? { ok: true, key: 'setup.secretRowsOk', exit: EXIT.OK, findings }
      : { ok: false, key: 'setup.secretRowsWrong', exit: EXIT.FAILED, findings };
  } catch (e) {
    return failure(e);
  }
}
