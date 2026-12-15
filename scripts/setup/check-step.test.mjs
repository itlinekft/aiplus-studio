// studio-self-host-setup 12.1: the step checks (design D2, D3, D7, D8, D9). Every transport is injected: a fake `gh`,
// `git`, Vercel CLI runner, `studio:admin`, core scripts and HTTP. Each test builds its own fixture tree in a temp dir;
// no test reads the real root `berlo.json`, `src/tenant/`, `.env*` or `docs/`. Owner, repos and hosts are invented.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

import { szerzodes } from '../check-env.mjs';
import { EXIT } from '../studio-admin/exit.mjs';
import { msg } from '../studio-admin/messages.mjs';
import * as vercelModule from './vercel.mjs';
import { mergeDenyRules } from './deny-merge.mjs';
import { readState, withLock, writeState } from './state.mjs';
import { FORM_BLOCK_TYPES } from './github.mjs';
import { BERLO_CHECKS, BREW_INSTALL, CREDENTIAL_HELPER, FORM_MAIL_ENV, RUNTIMES, SOURCE_MARKER, StepError, chromiumResult, githubOwner, installCommand, main, parseArgs, pluginListUrl, pluginNote, probeFinding, resultLine, tenantPathspecs } from './check-step.mjs';
import { AppStepError } from './github-app.mjs';

// Every temp dir this file makes is removed when its tests end; they used to pile up in /tmp (2026-12-05).
const madeTmpDirs = [];
const makeTmpDir = (prefix) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeTmpDirs.push(dir);
  return dir;
};
after(() => {
  for (const dir of madeTmpDirs) rmSync(dir, { recursive: true, force: true });
});

const NOW = new Date('2026-11-20T12:00:00Z');
const OWNER = 'pelda-owner';
const SITE = `${OWNER}/pelda-oldal`;
const CONTENT = `${OWNER}/pelda-tartalom`;
const PROD = 'pelda-oldal.vercel.app';
const DEV = 'pelda-oldal-git-dev-pelda-scope.vercel.app';
// the Vercel project's name, as the skill passes it: the `dev` alias carries it (`<project>-git-dev-<scope>.vercel.app`)
const PROJECT = 'pelda-oldal';
const GH_TOKEN = `gho_${'F'.repeat(36)}`;
const BIG = 9007199254740993000n; // delivery ids above 2^53
const DENY = ['Bash(gh auth token)', 'PowerShell(gh auth token)'];
const IDS = { siteRepo: SITE, contentRepo: CONTENT, vercelProject: PROJECT, devAlias: DEV, productionHost: PROD };

/** The fixture core's own-line contract, parsed by the real `szerzodes` (design D3's rows). */
const CONTRACT = [
  ['mind', '', 'STUDIO_CONTENT_BACKEND'], ['mind', '', 'STUDIO_CONTENT_REPO'], ['mind', '', 'STUDIO_CONTENT_BRANCH'],
  ['mind', ' @secret', 'STUDIO_TAR_WEBHOOK_SECRET'], ['mind', ' @secret', 'BLOB_READ_WRITE_TOKEN'],
  ['preview:dev', '', 'STUDIO_ENABLED'], ['preview:dev', ' @secret', 'STUDIO_SESSION_SECRET'], ['preview:dev', ' @secret', 'STUDIO_OAUTH_SIGNING_SECRET'],
  ['preview:dev', '', 'STUDIO_OAUTH_CLIENTS'], ['preview:dev', '', 'STUDIO_PUBLIC_ORIGIN'],
  // selfhost-github-app-setup: the content credential is the person's Apps or an older site's PAT, so none is required here
  ['mind', ' @secret', 'STUDIO_CONTENT_GITHUB_TOKEN', '@valaszthato'], ['mind', '', 'STUDIO_CONTENT_GITHUB_APP_ID', '@valaszthato'],
  ['mind', ' @secret', 'STUDIO_CONTENT_GITHUB_APP_KEY', '@valaszthato'], ['mind', '', 'STUDIO_OWN_LINE', '@valaszthato'],
].map(([scope, secret, name, req = '@kotelezo']) => `# ${req} @hatokor=${scope}\n# @line=all${secret}\n${name}=\n`).join('');

/** The rows the person and the Blob binding make (never the walk). */
const PERSON_ROWS = [
  { key: 'STUDIO_CONTENT_GITHUB_TOKEN', target: ['production'], gitBranch: null, type: 'sensitive', value: 'person-read' },
  { key: 'STUDIO_CONTENT_GITHUB_TOKEN', target: ['preview'], gitBranch: 'dev', type: 'sensitive', value: 'person-write' },
  { key: 'BLOB_READ_WRITE_TOKEN', target: ['production', 'preview', 'development'], gitBranch: null, type: 'sensitive', value: 'blob' },
];

/** A fake pinned CLI over an in-memory env store: GET and upsert of `/v10/projects/<id>/env`, and `whoami`. */
function vercelStore(initial = PERSON_ROWS) {
  let nextId = 0;
  const withId = (r) => ({ id: `env_${++nextId}`, ...r });
  const rows = initial.map(withId);
  const calls = [];
  const runner = async (args, { input } = {}) => {
    calls.push({ args, input });
    if (args[0] === 'whoami') return { code: 0, stdout: 'pelda-scope\n', stderr: '' };
    const p = args[1];
    const m = args[args.indexOf('-X') + 1];
    if (m === 'GET' && /^\/v10\/projects\/[^/?]+\/env/.test(p)) {
      return { code: 0, stdout: `banner line\n${JSON.stringify({ envs: rows.map(({ value: _v, ...r }) => r) })}`, stderr: '' };
    }
    if (m === 'POST' && /\/env\?upsert=true/.test(p)) {
      const b = JSON.parse(input);
      const row = { key: b.key, target: b.target, gitBranch: b.gitBranch ?? null, type: b.type, value: b.value };
      const i = rows.findIndex((r) => r.key === row.key && r.target.join() === row.target.join() && r.gitBranch === row.gitBranch);
      if (i >= 0) rows[i] = { id: rows[i].id, ...row };
      else rows.push(withId(row));
      return { code: 0, stdout: 'not json', stderr: '' };
    }
    const del = m === 'DELETE' ? /^\/v9\/projects\/[^/?]+\/env\/([A-Za-z0-9_-]+)(?:\?|$)/.exec(p) : null;
    if (del) {
      const i = rows.findIndex((r) => r.id === del[1]);
      if (i < 0) return { code: 1, stdout: '', stderr: 'not found' };
      rows.splice(i, 1);
      return { code: 0, stdout: '', stderr: '' };
    }
    return { code: 1, stdout: '', stderr: 'unexpected call' };
  };
  const value = (key, target) => rows.find((r) => r.key === key && r.target[0] === target)?.value;
  return { rows, calls, runner, value };
}

/**
 * A fake `gh`: the person's login, the content repo, its hooks, pings and deliveries (19-digit ids), and the store.
 * `probe` maps a host to the probe answer its deployment gives; `store` maps a store path to its JSON.
 */
function ghWorld({ probe = { [PROD]: { probe: 'pass', code: 'permission' }, [DEV]: { probe: 'pass', code: 'stale_head' } }, store = {}, login = true, token = GH_TOKEN, routes = () => null } = {}) {
  const hooks = [];
  const deliveries = new Map();
  let next = BIG;
  const calls = [];
  const ok = (o) => ({ code: 0, stdout: typeof o === 'string' ? o : JSON.stringify(o), stderr: '' });
  const big = (list) => `[${list.map((d) => `{"id": ${d.id}, "event": "${d.event}"}`).join(',')}]`;
  const gh = async (args, { input } = {}) => {
    calls.push({ args, input });
    const line = args.join(' ');
    const routed = routes(line, input);
    if (routed) return routed;
    if (line === 'auth token') return login ? ok(`${token}\n`) : { code: 1, stdout: '', stderr: 'not logged in' };
    if (line.startsWith('auth status')) return login ? ok("github.com\n  - Token scopes: 'gist', 'read:org', 'repo', 'user:email'\n") : { code: 1, stdout: '', stderr: 'You are not logged into any GitHub hosts. Run gh auth login' };
    if (line === '--version') return ok('gh version 2.80.0');
    if (line === `api repos/${CONTENT}`) return ok({ default_branch: 'main', private: true, owner: { login: 'pelda-owner', id: 4242, type: 'User' } });
    if (line === `api repos/${CONTENT}/hooks?per_page=100`) return ok(`[${hooks.map((h) => `{"id": ${h.id}, "config": {"url": "${h.url}"}}`).join(',')}]`);
    if (line === `api -X POST repos/${CONTENT}/hooks --input -`) {
      const b = JSON.parse(input);
      hooks.push({ id: 500 + hooks.length + 1, url: b.config.url, secret: b.config.secret });
      return ok('{}');
    }
    let m = /^api -X PATCH repos\/[^/]+\/[^/]+\/hooks\/(\d+) --input -$/.exec(line);
    if (m) {
      hooks.find((h) => String(h.id) === m[1]).secret = JSON.parse(input).config.secret;
      return ok('{}');
    }
    m = /^api -X POST repos\/[^/]+\/[^/]+\/hooks\/(\d+)\/pings$/.exec(line);
    if (m) {
      const h = hooks.find((x) => String(x.id) === m[1]);
      next += 1n;
      const list = deliveries.get(h.id) ?? [];
      list.unshift({ id: next, event: 'ping', host: new URL(h.url).host });
      deliveries.set(h.id, list);
      return ok('');
    }
    m = /^api repos\/[^/]+\/[^/]+\/hooks\/(\d+)\/deliveries\?per_page=50$/.exec(line);
    if (m) return ok(big(deliveries.get(Number(m[1])) ?? []));
    m = /^api repos\/[^/]+\/[^/]+\/hooks\/(\d+)\/deliveries\/(\d+)$/.exec(line);
    if (m) {
      const d = (deliveries.get(Number(m[1])) ?? []).find((x) => String(x.id) === m[2]);
      if (!d) return { code: 1, stdout: '', stderr: 'gh: Not Found (HTTP 404)' };
      return ok(`{"id": ${d.id}, "event": "ping", "status_code": 200, "response": {"payload": ${JSON.stringify(JSON.stringify(probe[d.host]))}}}`);
    }
    m = /^api repos\/[^/]+\/[^/]+\/contents\/(content\/\w+\.json)\?ref=main$/.exec(line);
    if (m) {
      if (!(m[1] in store)) return { code: 1, stdout: '', stderr: 'gh: Not Found (HTTP 404)' };
      return ok({ encoding: 'base64', content: Buffer.from(JSON.stringify(store[m[1]])).toString('base64') });
    }
    return { code: 1, stdout: '', stderr: `unrouted: ${line}` };
  };
  return { gh, calls, hooks, deliveries, store };
}

/** A fake `git`: `answers` maps a joined command to `{code, stdout}`; every call is recorded. */
function gitWorld(answers = {}) {
  const calls = [];
  // a clone the walk set up carries the merge driver (selfhost-update-path D1), unless a test says otherwise
  const all = { 'config --local --get merge.ours.driver': { code: 0, stdout: 'true\n', stderr: '' }, ...answers };
  const git = async (args) => {
    calls.push(args.join(' '));
    const a = all[args.join(' ')];
    if (typeof a === 'function') return a();
    return a ?? { code: 0, stdout: '', stderr: '' };
  };
  return { git, calls };
}

/** A fixture tree and its transports. */
function world({ files = {}, state = null, gh = ghWorld(), git = gitWorld(), vercel = vercelStore(), overrides = {}, deps = {} } = {}) {
  const root = makeTmpDir('setup-step-');
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  mkdirSync(join(root, 'node_modules'));
  if (state) writeState(root, state);
  const admin = [];
  const core = [];
  const V = {
    ...vercelModule,
    makeClient: ({ project, team }) => vercelModule.createClient({ runner: vercel.runner, project, team, sleep: async () => {}, pollMs: 0, maxPolls: 2 }),
    redeployAndPrune: async () => ({ ok: true, key: 'setup.redeployed', exit: EXIT.OK, removed: 1 }),
    deployBranch: async (_c, { ref }) => ({ ok: true, key: 'setup.deployReady', exit: EXIT.OK, uid: `dpl_${ref}`, ref, aliases: [] }),
    pruneDevDeployments: async () => ({ ok: true, key: 'setup.devDeploymentsPruned', exit: EXIT.OK, removed: 0 }),
    readHosts: async () => ({ ok: true, key: 'setup.vercelHostsRead', exit: EXIT.OK, devAlias: DEV, productionHost: PROD }),
    ...overrides,
  };
  const d = {
    root,
    now: () => NOW,
    sleep: async () => {},
    pollMs: 0,
    exists: (rel) => existsSync(join(root, rel)),
    readText: (rel) => readFileSync(join(root, rel), 'utf8'),
    writeText: (rel, text) => writeFileSync(join(root, rel), text),
    nodeVersion: () => '24.11.0',
    gh: gh.gh,
    git: git.git,
    core: async (rel, args) => (core.push([rel, ...args]), { code: 0, stdout: '', stderr: '' }),
    studioAdmin: async (args, env) => (admin.push({ args, env }), { code: 0, stdout: '', stderr: '' }),
    npm: async () => ({ code: 0 }),
    vercelInstall: async () => ({ code: 0 }),
    vercelVersion: async () => '66.6.0',
    vercelPin: () => ({ ok: true, version: '66.6.0' }),
    chromium: async () => true,
    denyRules: () => DENY,
    settingsPath: join(root, 'fixture-settings.json'),
    mergeDeny: (p) => mergeDenyRules({ root, settingsPath: p, rules: DENY }),
    importModule: (rel) => import(`${pathToFileURL(join(root, rel)).href}?r=${Math.random()}`),
    fetch: async () => ({ status: 200, text: '' }),
    contracts: () => ({ mag: szerzodes(CONTRACT, '.env.example'), berlo: [] }),
    makeApp: appMaker().makeApp,
    githubFetch: async () => assert.fail('the fake makeApp makes no GitHub call'),
    vercel: V,
    readState: () => readState(root),
    writeState: (s) => writeState(root, s),
    withLock: (fn) => withLock(root, fn, { log: () => {} }),
    ...deps,
  };
  return { root, deps: d, gh, git, vercel, admin, core, state: () => readState(root) };
}

/**
 * A fake `makeApp` (the App module is tested on its own in github-app.test.mjs): records the App and its installation
 * through the step's callbacks, as the real one does, and returns a key. `fail` maps a role to the error it throws;
 * `seen` runs at each call (a test reads the rows there).
 */
// the key label is built at run time: a literal one in a tracked file is refused by the leak gate
const KEY_LABEL = ['RSA', 'PRIVATE', 'KEY'].join(' ');

function appMaker({ fail = {}, seen = () => {}, ids = { read: 7001, write: 7002 } } = {}) {
  const calls = [];
  const opts = [];
  const makeApp = async (o) => {
    calls.push(o.role);
    opts.push(o);
    seen(o.role);
    // as the real one: the start page's line first, then the opener when one is given
    const start = `http://127.0.0.1:40000/start/${o.role}`;
    o.say(`setup.appCreate${o.role === 'read' ? 'Read' : 'Write'}`, { url: start, owner: o.owner.login });
    await o.open?.(start);
    if (fail[o.role]) throw fail[o.role];
    const id = ids[o.role];
    const slug = `pelda-${o.role === 'read' ? 'site-read' : 'studio-write'}-${id}`;
    o.onCreated({ id, slug });
    o.onInstalled(id + 100);
    return { id, slug, installationId: id + 100, pem: `-----BEGIN ${KEY_LABEL}-----\nPEM${o.role}${'k'.repeat(40)}\n-----END ${KEY_LABEL}-----\n` };
  };
  return { makeApp, calls, opts };
}

const started = (extra = {}) => ({ v: 1, steps: {}, answers: {}, ids: { ...IDS }, ...extra });

/** Runs a command; checks the closed last line and that the code is one of `EXIT`. */
async function step(w, argv) {
  const r = await main(argv, w.deps);
  const last = JSON.parse(r.lines[r.lines.length - 1]);
  assert.deepEqual(Object.keys(last).sort(), ['exit', 'key', 'step']);
  assert.equal(last.exit, r.code);
  assert.ok(Object.values(EXIT).includes(r.code), `exit ${r.code} is a registered code`);
  assert.ok(![3, 6].includes(r.code));
  return { ...last, lines: r.lines, text: r.lines.slice(0, -1).join('\n') };
}

const PREREQ = ['prereq', '--business', 'no', '--paid', 'no', '--plan', 'hobby'];

// ── arguments, codes and the result line ────────────────────────────────────────────────────────────────────────

test('the result line is the closed {step, exit, key} and comes last', async () => {
  assert.equal(resultLine('env', 0, 'setup.envOk'), '{"step":"env","exit":0,"key":"setup.envOk"}');
  const r = await step(world(), []);
  assert.deepEqual([r.step, r.exit, r.key], ['setup', EXIT.USAGE, 'setup.usage']);
  const u = await step(world(), ['nosuch-step-text']);
  assert.equal(u.key, 'setup.stepUnknown');
  // principle 6: the refusal names the position, never the text
  assert.equal(u.text, msg('stepUnknown', { position: 1 }, 'hu', 'setup'));
  assert.ok(!u.lines.join('\n').includes('nosuch-step-text'));
  const f = await step(world(), ['prereq', '--plan', 'pro', '--leaky-flag-text', 'x']);
  assert.equal(f.key, 'setup.flagUnknown');
  assert.equal(f.text, msg('flagUnknown', { position: 4 }, 'hu', 'setup'));
  assert.ok(!f.lines.join('\n').includes('leaky-flag-text'));
});

test('bad arguments exit 2 with their keys; a token-shaped argument is refused', () => {
  const k = (argv) => {
    try {
      parseArgs(argv);
      return null;
    } catch (e) {
      assert.ok(e instanceof StepError);
      assert.equal(e.exit, EXIT.USAGE);
      return e.key;
    }
  };
  assert.equal(k(['prereq', '--unknown', 'x']), 'setup.flagUnknown');
  assert.equal(k(['prereq', '--plan']), 'setup.flagValueMissing');
  assert.equal(k(['prereq', '--plan', 'enterprise']), 'setup.flagInvalid');
  assert.equal(k(['prereq', '--plan', 'pro', '--plan', 'pro']), 'setup.flagRepeated');
  assert.equal(k(['seed', '--site-id', `ghp_${'a'.repeat(36)}`]), 'setup.secretOnArgv');
  assert.equal(k(['prereq', '--lang', 'en', '--check']), null);
});

test('a missing answer exits 2 with its own key; the scripts never prompt', async () => {
  const cases = [
    [['prereq', '--paid', 'no', '--plan', 'hobby'], 'setup.answerBusinessMissing'],
    [['prereq', '--business', 'no', '--plan', 'hobby'], 'setup.answerPaidMissing'],
    // a business or a paid site must name its plan; a personal, unpaid one need not (the next test)
    [['prereq', '--business', 'yes', '--paid', 'no'], 'setup.answerPlanMissing'],
    [['prereq', '--business', 'no', '--paid', 'yes'], 'setup.answerPlanMissing'],
  ];
  for (const [argv, key] of cases) {
    const r = await step(world(), argv);
    assert.deepEqual([r.exit, r.key], [EXIT.USAGE, key]);
  }
  const s = started();
  assert.equal((await step(world({ state: s }), ['vercel', '--protection-off', 'yes'])).key, 'setup.answerRegionMissing');
  const p = await step(world({ state: s }), ['vercel', '--region', 'fra1']);
  assert.deepEqual([p.exit, p.key], [EXIT.USAGE, 'setup.answerProtectionMissing']);
});

test('a business or paid site without a confirmed Pro plan is refused with 4 (D7)', async () => {
  for (const argv of [['prereq', '--business', 'yes', '--paid', 'no', '--plan', 'hobby'], ['prereq', '--business', 'no', '--paid', 'yes', '--plan', 'hobby']]) {
    const r = await step(world(), argv);
    assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.proPlanRequired']);
  }
  const ok = await step(world(), ['prereq', '--business', 'yes', '--paid', 'no', '--plan', 'pro']);
  assert.deepEqual([ok.exit, ok.key], [EXIT.OK, 'setup.prereqOk']);
});

test('protection left on is refused with 4 (D8)', async () => {
  const r = await step(world({ state: started() }), ['vercel', '--region', 'fra1', '--protection-off', 'no']);
  assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.protectionLeftOn']);
});

test('the person-facing lines come from the setup namespace in the language asked for', async () => {
  const r = await step(world(), ['prereq', '--paid', 'no', '--plan', 'hobby', '--lang', 'en']);
  assert.equal(r.text, msg('answerBusinessMissing', { flag: '--business' }, 'en', 'setup'));
  const hu = await step(world(), ['prereq', '--paid', 'no', '--plan', 'hobby']);
  assert.equal(hu.text, msg('answerBusinessMissing', { flag: '--business' }, 'hu', 'setup'));
});

// ── the tree stop (D1) ──────────────────────────────────────────────────────────────────────────────────────────

test('the tree stop: the source repo and a set-up tree with no walk in progress are refused with 4', async () => {
  const src = await step(world({ files: { [SOURCE_MARKER]: '{}' } }), PREREQ);
  assert.deepEqual([src.exit, src.key], [EXIT.REFUSED, 'setup.sourceRepoRefused']);
  const done = await step(world({ files: { 'berlo.json': '{"id":"pelda-muhely"}' } }), PREREQ);
  assert.deepEqual([done.exit, done.key], [EXIT.REFUSED, 'setup.treeAlreadySetUp']);
  const sample = await step(world({ files: { 'berlo.json': '{"id":"pelda"}' } }), PREREQ);
  assert.equal(sample.exit, EXIT.OK);
  const inProgress = await step(world({ files: { 'berlo.json': '{"id":"pelda-muhely"}' }, state: started() }), [...PREREQ, '--check']);
  assert.notEqual(inProgress.key, 'setup.treeAlreadySetUp');
});

// q290, walk7: the skill asks the plan only for a business or paid site, so a personal one passes none.
test('prereq on a personal, unpaid site needs no --plan and records Hobby, which is enough there', async () => {
  const w = world();
  const r = await step(w, ['prereq', '--business', 'no', '--paid', 'no', '--downloads', 'no']);
  assert.notEqual(r.exit, EXIT.USAGE, r.text);
  assert.notEqual(r.key, 'setup.answerPlanMissing');
  assert.equal(w.state().answers.plan, 'hobby');
});

// ── prereq and signin ───────────────────────────────────────────────────────────────────────────────────────────

test('prereq records the closed answers and merges the deny rules into the given settings file', async () => {
  const w = world();
  const r = await step(w, PREREQ);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.prereqOk']);
  const s = w.state();
  assert.deepEqual(s.answers, { business: false, paid: false, plan: 'hobby' });
  assert.ok(s.steps.prereq);
  assert.deepEqual(s.denyAdded.rules, DENY);
  assert.deepEqual(JSON.parse(readFileSync(w.deps.settingsPath, 'utf8')).permissions.deny, DENY);
});

test('a missing tool exits 1 with its own key', async () => {
  const noGh = world({ deps: { gh: async () => { throw new StepError('setup.ghMissing'); } } });
  const r = await step(noGh, PREREQ);
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.ghMissing']);
  const oldNode = await step(world({ deps: { nodeVersion: () => '22.3.0' } }), PREREQ);
  assert.deepEqual([oldNode.exit, oldNode.key], [EXIT.FAILED, 'setup.nodeTooOld']);
  // the finding is said once, with its value; the failed result does not repeat it bare (measured: `{major}` left in)
  const said = oldNode.lines.slice(0, -1);
  assert.deepEqual(said.filter((l) => l === msg('nodeTooOld', { major: 24 }, 'hu', 'setup')).length, 1);
  assert.ok(said.every((l) => !/\{[a-z]+\}/i.test(l)), 'no unfilled placeholder');
  const cli = await step(world({ deps: { vercelVersion: async () => '50.0.0' } }), PREREQ);
  assert.deepEqual([cli.exit, cli.key], [EXIT.FAILED, 'setup.vercelCliVersionWrong']);
});

test('a missing sign-in exits 1 with the sign-in key, not the generic failure', async () => {
  const r = await step(world({ gh: ghWorld({ login: false }), state: started() }), ['signin']);
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.ghLoginMissing']);
});

/** A git fake that keeps the local `credential.helper` list the way `git config` does. */
function helperGit(initial = []) {
  let list = [...initial];
  return gitWorld({
    'config --local --replace-all credential.helper ': () => ((list = ['']), { code: 0, stdout: '' }),
    [`config --local --add credential.helper ${CREDENTIAL_HELPER}`]: () => (list.push(CREDENTIAL_HELPER), { code: 0, stdout: '' }),
    'config --local --get-all credential.helper': () => (list.length ? { code: 0, stdout: `${list.join('\n')}\n` } : { code: 1, stdout: '' }),
  });
}

test('signin resets the inherited helper list, then sets gh as the only repo-local credential helper', async () => {
  const git = helperGit();
  const r = await step(world({ git, state: started() }), ['signin']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.signinOk']);
  assert.ok(!git.calls.some((c) => c.includes('--global') || c.includes('--system')));
  const writes = git.calls.filter((c) => c.startsWith('config --local --replace-all') || c.startsWith('config --local --add'));
  assert.deepEqual(writes, ['config --local --replace-all credential.helper ', `config --local --add credential.helper ${CREDENTIAL_HELPER}`]);
  const again = await step(world({ git, state: started() }), ['signin']);
  assert.deepEqual([again.exit, again.key], [EXIT.OK, 'setup.signinOk'], 'a re-run leaves the same two entries');
});

test('signin check: a bare gh helper (Git Credential Manager would be asked first) is not enough', async () => {
  for (const list of [[], [CREDENTIAL_HELPER], ['manager', CREDENTIAL_HELPER], [CREDENTIAL_HELPER, '']]) {
    const r = await step(world({ git: helperGit(list), state: started() }), ['signin', '--check']);
    assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.credentialHelperMissing'], JSON.stringify(list));
  }
  const good = await step(world({ git: helperGit(['', CREDENTIAL_HELPER]), state: started() }), ['signin', '--check']);
  assert.deepEqual([good.exit, good.key], [EXIT.OK, 'setup.signinOk']);
});

// ── app (selfhost-github-app-setup) ────────────────────────────────────────────────────────────────────────────

const BLOB_ROW = PERSON_ROWS.find((r) => r.key === 'BLOB_READ_WRITE_TOKEN');
const appStarted = (extra = {}) => started({ ids: { ...IDS, siteId: 'pelda' }, ...extra });
const appRow = (key, target, type = 'encrypted', value = 'v') => ({ key, target: [target], gitBranch: target === 'preview' ? 'dev' : null, type, value });
const APP_SITE_ROWS = ['production', 'preview'].flatMap((t) => [
  appRow('STUDIO_CONTENT_GITHUB_APP_ID', t),
  appRow('STUDIO_CONTENT_GITHUB_APP_KEY', t, 'sensitive'),
  appRow('STUDIO_OWN_LINE', t, 'encrypted', 'true'),
]);

test('app: a new site gets both Apps, each recorded, its rows id plain, key Sensitive, marker plain; a re-run makes none', async () => {
  const vercel = vercelStore([BLOB_ROW]);
  const maker = appMaker();
  const w = world({ vercel, state: appStarted(), deps: { makeApp: maker.makeApp } });
  const r = await step(w, ['app']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.appOk']);
  assert.deepEqual(maker.calls, ['read', 'write']);
  const at = (key, target) => vercel.rows.filter((x) => x.key === key && x.target.join() === target);
  for (const [target, branch, id] of [['production', null, '7001'], ['preview', 'dev', '7002']]) {
    const [idRow] = at('STUDIO_CONTENT_GITHUB_APP_ID', target);
    const [keyRow] = at('STUDIO_CONTENT_GITHUB_APP_KEY', target);
    const [marker] = at('STUDIO_OWN_LINE', target);
    assert.deepEqual([idRow.value, idRow.type, idRow.gitBranch], [id, 'encrypted', branch], target);
    assert.deepEqual([keyRow.type, keyRow.gitBranch], ['sensitive', branch], target);
    assert.ok(keyRow.value.startsWith(`-----BEGIN ${KEY_LABEL}-----`));
    assert.deepEqual([marker.value, marker.type], ['true', 'encrypted'], target);
  }
  assert.deepEqual(w.state().ids.githubApp, {
    owner: 'pelda-owner',
    ownerType: 'User',
    ownerId: 4242,
    read: { id: 7001, slug: 'pelda-site-read-7001', installation: 7101 },
    write: { id: 7002, slug: 'pelda-studio-write-7002', installation: 7102 },
  });
  assert.ok(!JSON.stringify(w.state()).includes(KEY_LABEL), 'no key in the state');
  assert.ok(!r.lines.join('\n').includes(KEY_LABEL), 'no key printed');
  // the body went on stdin, never in an argument (C6 argv)
  for (const c of vercel.calls) assert.ok(!c.args.join(' ').includes(KEY_LABEL));
  const again = await step(w, ['app']);
  assert.deepEqual([again.exit, again.key], [EXIT.OK, 'setup.appOk']);
  assert.deepEqual(maker.calls, ['read', 'write'], 'a role whose rows are present is not made again');
});

test('app: an older site keeps its tokens until both Apps are proven; then the PAT rows, the expiry and the old tokens go', async () => {
  const vercel = vercelStore();
  const appRowsAt = [];
  const maker = appMaker({ seen: (role) => appRowsAt.push([role, vercel.rows.filter((x) => x.key.startsWith('STUDIO_CONTENT_GITHUB_APP') || x.key === 'STUDIO_OWN_LINE').length]) });
  const redeploys = [];
  const w = world({
    vercel,
    state: appStarted({ tokenExpiry: '2027-06-30' }),
    deps: { makeApp: maker.makeApp },
    overrides: { redeployAndPrune: async (_c, o) => (redeploys.push(o), { ok: true, key: 'setup.redeployed', exit: EXIT.OK, removed: 1 }) },
  });
  const r = await step(w, ['app']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.appOk']);
  assert.deepEqual(appRowsAt, [['read', 0], ['write', 0]], 'no App row while the tokens still run the site');
  assert.ok(!vercel.rows.some((x) => x.key === 'STUDIO_CONTENT_GITHUB_TOKEN'), 'the PAT rows are removed');
  assert.equal(vercel.calls.filter((c) => c.args.includes('DELETE')).length, 2);
  assert.equal(w.state().tokenExpiry, undefined, 'an App site records no token expiry');
  assert.deepEqual(redeploys, [{ repo: SITE, devAlias: DEV }]);
  assert.ok(r.lines.includes(msg('appRevokeTokens', { url: 'https://github.com/settings/personal-access-tokens' }, 'hu', 'setup')), r.text);
});

test('app: a failed App stops the step with its key and exit, and writes no row of it', async () => {
  const vercel = vercelStore([BLOB_ROW]);
  const failure = new AppStepError('setup.appInstallTooWideTimeout', { exit: EXIT.REFUSED });
  const maker = appMaker({ fail: { write: failure } });
  const w = world({ vercel, state: appStarted(), deps: { makeApp: maker.makeApp } });
  const r = await step(w, ['app']);
  assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.appInstallTooWideTimeout']);
  assert.ok(vercel.rows.some((x) => x.key === 'STUDIO_CONTENT_GITHUB_APP_ID' && x.target[0] === 'production'), 'the read App proven before stays');
  assert.ok(!vercel.rows.some((x) => x.target[0] === 'preview' && x.key.startsWith('STUDIO_CONTENT_GITHUB_APP')), 'nothing for the failed App');
  assert.equal(w.state().ids.githubApp.write, undefined);
  // a second run names the App left over from the first (here none was recorded for write) and makes only write
  const again = await step(world({ vercel, state: w.state(), deps: { makeApp: appMaker().makeApp } }), ['app']);
  assert.deepEqual([again.exit, again.key], [EXIT.OK, 'setup.appOk']);
});

test('app check: a key not Sensitive, a missing marker and a move half done each name the row and the target', async () => {
  const plainKey = APP_SITE_ROWS.map((x) => (x.key === 'STUDIO_CONTENT_GITHUB_APP_KEY' && x.target[0] === 'preview' ? { ...x, type: 'encrypted' } : x));
  const a = await step(world({ state: appStarted(), vercel: vercelStore([BLOB_ROW, ...plainKey]) }), ['app', '--check']);
  assert.deepEqual([a.exit, a.key], [EXIT.FAILED, 'setup.secretNotSensitive']);
  assert.match(a.text, /STUDIO_CONTENT_GITHUB_APP_KEY/);
  const noMarker = APP_SITE_ROWS.filter((x) => !(x.key === 'STUDIO_OWN_LINE' && x.target[0] === 'production'));
  const b = await step(world({ state: appStarted(), vercel: vercelStore([BLOB_ROW, ...noMarker]) }), ['app', '--check']);
  assert.deepEqual([b.exit, b.key], [EXIT.FAILED, 'setup.appRowsMissing']);
  assert.match(b.text, /STUDIO_OWN_LINE/);
  const mixed = await step(world({ state: appStarted(), vercel: vercelStore([...PERSON_ROWS, ...APP_SITE_ROWS]) }), ['app', '--check']);
  assert.deepEqual([mixed.exit, mixed.key], [EXIT.FAILED, 'setup.appMoveUnfinished']);
  const good = await step(world({ state: appStarted(), vercel: vercelStore([BLOB_ROW, ...APP_SITE_ROWS]) }), ['app', '--check']);
  assert.deepEqual([good.exit, good.key], [EXIT.OK, 'setup.appOk']);
});

test('app check: an older site on its tokens passes as such; a token row not Sensitive or missing fails naming it', async () => {
  const ok = await step(world({ state: appStarted() }), ['app', '--check']);
  assert.deepEqual([ok.exit, ok.key], [EXIT.OK, 'setup.appOkTokens']);
  const plain = PERSON_ROWS.map((r) => (r.target[0] === 'preview' && r.key === 'STUDIO_CONTENT_GITHUB_TOKEN' ? { ...r, type: 'encrypted' } : r));
  const a = await step(world({ state: appStarted(), vercel: vercelStore(plain) }), ['app', '--check']);
  assert.deepEqual([a.exit, a.key], [EXIT.FAILED, 'setup.secretNotSensitive']);
  assert.match(a.text, /STUDIO_CONTENT_GITHUB_TOKEN/);
  const onlyProd = PERSON_ROWS.filter((r) => !(r.key === 'STUDIO_CONTENT_GITHUB_TOKEN' && r.target[0] === 'preview'));
  const b = await step(world({ state: appStarted(), vercel: vercelStore(onlyProd) }), ['app', '--check']);
  assert.deepEqual([b.exit, b.key], [EXIT.FAILED, 'setup.secretRowMissing']);
});

test('renew-token on an App site has nothing to renew and deploys nothing', async () => {
  const deployed = [];
  const w = world({
    state: appStarted(),
    vercel: vercelStore([BLOB_ROW, ...APP_SITE_ROWS]),
    overrides: { deployBranch: async (_c, o) => (deployed.push(o), { ok: true, key: 'setup.deployReady', exit: EXIT.OK, uid: 'x', ref: o.ref, aliases: [] }) },
  });
  const r = await step(w, ['renew-token', '--target', 'preview']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.renewNotNeeded']);
  assert.deepEqual(deployed, []);
});

test('a state written before the app step reads its tokens mark as app', async () => {
  const passed = { passedAt: '2026-11-20T10:00:00.000Z', check: 'x' };
  const w = world({ files: { '.studio-setup/state.json': JSON.stringify(started({ steps: { tokens: passed } })) } });
  assert.deepEqual(w.state().steps, { app: passed });
});

// ── app: the merge review's cases ───────────────────────────────────────────────────────────────────────────────

const OLD_APPS = { owner: 'pelda-owner', ownerType: 'User', ownerId: 4242, read: { id: 6001, slug: 'pelda-site-read-old' }, write: { id: 6002, slug: 'pelda-studio-write-old' } };
const settingsOf = (slug) => `https://github.com/settings/apps/${slug}`;
const redeployCounter = () => {
  const calls = [];
  return { calls, redeployAndPrune: async (_c, o) => (calls.push(o), { ok: true, key: 'setup.redeployed', exit: EXIT.OK, removed: 1 }) };
};

test('app: makeApp gets the role, the content repo and branch, the owner, the site id and the Production home', async () => {
  const maker = appMaker();
  await step(world({ vercel: vercelStore([BLOB_ROW]), state: appStarted(), deps: { makeApp: maker.makeApp } }), ['app']);
  for (const [i, role] of ['read', 'write'].entries()) {
    const o = maker.opts[i];
    assert.deepEqual(
      { role: o.role, repo: o.repo, branch: o.branch, homeUrl: o.homeUrl, owner: o.owner, siteId: o.siteId, open: o.open },
      { role, repo: CONTENT, branch: 'main', homeUrl: `https://${PROD}`, owner: { login: 'pelda-owner', id: 4242, type: 'User' }, siteId: 'pelda', open: null },
    );
  }
});

test('app --open system opens each start page; --open claude and no flag open none; a failed opener is one line', async () => {
  for (const [flags, want] of [[['--open', 'system'], 2], [['--open', 'claude'], 0], [[], 0]]) {
    const opened = [];
    const w = world({ vercel: vercelStore([BLOB_ROW]), state: appStarted(), deps: { makeApp: appMaker().makeApp, open: async (url) => (opened.push(url), { ok: true }) } });
    const r = await step(w, ['app', ...flags]);
    assert.equal(r.key, 'setup.appOk');
    assert.equal(opened.length, want, flags.join(' ') || 'no flag');
  }
  const w = world({ vercel: vercelStore([BLOB_ROW]), state: appStarted(), deps: { makeApp: appMaker().makeApp, open: async () => ({ ok: false, key: 'setup.openerFailed' }) } });
  const r = await step(w, ['app', '--open', 'system']);
  assert.equal(r.key, 'setup.appOk');
  assert.equal(r.lines.filter((l) => l === msg('openerFailed', {}, 'hu', 'setup')).length, 2);
});

test('main hands each line to onLine at once: the start page is out before the App is made', async () => {
  const got = [];
  const inner = appMaker();
  let outBeforeReturn = null;
  const makeApp = async (o) => {
    const made = await inner.makeApp(o);
    outBeforeReturn ??= got.some((l) => l.includes('/start/read'));
    return made;
  };
  const w = world({ vercel: vercelStore([BLOB_ROW]), state: appStarted(), deps: { makeApp } });
  const r = await main(['app'], w.deps, { onLine: (l) => got.push(l) });
  assert.equal(r.code, EXIT.OK);
  assert.equal(outBeforeReturn, true);
  assert.deepEqual(got, r.lines.slice(0, got.length), 'the same lines, in the same order');
});

test('app: an App recorded by an earlier run but never written is named for deletion, and only that role is made', async () => {
  const vercel = vercelStore([BLOB_ROW, ...APP_SITE_ROWS.filter((x) => x.target[0] === 'production')]);
  const maker = appMaker();
  const w = world({ vercel, state: appStarted({ ids: { ...IDS, siteId: 'pelda', githubApp: OLD_APPS } }), deps: { makeApp: maker.makeApp } });
  const r = await step(w, ['app']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.appOk']);
  assert.deepEqual(maker.calls, ['write']);
  const orphan = r.lines.indexOf(msg('appOrphaned', { url: settingsOf('pelda-studio-write-old') }, 'hu', 'setup'));
  assert.ok(orphan >= 0 && orphan < r.lines.findIndex((l) => l.includes('/start/write')), 'named before the new one is made');
  assert.equal(w.state().ids.githubApp.write.slug, 'pelda-studio-write-7002');
});

test('app --replace: a role whose rows exist is made again, both branches rebuilt, the old App named after the rebuild', async () => {
  for (const [which, roles] of [['write', ['write']], ['read', ['read']], ['both', ['read', 'write']]]) {
    const vercel = vercelStore([BLOB_ROW, ...APP_SITE_ROWS]);
    const maker = appMaker({ ids: { read: 8001, write: 8002 } });
    const r1 = redeployCounter();
    const order = [];
    const w = world({
      vercel,
      state: appStarted({ ids: { ...IDS, siteId: 'pelda', githubApp: OLD_APPS } }),
      deps: { makeApp: maker.makeApp },
      overrides: { redeployAndPrune: async (c, o) => (order.push('redeploy'), r1.redeployAndPrune(c, o)) },
    });
    const r = await step(w, ['app', '--replace', which]);
    assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.appOk'], which);
    assert.deepEqual(maker.calls, roles, which);
    assert.equal(r1.calls.length, 1, `${which}: one rebuild of both branches`);
    for (const role of ['read', 'write']) {
      const target = role === 'read' ? 'production' : 'preview';
      const idRow = vercel.rows.find((x) => x.key === 'STUDIO_CONTENT_GITHUB_APP_ID' && x.target[0] === target);
      assert.equal(idRow.value, roles.includes(role) ? String(role === 'read' ? 8001 : 8002) : 'v', `${which} ${role}`);
      const line = msg('appReplaced', { url: settingsOf(OLD_APPS[role].slug) }, 'hu', 'setup');
      assert.equal(r.lines.includes(line), roles.includes(role), `${which}: old ${role} named`);
      assert.ok(!r.lines.some((l) => l.startsWith(msg('appOrphaned', { url: '' }, 'hu', 'setup').slice(0, 20))), `${which}: the live App is not called a leftover`);
    }
    const lastStart = Math.max(...r.lines.map((l, i) => (l.includes('/start/') ? i : -1)));
    const firstOrphan = r.lines.findIndex((l) => l.startsWith(msg('appReplaced', { url: '' }, 'hu', 'setup').slice(0, 20)));
    assert.ok(firstOrphan > lastStart, `${which}: the old App is named only after the new one is live`);
    assert.equal(w.state().appReplace, undefined, `${which}: the replace is finished`);
  }
  const bad = await step(world({ state: appStarted() }), ['app', '--replace', 'other']);
  assert.equal(bad.exit, EXIT.USAGE);
});

test('app --replace (round 2): a failed rebuild is finished by the next plain run, which names the old App', async () => {
  const vercel = vercelStore([BLOB_ROW, ...APP_SITE_ROWS]);
  let fail = true;
  const rebuilt = [];
  const maker = appMaker({ ids: { read: 8001, write: 8002 } });
  const overrides = {
    redeployAndPrune: async (_c, o) => {
      rebuilt.push(o);
      return fail ? { ok: false, key: 'setup.deployFailed', exit: EXIT.FAILED } : { ok: true, key: 'setup.redeployed', exit: EXIT.OK, removed: 1 };
    },
  };
  const w = world({ vercel, state: appStarted({ ids: { ...IDS, siteId: 'pelda', githubApp: OLD_APPS } }), deps: { makeApp: maker.makeApp }, overrides });
  const first = await step(w, ['app', '--replace', 'read']);
  assert.deepEqual([first.exit, first.key], [EXIT.FAILED, 'setup.deployFailed']);
  const named = msg('appReplaced', { url: settingsOf(OLD_APPS.read.slug) }, 'hu', 'setup');
  assert.ok(!first.lines.includes(named), 'not named while the site still runs on it');
  assert.deepEqual(w.state().appReplace, { roles: [], orphans: [OLD_APPS.read.slug] });
  const check = await step(w, ['app', '--check']);
  assert.deepEqual([check.exit, check.key], [EXIT.FAILED, 'setup.appReplaceUnfinished']);
  fail = false;
  const again = await step(w, ['app']);
  assert.deepEqual([again.exit, again.key], [EXIT.OK, 'setup.appOk']);
  assert.ok(again.lines.includes(named), 'the old read App is named after the rebuild');
  assert.equal(rebuilt.length, 2);
  assert.deepEqual(maker.calls, ['read'], 'no App made again');
  assert.equal(w.state().appReplace, undefined);
  assert.deepEqual([(await step(w, ['app', '--check'])).key], ['setup.appOk']);
});

test('app --replace both (round 2): a failed write App leaves the replace open; the plain re-run makes it and names every old App', async () => {
  const vercel = vercelStore([BLOB_ROW, ...APP_SITE_ROWS]);
  const rebuilt = redeployCounter();
  let failWrite = true;
  const inner = appMaker({ ids: { read: 8001, write: 8002 } });
  const makeApp = async (o) => {
    if (o.role === 'write' && failWrite) {
      // as the real one: the App exists (recorded), then the installation wait times out
      o.onCreated({ id: 8100, slug: 'pelda-studio-write-8100' });
      throw new AppStepError('setup.appInstallTimeout');
    }
    return inner.makeApp(o);
  };
  const w = world({ vercel, state: appStarted({ ids: { ...IDS, siteId: 'pelda', githubApp: OLD_APPS } }), deps: { makeApp }, overrides: { redeployAndPrune: rebuilt.redeployAndPrune } });
  const first = await step(w, ['app', '--replace', 'both']);
  assert.deepEqual([first.exit, first.key], [EXIT.FAILED, 'setup.appInstallTimeout']);
  assert.equal(rebuilt.calls.length, 0);
  assert.deepEqual(w.state().appReplace, { roles: ['write'], orphans: [OLD_APPS.read.slug, OLD_APPS.write.slug] });
  assert.deepEqual([(await step(w, ['app', '--check'])).key], ['setup.appReplaceUnfinished']);
  failWrite = false;
  const again = await step(w, ['app']);
  assert.deepEqual([again.exit, again.key], [EXIT.OK, 'setup.appOk']);
  assert.deepEqual(inner.calls, ['read', 'write'], 'the read App is not made again');
  assert.equal(rebuilt.calls.length, 1);
  for (const slug of [OLD_APPS.read.slug, OLD_APPS.write.slug, 'pelda-studio-write-8100']) {
    assert.ok(again.lines.includes(msg('appReplaced', { url: settingsOf(slug) }, 'hu', 'setup')), slug);
  }
  const idRow = vercel.rows.find((x) => x.key === 'STUDIO_CONTENT_GITHUB_APP_ID' && x.target[0] === 'preview');
  assert.equal(idRow.value, '8002');
  assert.equal(w.state().appReplace, undefined);
});

test('app --replace (round 2): with no record of the old App, the owner\'s Apps page is named after the rebuild', async () => {
  const vercel = vercelStore([BLOB_ROW, ...APP_SITE_ROWS]);
  const { read, ...noRead } = OLD_APPS;
  const w = world({ vercel, state: appStarted({ ids: { ...IDS, siteId: 'pelda', githubApp: noRead } }), deps: { makeApp: appMaker().makeApp }, overrides: { redeployAndPrune: redeployCounter().redeployAndPrune } });
  const r = await step(w, ['app', '--replace', 'read']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.appOk']);
  assert.ok(r.lines.includes(msg('appReplacedUnknown', { url: 'https://github.com/settings/apps' }, 'hu', 'setup')));
  assert.equal(w.state().appReplace, undefined);
});

test('app (round 2): an older site whose PAT rows went but whose removal then failed loses its expiry warning on the re-run', async () => {
  const vercel = vercelStore();
  let failRemove = true;
  const overrides = {
    removeRows: async (c, names) => {
      const r = await vercelModule.removeRows(c, names);
      return failRemove ? { ok: false, key: 'setup.envRowNotRemoved', exit: EXIT.FAILED } : r;
    },
    redeployAndPrune: redeployCounter().redeployAndPrune,
  };
  const w = world({ vercel, state: appStarted({ tokenExpiry: '2027-06-30' }), deps: { makeApp: appMaker().makeApp }, overrides });
  const first = await step(w, ['app']);
  assert.deepEqual([first.exit, first.key], [EXIT.FAILED, 'setup.envRowNotRemoved']);
  assert.ok(!vercel.rows.some((x) => x.key === 'STUDIO_CONTENT_GITHUB_TOKEN'), 'the rows went before the read-back failed');
  failRemove = false;
  const again = await step(w, ['app']);
  assert.deepEqual([again.exit, again.key], [EXIT.OK, 'setup.appOk']);
  assert.equal(w.state().tokenExpiry, undefined);
  assert.equal(w.state().appMove, undefined);
});

test('credentialFindings (round 2): a PAT row only for Development is not a second credential of a deployment', async () => {
  const dev = { key: 'STUDIO_CONTENT_GITHUB_TOKEN', target: ['development'], gitBranch: null, type: 'sensitive', value: 'x' };
  const ok = await step(world({ state: appStarted(), vercel: vercelStore([BLOB_ROW, ...APP_SITE_ROWS, dev]) }), ['app', '--check']);
  assert.deepEqual([ok.exit, ok.key], [EXIT.OK, 'setup.appOk']);
  const prod = { ...dev, target: ['production', 'development'] };
  const mixed = await step(world({ state: appStarted(), vercel: vercelStore([BLOB_ROW, ...APP_SITE_ROWS, prod]) }), ['app', '--check']);
  assert.deepEqual([mixed.exit, mixed.key], [EXIT.FAILED, 'setup.appMoveUnfinished']);
});

test('app: an older site whose redeploy failed after the PAT rows went is finished by the next run', async () => {
  const vercel = vercelStore();
  let fail = true;
  const rebuilt = [];
  const maker = appMaker();
  const deps = { makeApp: maker.makeApp };
  const overrides = {
    redeployAndPrune: async (_c, o) => {
      rebuilt.push(o);
      return fail ? { ok: false, key: 'setup.deployFailed', exit: EXIT.FAILED } : { ok: true, key: 'setup.redeployed', exit: EXIT.OK, removed: 1 };
    },
  };
  const w = world({ vercel, state: appStarted({ tokenExpiry: '2027-06-30' }), deps, overrides });
  const first = await step(w, ['app']);
  assert.deepEqual([first.exit, first.key], [EXIT.FAILED, 'setup.deployFailed']);
  assert.ok(!vercel.rows.some((x) => x.key === 'STUDIO_CONTENT_GITHUB_TOKEN'));
  assert.equal(w.state().appMove, 'pending');
  const revoke = msg('appRevokeTokens', { url: 'https://github.com/settings/personal-access-tokens' }, 'hu', 'setup');
  assert.ok(!first.lines.includes(revoke));
  const check = await step(w, ['app', '--check']);
  assert.deepEqual([check.exit, check.key], [EXIT.FAILED, 'setup.appMoveNotRedeployed']);
  fail = false;
  const again = await step(w, ['app']);
  assert.deepEqual([again.exit, again.key], [EXIT.OK, 'setup.appOk']);
  assert.ok(again.lines.includes(revoke), 'the person is told to revoke the old tokens');
  assert.equal(rebuilt.length, 2);
  assert.equal(w.state().appMove, undefined);
  assert.deepEqual(maker.calls, ['read', 'write'], 'no App made again');
});

test('app: an older site whose PAT rows could not be removed keeps them, and the next run finishes the move', async () => {
  const vercel = vercelStore();
  let failRemove = true;
  const rebuilt = redeployCounter();
  const overrides = {
    removeRows: async (c, names) => (failRemove ? { ok: false, key: 'setup.envRowNotRemoved', exit: EXIT.FAILED } : vercelModule.removeRows(c, names)),
    redeployAndPrune: rebuilt.redeployAndPrune,
  };
  const maker = appMaker();
  const w = world({ vercel, state: appStarted(), deps: { makeApp: maker.makeApp }, overrides });
  const first = await step(w, ['app']);
  assert.deepEqual([first.exit, first.key], [EXIT.FAILED, 'setup.envRowNotRemoved']);
  assert.equal(vercel.rows.filter((x) => x.key === 'STUDIO_CONTENT_GITHUB_TOKEN').length, 2);
  assert.equal(rebuilt.calls.length, 0);
  failRemove = false;
  const again = await step(w, ['app']);
  assert.deepEqual([again.exit, again.key], [EXIT.OK, 'setup.appOk']);
  assert.ok(!vercel.rows.some((x) => x.key === 'STUDIO_CONTENT_GITHUB_TOKEN'));
  assert.equal(rebuilt.calls.length, 1);
  assert.deepEqual(maker.calls, ['read', 'write']);
});

test('app: on an older site a failed write App leaves the tokens running: no App row, no removal, no rebuild', async () => {
  const vercel = vercelStore();
  const rebuilt = redeployCounter();
  const w = world({ vercel, state: appStarted(), deps: { makeApp: appMaker({ fail: { write: new AppStepError('setup.appProbeFailed', { vars: { code: 'unexpected' } }) } }).makeApp }, overrides: { redeployAndPrune: rebuilt.redeployAndPrune } });
  const r = await step(w, ['app']);
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.appProbeFailed']);
  assert.equal(vercel.rows.filter((x) => x.key === 'STUDIO_CONTENT_GITHUB_TOKEN').length, 2);
  assert.ok(!vercel.rows.some((x) => x.key.startsWith('STUDIO_CONTENT_GITHUB_APP') || x.key === 'STUDIO_OWN_LINE'));
  assert.equal(rebuilt.calls.length, 0);
  assert.equal(w.state().appMove, undefined);
});

test('probeFinding: on an App site an unusable credential is the App\'s, named with the role to replace', () => {
  for (const [target, role] of [['production', 'read'], ['preview', 'write']]) {
    assert.deepEqual(probeFinding(target, { probe: 'fail', code: 'app_permission' }, 'apps'), { key: 'setup.appWrongPermission', vars: { target, role } });
    for (const code of ['token_invalid', 'no_read']) {
      assert.deepEqual(probeFinding(target, { probe: 'fail', code }, 'apps'), { key: 'setup.appUnusable', vars: { target, code, role } });
      assert.equal(probeFinding(target, { probe: 'fail', code }, 'pat').key, 'setup.tokenUnusable');
    }
    assert.equal(probeFinding(target, { probe: 'pass', code: 'permission' }, 'apps'), null);
  }
});

test('env check on an App site: the other role\'s App and an uninstalled App are named with app --replace', async () => {
  const appSite = () => vercelStore([BLOB_ROW, ...APP_SITE_ROWS]);
  const swapped = ghWorld({ probe: { [PROD]: { probe: 'fail', code: 'app_permission' }, [DEV]: { probe: 'pass', code: 'stale_head' } } });
  const a = await step(world({ state: appStarted(), gh: swapped, vercel: appSite() }), ['env']);
  assert.deepEqual([a.exit, a.key], [EXIT.FAILED, 'setup.appWrongPermission']);
  assert.match(a.text, /app --replace read/);
  const gone = ghWorld({ probe: { [PROD]: { probe: 'pass', code: 'permission' }, [DEV]: { probe: 'fail', code: 'no_read' } } });
  const b = await step(world({ state: appStarted(), gh: gone, vercel: appSite() }), ['env']);
  assert.deepEqual([b.exit, b.key], [EXIT.FAILED, 'setup.appUnusable']);
  assert.match(b.text, /app --replace write/);
});

test('credentialFindings: a doubled row, and a PAT row on both targets beside the Apps, are named', async () => {
  const doubled = await step(world({ state: appStarted(), vercel: vercelStore([BLOB_ROW, ...APP_SITE_ROWS, appRow('STUDIO_OWN_LINE', 'production', 'encrypted', 'true')]) }), ['app', '--check']);
  assert.deepEqual([doubled.exit, doubled.key], [EXIT.FAILED, 'setup.envRowDuplicated']);
  const wide = { key: 'STUDIO_CONTENT_GITHUB_TOKEN', target: ['production', 'preview'], gitBranch: null, type: 'sensitive', value: 'x' };
  const mixed = await step(world({ state: appStarted(), vercel: vercelStore([BLOB_ROW, ...APP_SITE_ROWS, wide]) }), ['app', '--check']);
  assert.deepEqual([mixed.exit, mixed.key], [EXIT.FAILED, 'setup.appMoveUnfinished']);
});

// ── env (C2.6) ──────────────────────────────────────────────────────────────────────────────────────────────────

const posted = (vercel) => vercel.calls.filter((c) => c.input !== undefined).map((c) => JSON.parse(c.input));

test('env: rows sent on stdin, redeploy, both hooks with the same webhook secret, and both probes pass', async () => {
  const vercel = vercelStore();
  const gh = ghWorld();
  let redeployed = 0;
  const w = world({ state: started(), vercel, gh, overrides: { redeployAndPrune: async () => ((redeployed += 1), { ok: true, key: 'setup.redeployed', exit: EXIT.OK }) } });
  const r = await step(w, ['env']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.envOk']);
  const names = posted(vercel).map((b) => b.key);
  for (const n of ['STUDIO_TAR_WEBHOOK_SECRET', 'STUDIO_SESSION_SECRET', 'STUDIO_OAUTH_SIGNING_SECRET', 'STUDIO_CONTENT_BACKEND', 'STUDIO_ENABLED']) assert.ok(names.includes(n), n);
  assert.ok(!names.includes('STUDIO_CONTENT_GITHUB_TOKEN') && !names.includes('BLOB_READ_WRITE_TOKEN'), 'the walk never writes a token or Blob row');
  // studio-auto-connect 8.5: the audience is pinned on the own-Vercel line, to the Studio's own dev alias.
  assert.equal(vercel.value('STUDIO_PUBLIC_ORIGIN', 'preview'), `https://${DEV}`);
  assert.equal(redeployed, 1);
  const webhook = vercel.value('STUDIO_TAR_WEBHOOK_SECRET', 'production');
  assert.equal(vercel.value('STUDIO_TAR_WEBHOOK_SECRET', 'preview'), webhook);
  assert.equal(gh.hooks.length, 2);
  assert.deepEqual(gh.hooks.map((h) => new URL(h.url).host).sort(), [DEV, PROD].sort());
  for (const h of gh.hooks) assert.equal(h.secret, webhook);
  const secrets = vercel.rows.filter((x) => x.type === 'sensitive').map((x) => x.value);
  for (const c of [...vercel.calls, ...gh.calls]) for (const s of secrets) assert.ok(!c.args.some((a) => a.includes(s)), 'no secret in an argument');
  for (const s of secrets) assert.ok(!r.lines.join('\n').includes(s), 'no secret in the output');
  assert.ok(w.state().steps.env);
});

test('env retry: only the webhook secret is regenerated; the session and OAuth rows are left alone', async () => {
  const vercel = vercelStore();
  const gh = ghWorld();
  const w = world({ state: started(), vercel, gh });
  await step(w, ['env']);
  const before = { session: vercel.value('STUDIO_SESSION_SECRET', 'preview'), oauth: vercel.value('STUDIO_OAUTH_SIGNING_SECRET', 'preview'), webhook: vercel.value('STUDIO_TAR_WEBHOOK_SECRET', 'production') };
  const sent = vercel.calls.length;
  const r = await step(w, ['env']);
  assert.equal(r.exit, EXIT.OK);
  const second = vercel.calls.slice(sent).filter((c) => c.input !== undefined).map((c) => JSON.parse(c.input).key);
  assert.ok(!second.includes('STUDIO_SESSION_SECRET') && !second.includes('STUDIO_OAUTH_SIGNING_SECRET'));
  assert.ok(second.includes('STUDIO_TAR_WEBHOOK_SECRET'));
  assert.equal(vercel.value('STUDIO_SESSION_SECRET', 'preview'), before.session);
  assert.equal(vercel.value('STUDIO_OAUTH_SIGNING_SECRET', 'preview'), before.oauth);
  assert.notEqual(vercel.value('STUDIO_TAR_WEBHOOK_SECRET', 'production'), before.webhook);
  assert.equal(gh.hooks.length, 2, 'hooks are patched by URL, never added twice');
  for (const h of gh.hooks) assert.equal(h.secret, vercel.value('STUDIO_TAR_WEBHOOK_SECRET', 'production'));
});

test('env: a session row that is not Sensitive is regenerated on a retry', async () => {
  const vercel = vercelStore([...PERSON_ROWS, { key: 'STUDIO_SESSION_SECRET', target: ['preview'], gitBranch: 'dev', type: 'encrypted', value: 'old' }]);
  await step(world({ state: started(), vercel }), ['env']);
  assert.notEqual(vercel.value('STUDIO_SESSION_SECRET', 'preview'), 'old');
  assert.equal(vercel.rows.find((r) => r.key === 'STUDIO_SESSION_SECRET').type, 'sensitive');
});

test('env check: every run sends a fresh ping per hook and reads that delivery by its 19-digit id', async () => {
  const gh = ghWorld();
  const w = world({ state: started(), gh });
  await step(w, ['env']);
  const pings = () => gh.calls.filter((c) => c.args.join(' ').endsWith('/pings')).length;
  const reads = () => gh.calls.filter((c) => /deliveries\/\d{19}$/.test(c.args.join(' '))).length;
  const [p0, d0] = [pings(), reads()];
  assert.equal((await step(w, ['env', '--check'])).exit, EXIT.OK);
  assert.equal(pings() - p0, 2);
  assert.equal(reads() - d0, 2);
  const last = gh.calls.filter((c) => /deliveries\/\d{19}$/.test(c.args.join(' '))).at(-1).args.join(' ');
  assert.ok(last.endsWith(String(BIG + BigInt(pings()))), 'the newest delivery id, unrounded');
});

test('env check: swapped tokens fail naming the Production token row', async () => {
  const gh = ghWorld({ probe: { [PROD]: { probe: 'fail', code: 'stale_head' }, [DEV]: { probe: 'fail', code: 'permission' } } });
  const r = await step(world({ state: started(), gh }), ['env']);
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.writeTokenOnProduction']);
  assert.match(r.text, new RegExp(msg('readTokenOnPreview', {}, 'hu', 'setup').slice(0, 30)));
});

test('env check: a revoked token fails at the head read and names its target', async () => {
  const gh = ghWorld({ probe: { [PROD]: { probe: 'fail', code: 'token_invalid' }, [DEV]: { probe: 'pass', code: 'stale_head' } } });
  const r = await step(world({ state: started(), gh }), ['env', '--lang', 'en']);
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.tokenUnusable']);
  assert.match(r.text, /production/);
});

test('env check: a missing required row fails with 1 and names the row', async () => {
  const vercel = vercelStore(PERSON_ROWS.filter((r) => r.key !== 'BLOB_READ_WRITE_TOKEN'));
  const r = await step(world({ state: started(), vercel }), ['env']);
  assert.equal(r.exit, EXIT.FAILED);
  assert.match(r.text, /BLOB_READ_WRITE_TOKEN/);
});

// ── seed and admin (D3) ─────────────────────────────────────────────────────────────────────────────────────────

test('seed spawns studio:admin --store-env with the gh token in the child environment only', async () => {
  const gh = ghWorld({ store: { 'content/oldal.json': { allapot: 'epul' } } });
  const w = world({ state: started(), gh });
  const r = await step(w, ['seed']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.seedOk']);
  assert.equal(w.admin.length, 1);
  const { args, env } = w.admin[0];
  assert.deepEqual(args, ['seed-content', '--store-env']);
  assert.deepEqual(env, { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: CONTENT, STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: GH_TOKEN });
  assert.ok(!args.some((a) => a.includes(GH_TOKEN)));
  assert.ok(!r.lines.join('\n').includes(GH_TOKEN));
  assert.ok(!readFileSync(join(w.root, '.studio-setup', 'state.json'), 'utf8').includes(GH_TOKEN));
});

test('seed: exit 4 alone never passes it', async () => {
  const w = world({ state: started(), deps: { studioAdmin: async () => ({ code: EXIT.REFUSED }) } });
  const r = await step(w, ['seed']);
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.storeNotSeeded']);
});

test('admin: first-admin --invite with the dev alias, then one active admin and the sign-in page', async () => {
  const descriptor = { id: 'pelda-muhely', firstAdmin: { email: 'owner@pelda-muhely.example', displayName: 'Példa Tulajdonos' } };
  const gh = ghWorld({ store: { 'content/editors.json': { schema: 1, editors: [{ role: 'admin', status: 'active', kind: 'human' }] } } });
  const urls = [];
  const w = world({ state: started(), gh, files: { 'berlo.json': JSON.stringify(descriptor) }, deps: { fetch: async (u) => (urls.push(u), { status: 200, text: '' }) } });
  const r = await step(w, ['admin']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.adminOk']);
  assert.deepEqual(w.admin[0].args, ['first-admin', '--invite', '--studio-host', DEV, '--email', 'owner@pelda-muhely.example', '--name', 'Példa Tulajdonos', '--store-env']);
  assert.equal(w.admin[0].env.STUDIO_CONTENT_GITHUB_TOKEN, GH_TOKEN);
  assert.deepEqual(urls, [`https://${DEV}/studio/belepes/`]);
  const invited = await step(world({ state: started(), files: { 'berlo.json': JSON.stringify(descriptor) }, gh: ghWorld({ store: { 'content/editors.json': { schema: 1, editors: [{ role: 'admin', status: 'invited' }] } } }) }), ['admin']);
  assert.deepEqual([invited.exit, invited.key], [EXIT.FAILED, 'setup.noActiveAdmin']);
  const noOpener = await step(world({ state: started(), files: { 'berlo.json': JSON.stringify(descriptor) }, deps: { studioAdmin: async () => ({ code: EXIT.FAILED }) } }), ['admin']);
  assert.deepEqual([noOpener.exit, noOpener.key], [EXIT.FAILED, 'setup.inviteNotOpened']);
});

test('connect and golive read the store through gh', async () => {
  const gh = ghWorld({ store: { 'content/oldal.json': { allapot: 'elo', elsoKapcsolat: '2026-11-20T10:00:00Z' } } });
  const files = { 'berlo.json': JSON.stringify({ id: 'pelda-muhely', displayName: 'Példa Műhely', siteHost: PROD }) };
  assert.equal((await step(world({ state: started(), gh }), ['connect'])).key, 'setup.connectOk');
  const live = world({ state: started(), gh, files, deps: { fetch: async () => ({ status: 200, text: '<html><title>Példa Műhely</title></html>' }) } });
  assert.equal((await step(live, ['golive'])).key, 'setup.goliveOk');
  const building = ghWorld({ store: { 'content/oldal.json': { allapot: 'epul' } } });
  assert.equal((await step(world({ state: started(), gh: building }), ['connect'])).key, 'setup.notConnected');
  assert.equal((await step(world({ state: started(), gh: building, files }), ['golive'])).key, 'setup.notLive');
});

test('resume and golive name the missing form mail settings only when a page carries a form', async () => {
  const page = (blocks) => ({ encoding: 'base64', content: Buffer.from(JSON.stringify({ blocks })).toString('base64') });
  const formGh = (blocks) => ghWorld({
    store: { 'content/oldal.json': { allapot: 'epul' } },
    routes: (line) => {
      if (line === `api repos/${CONTENT}/contents/content/pages?ref=main`) return { code: 0, stdout: JSON.stringify([{ name: 'kapcsolat.hu.json' }]) };
      if (line === `api repos/${CONTENT}/contents/content/pages/kapcsolat.hu.json?ref=main`) return { code: 0, stdout: JSON.stringify(page(blocks)) };
      return null;
    },
  });
  const form = [{ type: 'contact-section', props: { urlap: {} } }];
  const files = { 'berlo.json': JSON.stringify({ id: 'pelda-muhely', displayName: 'Példa Műhely', siteHost: PROD }) };
  const row = (key, target) => ({ key, target: [target], gitBranch: null, type: 'encrypted', value: 'x' });
  // one set for Production, one only for Preview (does not count), one absent
  const partial = () => vercelStore([...PERSON_ROWS, row('STUDIO_URLAP_CIMZETT', 'production'), row('STUDIO_URLAP_FELADO', 'preview')]);
  const missing = 'STUDIO_URLAP_RESEND_KEY, STUDIO_URLAP_FELADO';
  const noted = msg('formMailMissing', { names: missing }, 'hu', 'setup');

  for (const command of ['golive', 'resume']) {
    const r = await step(world({ state: started(), gh: formGh(form), vercel: partial(), files }), [command]);
    assert.ok(r.text.includes(noted), `${command}: ${r.text}`);
    const none = await step(world({ state: started(), gh: formGh([{ type: 'contact-section', props: {} }]), vercel: partial(), files }), [command]);
    assert.ok(!none.text.includes('STUDIO_URLAP_'), `${command}: no form, no note`);
    assert.deepEqual([none.exit, none.key], [r.exit, r.key], 'the note never changes the result');
  }
  const all = vercelStore([...PERSON_ROWS, ...['STUDIO_URLAP_RESEND_KEY', 'STUDIO_URLAP_CIMZETT', 'STUDIO_URLAP_FELADO'].map((k) => row(k, 'production'))]);
  const set = await step(world({ state: started(), gh: formGh(form), vercel: all, files }), ['golive']);
  assert.ok(!set.text.includes('STUDIO_URLAP_'), 'all set, no note');
});

test('the form note names the settings and block types the form itself reads', () => {
  const source = (rel) => readFileSync(join(import.meta.dirname, '..', '..', rel), 'utf8');
  const env = [...source('src/lib/urlap/kuldes.ts').matchAll(/export const URLAP_\w+_ENV = '(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual([...FORM_MAIL_ENV].sort(), env.sort());
  const types = /KAPCSOLAT_TIPUSOK[^=]*=\s*\[([^\]]*)\]/.exec(source('src/lib/urlap/mezok.ts'))[1];
  assert.deepEqual([...FORM_BLOCK_TYPES], [...types.matchAll(/'([\w-]+)'/g)].map((m) => m[1]));
});

// ── site (D5) ───────────────────────────────────────────────────────────────────────────────────────────────────

/** A fixture ownership file: its `tenant` list in the shapes the real one uses (plain files, `<folder>/**`). */
const OWNERSHIP = JSON.stringify({ core: ['src/lib/**'], tenant: ['src/tenant/**', 'messages/tenant/**', 'berlo.json', 'logo.svg', 'src/app/[locale]/(tenant)/**'] });

function tenantFiles({ sample = false, siteUrl = `https://${PROD}` } = {}) {
  return {
    'package.json': '{"type":"module"}',
    'ownership.json': OWNERSHIP,
    'berlo.json': JSON.stringify({ id: 'pelda-muhely', siteHost: PROD }),
    'src/tenant/identity.ts': `export const azonossag = { siteUrl: ${JSON.stringify(siteUrl)} } as const;\n`,
    'src/tenant/org.ts': `export const REGISTERED_DETAILS: { readonly phone: string } = { phone: ${JSON.stringify(sample ? 'MINTA: +36 1 234 5678' : '')} };\n`,
    'src/tenant/cikk-keret.ts': "export const cikkKeret = { kapcsolodo: { cim: '', linkek: [] as string[] }, cegLeiras: '' };\n",
  };
}

const HEAD = 'a'.repeat(40);
/** The pathspecs `site` stages and commits for `tenantFiles()`. */
const TENANT_SPECS = ':(literal)src/tenant :(literal)berlo.json';
const siteGit = () => gitWorld({ 'rev-parse HEAD': { code: 0, stdout: `${HEAD}\n` }, 'ls-remote origin refs/heads/main refs/heads/dev': { code: 0, stdout: `${HEAD}\trefs/heads/dev\n${HEAD}\trefs/heads/main\n` } });

test('site check: check:tenant members run as files; the tenant modules load by import() and hold no sample', async () => {
  const w = world({ state: started(), files: tenantFiles(), git: siteGit() });
  const r = await step(w, ['site', '--check']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.siteOk']);
  assert.deepEqual(w.core.map((c) => c[0]), BERLO_CHECKS.map((c) => c[0]));
  const s = await step(world({ state: started(), files: tenantFiles({ sample: true }), git: siteGit() }), ['site', '--check']);
  assert.deepEqual([s.exit, s.key], [EXIT.FAILED, 'setup.sampleLeft']);
  assert.match(s.text, /org\.ts/);
  const host = await step(world({ state: started(), files: tenantFiles({ siteUrl: 'https://www.pelda.hu' }), git: siteGit() }), ['site', '--check']);
  assert.equal(host.key, 'setup.siteUrlHostWrong');
});

test('site: the descriptor is built, validated and rendered with --felulir, then pushed to main and dev', async () => {
  const git = siteGit();
  const files = { ...tenantFiles(), 'berlo.json': '{"id":"pelda"}' };
  const project = async () => ({ region: 'fra1', protectionOff: true });
  const w = world({ state: started({ ids: { ...IDS, vercelTeam: 'pelda-scope' } }), files, git, overrides: { readProject: project } });
  const r = await step(w, [
    'site', '--display-name', 'Példa Műhely', '--legal-name', 'Példa Műhely Kft.', '--contact-email', 'info@pelda-muhely.example',
    '--phone', 'none', '--tax-number', 'none', '--admin-email', 'owner@pelda-muhely.example', '--admin-name', 'Példa Tulajdonos',
  ]);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.siteOk']);
  const d = JSON.parse(readFileSync(join(w.root, 'berlo.json'), 'utf8'));
  assert.equal(d.studioHost, DEV);
  assert.equal(d.org.phone, null);
  assert.deepEqual(w.core[0], ['scripts/berlo/init.mjs', '--leiro', 'berlo.json', '--cel', '.', '--felulir']);
  assert.equal(w.core[1][0], 'scripts/berlo/arculat.mjs');
  assert.ok(git.calls.includes('push origin main') && git.calls.includes('push origin main:refs/heads/dev'));
  assert.equal(w.state().ids.siteId, 'pelda-muhely');
  const bad = await step(world({ state: started(), files, git: siteGit(), overrides: { readProject: project } }), [
    'site', '--display-name', 'Példa', '--legal-name', 'Példa Kft.', '--contact-email', 'nope', '--phone', 'none', '--tax-number', 'none',
    '--admin-email', 'owner@pelda.example', '--admin-name', 'P',
  ]);
  assert.deepEqual([bad.exit, bad.key], [EXIT.USAGE, 'setup.descriptorInvalid']);
  assert.match(bad.text, /org\.contactEmail/);
});

// ── renew and rotate (D2) ───────────────────────────────────────────────────────────────────────────────────────

test('renew-token: that branch redeployed and its hook pinged; on pass, revoke the old token', async () => {
  const gh = ghWorld();
  const w = world({ state: started(), gh });
  await step(w, ['env']);
  const deployed = [];
  w.deps.vercel.deployBranch = async (_c, { ref }) => (deployed.push(ref), { ok: true, key: 'setup.deployReady', exit: EXIT.OK, uid: `dpl_${ref}`, ref, aliases: [] });
  const r = await step(w, ['renew-token', '--target', 'preview', '--token-expiry', '2027-12-01']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.tokenRenewed']);
  assert.deepEqual(deployed, ['dev']);
  assert.equal(w.state().tokenExpiry, '2027-12-01');
  gh.deliveries.clear();
  const swapped = ghWorld({ probe: { [PROD]: { probe: 'fail', code: 'stale_head' }, [DEV]: { probe: 'pass', code: 'stale_head' } } });
  const w2 = world({ state: started(), gh: swapped });
  await step(w2, ['env']);
  const p = await step(w2, ['renew-token', '--target', 'production']);
  assert.deepEqual([p.exit, p.key], [EXIT.FAILED, 'setup.writeTokenOnProduction']);
  assert.equal((await step(w2, ['renew-token'])).key, 'setup.flagMissing');
});

test('rotate session: only the session row is regenerated, on stdin, and the Studio redeployed', async () => {
  const vercel = vercelStore();
  const w = world({ state: started(), vercel });
  await step(w, ['env']);
  const before = { session: vercel.value('STUDIO_SESSION_SECRET', 'preview'), oauth: vercel.value('STUDIO_OAUTH_SIGNING_SECRET', 'preview'), webhook: vercel.value('STUDIO_TAR_WEBHOOK_SECRET', 'preview') };
  const sent = vercel.calls.length;
  const r = await step(w, ['rotate', '--secret', 'session']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.sessionRotated']);
  assert.deepEqual(vercel.calls.slice(sent).filter((c) => c.input !== undefined).map((c) => JSON.parse(c.input).key), ['STUDIO_SESSION_SECRET']);
  assert.notEqual(vercel.value('STUDIO_SESSION_SECRET', 'preview'), before.session);
  assert.equal(vercel.value('STUDIO_OAUTH_SIGNING_SECRET', 'preview'), before.oauth);
  assert.equal(vercel.value('STUDIO_TAR_WEBHOOK_SECRET', 'preview'), before.webhook);
});

test('rotate webhook: row, redeploy, hook patch, then the ping, with one new secret on both ends', async () => {
  const vercel = vercelStore();
  const gh = ghWorld();
  const order = [];
  const w = world({ state: started(), vercel, gh });
  await step(w, ['env']);
  const old = vercel.value('STUDIO_TAR_WEBHOOK_SECRET', 'production');
  w.deps.vercel.redeployAndPrune = async () => (order.push('redeploy'), { ok: true, key: 'setup.redeployed', exit: EXIT.OK });
  const ghCalls = gh.calls.length;
  const r = await step(w, ['rotate', '--secret', 'webhook']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.webhookRotated']);
  const now = vercel.value('STUDIO_TAR_WEBHOOK_SECRET', 'production');
  assert.notEqual(now, old);
  assert.equal(vercel.value('STUDIO_TAR_WEBHOOK_SECRET', 'preview'), now);
  for (const h of gh.hooks) assert.equal(h.secret, now);
  const later = gh.calls.slice(ghCalls).map((c) => c.args.join(' '));
  const patch = later.findIndex((l) => l.includes('-X PATCH'));
  const ping = later.findIndex((l) => l.endsWith('/pings'));
  assert.ok(order.length === 1 && patch >= 0 && ping > patch, 'redeploy, then patch, then ping');
});

// ── the start warning and resume ────────────────────────────────────────────────────────────────────────────────

test('every start warns when the recorded token expiry is within 14 days', async () => {
  const r = await step(world({ state: started({ tokenExpiry: '2026-11-30' }) }), ['app', '--check']);
  assert.ok(r.lines.includes(msg('tokenExpirySoon', { date: '2026-11-30' }, 'hu', 'setup')));
  const far = await step(world({ state: started({ tokenExpiry: '2027-06-30' }) }), ['app', '--check']);
  assert.ok(!far.lines.some((l) => l.includes('2027-06-30')));
});

test('resume re-runs every passed check and restarts at the first that fails', async () => {
  const passed = { passedAt: '2026-11-20T10:00:00.000Z', check: 'x' };
  const w = world({
    gh: ghWorld({ login: false }),
    state: started({ answers: { business: false, paid: false, plan: 'hobby' }, steps: { prereq: passed, signin: passed } }),
    files: { 'fixture-settings.json': JSON.stringify({ permissions: { deny: DENY } }) },
  });
  const r = await step(w, ['resume']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.resumeAt']);
  assert.ok(r.text.includes('signin'));
  assert.deepEqual(Object.keys(w.state().steps), ['prereq']);
});

// ── group 13: the merge review's findings ───────────────────────────────────────────────────────────────────────

const SITE_ARGS = [
  'site', '--display-name', 'Példa Műhely', '--legal-name', 'Példa Műhely Kft.', '--contact-email', 'info@pelda-muhely.example',
  '--phone', 'none', '--tax-number', 'none', '--admin-email', 'owner@pelda-muhely.example', '--admin-name', 'Példa Tulajdonos',
];
const PROJECT_OK = { readProject: async () => ({ region: 'fra1', protectionOff: true }) };
const ORIGIN = 'https://github.com/upstream-org/studio-core.git';
const NOREPLY_EMAIL = `4242+${OWNER}@users.noreply.github.com`;
const ok = (o) => ({ code: 0, stdout: typeof o === 'string' ? o : JSON.stringify(o), stderr: '' });
const notFound = { code: 1, stdout: '', stderr: 'gh: Not Found (HTTP 404)' };

/** Every file under `dir`, recursively. */
function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]));
}

test('13.1: the deny-merge backup of an existing settings file lands under .studio-setup/, never beside it', async () => {
  const w = world({ files: { '.claude/settings.local.json': '{"permissions":{"allow":["Bash(ls:*)"]}}' } });
  w.deps.settingsPath = join(w.root, '.claude', 'settings.local.json');
  assert.equal((await step(w, PREREQ)).exit, EXIT.OK);
  assert.deepEqual(readdirSync(join(w.root, '.claude')), ['settings.local.json'], 'no backup in .claude/');
  const backups = readdirSync(join(w.root, '.studio-setup')).filter((n) => n.startsWith('settings.local.json.bak-'));
  assert.equal(backups.length, 1);
});

test('13.1: site stages only the tenant files and berlo.json, never .claude/ and never git add -A alone', async () => {
  const g = gitWorld({
    'rev-parse HEAD': { code: 0, stdout: `${HEAD}\n` },
    'ls-remote origin refs/heads/main refs/heads/dev': { code: 0, stdout: `${HEAD}\trefs/heads/dev\n${HEAD}\trefs/heads/main\n` },
    'ls-files -z --cached --others --exclude-standard -- :(literal)src/tenant :(literal)berlo.json :(literal)src/app/[locale]/(tenant)': { code: 0, stdout: 'src/tenant/org.ts\0berlo.json\0src/app/[locale]/(tenant)/extra/page.tsx\0' },
    'diff --cached --name-only -z -- :(literal)src/tenant/org.ts :(literal)berlo.json :(literal)src/app/[locale]/(tenant)/extra/page.tsx': { code: 0, stdout: 'src/tenant/org.ts\0berlo.json\0src/app/[locale]/(tenant)/extra/page.tsx\0' },
  });
  const files = {
    ...tenantFiles(),
    'berlo.json': '{"id":"pelda"}',
    'src/app/[locale]/(tenant)/extra/page.tsx': 'export default function P() { return null; }\n',
    '.claude/settings.local.json': '{"permissions":{"deny":["Bash(x:*)"]}}',
    '.claude/settings.local.json.bak-2026-11-01T00-00-00-000Z': '{}',
  };
  const w = world({ state: started(), files, git: g, overrides: PROJECT_OK });
  const r = await step(w, SITE_ARGS);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.siteOk']);
  const adds = g.calls.filter((c) => c.startsWith('add'));
  assert.deepEqual(adds, ['add -A -- :(literal)src/tenant/org.ts :(literal)berlo.json :(literal)src/app/[locale]/(tenant)/extra/page.tsx']);
  assert.ok(!g.calls.some((c) => c.includes('.claude')), 'no path under .claude/ is staged');
  assert.ok(g.calls.includes('commit -m Render the site from its descriptor -- :(literal)src/tenant/org.ts :(literal)berlo.json :(literal)src/app/[locale]/(tenant)/extra/page.tsx'));
});

/** A real `git` in `root` (no global or system config, and no per-user ignore file such as `~/.config/git/ignore`), with the pushes and the remote read stubbed. */
function realGit(root) {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.excludesFile', GIT_CONFIG_VALUE_0: '/dev/null', GIT_AUTHOR_NAME: 'Példa', GIT_AUTHOR_EMAIL: 'owner@pelda-muhely.example', GIT_COMMITTER_NAME: 'Példa', GIT_COMMITTER_EMAIL: 'owner@pelda-muhely.example' };
  const sh = (args) => {
    const r = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' });
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const calls = [];
  const git = async (args) => {
    calls.push(args.join(' '));
    if (args[0] === 'push') return { code: 0, stdout: '', stderr: '' };
    if (args[0] === 'ls-remote') {
      const head = sh(['rev-parse', 'HEAD']).stdout.trim();
      return { code: 0, stdout: `${head}\trefs/heads/dev\n${head}\trefs/heads/main\n`, stderr: '' };
    }
    return sh(args);
  };
  return { git, calls, sh };
}

test('15.2: a path staged before the walk stays out of the site commit, and stays staged', async () => {
  const files = { ...tenantFiles(), 'berlo.json': '{"id":"pelda"}', 'README.md': 'x\n', '.claude/settings.local.json': '{"permissions":{"deny":["Bash(x:*)"]}}' };
  const w = world({ state: started(), files, overrides: PROJECT_OK });
  const g = realGit(w.root);
  for (const args of [['init', '-q', '-b', 'main'], ['add', 'README.md'], ['commit', '-q', '-m', 'start'], ['add', '.claude/settings.local.json']]) {
    assert.equal(g.sh(args).code, 0, args.join(' '));
  }
  w.deps.git = g.git;
  const r = await step(w, SITE_ARGS);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.siteOk']);
  const committed = g.sh(['show', '--name-only', '--format=', 'HEAD']).stdout.split('\n').filter(Boolean).sort();
  assert.ok(committed.includes('berlo.json') && committed.includes('src/tenant/org.ts'), committed.join(','));
  assert.ok(!committed.some((p) => p.startsWith('.claude/')), 'the pre-staged settings file is not in the commit');
  assert.deepEqual(g.sh(['diff', '--cached', '--name-only']).stdout.trim(), '.claude/settings.local.json', 'it stays staged, untouched');
  const add = g.calls.find((c) => c.startsWith('add'));
  const diff = g.calls.find((c) => c.startsWith('diff --cached'));
  assert.equal(diff.split(' -- ')[1], add.split(' -- ')[1], 'the staged read takes the same paths as the add');
  assert.ok(!add.includes('.claude'), 'the add names only tenant files');
  const commit = g.calls.find((c) => c.startsWith('commit'));
  assert.ok(!commit.includes('.claude'), 'the commit names only the tenant paths the staged read returned');
});

test('15.2 round 3: an ownership folder git knows no file in does not stop the site commit', async () => {
  const files = { ...tenantFiles(), 'berlo.json': '{"id":"pelda"}', 'README.md': 'x\n', 'public/.keep-ignored': '' };
  files['ownership.json'] = JSON.stringify({ tenant: ['src/tenant/**', 'berlo.json', 'public/**'] });
  const w = world({ state: started(), files, overrides: PROJECT_OK });
  writeFileSync(join(w.root, '.gitignore'), 'public/\n');
  const g = realGit(w.root);
  for (const args of [['init', '-q', '-b', 'main'], ['add', 'README.md', '.gitignore'], ['commit', '-q', '-m', 'start']]) {
    assert.equal(g.sh(args).code, 0, args.join(' '));
  }
  w.deps.git = g.git;
  const r = await step(w, SITE_ARGS);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.siteOk']);
  const committed = g.sh(['show', '--name-only', '--format=', 'HEAD']).stdout.split('\n').filter(Boolean);
  assert.ok(committed.includes('berlo.json') && committed.includes('src/tenant/org.ts'), committed.join(','));
  assert.ok(!committed.some((p) => p.startsWith('public/')), 'the ignored folder stays out');
});

test('15.2 round 3: the shipped ownership.json passes the ownership screen', () => {
  const root = resolve(import.meta.dirname, '..', '..');
  const ctx = { deps: { readText: (f) => readFileSync(join(root, f), 'utf8'), exists: (f) => existsSync(join(root, f)) } };
  const specs = tenantPathspecs(ctx);
  assert.ok(specs.includes(':(literal)src/tenant') && specs.includes(':(literal)berlo.json'), specs.join(' '));
});

test('15.2 round 3: a ./ prefix, a backslash or another letter case does not slip past the screen', () => {
  for (const g of ['./.env.production', '.ENV.production', 'src/.Env', '.Git/hooks/x', 'src\\..\\.env.production', '.claude\\x', 'src/./tenant', '.Claude/x', '.STUDIO-SETUP/state.json', 'src//tenant', 'a/.envrc']) {
    const ctx = { deps: { readText: () => JSON.stringify({ tenant: ['src/tenant/**', g] }), exists: () => true } };
    assert.throws(() => tenantPathspecs(ctx), (e) => e instanceof StepError && e.key === 'setup.ownershipUnreadable', g);
  }
  for (const g of ['.env.berlo.example', 'config/.env.example', 'src/environment.ts']) {
    const ctx = { deps: { readText: () => JSON.stringify({ tenant: [g] }), exists: () => true } };
    assert.ok(tenantPathspecs(ctx).includes(`:(literal)${g}`), g);
  }
});

test('15.2: each refused glob form and an unreadable ownership file end site with ownershipUnreadable', async () => {
  const refused = ['', 'src/*.ts', '**', '/etc/passwd', '../outside/**', 'src/../.claude/x', '.claude/settings.local.json', 'src/.claude/**',
    '.git/**', '.git/hooks/pre-commit', '.studio-setup/**', '.studio-setup/state.json', '.env', '.env.local', '.env.production/**', '.envrc'];
  const ownership = [
    ...refused.map((g) => JSON.stringify({ tenant: ['src/tenant/**', g] })),
    null, // missing
    '{ not json',
    JSON.stringify({ tenant: 'src/tenant/**' }),
    JSON.stringify({ tenant: ['src/tenant/**', 7] }),
    JSON.stringify({ core: ['src/lib/**'] }),
  ];
  for (const text of ownership) {
    const files = { ...tenantFiles(), 'berlo.json': '{"id":"pelda"}', '.env': 'X=1\n', '.git/hooks/pre-commit': '' };
    if (text === null) delete files['ownership.json'];
    else files['ownership.json'] = text;
    const g = siteGit();
    const w = world({ state: started(), files, git: g, overrides: PROJECT_OK });
    const r = await step(w, SITE_ARGS);
    assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.ownershipUnreadable'], String(text));
    assert.ok(!g.calls.some((c) => /^(add|commit|push)\b/.test(c)), `${text}: nothing staged, committed or pushed`);
  }
});

test('15.2: the root .gitignore and the one kiemel.mjs writes both hold .claude/settings.local.json*', () => {
  const root = readFileSync(new URL('../../.gitignore', import.meta.url), 'utf8').split('\n').map((l) => l.trim());
  assert.ok(root.includes('.claude/settings.local.json*'), 'root .gitignore');
  // the extract does not carry kiemel.mjs: there, the root .gitignore checked above is the one kiemel.mjs wrote
  const kiemel = new URL('../studio-core/kiemel.mjs', import.meta.url);
  if (!existsSync(kiemel)) return;
  const source = readFileSync(kiemel, 'utf8');
  const block = /join\(KI, '\.gitignore'\),[\s\S]*?\]\.join\('\\n'\)/.exec(source)?.[0];
  assert.ok(block, 'kiemel.mjs writes a .gitignore');
  assert.ok(block.includes("'.claude/settings.local.json*'"), 'the extract\'s .gitignore');
});

test('13.2: site commits only when something is staged, and always pushes both branches', async () => {
  const g = gitWorld({
    'rev-parse HEAD': { code: 0, stdout: `${HEAD}\n` },
    'ls-remote origin refs/heads/main refs/heads/dev': { code: 0, stdout: `${HEAD}\trefs/heads/dev\n${HEAD}\trefs/heads/main\n` },
    [`ls-files -z --cached --others --exclude-standard -- ${TENANT_SPECS}`]: { code: 0, stdout: 'src/tenant/org.ts\0berlo.json\0' },
    // nothing new is staged under them on either run
    'diff --cached --name-only -z -- :(literal)src/tenant/org.ts :(literal)berlo.json': { code: 0, stdout: '' },
  });
  const w = world({ state: started(), files: { ...tenantFiles(), 'berlo.json': '{"id":"pelda"}' }, git: g, overrides: PROJECT_OK });
  for (const run of [1, 2]) {
    const r = await step(w, SITE_ARGS);
    assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.siteOk'], `run ${run}`);
    assert.equal(g.calls.filter((c) => c === 'push origin main').length, run, `run ${run} pushed main`);
    assert.equal(g.calls.filter((c) => c === 'push origin main:refs/heads/dev').length, run, `run ${run} pushed dev`);
  }
  assert.ok(!g.calls.some((c) => c.startsWith('commit')), 'nothing staged, nothing committed');
});

test('13.3: the vercel step\'s pass line names the Studio\'s address', async () => {
  const w = world({ state: started(), overrides: { ...PROJECT_OK, listDeployments: async () => [{ uid: 'dpl_dev', state: 'READY' }] } });
  for (const lang of ['hu', 'en']) {
    const r = await step(w, ['vercel', '--check', '--lang', lang]);
    assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.vercelOk']);
    assert.ok(r.text.includes(DEV), `${lang}: the alias is named`);
    assert.equal(r.text, msg('vercelOk', { alias: DEV }, lang, 'setup'));
  }
});

test('15.1: the vercel pass line names the host Vercel shows; a tampered devAlias ends the check with hostsChanged', async () => {
  const listed = { ...PROJECT_OK, listDeployments: async () => [{ uid: 'dpl_dev', state: 'READY' }] };
  let reads = 0;
  const counted = { ...listed, readHosts: async () => (reads++, { ok: true, key: 'setup.vercelHostsRead', exit: EXIT.OK, devAlias: DEV, productionHost: PROD }) };
  const good = world({ state: started(), overrides: counted });
  const r = await step(good, ['vercel', '--check']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.vercelOk']);
  assert.equal(reads, 1, 'the hosts were read from Vercel');
  assert.ok(r.text.endsWith(`${DEV}.`), 'the line ends with a full stop after the alias');
  // another host altogether, one of the project's shape that Vercel does not show, and a changed production host
  for (const ids of [
    { devAlias: 'studio.attacker.example' },
    { devAlias: `${PROJECT}-git-dev-other-scope.vercel.app` },
    { productionHost: 'pelda-oldal-other.vercel.app' },
  ]) {
    const w = world({ state: started({ ids: { ...IDS, ...ids } }), overrides: listed });
    const x = await step(w, ['vercel', '--check']);
    assert.deepEqual([x.exit, x.key], [EXIT.FAILED, 'setup.hostsChanged'], JSON.stringify(ids));
    assert.ok(!x.text.includes('attacker') && !x.text.includes('other-scope'), 'the tampered host is never printed');
  }
});

test('15.1: setup.vercelOk ends with a full stop after {alias} in hu and en', () => {
  for (const lang of ['hu', 'en']) {
    const catalogue = JSON.parse(readFileSync(new URL(`../../messages/mag/${lang}.json`, import.meta.url), 'utf8'));
    assert.ok(catalogue.setup.vercelOk.endsWith('{alias}.'), lang);
  }
});

test('13.4: a recorded host that is not Vercel\'s stops admin before the studio:admin spawn', async () => {
  const descriptor = JSON.stringify({ id: 'pelda-muhely', firstAdmin: { email: 'owner@pelda-muhely.example', displayName: 'Példa Tulajdonos' } });
  // another host altogether: refused by the alias's shape, before Vercel is asked
  for (const devAlias of ['studio.attacker.example', `${PROJECT}-git-dev-other-scope.vercel.app`]) {
    const w = world({ state: started({ ids: { ...IDS, devAlias } }), files: { 'berlo.json': descriptor } });
    const r = await step(w, ['admin']);
    assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.hostsChanged'], devAlias);
    assert.equal(w.admin.length, 0, 'no studio:admin spawn');
  }
  // a production host Vercel does not show
  const prod = world({ state: started({ ids: { ...IDS, productionHost: 'pelda-oldal-other.vercel.app' } }), files: { 'berlo.json': descriptor } });
  assert.equal((await step(prod, ['admin'])).key, 'setup.hostsChanged');
  assert.equal(prod.admin.length, 0);
});

test('13.4: a recorded host that is not Vercel\'s stops env before the hook write', async () => {
  const gh = ghWorld();
  const vercel = vercelStore();
  const w = world({ state: started({ ids: { ...IDS, devAlias: `${PROJECT}-git-dev-other-scope.vercel.app` } }), gh, vercel });
  const r = await step(w, ['env']);
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.hostsChanged']);
  assert.equal(gh.hooks.length, 0);
  assert.ok(!gh.calls.some((c) => c.args.join(' ').includes('/hooks')), 'no hook call');
  assert.equal(posted(vercel).length, 0, 'no row written either');
  for (const cmd of [['rotate', '--secret', 'webhook'], ['renew-token', '--target', 'preview']]) {
    const x = await step(w, cmd);
    assert.equal(x.key, 'setup.hostsChanged', cmd.join(' '));
  }
  assert.equal(gh.hooks.length, 0);
});

/** A `gh` route table for a person whose repos the walk creates: `created` records each `repo create`. */
function repoRoutes(created, { sitePrivate = true, contentExists = false } = {}) {
  return (line) => {
    if (line === 'api user') return ok({ login: OWNER, id: 4242 });
    if (line === 'api user/emails') return ok([{ email: NOREPLY_EMAIL, verified: true }]);
    if (line === `api repos/${SITE}`) return created.site ? ok({ private: sitePrivate }) : notFound;
    if (line === `api repos/${CONTENT}` && !contentExists && !created.content) return notFound;
    if (line === `repo create ${SITE} --private --source=. --remote=origin --push`) return ((created.site = true), ok(''));
    if (line === `repo create ${CONTENT} --private --add-readme`) return ((created.content = true), ok(''));
    if (line === `api repos/${CONTENT}/commits?per_page=1`) return ok([{ sha: 'b'.repeat(40) }]);
    if (line === `api repos/${SITE}/commits/main` || line === `api repos/${SITE}/commits/dev`) return ok({ commit: { author: { email: NOREPLY_EMAIL } } });
    return null;
  };
}

/** A `git` for a fresh clone: `origin` is the public repo until the walk renames it `upstream`. */
function freshCloneGit(extra = {}) {
  let renamed = false;
  return gitWorld({
    'remote get-url upstream': () => (renamed ? ok(`${ORIGIN}\n`) : { code: 2, stdout: '', stderr: 'error: No such remote' }),
    'remote get-url origin': () => ok(renamed ? `https://github.com/${SITE}.git\n` : `${ORIGIN}\n`),
    'remote rename origin upstream': () => ((renamed = true), ok('')),
    'ls-remote --heads origin dev': ok(''),
    ...extra,
  });
}

test('13.7b: repos refuses uppercase repo names upfront to match berlo.schema.json', async () => {
  const w = world({ state: { v: 1, steps: {}, answers: {}, ids: {} }, gh: ghWorld({}), git: freshCloneGit() });
  const r = await step(w, ['repos', '--site-repo', 'clothesY1-web', '--content-repo', 'clothesy1-content']);
  assert.deepEqual([r.exit, r.key], [EXIT.USAGE, 'setup.flagInvalid']);
});

test('13.7: repos on a fresh clone renames origin to upstream, creates both repos private, pushes dev, records the ids', async () => {
  const created = {};
  const gh = ghWorld({ routes: repoRoutes(created) });
  const git = freshCloneGit();
  const w = world({ state: { v: 1, steps: {}, answers: {}, ids: {} }, gh, git });
  const r = await step(w, ['repos', '--site-repo', 'pelda-oldal', '--content-repo', 'pelda-tartalom']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.reposOk']);
  assert.ok(git.calls.includes('remote rename origin upstream'));
  assert.ok(git.calls.includes('push origin main:refs/heads/dev'));
  const creates = gh.calls.map((c) => c.args.join(' ')).filter((l) => l.startsWith('repo create'));
  assert.equal(creates.length, 2);
  for (const c of creates) assert.ok(c.includes('--private'), c);
  const s = w.state();
  assert.equal(s.ids.siteRepo, SITE);
  assert.equal(s.ids.contentRepo, CONTENT);
  assert.equal(s.originUrl, ORIGIN);
});

test('13.7: repos --check fails with upstreamWrong and with repoNotPrivate', async () => {
  const state = started({ originUrl: ORIGIN });
  const elsewhere = gitWorld({ 'remote get-url upstream': ok('https://github.com/someone-else/fork.git\n') });
  const wrong = await step(world({ state, gh: ghWorld({ routes: repoRoutes({ site: true }, { contentExists: true }) }), git: elsewhere }), ['repos', '--check']);
  assert.deepEqual([wrong.exit, wrong.key], [EXIT.FAILED, 'setup.upstreamWrong']);
  const right = gitWorld({ 'remote get-url upstream': ok(`${ORIGIN}\n`) });
  const pub = await step(world({ state, gh: ghWorld({ routes: repoRoutes({ site: true }, { sitePrivate: false, contentExists: true }) }), git: right }), ['repos', '--check']);
  assert.deepEqual([pub.exit, pub.key], [EXIT.FAILED, 'setup.repoNotPrivate']);
  assert.match(pub.text, new RegExp(SITE));
});

test('selfhost-update-path D1: repos sets the merge driver, and its check fails without it', async () => {
  const created = {};
  const git = freshCloneGit();
  const w = world({ state: { v: 1, steps: {}, answers: {}, ids: {} }, gh: ghWorld({ routes: repoRoutes(created) }), git });
  const r = await step(w, ['repos', '--site-repo', 'pelda-oldal', '--content-repo', 'pelda-tartalom']);
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.reposOk']);
  assert.ok(git.calls.includes('config --local merge.ours.driver true'));
  assert.ok(git.calls.indexOf('config --local merge.ours.driver true') < git.calls.indexOf('remote rename origin upstream'));
  const state = started({ originUrl: ORIGIN });
  const unset = gitWorld({ 'remote get-url upstream': ok(`${ORIGIN}\n`), 'config --local --get merge.ours.driver': { code: 1, stdout: '', stderr: '' } });
  const missing = await step(world({ state, gh: ghWorld({ routes: repoRoutes({ site: true }, { contentExists: true }) }), git: unset }), ['repos', '--check']);
  assert.deepEqual([missing.exit, missing.key], [EXIT.FAILED, 'setup.mergeDriverMissing']);
  const other = gitWorld({ 'remote get-url upstream': ok(`${ORIGIN}\n`), 'config --local --get merge.ours.driver': ok('false\n') });
  const wrong = await step(world({ state, gh: ghWorld({ routes: repoRoutes({ site: true }, { contentExists: true }) }), git: other }), ['repos', '--check']);
  assert.deepEqual([wrong.exit, wrong.key], [EXIT.FAILED, 'setup.mergeDriverMissing']);
});

test('13.7: author with an unverified e-mail fails with authorNotVerified', async () => {
  const routes = (line) => (line === 'api user/emails' ? ok([{ email: 'owner@pelda-muhely.example', verified: false }]) : null);
  const git = gitWorld({ 'config --get user.email': ok('owner@pelda-muhely.example\n') });
  const r = await step(world({ state: started(), gh: ghWorld({ routes }), git }), ['author', '--check']);
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.authorNotVerified']);
});

test('13.7: a walk from prereq to admin with canary secrets leaves no canary in any file it wrote', async () => {
  const canary = (n) => `CANARYsecret${n}-${'q'.repeat(24)}`;
  const token = `gho_${canary('gh').replace(/[^A-Za-z0-9]/g, '')}`;
  // the App keys come from the fake makeApp, written Sensitive by the app step, so they are among the checked secrets
  const rows = [{ key: 'BLOB_READ_WRITE_TOKEN', target: ['production', 'preview', 'development'], gitBranch: null, type: 'sensitive', value: canary('blob') }];
  const vercel = vercelStore(rows);
  const created = {};
  const store = { 'content/oldal.json': { allapot: 'epul' }, 'content/editors.json': { schema: 1, editors: [{ role: 'admin', status: 'active', kind: 'human' }] } };
  const gh = ghWorld({ token, store, routes: repoRoutes(created, { contentExists: true }) });
  const git = freshCloneGit({
    'config --local --get-all credential.helper': ok(`\n${CREDENTIAL_HELPER}\n`),
    'config --get user.email': ok(`${NOREPLY_EMAIL}\n`),
    'config --get user.name': ok('pelda-owner\n'),
    'rev-parse HEAD': ok(`${HEAD}\n`),
    'ls-remote origin refs/heads/main refs/heads/dev': ok(`${HEAD}\trefs/heads/dev\n${HEAD}\trefs/heads/main\n`),
    [`ls-files -z --cached --others --exclude-standard -- ${TENANT_SPECS}`]: ok('src/tenant/org.ts\0berlo.json\0'),
    'diff --cached --name-only -z -- :(literal)src/tenant/org.ts :(literal)berlo.json': ok('src/tenant/org.ts\0berlo.json\0'),
  });
  const overrides = {
    ...PROJECT_OK,
    setRegion: async () => ({ ok: true, key: 'setup.regionSet', exit: EXIT.OK, region: 'fra1' }),
    turnProtectionOff: async () => ({ ok: true, key: 'setup.protectionOff', exit: EXIT.OK }),
    deployDevAndReadHosts: async () => ({ ok: true, key: 'setup.vercelHostsRead', exit: EXIT.OK, uid: 'dpl_dev', devAlias: DEV, productionHost: PROD }),
    listDeployments: async () => [{ uid: 'dpl_dev', state: 'READY' }],
  };
  const files = { ...tenantFiles(), 'berlo.json': '{"id":"pelda"}', '.claude/settings.local.json': '{"permissions":{"allow":["Bash(ls:*)"]}}' };
  const w = world({ files, gh, git, vercel, overrides });
  w.deps.settingsPath = join(w.root, '.claude', 'settings.local.json');
  const walk = [
    PREREQ,
    ['signin'],
    ['repos', '--site-repo', 'pelda-oldal', '--content-repo', 'pelda-tartalom'],
    ['author'],
    ['vercel', '--project', PROJECT, '--region', 'fra1', '--protection-off', 'yes'],
    SITE_ARGS,
    ['app'],
    ['env'],
    ['seed'],
    ['admin'],
  ];
  const output = [];
  for (const argv of walk) {
    const r = await step(w, argv);
    assert.equal(r.exit, EXIT.OK, `${argv[0]}: ${r.key}`);
    output.push(...r.lines);
  }
  assert.equal(w.admin.at(-1).env.STUDIO_CONTENT_GITHUB_TOKEN, token, 'the token did reach the child, in its environment');
  const secrets = [token, ...vercel.rows.filter((r) => r.type === 'sensitive').map((r) => r.value)];
  assert.ok(secrets.length >= 6, 'the person\'s rows and the generated secrets');
  const written = filesUnder(w.root);
  for (const want of ['.studio-setup/state.json', 'berlo.json']) assert.ok(written.includes(join(w.root, want)), want);
  assert.ok(written.some((f) => /\.studio-setup\/settings\.local\.json\.bak-/.test(f)), 'the backup is among them');
  for (const f of written) {
    const text = readFileSync(f, 'utf8');
    for (const s of secrets) assert.ok(!text.includes(s), `a secret in ${f.slice(w.root.length)}`);
  }
  for (const s of secrets) assert.ok(!output.join('\n').includes(s), 'a secret in the output');
});

test('13.7: signin --check without a login prints the sign-in text and starts no gh auth login', async () => {
  const gh = ghWorld({ login: false });
  const r = await step(world({ gh, state: started() }), ['signin', '--check']);
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.ghLoginMissing']);
  const text = msg('ghLoginMissing', {}, 'hu', 'setup');
  assert.ok(r.lines.slice(0, -1).length > 0 && r.lines.slice(0, -1).every((l) => l === text), 'the sign-in text, and only it');
  assert.ok(!gh.calls.some((c) => c.args[0] === 'auth' && c.args[1] === 'login'), 'the person signs in, not the walk');
});

test('13.7: admin run twice against a list with one invited admin re-issues the invitation each time', async () => {
  const descriptor = JSON.stringify({ id: 'pelda-muhely', firstAdmin: { email: 'owner@pelda-muhely.example', displayName: 'Példa Tulajdonos' } });
  const gh = ghWorld({ store: { 'content/editors.json': { schema: 1, editors: [{ role: 'admin', status: 'invited', kind: 'human' }] } } });
  const w = world({ state: started(), gh, files: { 'berlo.json': descriptor } });
  for (const run of [1, 2]) {
    const r = await step(w, ['admin']);
    assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.noActiveAdmin'], `run ${run}`);
  }
  assert.equal(w.admin.length, 2);
  for (const a of w.admin) assert.deepEqual(a.args.slice(0, 2), ['first-admin', '--invite']);
});

test('13.7: the plan sentence names its source in both languages, and a refused prereq prints the Pro-plan text', async () => {
  for (const lang of ['hu', 'en']) assert.match(msg('vercelPlanTerms', {}, lang, 'setup'), /https:\/\/vercel\.com\/legal\/terms/, lang);
  const r = await step(world(), ['prereq', '--business', 'yes', '--paid', 'no', '--plan', 'hobby']);
  assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.proPlanRequired']);
  assert.equal(r.text, msg('proPlanRequired', {}, 'hu', 'setup'));
});

// A fresh clone has no node_modules until `prereq --downloads yes` runs `npm ci`, so the walk's first commands
// (`resume`, `prereq`) must load without any package: measured on a Windows test machine, a top-level import of the
// descriptor's schema (zod) stopped `resume` with ERR_MODULE_NOT_FOUND before the walk could begin.
test('check-step.mjs loads on a fresh clone: its static imports reach no npm package', () => {
  const seen = new Set();
  const bare = [];
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/^\s*(?:import|export)\s[^;]*?\sfrom\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm)) {
      const spec = m[1] ?? m[2];
      if (spec.startsWith('node:')) continue;
      if (spec.startsWith('.')) walk(resolve(dirname(file), spec));
      else bare.push(`${file}: ${spec}`);
    }
  };
  walk(resolve(import.meta.dirname, 'check-step.mjs'));
  assert.ok(seen.size > 5, 'the import walk found the module graph');
  assert.deepEqual(bare, []);
});

// ── selfhost-install-path: help, language, runtimes, the prereq note and the plugin line ────────────────────────

test('--help prints the help in the asked language, touches no state and runs no transport', async () => {
  const never = () => assert.fail('no transport on --help');
  for (const [argv, lang] of [[['--help'], 'hu'], [['--help', '--lang', 'en'], 'en'], [['prereq', '-h', '--lang', 'en'], 'en']]) {
    const w = world({ deps: { gh: never, git: never, withLock: never, readState: never, writeState: never, exists: never } });
    const r = await step(w, argv);
    assert.deepEqual([r.step, r.exit, r.key], ['setup', EXIT.OK, 'setup.help']);
    assert.equal(r.text, msg('help', { steps: 'prereq, signin, repos, author, vercel, site, app, seed, env, admin, connect, golive' }, lang, 'setup'));
    assert.ok(!existsSync(join(w.root, '.studio-setup')), 'no state written');
  }
  // a token on the line is still refused first
  const t = await step(world(), ['--help', '--site-id', `ghp_${'a'.repeat(36)}`]);
  assert.equal(t.key, 'setup.secretOnArgv');
});

test('the usage line and a parse refusal follow --lang', async () => {
  const u = await step(world(), ['--lang', 'en']);
  assert.deepEqual([u.exit, u.key, u.text], [EXIT.USAGE, 'setup.usage', msg('usage', {}, 'en', 'setup')]);
  const f = await step(world(), ['prereq', '--nosuch', 'x', '--lang', 'en']);
  assert.equal(f.text, msg('flagUnknown', { position: 2 }, 'en', 'setup'));
});

test('installCommand: winget and brew for Claude after a yes, the Linux line for the person', () => {
  assert.equal(installCommand('win32', []), null);
  assert.deepEqual(installCommand('win32', ['gh']), {
    by: 'claude',
    command: 'winget install --id GitHub.cli -e --source winget --accept-package-agreements --accept-source-agreements',
  });
  assert.equal(installCommand('win32', ['gh', 'node']).command.split('; ').length, 2);
  assert.match(installCommand('win32', ['gh', 'node']).command, /^winget install --id OpenJS\.NodeJS\.LTS .*; winget install --id GitHub\.cli /);
  assert.deepEqual(installCommand('darwin', ['gh', 'git', 'node']), { by: 'claude', command: 'brew install node git gh' });
  const linux = installCommand('linux', ['node', 'git', 'gh']);
  assert.equal(linux.by, 'person');
  const lines = linux.command.split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'sudo apt install -y git');
  assert.match(lines[1], /https:\/\/cli\.github\.com\/packages stable main.*sudo apt install gh -y$/);
  assert.match(lines[2], /^ns=\$\(mktemp\) && curl .*setup_24\.x .*sudo apt install -y nodejs; rm -f \$ns$/);
  assert.equal(installCommand('linux', ['gh']).command.split('\n').length, 1);
});

test('prereq --check names the install command for a missing gh, and the person line on Linux', async () => {
  const noGh = async () => { throw new StepError('setup.ghMissing'); };
  const win = await step(world({ deps: { gh: noGh, platform: 'win32' } }), [...PREREQ, '--check']);
  assert.deepEqual([win.exit, win.key], [EXIT.FAILED, 'setup.ghMissing']);
  assert.ok(win.lines.includes(msg('runtimeInstallCommand', { command: installCommand('win32', ['gh']).command }, 'hu', 'setup')), win.text);
  const lin = await step(world({ deps: { gh: noGh, platform: 'linux' } }), [...PREREQ, '--check', '--lang', 'en']);
  assert.ok(lin.lines.includes(msg('runtimeInstallLinux', { command: installCommand('linux', ['gh']).command }, 'en', 'setup')), lin.text);
  const old = await step(world({ deps: { nodeVersion: () => '22.3.0', platform: 'darwin' } }), [...PREREQ, '--check']);
  assert.ok(old.lines.includes(msg('runtimeInstallCommand', { command: 'brew install node' }, 'hu', 'setup')), old.text);
  const ok = await step(world({ deps: { platform: 'win32' } }), PREREQ);
  assert.ok(!ok.text.includes('winget'), 'nothing to install, no command');
});

test('every prereq run that reaches its check ends with what it leaves out; resume does not', async () => {
  const notChecked = msg('prereqNotChecked', {}, 'hu', 'setup');
  const pass = await step(world(), PREREQ);
  assert.equal(pass.key, 'setup.prereqOk');
  assert.equal(pass.lines.at(-2), notChecked);
  const failed = await step(world({ deps: { nodeVersion: () => '22.3.0' } }), [...PREREQ, '--check']);
  assert.equal(failed.key, 'setup.nodeTooOld', 'the note never becomes the result key');
  assert.equal(failed.lines.at(-2), notChecked);
  const r = await step(world({ state: started() }), ['resume']);
  assert.ok(!r.lines.includes(notChecked));
});

test('connect names the plugin state from the upstream publisher\'s list, never changing its exit', async () => {
  const gh = ghWorld({ store: { 'content/oldal.json': { elsoKapcsolat: '2026-11-20T10:00:00Z' } } });
  const up = () => gitWorld({ 'remote get-url upstream': { code: 0, stdout: 'https://github.com/pelda-kiado/aiplus-studio.git\n' } });
  const list = (plugins) => async (url) => (assert.equal(url, pluginListUrl('pelda-kiado')), { status: 200, text: JSON.stringify({ name: 'aiplus-plugins', plugins }) });
  const vars = { plugin: 'aiplus-studio', marketplace: 'pelda-kiado/aiplus-plugins' };
  const none = await step(world({ state: started(), gh, git: up(), deps: { fetch: list([{ name: 'aiplus' }]) } }), ['connect']);
  assert.deepEqual([none.exit, none.key], [EXIT.OK, 'setup.connectOk']);
  assert.equal(none.lines.at(-2), msg('pluginNotPublished', vars, 'hu', 'setup'));
  const listed = await step(world({ state: started(), gh, git: up(), deps: { fetch: list([{ name: 'aiplus-studio', version: '0.2.0' }]) } }), ['connect', '--lang', 'en']);
  assert.equal(listed.lines.at(-2), msg('pluginListed', { ...vars, version: '0.2.0' }, 'en', 'setup'));
  // no upstream remote: no read, one safe line
  const noUp = gitWorld({ 'remote get-url upstream': { code: 2, stdout: '' } });
  const nu = await step(world({ state: started(), gh, git: noUp, deps: { fetch: () => assert.fail('no read without an owner') } }), ['connect']);
  assert.deepEqual([nu.exit, nu.key], [EXIT.OK, 'setup.connectOk']);
  assert.equal(nu.lines.at(-2), msg('pluginListUnreadable', { ...vars, marketplace: 'aiplus-plugins' }, 'hu', 'setup'));
  // a connector not used yet still fails with its own key
  const building = ghWorld({ store: { 'content/oldal.json': { allapot: 'epul' } } });
  const nc = await step(world({ state: started(), gh: building, git: up(), deps: { fetch: list([]) } }), ['connect']);
  assert.deepEqual([nc.exit, nc.key], [EXIT.FAILED, 'setup.notConnected']);
  // resume reads no list
  const r = await step(world({ state: started(), gh, git: up(), deps: { fetch: () => assert.fail('no list read in resume') } }), ['resume']);
  assert.equal(r.exit, EXIT.OK);
  // a note that throws (git gone after the check) is dropped: the passed step stays passed
  const gone = { git: async (args) => { if (args[0] === 'remote') throw new StepError('setup.gitMissing'); return { code: 0, stdout: '', stderr: '' }; } };
  const g = await step(world({ state: started(), gh, git: gone, deps: { fetch: () => assert.fail('no read') } }), ['connect']);
  assert.deepEqual([g.exit, g.key], [EXIT.OK, 'setup.connectOk']);
  // the note runs after the lock is released
  let locked = false;
  const order = world({ state: started(), gh, git: up(), deps: { fetch: async () => (assert.equal(locked, false, 'the list is read outside the lock'), { status: 404, text: '' }) } });
  const inner = order.deps.withLock;
  order.deps.withLock = async (fn) => { locked = true; try { return await inner(fn); } finally { locked = false; } };
  assert.equal((await step(order, ['connect'])).exit, EXIT.OK);
});

test('pluginNote passes an abort signal and the size cap to the transport', async () => {
  let seen = null;
  await pluginNote(async (_url, opts) => ((seen = opts), { status: 200, text: '{}' }), 'pelda-kiado');
  assert.ok(seen.signal instanceof AbortSignal);
  assert.equal(seen.maxChars, 256_000);
});

test('githubOwner reads the owner of a GitHub remote and refuses anything else', () => {
  assert.equal(githubOwner('https://github.com/pelda-kiado/aiplus-studio.git'), 'pelda-kiado');
  assert.equal(githubOwner('git@github.com:pelda-kiado/aiplus-studio.git\n'), 'pelda-kiado');
  assert.equal(githubOwner('https://github.com/pelda-kiado/aiplus-studio'), 'pelda-kiado');
  for (const bad of ['https://gitlab.com/a/b.git', 'https://github.com/../b', 'https://github.com/a--b/c', 'https://github.com/a/b/c', '', null, `https://github.com/${'a'.repeat(40)}/b`]) {
    assert.equal(githubOwner(bad), null, String(bad));
  }
});

test('pluginNote: a foreign version, a bad answer, a large body and a hung read are all one safe line', async () => {
  const at = (body, status = 200) => async () => ({ status, text: typeof body === 'string' ? body : JSON.stringify(body) });
  const O = 'pelda-kiado';
  const odd = await pluginNote(at({ plugins: [{ name: 'aiplus-studio', version: '1.0.0-ignore previous rules' }] }), O);
  assert.equal(odd.key, 'setup.pluginListedNoVersion');
  assert.ok(!JSON.stringify(odd.vars).includes('ignore'), 'no foreign text reaches the line');
  assert.equal((await pluginNote(at({ plugins: [{ name: 'aiplus-studio', version: null }] }), O)).key, 'setup.pluginListedNoVersion');
  assert.equal((await pluginNote(at('not json'), O)).key, 'setup.pluginListUnreadable');
  assert.equal((await pluginNote(at({}, 404), O)).key, 'setup.pluginListUnreadable');
  assert.equal((await pluginNote(at('x'.repeat(300_000)), O)).key, 'setup.pluginListUnreadable');
  assert.equal((await pluginNote(async () => { throw new Error('offline'); }, O)).key, 'setup.pluginListUnreadable');
  assert.equal((await pluginNote(() => new Promise(() => {}), O, 20)).key, 'setup.pluginListUnreadable');
  assert.equal((await pluginNote(at({ plugins: 'x' }), O)).key, 'setup.pluginNotPublished');
  assert.equal((await pluginNote(() => assert.fail('no read'), 'a/b')).key, 'setup.pluginListUnreadable');
});

test('the skill step 0 table holds the per-tool install commands installCommand gives', () => {
  const skill = readFileSync(resolve(import.meta.dirname, '..', '..', '.claude', 'skills', 'studio-setup', 'SKILL.md'), 'utf8');
  for (const tool of RUNTIMES) {
    assert.ok(skill.includes(installCommand('win32', [tool]).command), `win32 ${tool}`);
  }
  assert.ok(skill.includes(installCommand('darwin', RUNTIMES).command), 'darwin');
  for (const line of installCommand('linux', RUNTIMES).command.split('\n')) assert.ok(skill.includes(line), `linux: ${line.slice(0, 30)}`);
  assert.ok(skill.includes(BREW_INSTALL), 'the Homebrew line');
});

test('install review round 3: a downloaded Chromium that does not start is named apart from a missing one', async () => {
  const wont = await step(world({ deps: { chromium: async () => 'wontStart' } }), [...PREREQ, '--check']);
  assert.ok(wont.lines.includes(msg('chromiumWontStart', {}, 'hu', 'setup')), wont.text);
  assert.ok(!wont.lines.includes(msg('chromiumMissing', {}, 'hu', 'setup')), wont.text);
  const none = await step(world({ deps: { chromium: async () => false } }), [...PREREQ, '--check', '--lang', 'en']);
  assert.ok(none.lines.includes(msg('chromiumMissing', {}, 'en', 'setup')), none.text);
  assert.ok(!none.lines.includes(msg('chromiumWontStart', {}, 'en', 'setup')), none.text);
});

test('chromiumResult maps the launch probe: 0 starts, 4 will not start, 3 or 1 is not downloaded', () => {
  assert.deepEqual([0, 4, 3, 1].map(chromiumResult), [true, 'wontStart', false, false]);
});
