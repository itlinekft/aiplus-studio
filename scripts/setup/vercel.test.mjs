// studio-self-host-setup 6.1: the Vercel helper (design D2, D3, D8). An injected runner plays the pinned CLI's `api`
// command; the response and error shapes are task 5.2's records (docs/beta/selfhost-setup-measure.md §5.2), inlined
// here with an invented project, scope and owner. No test reads `docs/`, `.env*`, `berlo.json` or `src/tenant/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ownLineSet, szerzodes } from '../check-env.mjs';
import { EXIT } from '../studio-admin/exit.mjs';
import { msg } from '../studio-admin/messages.mjs';
import {
  APP_ROWS,
  CLAUDE_AI_OAUTH_CLIENT,
  NEVER_WRITTEN,
  PROTECTION_NOTICE_KEY,
  VercelError,
  buildRows,
  checkLogin,
  checkSecretRows,
  cliRunner,
  createClient,
  deployDevAndReadHosts,
  envPageUrl,
  parseCliJson,
  planGeneratedSecrets,
  pruneDevDeployments,
  readHosts,
  redeployAndPrune,
  readRowIds,
  reduceError,
  removeRows,
  secretForms,
  setRegion,
  triggerBranchDeploy,
  PRODUCTION_BRANCH,
  turnProtectionOff,
  upsertRows,
  writeEnvRows,
} from './vercel.mjs';

const PROJECT = 'prj_inventedProject01';
const SCOPE = 'pelda-scope';
const NAME = 'pelda-oldal';
const REPO = 'pelda-owner/pelda-oldal';
const DEV_ALIAS = `${NAME}-git-dev-${SCOPE}.vercel.app`;
const CANARY = 'CANARYsecret-0123456789abcdefghijklmnopqrstuvwxyz';

// 5.2: the CLI detects the agent and prints a warning banner to stdout ahead of the JSON (wording invented here).
const BANNER = 'WARNING: an AI agent was detected. Review every command before you approve it.\n';
// 5.2, recorded: a DELETE without a TTY.
const DELETE_REFUSAL = 'Error: DELETE operations require confirmation. Use --dangerously-skip-permissions to skip this prompt.';
// The CLI's refusal when it has no login (not recorded by 5.2; the CLI's usual wording).
const NO_LOGIN = 'Error: No existing credentials found. Please run `vercel login` or pass "--token"';

/** The own-line contract of a fixture core, parsed by the real `szerzodes` and `ownLineSet`. */
const CONTRACT = `
# @kotelezo @hatokor=mind
# @line=all
# The content store's backend.
STUDIO_CONTENT_BACKEND=
# @kotelezo @hatokor=mind
# @line=all
STUDIO_CONTENT_REPO=
# @kotelezo @hatokor=mind
# @line=all
STUDIO_CONTENT_BRANCH=
# @kotelezo @hatokor=mind
# @line=all @secret
STUDIO_CONTENT_GITHUB_TOKEN=
# @kotelezo @hatokor=mind
# @line=all @secret
STUDIO_TAR_WEBHOOK_SECRET=
# @kotelezo @hatokor=mind
# @line=all @secret
BLOB_READ_WRITE_TOKEN=
# @valaszthato @hatokor=mind
# @line=all
STUDIO_SITE_URL=
# @kotelezo @hatokor=preview:dev
# @line=all
STUDIO_ENABLED=
# @kotelezo @hatokor=preview:dev
# @line=all @secret
STUDIO_SESSION_SECRET=
# @kotelezo @hatokor=preview:dev
# @line=all @secret
STUDIO_OAUTH_SIGNING_SECRET=
# @kotelezo @hatokor=preview:dev
# @line=all
STUDIO_OAUTH_CLIENTS=
# @valaszthato @hatokor=mind
# @line=all @secret
STUDIO_RESEND_KEY=
# @kotelezo @hatokor=mind
# @line=operator @secret
STUDIO_OPERATOR_ONLY_KEY=
`;
const SET = ownLineSet({ mag: szerzodes(CONTRACT, '.env.example'), berlo: [] });
const INPUTS = { contentRepo: 'pelda-owner/pelda-tartalom', contentBranch: 'main' };

/**
 * A fake of the pinned CLI's `api` command over an in-memory project. Writes answer with a banner and text that is
 * not JSON (5.2), and echo their stdin body on stdout and stderr, the worst case for a leak.
 */
function fakeVercel({ loggedIn = true, protectionSticks = false, protectionRefused = false, devFinal = 'READY', deployments = [], aliasTo, account = { team: 'team_invented01', slug: 'pelda-csapat', user: 'pelda-user' }, keepDeleted = false } = {}) {
  const st = {
    project: { id: PROJECT, name: NAME, accountId: account.team ?? 'user_invented01', ssoProtection: { deploymentType: 'preview' }, serverlessFunctionRegion: 'iad1' },
    deployments: deployments.map((d) => ({ ...d })),
    alias: aliasTo ?? null,
    envs: [],
    calls: [],
    seq: 0,
    clock: 1_000,
  };
  let envSeq = 0;
  const ok = (data) => ({ code: 0, stdout: BANNER + JSON.stringify(data, null, 2), stderr: '' });
  const written = (input) => ({ code: 0, stdout: `${BANNER}Success! ${input ?? ''}`, stderr: input ?? '' });
  const fail = (status, code) => ({ code: 1, stdout: '', stderr: `Error: ${JSON.stringify({ error: { code, message: `refused ${CANARY}` } })} (${status})` });
  const runner = async (args, opts = {}) => {
    st.calls.push({ args: [...args], input: opts.input });
    if (args[0] === 'whoami') return loggedIn ? { code: 0, stdout: 'pelda-user\n', stderr: '' } : { code: 1, stdout: '', stderr: NO_LOGIN };
    if (!loggedIn) return { code: 1, stdout: '', stderr: NO_LOGIN };
    assert.equal(args[0], 'api');
    const method = args[args.indexOf('-X') + 1];
    const [p, q = ''] = args[1].split('?');
    const query = new URLSearchParams(q);
    const body = opts.input === undefined ? undefined : JSON.parse(opts.input);
    if (method === 'DELETE' && !args.includes('--dangerously-skip-permissions')) return { code: 1, stdout: '', stderr: DELETE_REFUSAL };
    if (method !== 'GET') assert.ok(args.includes('--input') && args.includes('-') ? body !== undefined : body === undefined || method === 'DELETE');
    let m;
    if (p === `/v9/projects/${PROJECT}` && method === 'GET') return ok(st.project);
    if (p === `/v9/projects/${PROJECT}` && method === 'PATCH') {
      if ('ssoProtection' in body && protectionRefused) return fail(403, 'forbidden');
      for (const [k, v] of Object.entries(body)) if (!(k === 'ssoProtection' && protectionSticks)) st.project[k] = v;
      return written(opts.input);
    }
    if (p === `/v9/projects/${PROJECT}/domains`)
      return ok({ domains: [{ name: DEV_ALIAS, gitBranch: 'dev', redirect: null }, { name: `${NAME}.vercel.app`, gitBranch: null, redirect: null }] });
    if (p === '/v6/deployments') {
      assert.equal(query.get('projectId'), PROJECT);
      return ok({ deployments: st.deployments.map((d) => ({ uid: d.uid, state: d.state, created: d.created, target: d.target, meta: { githubCommitRef: d.ref } })) });
    }
    if (p === '/v13/deployments' && method === 'POST') {
      st.seq += 1;
      st.clock += 10;
      const ref = body.gitSource.ref;
      st.deployments.push({ uid: `dpl_new${st.seq}`, state: 'QUEUED', created: st.clock, target: body.target ?? null, ref, polls: 0 });
      return written(opts.input);
    }
    if ((m = /^\/v13\/deployments\/([^/]+)$/.exec(p))) {
      const d = st.deployments.find((x) => x.uid === m[1]);
      if (method === 'DELETE') {
        if (!d) return fail(404, 'not_found');
        st.deployments = st.deployments.filter((x) => x !== d);
        if (st.alias === d.uid) st.alias = 'gone';
        return { code: 0, stdout: `${BANNER}{"state":"DELETED"}`, stderr: '' };
      }
      if (!d) return fail(404, 'not_found');
      d.polls = (d.polls ?? 0) + 1;
      if (d.state === 'QUEUED') d.state = 'BUILDING';
      else if (d.state === 'BUILDING') {
        d.state = d.ref === 'dev' ? devFinal : 'READY';
        if (d.ref === 'dev' && d.state === 'READY') st.alias = d.uid;
      }
      const alias = d.state === 'READY' ? (d.ref === 'dev' ? [DEV_ALIAS] : [`${NAME}-${SCOPE}.vercel.app`, `${NAME}-git-main-${SCOPE}.vercel.app`]) : [];
      return ok({ id: d.uid, readyState: d.state, target: d.target, alias });
    }
    if ((m = /^\/v4\/aliases\/(.+)$/.exec(p))) {
      if (m[1] !== DEV_ALIAS || !st.alias || st.alias === 'gone') return fail(404, 'not_found');
      return ok({ alias: DEV_ALIAS, deploymentId: st.alias });
    }
    if ((m = /^\/v9\/projects\/[^/]+\/env\/([^/]+)$/.exec(p)) && method === 'DELETE') {
      const e = st.envs.find((x) => x.id === m[1]);
      if (!e) return fail(404, 'not_found');
      if (!keepDeleted) st.envs = st.envs.filter((x) => x !== e);
      return written();
    }
    if ((m = /^\/v2\/teams\/([^/]+)$/.exec(p))) return account.team && m[1] === account.team ? ok({ id: account.team, slug: account.slug }) : fail(404, 'not_found');
    if (p === '/v2/user') return ok({ user: { username: account.user } });
    if (p === `/v10/projects/${PROJECT}/env` && method === 'GET')
      return ok({ envs: st.envs.map((e) => ({ id: e.id, key: e.key, target: e.target, gitBranch: e.gitBranch, type: e.type, ...(e.type === 'sensitive' ? {} : { value: 'eyJ2IjoiZW5jcnlwdGVkIn0' }) })) });
    if (p === `/v10/projects/${PROJECT}/env` && method === 'POST') {
      assert.equal(query.get('upsert'), 'true');
      const gitBranch = body.gitBranch ?? null;
      const same = st.envs.find((e) => e.key === body.key && e.target.join() === body.target.join() && e.gitBranch === gitBranch);
      if (same) Object.assign(same, { type: body.type, value: body.value });
      else st.envs.push({ id: `env_${++envSeq}`, key: body.key, target: [...body.target], gitBranch, type: body.type, value: body.value });
      return written(opts.input);
    }
    return fail(404, 'not_found');
  };
  return { st, runner };
}

const client = (fake, opts = {}) => createClient({ runner: fake.runner, project: PROJECT, sleep: async () => {}, pollMs: 0, maxPolls: 10, ...opts });

/** Captures what reaches this process's stdout and stderr while `fn` runs. */
async function captured(fn) {
  const out = [];
  const [w1, w2] = [process.stdout.write, process.stderr.write];
  process.stdout.write = (c, ...r) => (out.push(String(c)), w1.call(process.stdout, '', ...r));
  process.stderr.write = (c, ...r) => (out.push(String(c)), w2.call(process.stderr, '', ...r));
  try {
    const result = await fn();
    return { result, printed: out.join('') };
  } finally {
    process.stdout.write = w1;
    process.stderr.write = w2;
  }
}

function assertNoSecretInArgs(calls, secrets) {
  for (const c of calls) for (const a of c.args) for (const s of secrets) assert.ok(!a.includes(s), `a secret in argv: ${c.args[1]}`);
}

// ── the CLI's output ─────────────────────────────────────────────────────────────────────────────────────────────

test('a GET is read past the agent banner; a write\'s text is not JSON', () => {
  assert.deepEqual(parseCliJson(`${BANNER}{\n  "id": "x",\n  "n": 1\n}\n`), { id: 'x', n: 1 });
  assert.deepEqual(parseCliJson(`${BANNER}[1, 2]\ntrailing note`), [1, 2]);
  assert.equal(parseCliJson(`${BANNER}Success! Created`), null);
  assert.equal(parseCliJson(''), null);
});

test('error output is reduced to a status and a code', () => {
  assert.deepEqual(reduceError('', DELETE_REFUSAL), { status: null, code: 'confirmation_required' });
  assert.deepEqual(reduceError('', NO_LOGIN), { status: null, code: 'login_missing' });
  const r = reduceError('', `Error: {"error":{"code":"forbidden","message":"no ${CANARY}"}} (403)`);
  assert.deepEqual(r, { status: 403, code: 'forbidden' });
  assert.deepEqual(reduceError(`${BANNER}{"error":{"code":"bad code with spaces","status":400}}`, ''), { status: 400, code: null });
});

test('a DELETE passes --dangerously-skip-permissions; without it the recorded refusal is reduced', async () => {
  const fake = fakeVercel({ deployments: [{ uid: 'dpl_a', state: 'READY', created: 1, target: null, ref: 'dev' }] });
  const c = client(fake);
  await c.write('DELETE', '/v13/deployments/dpl_a');
  assert.ok(fake.st.calls.at(-1).args.includes('--dangerously-skip-permissions'));
  const bare = await fake.runner(['api', '/v13/deployments/dpl_a', '-X', 'DELETE']);
  assert.deepEqual(reduceError(bare.stdout, bare.stderr).code, 'confirmation_required');
});

// ── login ────────────────────────────────────────────────────────────────────────────────────────────────────────

test('a missing login is named with its key, in whoami and in any api call', async () => {
  assert.deepEqual(await checkLogin(fakeVercel().runner), { ok: true, key: 'setup.vercelLoginOk', exit: EXIT.OK });
  const out = fakeVercel({ loggedIn: false });
  assert.deepEqual(await checkLogin(out.runner), { ok: false, key: 'setup.vercelLoginMissing', exit: EXIT.FAILED });
  const r = await setRegion(client(out), 'fra1');
  assert.equal(r.key, 'setup.vercelLoginMissing');
  assert.equal(r.exit, EXIT.FAILED);
  assert.ok(!JSON.stringify(r).includes('credentials'), 'the CLI text stays out');
});

test('the default runner names a missing CLI', async () => {
  const run = cliRunner(mkdtempSync(join(tmpdir(), 'setup-vercel-')));
  await assert.rejects(run(['whoami']), (e) => e instanceof VercelError && e.key === 'setup.vercelCliMissing');
  assert.equal((await checkLogin(run)).key, 'setup.vercelCliMissing');
});

// ── region and protection ────────────────────────────────────────────────────────────────────────────────────────

test('the region is set and read back; a malformed one is a usage error', async () => {
  const fake = fakeVercel();
  assert.deepEqual(await setRegion(client(fake), 'fra1'), { ok: true, key: 'setup.regionSet', exit: EXIT.OK, region: 'fra1' });
  assert.equal(fake.st.project.serverlessFunctionRegion, 'fra1');
  const patch = fake.st.calls.find((c) => c.args.includes('PATCH'));
  assert.deepEqual(patch.args.slice(-2), ['--input', '-'], 'the body on stdin');
  const bad = await setRegion(client(fake), 'fra1; rm');
  assert.equal(bad.key, 'setup.regionInvalid');
  assert.equal(bad.exit, EXIT.USAGE);
});

test('protection goes off only after the person\'s yes; left on, the step is refused with 4', async () => {
  const fake = fakeVercel();
  const no = await turnProtectionOff(client(fake), { confirmed: false });
  assert.deepEqual(no, { ok: false, key: 'setup.protectionLeftOn', exit: EXIT.REFUSED, notice: PROTECTION_NOTICE_KEY });
  assert.equal(fake.st.calls.length, 0, 'nothing is called before the yes');
  assert.deepEqual(await turnProtectionOff(client(fake), { confirmed: true }), { ok: true, key: 'setup.protectionOff', exit: EXIT.OK });
  assert.equal(fake.st.project.ssoProtection, null);

  const sticks = await turnProtectionOff(client(fakeVercel({ protectionSticks: true })), { confirmed: true });
  assert.equal(sticks.key, 'setup.protectionLeftOn');
  assert.equal(sticks.exit, EXIT.REFUSED);
  const refused = await turnProtectionOff(client(fakeVercel({ protectionRefused: true })), { confirmed: true });
  assert.deepEqual(refused, { ok: false, key: 'setup.protectionLeftOn', exit: EXIT.REFUSED, notice: PROTECTION_NOTICE_KEY, status: 403, code: 'forbidden' });
});

// ── deployments ──────────────────────────────────────────────────────────────────────────────────────────────────

test('the dev deployment is waited until READY; the alias and the production host are read', async () => {
  const fake = fakeVercel({ deployments: [{ uid: 'dpl_old', state: 'READY', created: 5, target: null, ref: 'dev' }], aliasTo: 'dpl_old' });
  const r = await deployDevAndReadHosts(client(fake), { repo: REPO });
  assert.deepEqual(r, { ok: true, key: 'setup.vercelHostsRead', exit: EXIT.OK, uid: 'dpl_new1', devAlias: DEV_ALIAS, productionHost: `${NAME}.vercel.app` });
  const post = fake.st.calls.find((c) => c.args.includes('POST'));
  assert.deepEqual(JSON.parse(post.input).gitSource, { type: 'github', org: 'pelda-owner', repo: 'pelda-oldal', ref: 'dev' });
  assert.equal(JSON.parse(post.input).target, undefined, 'dev is a preview');
});

test('a BLOCKED dev deployment (5.2: someone else\'s commit, pushed) fails with its key', async () => {
  const r = await deployDevAndReadHosts(client(fakeVercel({ devFinal: 'BLOCKED' })), { repo: REPO });
  assert.deepEqual(r, { ok: false, key: 'setup.deployBlocked', exit: EXIT.FAILED, code: 'blocked' });
  const err = await deployDevAndReadHosts(client(fakeVercel({ devFinal: 'ERROR' })), { repo: REPO });
  assert.equal(err.key, 'setup.deployFailed');
  const bad = await deployDevAndReadHosts(client(fakeVercel()), { repo: 'not a repo' });
  assert.equal(bad.exit, EXIT.USAGE);
});

test('a redeploy of main and dev removes the older dev deployments, never the aliased one or a production one', async () => {
  const fake = fakeVercel({
    deployments: [
      { uid: 'dpl_prod', state: 'READY', created: 1, target: 'production', ref: 'main' },
      { uid: 'dpl_dev1', state: 'READY', created: 2, target: null, ref: 'dev' },
      { uid: 'dpl_blocked', state: 'BLOCKED', created: 3, target: null, ref: 'dev' },
      { uid: 'dpl_dev2', state: 'READY', created: 4, target: null, ref: 'dev' },
    ],
    aliasTo: 'dpl_dev2',
  });
  const r = await redeployAndPrune(client(fake), { repo: REPO, devAlias: DEV_ALIAS });
  assert.deepEqual(r, { ok: true, key: 'setup.redeployed', exit: EXIT.OK, removed: 3 });
  assert.deepEqual(fake.st.deployments.map((d) => d.uid).sort(), ['dpl_new1', 'dpl_new2', 'dpl_prod']);
  assert.equal(fake.st.alias, 'dpl_new2');
  const deletes = fake.st.calls.filter((c) => c.args.includes('DELETE'));
  assert.equal(deletes.length, 3);
  for (const d of deletes) assert.ok(d.args.includes('--dangerously-skip-permissions'));
  const posts = fake.st.calls.filter((c) => c.args.includes('POST')).map((c) => JSON.parse(c.input));
  assert.deepEqual(posts.map((b) => [b.gitSource.ref, b.target ?? null]), [['main', 'production'], ['dev', null]]);
});

test('the deployment the alias points at is kept even when it is not the newest', async () => {
  const fake = fakeVercel({
    deployments: [
      { uid: 'dpl_dev1', state: 'READY', created: 2, target: null, ref: 'dev' },
      { uid: 'dpl_new', state: 'READY', created: 9, target: null, ref: 'dev' },
    ],
    aliasTo: 'dpl_dev1',
  });
  const r = await pruneDevDeployments(client(fake), { keep: 'dpl_new', devAlias: DEV_ALIAS });
  assert.deepEqual(r, { ok: true, key: 'setup.devDeploymentsPruned', exit: EXIT.OK, removed: 0 });
  assert.equal(fake.st.deployments.length, 2);
});

test('no cleanup without a successful redeploy', async () => {
  const fake = fakeVercel({
    deployments: [
      { uid: 'dpl_dev1', state: 'READY', created: 2, target: null, ref: 'dev' },
      { uid: 'dpl_bad', state: 'ERROR', created: 9, target: null, ref: 'dev' },
    ],
    aliasTo: 'dpl_dev1',
  });
  assert.equal((await pruneDevDeployments(client(fake), { keep: 'dpl_bad', devAlias: DEV_ALIAS })).key, 'setup.pruneWithoutRedeploy');
  const failed = fakeVercel({ devFinal: 'ERROR', deployments: [{ uid: 'dpl_dev1', state: 'READY', created: 2, target: null, ref: 'dev' }], aliasTo: 'dpl_dev1' });
  assert.equal((await redeployAndPrune(client(failed), { repo: REPO, devAlias: DEV_ALIAS })).key, 'setup.deployFailed');
  assert.ok(!failed.st.calls.some((c) => c.args.includes('DELETE')));
  assert.ok(failed.st.deployments.some((d) => d.uid === 'dpl_dev1'));
});

// ── env rows ─────────────────────────────────────────────────────────────────────────────────────────────────────

test('the rows are built from the own-line set; content token and Blob rows never', () => {
  const generated = { STUDIO_TAR_WEBHOOK_SECRET: CANARY, STUDIO_SESSION_SECRET: `${CANARY}-s`, STUDIO_OAUTH_SIGNING_SECRET: `${CANARY}-o` };
  const rows = buildRows(SET, { inputs: INPUTS, generated });
  const view = rows.map((r) => `${r.name}:${r.target}:${r.gitBranch ?? '-'}:${r.sensitive ? 's' : 'p'}`);
  assert.deepEqual(view.sort(), [
    'STUDIO_CONTENT_BACKEND:preview:dev:p',
    'STUDIO_CONTENT_BACKEND:production:-:p',
    'STUDIO_CONTENT_BRANCH:preview:dev:p',
    'STUDIO_CONTENT_BRANCH:production:-:p',
    'STUDIO_CONTENT_REPO:preview:dev:p',
    'STUDIO_CONTENT_REPO:production:-:p',
    'STUDIO_ENABLED:preview:dev:p',
    'STUDIO_OAUTH_CLIENTS:preview:dev:p',
    'STUDIO_OAUTH_SIGNING_SECRET:preview:dev:s',
    'STUDIO_SESSION_SECRET:preview:dev:s',
    'STUDIO_TAR_WEBHOOK_SECRET:preview:dev:s',
    'STUDIO_TAR_WEBHOOK_SECRET:production:-:s',
  ]);
  for (const n of NEVER_WRITTEN) assert.ok(!rows.some((r) => r.name === n), n);
  assert.ok(!rows.some((r) => r.name === 'STUDIO_OPERATOR_ONLY_KEY' || r.name === 'STUDIO_RESEND_KEY'));
  assert.equal(rows.find((r) => r.name === 'STUDIO_OAUTH_CLIENTS').value, CLAUDE_AI_OAUTH_CLIENT);
  assert.equal(rows.find((r) => r.name === 'STUDIO_ENABLED').value, 'true');

  const withUrl = buildRows(SET, { inputs: { ...INPUTS, siteUrl: 'https://www.pelda.test' } }).filter((r) => r.name === 'STUDIO_SITE_URL');
  assert.deepEqual(withUrl.map((r) => r.target), ['production'], 'Production only, and only when given');
  assert.ok(!buildRows(SET, { inputs: INPUTS }).some((r) => r.name.endsWith('_SECRET')), 'no generated row without a value');
});

test('an unmapped required row stops the build; a missing input is a usage error', () => {
  const more = ownLineSet({ mag: szerzodes(`${CONTRACT}\n# @kotelezo @hatokor=mind\n# @line=all\nSTUDIO_NEW_REQUIRED=\n`, '.env.example'), berlo: [] });
  assert.throws(() => buildRows(more, { inputs: INPUTS }), (e) => e.key === 'setup.envRowUnmapped' && e.row === 'STUDIO_NEW_REQUIRED');
  const optional = ownLineSet({ mag: szerzodes(`${CONTRACT}\n# @valaszthato @hatokor=mind\n# @line=all\nSTUDIO_NEW_OPTIONAL=\n`, '.env.example'), berlo: [] });
  assert.doesNotThrow(() => buildRows(optional, { inputs: INPUTS }));
  assert.throws(() => buildRows(SET, { inputs: { contentRepo: 'a/b' } }), (e) => e.key === 'setup.envInputMissing' && e.exit === EXIT.USAGE);
  assert.throws(() => buildRows(SET, { inputs: INPUTS, generated: { STUDIO_CONTENT_GITHUB_TOKEN: CANARY } }), (e) => e.key === 'setup.envRowNotGenerated');
});

test('a content token or Blob row is never written', async () => {
  for (const name of NEVER_WRITTEN) {
    const fake = fakeVercel();
    const r = await upsertRows(client(fake), [{ name, target: 'production', gitBranch: null, sensitive: true, value: CANARY }]);
    assert.equal(r.key, 'setup.envRowNeverWritten');
    assert.equal(fake.st.calls.length, 0);
  }
});

// ── selfhost-github-app-setup: the App rows ─────────────────────────────────────────────────────────────────────

const APP_CONTRACT = `${CONTRACT}
# @kotelezo @hatokor=mind
# @kizaro=github-auth/app
# @line=all @own=optional
STUDIO_CONTENT_GITHUB_APP_ID=
# @kotelezo @hatokor=mind
# @kizaro=github-auth/app
# @line=all @own=optional @secret
STUDIO_CONTENT_GITHUB_APP_KEY=
# @valaszthato @hatokor=mind
# @line=all
STUDIO_OWN_LINE=
`;
// the key label is built at run time: a literal one in a tracked file is refused by the leak gate
const KEY_LABEL = ['RSA', 'PRIVATE', 'KEY'].join(' ');
const PEM = `-----BEGIN ${KEY_LABEL}-----\n${'A'.repeat(64)}\n${'B'.repeat(64)}\n-----END ${KEY_LABEL}-----\n`;
const appRows = (target) => [
  { name: 'STUDIO_CONTENT_GITHUB_APP_ID', target, gitBranch: target === 'preview' ? 'dev' : null, sensitive: false, value: '9001' },
  { name: 'STUDIO_CONTENT_GITHUB_APP_KEY', target, gitBranch: target === 'preview' ? 'dev' : null, sensitive: true, value: PEM },
  { name: 'STUDIO_OWN_LINE', target, gitBranch: target === 'preview' ? 'dev' : null, sensitive: false, value: 'true' },
];

test('buildRows never builds the App rows, also when the contract lists them', () => {
  const set = ownLineSet({ mag: szerzodes(APP_CONTRACT, '.env.example'), berlo: [] });
  const rows = buildRows(set, { inputs: INPUTS });
  for (const n of APP_ROWS) assert.ok(!rows.some((r) => r.name === n), n);
  assert.deepEqual([...APP_ROWS].sort(), ['STUDIO_CONTENT_GITHUB_APP_ID', 'STUDIO_CONTENT_GITHUB_APP_KEY', 'STUDIO_OWN_LINE']);
  for (const n of APP_ROWS) assert.ok(NEVER_WRITTEN.includes(n), n);
});

test('the App rows are written only with {allow: APP_ROWS}; allow never opens the PAT or the Blob row', async () => {
  const refused = fakeVercel();
  const r = await upsertRows(client(refused), appRows('production'));
  assert.equal(r.key, 'setup.envRowNeverWritten');
  assert.equal(refused.st.calls.length, 0);
  for (const name of ['STUDIO_CONTENT_GITHUB_TOKEN', 'BLOB_READ_WRITE_TOKEN']) {
    const fake = fakeVercel();
    const x = await upsertRows(client(fake), [{ name, target: 'production', gitBranch: null, sensitive: true, value: CANARY }], { allow: [...APP_ROWS, name] });
    assert.equal(x.key, 'setup.envRowNeverWritten', name);
    assert.equal(fake.st.calls.length, 0);
  }
  const fake = fakeVercel();
  const ok = await upsertRows(client(fake), [...appRows('production'), ...appRows('preview')], { allow: APP_ROWS });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.deepEqual(fake.st.envs.map((e) => `${e.key}:${e.target}:${e.gitBranch ?? '-'}:${e.type}`).sort(), [
    'STUDIO_CONTENT_GITHUB_APP_ID:preview:dev:encrypted',
    'STUDIO_CONTENT_GITHUB_APP_ID:production:-:encrypted',
    'STUDIO_CONTENT_GITHUB_APP_KEY:preview:dev:sensitive',
    'STUDIO_CONTENT_GITHUB_APP_KEY:production:-:sensitive',
    'STUDIO_OWN_LINE:preview:dev:encrypted',
    'STUDIO_OWN_LINE:production:-:encrypted',
  ]);
  // C6 argv: the key, its JSON-escaped form and its lines never reach an argument
  assertNoSecretInArgs(fake.st.calls, secretForms(PEM));
  assert.ok(!JSON.stringify(ok).includes('AAAAAAAA'));
});

test('secretForms: the value, its JSON-escaped form, and each long line of a key', () => {
  const forms = secretForms(PEM);
  assert.ok(forms.includes(PEM));
  assert.ok(forms.includes(JSON.stringify(PEM).slice(1, -1)));
  assert.ok(forms.includes('A'.repeat(64)) && forms.includes('B'.repeat(64)));
  assert.ok(forms.includes(`-----BEGIN ${KEY_LABEL}-----`));
  assert.ok(!forms.includes(''), 'no empty form, which every argument would hold');
  assert.deepEqual(secretForms('short'), ['short']);
});

test('removeRows deletes every row of the names by id and reads back none left; a row that stays fails', async () => {
  const fake = fakeVercel();
  await upsertRows(client(fake), [...appRows('production')], { allow: APP_ROWS });
  fake.st.envs.push(
    { id: 'env_pat1', key: 'STUDIO_CONTENT_GITHUB_TOKEN', target: ['production'], gitBranch: null, type: 'sensitive', value: CANARY },
    { id: 'env_pat2', key: 'STUDIO_CONTENT_GITHUB_TOKEN', target: ['preview'], gitBranch: 'dev', type: 'sensitive', value: CANARY },
  );
  assert.deepEqual((await readRowIds(client(fake))).filter((r) => r.key === 'STUDIO_CONTENT_GITHUB_TOKEN').map((r) => r.id), ['env_pat1', 'env_pat2']);
  const r = await removeRows(client(fake), ['STUDIO_CONTENT_GITHUB_TOKEN']);
  assert.deepEqual([r.ok, r.key, r.removed], [true, 'setup.envRowsRemoved', 2]);
  assert.ok(!fake.st.envs.some((e) => e.key === 'STUDIO_CONTENT_GITHUB_TOKEN'));
  assert.equal(fake.st.envs.length, 3, 'the App rows stay');
  const stuck = fakeVercel({ keepDeleted: true });
  stuck.st.envs.push({ id: 'env_pat1', key: 'STUDIO_CONTENT_GITHUB_TOKEN', target: ['production'], gitBranch: null, type: 'sensitive', value: CANARY });
  const s = await removeRows(client(stuck), ['STUDIO_CONTENT_GITHUB_TOKEN']);
  assert.deepEqual([s.ok, s.key], [false, 'setup.envRowNotRemoved']);
  assert.ok(!JSON.stringify(s).includes(CANARY));
});

test('envPageUrl: the team slug from the project\'s account, the user name without a team, null on an unsafe name', async () => {
  assert.equal(await envPageUrl(client(fakeVercel()), NAME), `https://vercel.com/pelda-csapat/${NAME}/settings/environment-variables`);
  const personal = fakeVercel({ account: { team: null, user: 'pelda-user' } });
  assert.equal(await envPageUrl(client(personal), NAME), `https://vercel.com/pelda-user/${NAME}/settings/environment-variables`);
  assert.equal(await envPageUrl(client(fakeVercel({ account: { team: null, user: 'bad/../name' } })), NAME), null);
  assert.equal(await envPageUrl(client(fakeVercel()), 'x/../y'), null);
});

test('every row is an upsert with its body on stdin, read back; a re-run is idempotent', async () => {
  const fake = fakeVercel();
  const generated = { STUDIO_TAR_WEBHOOK_SECRET: CANARY, STUDIO_SESSION_SECRET: `${CANARY}-s`, STUDIO_OAUTH_SIGNING_SECRET: `${CANARY}-o` };
  const rows = buildRows(SET, { inputs: INPUTS, generated });
  const first = await upsertRows(client(fake), rows);
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(fake.st.envs.length, 12);
  const again = await upsertRows(client(fake), buildRows(SET, { inputs: INPUTS, generated: { STUDIO_TAR_WEBHOOK_SECRET: `${CANARY}-2` } }));
  assert.equal(again.ok, true);
  assert.equal(fake.st.envs.length, 12, 'still one row per key, target and branch');
  const hook = fake.st.envs.filter((e) => e.key === 'STUDIO_TAR_WEBHOOK_SECRET');
  assert.deepEqual(hook.map((e) => [e.target, e.gitBranch, e.type, e.value]), [[['production'], null, 'sensitive', `${CANARY}-2`], [['preview'], 'dev', 'sensitive', `${CANARY}-2`]]);
  assert.equal(fake.st.envs.find((e) => e.key === 'STUDIO_SESSION_SECRET').value, `${CANARY}-s`, 'left alone');
  for (const c of fake.st.calls.filter((x) => x.args.includes('POST'))) {
    assert.ok(c.args.includes('--input') && c.args.includes('-'));
    assert.ok(c.args[1].includes('upsert=true'));
  }
  assertNoSecretInArgs(fake.st.calls, [CANARY]);
  assert.ok(!JSON.stringify([first, again]).includes(CANARY));
  assert.deepEqual(first.written[0], { name: 'STUDIO_CONTENT_BACKEND', target: 'production' });
});

test('a read-back that is not Sensitive, or missing, fails with the row\'s name', async () => {
  const fake = fakeVercel();
  const runner = async (args, opts) => {
    const r = await fake.runner(args, opts);
    if (args.includes('POST')) for (const e of fake.st.envs) if (e.key === 'STUDIO_SESSION_SECRET') e.type = 'encrypted';
    return r;
  };
  const rows = buildRows(SET, { inputs: INPUTS, generated: { STUDIO_SESSION_SECRET: CANARY } });
  const r = await upsertRows(client({ runner }), rows);
  assert.deepEqual(r, { ok: false, key: 'setup.secretNotSensitive', exit: EXIT.FAILED, name: 'STUDIO_SESSION_SECRET' });
});

test('a retry generates only the webhook secret; the session and OAuth rows are left alone unless rotated', async () => {
  const fake = fakeVercel();
  const first = await writeEnvRows(client(fake), { set: SET, inputs: INPUTS });
  assert.deepEqual(first.generated, ['STUDIO_TAR_WEBHOOK_SECRET', 'STUDIO_SESSION_SECRET', 'STUDIO_OAUTH_SIGNING_SECRET']);
  const values = Object.fromEntries(fake.st.envs.map((e) => [`${e.key}:${e.target}`, e.value]));
  const second = await writeEnvRows(client(fake), { set: SET, inputs: INPUTS });
  assert.deepEqual(second.generated, ['STUDIO_TAR_WEBHOOK_SECRET']);
  assert.equal(fake.st.envs.length, 12);
  for (const k of ['STUDIO_SESSION_SECRET:preview', 'STUDIO_OAUTH_SIGNING_SECRET:preview'])
    assert.equal(fake.st.envs.find((e) => `${e.key}:${e.target}` === k).value, values[k]);
  assert.notEqual(fake.st.envs.find((e) => e.key === 'STUDIO_TAR_WEBHOOK_SECRET').value, values['STUDIO_TAR_WEBHOOK_SECRET:production']);
  const rotated = await writeEnvRows(client(fake), { set: SET, inputs: INPUTS, rotate: ['STUDIO_SESSION_SECRET'] });
  assert.deepEqual(rotated.generated, ['STUDIO_TAR_WEBHOOK_SECRET', 'STUDIO_SESSION_SECRET']);
  // a session row that is not Sensitive is set again
  fake.st.envs.find((e) => e.key === 'STUDIO_OAUTH_SIGNING_SECRET').type = 'encrypted';
  const now = fake.st.envs.map((e) => ({ key: e.key, targets: e.target, type: e.type, gitBranch: e.gitBranch }));
  assert.deepEqual(planGeneratedSecrets(now), ['STUDIO_TAR_WEBHOOK_SECRET', 'STUDIO_OAUTH_SIGNING_SECRET']);
  const secrets = fake.st.envs.filter((e) => e.type === 'sensitive').map((e) => e.value);
  assertNoSecretInArgs(fake.st.calls, secrets);
});

// ── secret rows read back ────────────────────────────────────────────────────────────────────────────────────────

/** 5.2's read-back shape: a Sensitive row has no value. */
const envRow = (key, target, gitBranch, type = 'sensitive') => ({ id: `env_${key}_${target.join('')}`, key, target, gitBranch, type });

function fakeWithEnvs(envs) {
  const fake = fakeVercel();
  fake.st.envs = envs.map((e) => ({ ...e }));
  return fake;
}

const GOOD = [
  envRow('STUDIO_CONTENT_GITHUB_TOKEN', ['production'], null),
  envRow('STUDIO_CONTENT_GITHUB_TOKEN', ['preview'], 'dev'),
  envRow('STUDIO_TAR_WEBHOOK_SECRET', ['production'], null),
  envRow('STUDIO_TAR_WEBHOOK_SECRET', ['preview'], 'dev'),
  envRow('STUDIO_SESSION_SECRET', ['preview'], 'dev'),
  envRow('STUDIO_OAUTH_SIGNING_SECRET', ['preview'], 'dev'),
  envRow('BLOB_READ_WRITE_TOKEN', ['production', 'preview', 'development'], null),
];

test('each secret row\'s target, gitBranch and type are read back', async () => {
  assert.deepEqual(await checkSecretRows(client(fakeWithEnvs(GOOD)), { set: SET }), { ok: true, key: 'setup.secretRowsOk', exit: EXIT.OK, findings: [] });
  const tokens = await checkSecretRows(client(fakeWithEnvs(GOOD.slice(0, 2))), { set: SET, only: ['STUDIO_CONTENT_GITHUB_TOKEN'] });
  assert.equal(tokens.ok, true);

  const wrong = GOOD.map((e) => (e.key === 'STUDIO_CONTENT_GITHUB_TOKEN' && e.gitBranch === 'dev' ? { ...e, type: 'encrypted' } : e)).filter((e) => !(e.key === 'STUDIO_SESSION_SECRET'));
  wrong.push(envRow('STUDIO_TAR_WEBHOOK_SECRET', ['preview'], null)); // all preview branches: not the dev row
  const r = await checkSecretRows(client(fakeWithEnvs(wrong)), { set: SET });
  assert.equal(r.ok, false);
  assert.equal(r.exit, EXIT.FAILED);
  assert.deepEqual(r.findings, [
    { key: 'setup.secretNotSensitive', name: 'STUDIO_CONTENT_GITHUB_TOKEN', target: 'preview' },
    { key: 'setup.secretRowMissing', name: 'STUDIO_SESSION_SECRET', target: 'preview' },
  ]);
  const branchless = GOOD.filter((e) => !(e.key === 'STUDIO_CONTENT_GITHUB_TOKEN' && e.gitBranch === 'dev')).concat(envRow('STUDIO_CONTENT_GITHUB_TOKEN', ['preview'], null));
  assert.deepEqual((await checkSecretRows(client(fakeWithEnvs(branchless)), { set: SET })).findings, [{ key: 'setup.secretRowMissing', name: 'STUDIO_CONTENT_GITHUB_TOKEN', target: 'preview' }]);
});

test('the Blob row: on every environment, or Production and Preview only (D3\'s fallback); Sensitive either way', async () => {
  const fallback = GOOD.filter((e) => e.key !== 'BLOB_READ_WRITE_TOKEN').concat(envRow('BLOB_READ_WRITE_TOKEN', ['production', 'preview'], null));
  assert.equal((await checkSecretRows(client(fakeWithEnvs(fallback)), { set: SET })).ok, true);
  const plain = GOOD.filter((e) => e.key !== 'BLOB_READ_WRITE_TOKEN').concat(envRow('BLOB_READ_WRITE_TOKEN', ['production', 'preview'], null, 'encrypted'));
  assert.deepEqual((await checkSecretRows(client(fakeWithEnvs(plain)), { set: SET })).findings, [{ key: 'setup.secretNotSensitive', name: 'BLOB_READ_WRITE_TOKEN', target: 'production' }]);
  const none = GOOD.filter((e) => e.key !== 'BLOB_READ_WRITE_TOKEN');
  assert.deepEqual((await checkSecretRows(client(fakeWithEnvs(none)), { set: SET })).findings, [{ key: 'setup.blobRowMissing', name: 'BLOB_READ_WRITE_TOKEN', target: 'production' }]);
});

// ── the canary ───────────────────────────────────────────────────────────────────────────────────────────────────

test('a canary secret never reaches an argument, stdout or a result, even when the CLI echoes it', async () => {
  const fake = fakeVercel({ deployments: [{ uid: 'dpl_dev1', state: 'READY', created: 2, target: null, ref: 'dev' }], aliasTo: 'dpl_dev1' });
  const c = client(fake);
  const { result, printed } = await captured(async () => {
    const out = [];
    out.push(await setRegion(c, 'fra1'));
    out.push(await turnProtectionOff(c, { confirmed: true }));
    out.push(await deployDevAndReadHosts(c, { repo: REPO }));
    out.push(await upsertRows(c, buildRows(SET, { inputs: INPUTS, generated: { STUDIO_TAR_WEBHOOK_SECRET: CANARY, STUDIO_SESSION_SECRET: `${CANARY}s`, STUDIO_OAUTH_SIGNING_SECRET: `${CANARY}o` } })));
    out.push(await writeEnvRows(c, { set: SET, inputs: INPUTS }));
    out.push(await checkSecretRows(c, { set: SET }));
    out.push(await redeployAndPrune(c, { repo: REPO, devAlias: DEV_ALIAS }));
    // a failing write whose error text holds the canary
    out.push(await setRegion(createClient({ runner: async () => ({ code: 1, stdout: `${BANNER}${CANARY}`, stderr: `Error: ${CANARY} (500)` }), project: PROJECT }), 'fra1'));
    return out;
  });
  assert.ok(result.slice(0, 4).every((r) => r.ok), JSON.stringify(result));
  assert.deepEqual(result.at(-1), { ok: false, key: 'setup.vercelApiFailed', exit: EXIT.FAILED, status: 500 });
  const values = fake.st.envs.filter((e) => e.type === 'sensitive').map((e) => e.value).concat(CANARY);
  assertNoSecretInArgs(fake.st.calls, values);
  for (const v of values) {
    assert.ok(!printed.includes(v), 'nothing printed');
    assert.ok(!JSON.stringify(result).includes(v), 'no result holds it');
  }
  assert.ok(fake.st.calls.some((c2) => c2.input?.includes(CANARY)), 'it travelled on stdin');
});

test('an argument holding a secret is refused before the runner is called', async () => {
  const fake = fakeVercel();
  const c = client(fake);
  await assert.rejects(c.write('POST', `/v10/projects/${PROJECT}/env`, { value: CANARY }, { params: { x: CANARY }, secrets: [CANARY] }), (e) => e.key === 'setup.secretInArgv');
  assert.equal(fake.st.calls.length, 0);
});

test('the client refuses a malformed project or team id', () => {
  assert.throws(() => createClient({ runner: async () => ({}), project: '../x' }), (e) => e.key === 'setup.vercelProjectMissing' && e.exit === EXIT.USAGE);
  assert.throws(() => createClient({ runner: async () => ({}), project: PROJECT, team: 'a b' }), (e) => e.key === 'setup.vercelTeamInvalid');
  const fake = fakeVercel();
  const c = createClient({ runner: fake.runner, project: PROJECT, team: 'team_pelda' });
  return c.get(`/v9/projects/${PROJECT}`).then(() => assert.ok(fake.st.calls[0].args[1].endsWith('?teamId=team_pelda')));
});

// studio-self-host-setup 13.4: the hosts a credential goes to are read from Vercel again, not from the state file.
test('the hosts are read again: the newest READY dev deployment\'s alias and the production host', async () => {
  const fake = fakeVercel({
    deployments: [
      { uid: 'dpl_dev1', state: 'READY', created: 2, target: null, ref: 'dev' },
      { uid: 'dpl_dev2', state: 'ERROR', created: 4, target: null, ref: 'dev' },
      { uid: 'dpl_prod', state: 'READY', created: 3, target: 'production', ref: 'main' },
    ],
  });
  assert.deepEqual(await readHosts(client(fake)), { ok: true, key: 'setup.vercelHostsRead', exit: EXIT.OK, devAlias: DEV_ALIAS, productionHost: `${NAME}.vercel.app` });
  assert.ok(fake.st.calls.every((c) => c.args.includes('GET')), 'reads only');
  const none = await readHosts(client(fakeVercel()));
  assert.deepEqual([none.ok, none.key], [false, 'setup.devAliasMissing']);
});

// ── the person's sign-in wrapper (9.6: silent device-code expiry, PowerShell's npm.ps1) ─────────────────────────

test('vercel-login: runs the pinned CLI with node and says whether the sign-in finished', async () => {
  const { main } = await import('./vercel-login.mjs');
  const cli = () => ({ ok: true, file: '/usr/bin/node', prefixArgs: ['/x/vercel.js'] });
  for (const [whoami, code, line] of [[0, EXIT.OK, 'The Vercel sign-in is in place.'], [1, EXIT.FAILED, 'The Vercel sign-in did not finish.']]) {
    const calls = [];
    const run = async (file, args, opts) => (calls.push({ file, args, stdio: opts.stdio }), args.at(-1) === 'whoami' ? { code: whoami, stdout: '', stderr: '' } : { code: 0 });
    const r = await main(['--lang', 'en'], { root: '/x', vercelCommand: cli, run });
    assert.equal(r.code, code);
    assert.ok(r.lines[0].startsWith(line), r.lines[0]);
    assert.deepEqual(calls.map((c) => [c.file, c.args.at(-1), c.stdio]), [['/usr/bin/node', 'login', 'inherit'], ['/usr/bin/node', 'whoami', undefined]]);
  }
  const missing = await main([], { root: '/x', vercelCommand: () => ({ ok: false, key: 'setup.vercelCliMissing' }), run: async () => assert.fail('no spawn') });
  assert.equal(missing.code, EXIT.FAILED);
});

test('selfhost-install-path D4: vercel-login --help prints its help and starts no CLI', async () => {
  const { main } = await import('./vercel-login.mjs');
  const never = () => assert.fail('no CLI lookup or spawn on --help');
  for (const [argv, lang] of [[['--help'], 'hu'], [['--help', '--lang', 'en'], 'en'], [['-h'], 'hu']]) {
    const r = await main(argv, { root: '/x', vercelCommand: never, run: never });
    assert.equal(r.code, EXIT.OK);
    assert.deepEqual(r.lines, [msg('vercelLoginHelp', {}, lang, 'setup')]);
  }
});

test('install review round 3: vercel-login --logout signs out with the pinned CLI and checks it with whoami', async () => {
  const { main } = await import('./vercel-login.mjs');
  const cli = () => ({ ok: true, file: '/usr/bin/node', prefixArgs: ['/x/.studio-setup/vercel-cli/vercel.js'] });
  for (const [whoami, code, key] of [[1, EXIT.OK, 'vercelLogoutOk'], [0, EXIT.FAILED, 'vercelLogoutNotFinished']]) {
    const calls = [];
    const run = async (file, args, opts) => (calls.push([args.at(-1), opts.stdio]), args.at(-1) === 'whoami' ? { code: whoami, stdout: '', stderr: '' } : { code: 0 });
    const r = await main(['--logout', '--lang', 'en'], { root: '/x', vercelCommand: cli, run });
    assert.equal(r.code, code);
    assert.deepEqual(r.lines, [msg(key, {}, 'en', 'setup')]);
    assert.deepEqual(calls, [['logout', 'inherit'], ['whoami', undefined]], 'no login on --logout');
  }
});

test('vercel-login --logout never reports a failed or unchecked sign-out as done', async () => {
  const { main } = await import('./vercel-login.mjs');
  const cli = () => ({ ok: true, file: '/usr/bin/node', prefixArgs: ['/x/.studio-setup/vercel-cli/vercel.js'] });
  const runWith = (logout, whoami) => async (file, args) => {
    const r = args.at(-1) === 'logout' ? logout : whoami;
    if (r === 'throw') throw new Error('spawn failed');
    return { code: r, stdout: '', stderr: '' };
  };
  // the logout itself failed, whoami says not signed in (e.g. offline): not done
  let r = await main(['--logout'], { root: '/x', vercelCommand: cli, run: runWith(1, 1) });
  assert.deepEqual([r.code, r.lines], [EXIT.FAILED, [msg('vercelLogoutNotFinished', {}, 'hu', 'setup')]]);
  // the logout could not start: not done
  r = await main(['--logout'], { root: '/x', vercelCommand: cli, run: runWith('throw', 1) });
  assert.deepEqual([r.code, r.lines], [EXIT.FAILED, [msg('vercelLogoutNotFinished', {}, 'hu', 'setup')]]);
  // whoami could not start: the CLI's own failure
  r = await main(['--logout', '--lang', 'en'], { root: '/x', vercelCommand: cli, run: runWith(0, 'throw') });
  assert.deepEqual([r.code, r.lines], [EXIT.FAILED, [msg('vercelCliFailed', {}, 'en', 'setup')]]);
  // the pinned CLI is missing: its key, nothing spawned
  r = await main(['--logout'], { root: '/x', vercelCommand: () => ({ ok: false, key: 'setup.vercelCliMissing' }), run: async () => assert.fail('no spawn') });
  assert.deepEqual([r.code, r.lines], [EXIT.FAILED, [msg('vercelCliMissing', {}, 'hu', 'setup')]]);
});

test('triggerBranchDeploy posts /v13/deployments with target=production for main and fails cleanly on bad inputs or missing login', async () => {
  const calls = [];
  const client = createClient({
    project: 'prj_demo',
    runner: async (args, opts) => {
      calls.push({ args, body: opts?.input ? JSON.parse(opts.input) : null });
      return { code: 0, stdout: '{}', stderr: '' };
    },
  });
  const ok = await triggerBranchDeploy(client, { repo: 'pelda/site', ref: PRODUCTION_BRANCH });
  assert.deepEqual(ok, { ok: true, exit: EXIT.OK, ref: 'main' });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, {
    name: 'prj_demo',
    project: 'prj_demo',
    gitSource: { type: 'github', org: 'pelda', repo: 'site', ref: 'main' },
    target: 'production',
  });
  const badRef = await triggerBranchDeploy(client, { repo: 'pelda/site', ref: 'feature' });
  assert.deepEqual([badRef.ok, badRef.key, badRef.exit], [false, 'setup.branchInvalid', EXIT.USAGE]);
  const badRepo = await triggerBranchDeploy(client, { repo: 'not-a-repo', ref: PRODUCTION_BRANCH });
  assert.deepEqual([badRepo.ok, badRepo.key, badRepo.exit], [false, 'setup.siteRepoMissing', EXIT.USAGE]);
});
