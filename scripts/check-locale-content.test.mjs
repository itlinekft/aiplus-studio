// check:locale-content and its store choice (site-second-language-guided, design D5; tasks 2.1–2.3).
// Fixtures only: injected environments, setup states, temp folders, a fake `gh` and a fake git transport. No network,
// no real credential: every "token" here is an invented string built at run time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderelMind } from './berlo/init.mjs';
import { LOCALE_FILE, checkLocaleContent, generatedLocales, readLocaleLists, runGate } from './check-locale-content.mjs';
import { SECRET_ENV, SEED_DESCRIPTOR_ID, STORE_CHOICES, chooseStore, envSecrets, ghRunner, makeScrub, openReader, readErrorCode } from './check-locale-content-store.mjs';
import { storeContentRoot } from './content-sync.mjs';
import { childEnv } from './setup/spawn.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// An invented credential, never a real token shape literal in the file.
const TOKEN = ['fake', 'store', 'token', '0123456789', 'AbC+/='].join('_');
const FORMS = {
  plain: TOKEN,
  url: encodeURIComponent(TOKEN),
  base64: Buffer.from(TOKEN).toString('base64'),
  json: JSON.stringify(TOKEN).slice(1, -1),
};
const holdsToken = (text) => Object.values(FORMS).some((f) => String(text).includes(f));

const tmp = (name = 'locale-gate-') => mkdtempSync(path.join(tmpdir(), name));
const put = (root, rel, value) => {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
};

const landing = (ids = ['hero', 'faq', 'contact'], extra = {}) => ({
  path: 'landing',
  template: 'l1-landing',
  allow: [],
  blocks: ids.map((id) => ({ id, type: 'landing-hero', props: {} })),
  ...extra,
});
const menu = (locale, extra = []) => ({
  entries: [
    { href: '/szolgaltatasok', label: `${locale} services`, order: 1 },
    { label: `${locale} soon`, order: 2, planned: true },
    ...extra,
  ],
});
/** The documents of a site whose `en` is prepared. */
const prepared = () => ({
  'pages/landing.hu.json': landing(),
  'pages/landing.en.json': landing(),
  'nav.hu.json': menu('hu'),
  'nav.en.json': menu('en'),
});
/** The documents of a site with no `en` content. */
const baseOnly = () => ({ 'pages/landing.hu.json': landing(), 'nav.hu.json': menu('hu') });

const reader = (docs, seen = []) => async (key) => {
  seen.push(key);
  const doc = docs[key];
  if (doc === undefined) return null;
  return typeof doc === 'string' ? doc : new TextEncoder().encode(JSON.stringify(doc));
};
const storeOf = (docs, seen) => async () => ({ ok: true, choice: 'store-clone', why: 'a test store', describe: 'fixture', read: reader(docs, seen) });
const errors = (r) => r.lines.filter((l) => l.level === 'ERROR').map((l) => l.text);
const infos = (r) => r.lines.filter((l) => l.level === 'INFO').map((l) => l.text);
const TWO = { descriptorLocales: ['hu', 'en'], generatedLocales: ['hu', 'en'] };

/** A tree with a descriptor, a locale file and optionally its own content. */
function tree({ id = 'minta-ceg', locales = ['hu', 'en'], generated = locales, content = null, source = false } = {}) {
  const root = tmp();
  put(root, 'berlo.json', { id, locales });
  put(root, 'src/tenant/nyelvek.ts', `export const locales = ${JSON.stringify(generated)} as const;\nexport const defaultLocale = "hu";\n`);
  if (content) for (const [k, v] of Object.entries(content)) put(root, `content/${k}`, v);
  if (source) put(root, 'services/provisioner/package.json', {});
  return root;
}

/** A content clone: the documents sit under `<clone>/content`. */
function clone(docs, at = tmp('locale-clone-')) {
  for (const [k, v] of Object.entries(docs)) put(at, `content/${k}`, v);
  return at;
}

/** A git transport over `docs` (keys relative to the content root `content`). `fail` makes every call throw it. */
function gitTransport(docs, { fail = null, calls = [] } = {}) {
  return {
    async graphql(query, variables) {
      calls.push({ query, variables });
      if (fail) throw fail;
      if (query.includes('ref(qualifiedName')) return { repository: { ref: { target: { oid: 'head-1' } } } };
      const asked = JSON.stringify(variables);
      const key = Object.keys(docs).find((k) => asked.includes(`content/${k}"`) || asked.includes(`content/${k}\\"`));
      if (!key) return { repository: { object: null } };
      return { repository: { object: { isBinary: false, text: JSON.stringify(docs[key]) } } };
    },
    async rest() {
      calls.push({ rest: true });
      if (fail) throw fail;
      return { tree: [], truncated: false };
    },
  };
}

/** A fake `gh`: signed in, with one repository whose default branch is `main`. Records every call. */
function fakeGh({ signedIn = true, missing = false, calls = [], stderr = '' } = {}) {
  return async (args) => {
    calls.push(args);
    if (missing) throw Object.assign(new Error('no gh'), { key: 'setup.ghMissing' });
    if (!signedIn) return { code: 1, stdout: '', stderr: stderr || 'You are not logged into any GitHub hosts. To log in, run: gh auth login' };
    if (args[0] === 'auth' && args[1] === 'token') return { code: 0, stdout: `${TOKEN}\n`, stderr: '' };
    if (args[0] === 'api') return { code: 0, stdout: JSON.stringify({ default_branch: 'main' }), stderr: '' };
    return { code: 1, stdout: '', stderr: 'unexpected call' };
  };
}

const GIT_ENV = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'minta-ceg/minta-tartalom', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: TOKEN };
const STATE = { v: 1, steps: {}, answers: {}, ids: { contentRepo: 'minta-ceg/minta-tartalom' } };

// ── 2.1 chooseStore ──────────────────────────────────────────────────────────────────────────────────────────────

test('chooseStore: each choice, with why', () => {
  const root = tree();
  const other = tmp('locale-file-store-');
  const cloneDir = clone(prepared());

  assert.equal(chooseStore({ env: GIT_ENV, root }).choice, 'git-env');
  const file = chooseStore({ env: { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: other }, root });
  assert.deepEqual([file.choice, file.dir], ['file-env', other]);
  const sc = chooseStore({ env: { STUDIO_CONTENT_STORE_PATH: cloneDir }, root });
  assert.deepEqual([sc.choice, sc.dir], ['store-clone', path.join(cloneDir, 'content')]);
  const st = chooseStore({ env: {}, setupState: STATE, root });
  assert.deepEqual([st.choice, st.repo], ['setup-state', 'minta-ceg/minta-tartalom']);
  const src = chooseStore({ env: {}, root: tree({ source: true }) });
  assert.equal(src.choice, 'own-tree');
  assert.match(src.why, /source repository/);
  const seed = chooseStore({ env: {}, root: tree({ id: SEED_DESCRIPTOR_ID }) });
  assert.equal(seed.choice, 'own-tree');
  assert.match(seed.why, /seed tree/);
  assert.deepEqual(chooseStore({ env: {}, root }).choice, 'none');
  for (const r of [file, sc, st, src, seed]) {
    assert.ok(STORE_CHOICES.includes(r.choice));
    assert.ok(typeof r.why === 'string' && r.why.length > 0);
  }
});

test('chooseStore: the order, each higher choice wins over every lower one', () => {
  const root = tree({ id: SEED_DESCRIPTOR_ID, source: true });
  const other = tmp('locale-file-store-');
  const cloneDir = clone(prepared());
  // every choice applies at once; the layers are taken away from the top, one by one
  const layers = [
    ['git-env', { ...GIT_ENV }],
    ['file-env', { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: other }],
    ['store-clone', { STUDIO_CONTENT_STORE_PATH: cloneDir }],
  ];
  const lower = { STUDIO_CONTENT_DIR: other, STUDIO_CONTENT_STORE_PATH: cloneDir };
  assert.equal(chooseStore({ env: { ...lower, ...GIT_ENV }, setupState: STATE, root }).choice, layers[0][0]);
  assert.equal(chooseStore({ env: { ...lower, STUDIO_CONTENT_BACKEND: 'file' }, setupState: STATE, root }).choice, 'file-env');
  assert.equal(chooseStore({ env: { STUDIO_CONTENT_STORE_PATH: cloneDir }, setupState: STATE, root }).choice, 'store-clone');
  assert.equal(chooseStore({ env: {}, setupState: STATE, root }).choice, 'setup-state');
  assert.equal(chooseStore({ env: {}, setupState: { ...STATE, ids: {} }, root }).choice, 'own-tree');
  assert.equal(chooseStore({ env: {}, setupState: null, root: tree() }).choice, 'none');
});

test('chooseStore: a half-set git environment is none with the missing names, and never falls to a lower choice', () => {
  const root = tree({ id: SEED_DESCRIPTOR_ID, source: true });
  const cloneDir = clone(prepared());
  const lower = { STUDIO_CONTENT_STORE_PATH: cloneDir };

  const noCredential = chooseStore({ env: { ...lower, STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'a/b', STUDIO_CONTENT_BRANCH: 'main' }, setupState: STATE, root });
  assert.deepEqual([noCredential.choice, noCredential.reason], ['none', 'git-env-incomplete']);
  assert.match(noCredential.missing.join(' | '), /STUDIO_CONTENT_GITHUB_TOKEN/);

  const noRepo = chooseStore({ env: { ...lower, STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: TOKEN }, setupState: STATE, root });
  assert.deepEqual([noRepo.choice, noRepo.reason, noRepo.missing], ['none', 'git-env-incomplete', ['STUDIO_CONTENT_REPO']]);

  const halfApp = chooseStore({ env: { ...GIT_ENV, STUDIO_CONTENT_GITHUB_TOKEN: '', STUDIO_CONTENT_GITHUB_APP_ID: '9001' }, root });
  assert.deepEqual([halfApp.reason, halfApp.missing], ['git-env-incomplete', ['STUDIO_CONTENT_GITHUB_APP_KEY']]);

  const conflict = chooseStore({ env: { ...lower, ...GIT_ENV, STUDIO_CONTENT_GITHUB_APP_ID: '9001', STUDIO_CONTENT_GITHUB_APP_KEY: 'k'.repeat(20) }, setupState: STATE, root });
  assert.deepEqual([conflict.choice, conflict.reason], ['none', 'git-env-conflict']);
  assert.deepEqual(conflict.names, ['STUDIO_CONTENT_GITHUB_TOKEN', 'STUDIO_CONTENT_GITHUB_APP_ID', 'STUDIO_CONTENT_GITHUB_APP_KEY']);

  for (const r of [noCredential, noRepo, halfApp, conflict]) assert.ok(!holdsToken(JSON.stringify(r)), 'a refusal names variables, never a value');
});

test('chooseStore: file-env that points at the tree\'s own content/ falls through; file without a directory is not a choice', () => {
  const root = tree({ content: baseOnly() });
  for (const dir of ['content', path.join(root, 'content'), './content/']) {
    assert.equal(chooseStore({ env: { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir }, root }).choice, 'none', dir);
  }
  const seed = tree({ id: SEED_DESCRIPTOR_ID, content: baseOnly() });
  assert.equal(chooseStore({ env: { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: 'content' }, root: seed }).choice, 'own-tree');
  assert.equal(chooseStore({ env: { STUDIO_CONTENT_BACKEND: 'file' }, root }).choice, 'none');
  // the directory alone, without the explicit backend, is not the file store either
  assert.equal(chooseStore({ env: { STUDIO_CONTENT_DIR: tmp() }, root }).choice, 'none');
});

test('chooseStore: store-clone takes only an explicit path, never content:sync\'s default', () => {
  const parent = tmp('locale-parent-');
  const root = path.join(parent, 'site');
  mkdirSync(root);
  put(root, 'berlo.json', { id: 'minta-ceg', locales: ['hu', 'en'] });
  clone(prepared(), path.join(parent, 'site-content')); // where content:sync would look by default
  assert.equal(chooseStore({ env: {}, root }).choice, 'none');
  assert.equal(chooseStore({ env: { STUDIO_CONTENT_STORE_PATH: '  ' }, root }).choice, 'none');
  assert.equal(chooseStore({ env: { STUDIO_CONTENT_STORE_PATH: path.join(parent, 'not-there') }, root }).choice, 'none');
  assert.equal(chooseStore({ env: { STUDIO_CONTENT_STORE_PATH: '../site-content' }, root }).choice, 'store-clone');
});

test('store-clone reads <path>/content/nav.en.json, not <path>/nav.en.json, for an absolute and a relative path', async () => {
  const parent = tmp('locale-parent-');
  const root = path.join(parent, 'site');
  mkdirSync(root);
  const cloneDir = clone({ 'nav.en.json': { where: 'content root' } }, path.join(parent, 'store'));
  put(cloneDir, 'nav.en.json', { where: 'clone root' });
  assert.equal(storeContentRoot(cloneDir), path.join(cloneDir, 'content'));
  for (const value of [cloneDir, '../store', path.join('..', 'store') + path.sep]) {
    const chosen = chooseStore({ env: { STUDIO_CONTENT_STORE_PATH: value }, root });
    assert.equal(chosen.choice, 'store-clone', value);
    const opened = await openReader(chosen, { env: {}, root });
    assert.equal(opened.ok, true);
    assert.deepEqual(JSON.parse(new TextDecoder().decode(await opened.read('nav.en.json'))), { where: 'content root' }, value);
    assert.equal(await opened.read('nav.de.json'), null);
  }
});

test('the sync and the mirror gate use the one exported content-root join', () => {
  for (const file of ['content-sync.mjs', 'check-content-mirror.mjs']) {
    const source = readFileSync(path.join(REPO_ROOT, 'scripts', file), 'utf8');
    assert.match(source, /storeContentRoot\(/, file);
    assert.doesNotMatch(source, /join\((store|STORE_PATH\(\)), 'content'\)/, file);
  }
});

test('setup-state: a repository name that is not owner/name never reaches gh', () => {
  for (const contentRepo of ['--upload-pack=x/y', '-x/y', 'a b/c', 'owner/name;rm', 'plain', 'a/b/c']) {
    const r = chooseStore({ env: {}, setupState: { ids: { contentRepo } }, root: tree() });
    assert.equal(r.choice, 'none', contentRepo);
  }
  assert.equal(chooseStore({ env: {}, setupState: { ids: { contentRepo: 'minta-ceg/minta-tartalom' } }, root: tree() }).choice, 'setup-state');
});

test('setup-state: a missing gh and a gh that is not signed in are two different results', async () => {
  const root = tree();
  const chosen = chooseStore({ env: {}, setupState: STATE, root });
  const missing = await openReader(chosen, { env: {}, root, deps: { gh: fakeGh({ missing: true }) } });
  const signedOut = await openReader(chosen, { env: {}, root, deps: { gh: fakeGh({ signedIn: false }) } });
  assert.deepEqual([missing.ok, missing.reason], [false, 'gh-missing']);
  assert.deepEqual([signedOut.ok, signedOut.reason], [false, 'gh-not-signed-in']);

  // the real runner: a PATH without gh is "missing", with no spawn at all
  const spawned = [];
  const emptyBin = tmp('locale-bin-');
  const viaRunner = await openReader(chosen, { env: { PATH: emptyBin }, root, deps: { gh: ghRunner({ env: { PATH: emptyBin }, root, runFn: async (...a) => spawned.push(a) }) } });
  assert.equal(viaRunner.reason, 'gh-missing');
  assert.equal(spawned.length, 0);

  // and the gate says two different things
  const firstErrorWith = async (gh) => errors(await runGate({ root, env: {}, deps: { readState: () => STATE, gh } }))[0];
  const a = await firstErrorWith(fakeGh({ missing: true }));
  const b = await firstErrorWith(fakeGh({ signedIn: false }));
  assert.match(a, /not installed or not on PATH/);
  assert.match(b, /not signed in.*gh auth login/);
  assert.notEqual(a, b);
});

test('setup-state: a signed-in gh opens the content repository of the state on its default branch', async () => {
  const root = tree();
  const calls = [];
  const transportCalls = [];
  const r = await runGate({ root, env: {}, deps: { readState: () => STATE, gh: fakeGh({ calls }), gitTransport: gitTransport(prepared(), { calls: transportCalls }) } });
  assert.equal(r.exit, 0, JSON.stringify(r.lines));
  assert.match(infos(r)[0], /setup-state \(minta-ceg\/minta-tartalom@main\)/);
  assert.deepEqual(calls, [['api', 'repos/minta-ceg/minta-tartalom'], ['auth', 'token']]);
  assert.ok(transportCalls.length > 0, 'the documents were read through the store');
});

test('own-tree is refused for a non-seed id outside the source repository', async () => {
  const root = tree({ id: 'minta-ceg', content: prepared() });
  assert.deepEqual(chooseStore({ env: {}, root }).choice, 'none');
  const r = await runGate({ root, env: {}, deps: { readState: () => null } });
  assert.equal(r.exit, 1);
  assert.match(errors(r)[0], /no readable content store/);
  assert.match(errors(r)[0], /STUDIO_CONTENT_BACKEND=git/);
  assert.match(errors(r)[0], /gh auth login/);
  // the same tree with the seed id, or with the source marker, reads its own content/
  for (const own of [tree({ id: SEED_DESCRIPTOR_ID, content: prepared() }), tree({ content: prepared(), source: true })]) {
    const ok = await runGate({ root: own, env: {}, deps: { readState: () => null } });
    assert.equal(ok.exit, 0, JSON.stringify(ok.lines));
    assert.match(infos(ok)[0], /own-tree/);
  }
});

test('SEED_DESCRIPTOR_ID is the sample descriptor\'s id', (t) => {
  const sample = path.join(REPO_ROOT, 'berlo-sablon', 'pelda.berlo.json');
  if (!existsSync(sample)) return t.skip('berlo-sablon/pelda.berlo.json is not in this tree');
  assert.equal(JSON.parse(readFileSync(sample, 'utf8')).id, SEED_DESCRIPTOR_ID);
});

// ── 2.2 C6 (aiplus-secret-store v2): argv, child-env, scrub ──────────────────────────────────────────────────────

/** A tree whose `gh` is a fake file on a private PATH, with a spy in place of the spawn. */
function ghOnPath(answers) {
  const bin = tmp('locale-bin-');
  for (const name of ['gh', 'gh.exe']) {
    writeFileSync(path.join(bin, name), '');
    chmodSync(path.join(bin, name), 0o755);
  }
  const spawned = [];
  const runFn = async (file, args, opts) => {
    spawned.push({ file, args, env: opts.env });
    return answers(args);
  };
  return { bin, spawned, runFn };
}

const PARENT_SECRETS = {
  STUDIO_CONTENT_GITHUB_TOKEN: TOKEN,
  STUDIO_CONTENT_GITHUB_APP_KEY: `key-${TOKEN}`,
  STUDIO_CONTENT_TOKEN_SECRET: `svc-${TOKEN}`,
  AIPLUS_API_KEY: 'k7Qx9Lm2Pv8Rk4Tz6Wn3Yb5Hc1Jd0Fg',
  AWS_SECRET_ACCESS_KEY: 's3cr3tValue0123456789',
};

async function setupStateRun() {
  const root = tree();
  const { bin, spawned, runFn } = ghOnPath((args) =>
    args[0] === 'auth' ? { code: 0, stdout: `${TOKEN}\n`, stderr: '' } : { code: 0, stdout: JSON.stringify({ default_branch: 'main' }), stderr: '' },
  );
  // the parent holds secrets but declares no backend, so the gate takes the setup state and asks gh
  const env = { PATH: bin, HOME: '/h', GH_CONFIG_DIR: '/h/gh', XDG_RUNTIME_DIR: '/run/u', ...PARENT_SECRETS };
  const r = await runGate({ root, env, deps: { readState: () => STATE, gh: ghRunner({ env, root, runFn }), gitTransport: gitTransport(prepared()) } });
  return { r, spawned, env };
}

test('C6 argv: the token is in no spawned command\'s argument list', async () => {
  const { r, spawned } = await setupStateRun();
  assert.equal(r.exit, 0, JSON.stringify(r.lines));
  assert.equal(spawned.length, 2, 'gh api, gh auth token');
  for (const s of spawned) {
    assert.ok(!holdsToken(s.args.join(' ')), s.args[0]);
    assert.ok(path.isAbsolute(s.file));
  }
  // with the store in the environment nothing is spawned at all
  const none = ghOnPath(() => ({ code: 0, stdout: '', stderr: '' }));
  const g = await runGate({ root: tree(), env: { ...GIT_ENV, PATH: none.bin }, deps: { readState: () => STATE, gh: ghRunner({ env: { PATH: none.bin }, runFn: none.runFn }), gitTransport: gitTransport(prepared()) } });
  assert.equal(g.exit, 0, JSON.stringify(g.lines));
  assert.equal(none.spawned.length, 0);
});

test('C6 child-env: the gh child gets childEnv(\'gh\') and nothing else; no child of the gate gets the token', async () => {
  const { spawned, env } = await setupStateRun();
  const expected = childEnv('gh', { parent: env });
  for (const s of spawned) {
    assert.deepEqual(s.env, expected);
    for (const name of [...SECRET_ENV, ...Object.keys(PARENT_SECRETS), 'STUDIO_CONTENT_BACKEND', 'STUDIO_CONTENT_REPO']) assert.ok(!(name in s.env), `gh got ${name}`);
    assert.ok(!holdsToken(JSON.stringify(s.env)));
    for (const v of Object.values(PARENT_SECRETS)) assert.ok(!Object.values(s.env).includes(v));
  }
  // the keyring and gh config variables are kept, or a signed-in person would be told to sign in
  assert.equal(expected.GH_CONFIG_DIR, '/h/gh');
  assert.equal(expected.XDG_RUNTIME_DIR, '/run/u');
});

test('C6 scrub: makeScrub removes the plain, URL-encoded, base64 and JSON-escaped form, and each line of a multi-line value', () => {
  const scrub = makeScrub([TOKEN]);
  for (const [name, form] of Object.entries(FORMS)) {
    const out = scrub(`before ${form} after`);
    assert.ok(!holdsToken(out), name);
    assert.equal(out, 'before [redacted] after', name);
  }
  const pem = ['-----BEGIN FAKE KEY-----', 'a'.repeat(40), 'b'.repeat(40), '-----END FAKE KEY-----'].join('\n');
  const multi = makeScrub([pem]);
  assert.ok(!multi(`x ${'b'.repeat(40)} y`).includes('b'.repeat(40)));
  assert.ok(!multi(JSON.stringify({ k: pem })).includes('a'.repeat(40)));
  assert.equal(makeScrub(['abc', '', null])('abc stays: a short value is not a pattern'), 'abc stays: a short value is not a pattern');
  assert.deepEqual(envSecrets({ ...PARENT_SECRETS, STUDIO_CONTENT_REPO: 'a/b' }).length, 3);
});

test('C6 scrub: no output line, thrown message or refusal holds the token, whatever form the failure carries it in', async () => {
  const bodies = [...Object.values(FORMS), `Authorization: Bearer ${TOKEN}`, `GET /x?access_token=${FORMS.url}&page=2`, `{"token":"${FORMS.json}"}`, `basic ${FORMS.base64}`];
  for (const body of bodies) {
    for (const status of [401, 500, undefined]) {
      const fail = Object.assign(new Error(`[content-store] GitHub HTTP ${status}: ${body}`), status ? { status } : {});
      // the credential in the environment (git-env) …
      const viaEnv = await runGate({ root: tree(), env: { ...GIT_ENV }, deps: { readState: () => null, gitTransport: gitTransport(prepared(), { fail }) } });
      // … and taken from gh (setup-state)
      const viaGh = await runGate({ root: tree(), env: {}, deps: { readState: () => STATE, gh: fakeGh(), gitTransport: gitTransport(prepared(), { fail }) } });
      for (const r of [viaEnv, viaGh]) {
        assert.equal(r.exit, 1);
        assert.ok(!holdsToken(JSON.stringify(r)), `${status}: ${body.slice(0, 12)}`);
        assert.match(errors(r).join('\n'), status ? new RegExp(`HTTP ${status}`) : /read failed/);
        assert.ok(!errors(r).join('\n').includes('content-store] GitHub'), 'the remote text is not echoed');
      }
    }
    // a gh that fails and prints the token: named by its reason only
    const gh = await runGate({ root: tree(), env: {}, deps: { readState: () => STATE, gh: fakeGh({ signedIn: false, stderr: `HTTP 401 ${body}` }) } });
    assert.equal(gh.exit, 1);
    assert.ok(!holdsToken(JSON.stringify(gh)));
  }
  // openReader's results never carry the credential, opened or refused
  const opened = await openReader(chooseStore({ env: {}, setupState: STATE, root: tree() }), { env: {}, root: tree(), deps: { gh: fakeGh(), gitTransport: gitTransport(prepared()) } });
  assert.equal(opened.ok, true);
  assert.ok(!holdsToken(JSON.stringify(opened)) && !holdsToken(opened.describe));
  assert.equal(opened.scrub(`x ${TOKEN} y`), 'x [redacted] y', 'the scrub covers the token gh gave');
  assert.equal(readErrorCode(Object.assign(new Error(TOKEN), { code: `E ${TOKEN}` })), 'read failed');
  assert.equal(readErrorCode(Object.assign(new Error(TOKEN), { code: 'ENOTFOUND' })), 'ENOTFOUND');
});

// ── 2.3 the gate's core ──────────────────────────────────────────────────────────────────────────────────────────

test('UG-8 replayed: two locales, a store without en, a tree with en → fails naming both documents', async () => {
  // the tree's own content has `en`; the store the build reads does not
  const root = tree({ content: prepared() });
  const store = clone(baseOnly());
  const r = await runGate({ root, env: { STUDIO_CONTENT_STORE_PATH: store }, deps: { readState: () => null } });
  assert.equal(r.exit, 1);
  const e = errors(r);
  assert.equal(e.length, 2);
  assert.match(e[0], /^en: the landing pages\/landing\.en\.json is missing\. To fix: prepare the content with studio_prepare_site_language/);
  assert.match(e[1], /^en: the menu nav\.en\.json is missing\. To fix: prepare the content with studio_prepare_site_language/);
  assert.match(infos(r)[0], /read the content store: store-clone \(.*content\), because STUDIO_CONTENT_STORE_PATH names a content clone/);
});

test('a prepared language passes, and the line says which store was read and why', async () => {
  const r = await checkLocaleContent({ ...TWO, resolveStore: storeOf(prepared()) });
  assert.equal(r.exit, 0);
  assert.deepEqual(errors(r), []);
  assert.match(infos(r)[0], /read the content store: store-clone \(fixture\), because a test store/);
  assert.match(infos(r).join('\n'), /en: the landing is published and the menu is in step/);
});

test('an unpublished landing, in each form, is an ERROR naming the locale, the document, the state and the way out', async () => {
  const cases = [
    [landing(undefined, { publishAt: null }), 'unpublished'],
    [landing(undefined, { publishAt: '2999-01-01T00:00:00Z' }), 'unpublished'],
    [landing(undefined, { template: 'l2-solution' }), 'wrong-template'],
    ['{ broken', 'unreadable'],
    [landing(undefined, { publishAt: 'garbage' }), 'unreadable'],
  ];
  for (const [doc, state] of cases) {
    const r = await checkLocaleContent({ ...TWO, resolveStore: storeOf({ ...prepared(), 'pages/landing.en.json': doc }) });
    assert.equal(r.exit, 1, state);
    assert.deepEqual(errors(r).length, 1, state);
    assert.match(errors(r)[0], new RegExp(`^en: the landing pages/landing\\.en\\.json is ${state}\\. To fix: prepare the content with studio_prepare_site_language in the Studio, then run this check again$`));
  }
});

test('a menu that is out of step, invalid or missing is an ERROR', async () => {
  const cases = [
    [menu('en', [{ href: '/uj', label: 'new', order: 3 }]), /out-of-step with nav\.hu\.json/],
    [{ entries: 'no' }, /is invalid/],
    [undefined, /is missing/],
  ];
  for (const [doc, state] of cases) {
    const r = await checkLocaleContent({ ...TWO, resolveStore: storeOf({ ...prepared(), 'nav.en.json': doc }) });
    assert.equal(r.exit, 1);
    assert.equal(errors(r).length, 1);
    assert.match(errors(r)[0], /^en: the menu nav\.en\.json is /);
    assert.match(errors(r)[0], state);
    assert.match(errors(r)[0], /studio_prepare_site_language/);
  }
});

test('the two locale lists differ: refused with the sync command, and no store is resolved', async () => {
  let resolved = 0;
  const resolveStore = async () => ((resolved += 1), storeOf(prepared())());
  for (const [d, g] of [[['hu', 'en'], ['hu']], [['hu'], ['hu', 'en']], [['hu', 'en'], ['en', 'hu']]]) {
    const r = await checkLocaleContent({ descriptorLocales: d, generatedLocales: g, resolveStore });
    assert.equal(r.exit, 1);
    assert.match(errors(r)[0], /the locale lists differ: berlo\.json has \[.*\], src\/tenant\/nyelvek\.ts has \[.*\]\. .*npm run site:language -- sync/);
  }
  assert.equal(resolved, 0);
  // a hand edit of the locale file (UG-8's first move) is caught from the tree
  const r = await runGate({ root: tree({ locales: ['hu'], generated: ['hu', 'en'] }), env: {}, deps: { readState: () => assert.fail('no store on a list difference') } });
  assert.match(errors(r)[0], /npm run site:language -- sync/);
  // a file that cannot be read is refused too, never read as "one language"
  for (const lists of [{ descriptorLocales: null, generatedLocales: ['hu'] }, { descriptorLocales: ['hu'], generatedLocales: null }, { descriptorLocales: [], generatedLocales: [] }]) {
    assert.equal((await checkLocaleContent({ ...lists, resolveStore })).exit, 1);
  }
  assert.equal(resolved, 0);
});

test('one language makes no read: exit 0 with one INFO line, no store resolved', async () => {
  const r = await checkLocaleContent({ descriptorLocales: ['hu'], generatedLocales: ['hu'], resolveStore: () => assert.fail('no store for one language') });
  assert.deepEqual(r, { exit: 0, lines: [{ level: 'INFO', text: 'one language (hu): nothing to prove, no store was read' }] });
  // from a tree, with a declared git store that would fail if it were opened
  const transportCalls = [];
  const g = await runGate({
    root: tree({ locales: ['hu'] }),
    env: { ...GIT_ENV },
    deps: { readState: () => assert.fail('no setup state for one language'), gh: () => assert.fail('no gh for one language'), gitTransport: gitTransport({}, { calls: transportCalls }) },
  });
  assert.equal(g.exit, 0);
  assert.equal(g.lines.length, 1);
  assert.equal(transportCalls.length, 0);
});

test('a read error names itself and never falls through to another store', async () => {
  let resolved = 0;
  const fail = Object.assign(new Error('boom'), { status: 503 });
  const r = await checkLocaleContent({
    ...TWO,
    resolveStore: async () => ((resolved += 1), { ok: true, choice: 'git-env', why: 'a test', describe: 'a/b@main', read: async () => Promise.reject(fail) }),
  });
  assert.equal(r.exit, 1);
  assert.equal(resolved, 1);
  assert.match(errors(r)[0], /^en: reading the git-env store failed \(HTTP 503\)\..*gh auth login.*STUDIO_CONTENT_BACKEND=git/);
  // from a tree whose own content would pass: the declared git store's failure stands
  const root = tree({ id: SEED_DESCRIPTOR_ID, content: prepared(), source: true });
  const g = await runGate({ root, env: { ...GIT_ENV, STUDIO_CONTENT_STORE_PATH: clone(prepared()) }, deps: { readState: () => STATE, gitTransport: gitTransport(prepared(), { fail }) } });
  assert.equal(g.exit, 1);
  assert.match(errors(g)[0], /reading the git-env store failed \(HTTP 503\)/);
  assert.ok(!infos(g).some((l) => /own-tree|store-clone \(/.test(l)));
  // a store that cannot be resolved at all
  const none = await checkLocaleContent({ ...TWO, resolveStore: async () => Promise.reject(new Error(TOKEN)) });
  assert.equal(none.exit, 1);
  assert.ok(!holdsToken(JSON.stringify(none)));
  // an unreadable setup state is refused, not skipped
  const state = await runGate({ root: tree({ id: SEED_DESCRIPTOR_ID, content: prepared() }), env: {}, deps: { readState: () => { throw new Error('bad state'); } } });
  assert.equal(state.exit, 1);
  assert.match(errors(state)[0], /setup state .* is unreadable/);
});

test('none names the store variables and gh auth login; a half-set and a conflicting git store name their variables', async () => {
  const root = tree();
  const firstError = async (env) => errors(await runGate({ root, env, deps: { readState: () => null } }))[0];
  const none = await firstError({});
  for (const name of ['STUDIO_CONTENT_BACKEND=git', 'STUDIO_CONTENT_REPO', 'STUDIO_CONTENT_BRANCH', 'STUDIO_CONTENT_GITHUB_TOKEN', 'STUDIO_CONTENT_STORE_PATH', 'gh auth login']) assert.ok(none.includes(name), name);
  assert.match(await firstError({ STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_GITHUB_TOKEN: TOKEN }), /incomplete, missing: STUDIO_CONTENT_REPO, STUDIO_CONTENT_BRANCH\./);
  const conflict = await firstError({ ...GIT_ENV, STUDIO_CONTENT_TOKEN_SERVICE_URL: 'https://token.example', STUDIO_CONTENT_TOKEN_SECRET: `svc-${TOKEN}` });
  assert.match(conflict, /more than one credential branch set: STUDIO_CONTENT_GITHUB_TOKEN, STUDIO_CONTENT_TOKEN_SERVICE_URL, STUDIO_CONTENT_TOKEN_SECRET\./);
  assert.ok(!holdsToken(conflict));
});

test('frame: inherited is INFO, and a frame of its own prints no such line', async () => {
  const inherited = await checkLocaleContent({ ...TWO, resolveStore: storeOf(prepared()) });
  assert.equal(inherited.exit, 0);
  assert.ok(infos(inherited).some((l) => /^en: .*frame: inherited/.test(l)));
  const own = await checkLocaleContent({ ...TWO, resolveStore: storeOf({ ...prepared(), 'oldal-keret.en.json': { any: 'frame' } }) });
  assert.equal(own.exit, 0);
  assert.ok(!infos(own).some((l) => /inherited/.test(l)));
});

test('a routed locale whose landing has other blocks than the base\'s passes with its INFO line', async () => {
  for (const ids of [['hero', 'faq'], ['hero', 'faq', 'contact', 'extra'], ['faq', 'hero', 'contact']]) {
    const r = await checkLocaleContent({ ...TWO, resolveStore: storeOf({ ...prepared(), 'pages/landing.en.json': landing(ids) }) });
    assert.equal(r.exit, 0, ids.join(','));
    assert.deepEqual(errors(r), []);
    assert.ok(infos(r).some((l) => /^en: the landing's blocks differ from the base landing's \(pages\/landing\.hu\.json\); reported, not a failure here$/.test(l)));
  }
});

test('a locale code that is not two lower-case letters is refused before any read', async () => {
  const r = await checkLocaleContent({ descriptorLocales: ['hu', '../x'], generatedLocales: ['hu', '../x'], resolveStore: () => assert.fail('no store for a bad code') });
  assert.equal(r.exit, 1);
  assert.ok(!errors(r)[0].includes('../x'));
});

test('generatedLocales reads the rendered tuple, and nothing else', () => {
  assert.deepEqual(generatedLocales('export const locales = ["hu","en"] as const;'), ['hu', 'en']);
  assert.deepEqual(generatedLocales("export const locales = [ 'hu' ] as const;\nexport const defaultLocale = 'hu';"), ['hu']);
  assert.equal(generatedLocales('export const locales = makeLocales();'), null);
  assert.equal(generatedLocales('export const locales = [hu, "en"] as const;'), null);
  assert.equal(generatedLocales(''), null);
  const lists = readLocaleLists(REPO_ROOT);
  assert.deepEqual(lists.generatedLocales, lists.descriptorLocales, 'this tree\'s own two lists are in step');
  assert.deepEqual(readLocaleLists(tmp()), { descriptorLocales: null, generatedLocales: null });
});

// ── 8.1, 8.3 trees that are their own store, built the way their caller builds them ─────────────────────────────

const SAMPLE_DESCRIPTOR = path.join(REPO_ROOT, 'berlo-sablon', 'pelda.berlo.json');
/** What a gate child of a tree with no store setting sees: nothing of the store's variables. */
const noStoreEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('STUDIO_CONTENT_')));

/**
 * The release extract's parts the gate reads, as `scripts/studio-core/kiemel.mjs` writes them: the sample descriptor,
 * the locale file rendered from it, and the seed as `content/`. No `services/`, no `.studio-setup/`.
 */
function extractTree({ id } = {}) {
  const root = tmp('locale-extract-');
  const sample = JSON.parse(readFileSync(SAMPLE_DESCRIPTOR, 'utf8'));
  const locale = renderelMind(sample, { alap: path.dirname(SAMPLE_DESCRIPTOR) }).find((f) => f.ut === LOCALE_FILE);
  put(root, LOCALE_FILE, locale.tartalom);
  put(root, 'berlo.json', { ...sample, ...(id === undefined ? {} : { id }), $schema: './berlo.schema.json' });
  cpSync(path.join(REPO_ROOT, 'seed'), path.join(root, 'content'), { recursive: true });
  return root;
}

test('release extract: the sample descriptor is two-language and the seed rule reads the tree\'s own content/', async () => {
  const root = extractTree();
  assert.deepEqual(readLocaleLists(root), { descriptorLocales: ['hu', 'en'], generatedLocales: ['hu', 'en'] });
  assert.ok(!existsSync(path.join(root, 'services')) && !existsSync(path.join(root, '.studio-setup')));

  const chosen = chooseStore({ env: noStoreEnv(), root });
  assert.deepEqual([chosen.choice, chosen.dir], ['own-tree', path.join(root, 'content')]);
  assert.match(chosen.why, /seed tree/);

  const r = await runGate({ root, env: noStoreEnv() });
  assert.equal(r.exit, 0, JSON.stringify(r.lines));
  assert.match(infos(r)[0], /read the content store: own-tree \(.*content\), because a seed tree/);
  assert.ok(infos(r).includes('en: the landing is published and the menu is in step'), JSON.stringify(r.lines));
});

test('release extract: the same tree with another descriptor id is refused', async () => {
  const root = extractTree({ id: 'minta-ceg' });
  assert.equal(chooseStore({ env: noStoreEnv(), root }).choice, 'none');
  const r = await runGate({ root, env: noStoreEnv() });
  assert.equal(r.exit, 1);
  assert.match(errors(r)[0], /no readable content store/);
});

/** The design job's tree (`services/design/src/tema/futtat.ts`): the extract, plus the mirror check's `.tema/tar` copy. */
function designJobTree() {
  const root = extractTree();
  const tar = path.join(root, '.tema', 'tar');
  cpSync(path.join(root, 'content'), path.join(tar, 'content'), { recursive: true });
  return { root, tar };
}

test('design job: the gate of `check` (T3) and of `build` (T4) reads the tree\'s own content/ and says so', async () => {
  const { scripts } = JSON.parse(readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.match(scripts.check, /(^|&& )npm run check:locale-content( &&|$)/);
  assert.match(scripts.build, /^npm run -s check:locale-content && next build/);

  const { root, tar } = designJobTree();
  const r = await runGate({ root, env: noStoreEnv() });
  assert.equal(r.exit, 0, JSON.stringify(r.lines));
  assert.match(infos(r)[0], /own-tree .*because a seed tree/);
  // the copy is no store of the gate's: only the variable, which the two gates never get, would make it one
  assert.equal(chooseStore({ env: { STUDIO_CONTENT_STORE_PATH: tar }, root }).choice, 'store-clone');
});

test('design job: STUDIO_CONTENT_STORE_PATH is set for the content:sync child only', (t) => {
  const file = path.join(REPO_ROOT, 'services', 'design', 'src', 'tema', 'kapuk.ts');
  if (!existsSync(file)) return t.skip('services/design is not in this tree');
  const source = readFileSync(file, 'utf8');
  const sets = source.match(/STUDIO_CONTENT_STORE_PATH: \w+/g) ?? [];
  assert.equal(sets.length, 1);
  assert.match(source, /'content:sync'\], \{[^}]*env: \{ \.\.\.process\.env, STUDIO_CONTENT_STORE_PATH: tar \}/);
  assert.doesNotMatch(source, /process\.env(\.STUDIO_CONTENT_STORE_PATH|\[['"]STUDIO_CONTENT_STORE_PATH['"]\])/);
  // the two gates that meet the check run through `parancs`, which passes no environment of its own
  assert.match(source, /parancs\(cel, [^\n]*'npm', \['run', '-s', 'check'\]\)/);
  assert.match(source, /parancs\(cel, [^\n]*'npm', \['run', '-s', 'build'\]\)/);
  assert.match(source, /spawnSync\(cmd, args, \{ cwd: cel, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 900_000 \}\)/);
});

const KIT_CHECK = path.join(REPO_ROOT, 'services', 'design', 'scripts', 'kit-install-check.mjs');
/** The descriptor id the kit install check gives its tree (pinned against the script below). */
const KIT_ID = 'asztalos-minta';

test('kit install check: the renamed tree has no store of its own; a copy of its content/ is its store clone', async () => {
  const root = extractTree({ id: KIT_ID });
  assert.equal(chooseStore({ env: noStoreEnv(), root }).choice, 'none');

  const copy = tmp('locale-kit-store-');
  cpSync(path.join(root, 'content'), path.join(copy, 'content'), { recursive: true });
  const env = { ...noStoreEnv(), STUDIO_CONTENT_STORE_PATH: copy };
  assert.equal(chooseStore({ env, root }).choice, 'store-clone');
  const r = await runGate({ root, env });
  assert.equal(r.exit, 0, JSON.stringify(r.lines));
});

test('kit install check: the script renames the id and hands `npm run check` the copy', (t) => {
  if (!existsSync(KIT_CHECK)) return t.skip('services/design is not in this tree');
  const source = readFileSync(KIT_CHECK, 'utf8');
  assert.ok(source.includes(`id: '${KIT_ID}'`));
  assert.match(source, /cpSync\(join\(tree, 'content'\), join\(store, 'content'\), \{ recursive: true \}\)/);
  assert.match(source, /run\('npm', \['run', 'check'\], \{ STUDIO_CONTENT_STORE_PATH: storeCopy\(\) \}\)/);
});
