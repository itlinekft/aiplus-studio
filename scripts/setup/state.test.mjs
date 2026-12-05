// studio-self-host-setup 4.2: the state file and the single-writer lock (design D2). Temp-dir fixtures only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { msg } from '../studio-admin/messages.mjs';
import { STEPS, StateError, acquireLock, emptyState, markPassed, migrateState, readState, resume, stripUserinfo, validateState, withLock, writeState } from './state.mjs';

const STATE = fileURLToPath(new URL('./state.mjs', import.meta.url));
const tmp = () => mkdtempSync(join(tmpdir(), 'setup-state-'));
const refused = (key, field) => (e) => e instanceof StateError && e.key === key && (field === undefined || e.field === field);

test('a state of the closed shape round-trips, owner-only', () => {
  const root = tmp();
  let s = markPassed(emptyState(), 'prereq', 'prereq-tools', new Date('2026-11-20T10:00:00Z'));
  s = {
    ...s,
    answers: { business: true, paid: false, plan: 'pro' },
    tokenExpiry: '2027-11-20',
    ids: { siteId: 'pelda-kft', siteRepo: 'pelda/pelda-web', contentRepo: 'pelda/pelda-tartalom', devAlias: 'pelda-web-git-dev-pelda.vercel.app' },
    denyAdded: { settingsPath: '/tmp/x/settings.local.json', rules: ['Bash(gh auth token:*)'] },
  };
  writeState(root, s);
  assert.deepEqual(readState(root), s);
  if (process.platform !== 'win32') assert.equal(statSync(join(root, '.studio-setup', 'state.json')).mode & 0o777, 0o600);
  assert.deepEqual(readState(tmp()), emptyState(), 'absent is empty');
});

test('appReplace (selfhost-github-app-setup round 2): roles, App names and the unnamed flag only', () => {
  const ok = { ...emptyState(), appReplace: { roles: ['write'], orphans: ['pelda-site-read-6001'], unnamed: true } };
  assert.deepEqual(validateState(ok), ok);
  assert.deepEqual(validateState({ ...emptyState(), appReplace: { roles: [], orphans: [] } }).appReplace, { roles: [], orphans: [] });
  assert.throws(() => validateState({ ...emptyState(), appReplace: { roles: ['admin'], orphans: [] } }), refused('setup.stateInvalid', 'state.appReplace.roles'));
  assert.throws(() => validateState({ ...emptyState(), appReplace: { roles: ['read', 'read'], orphans: [] } }), refused('setup.stateInvalid', 'state.appReplace.roles'));
  assert.throws(() => validateState({ ...emptyState(), appReplace: { roles: [], orphans: ['Not A Slug'] } }), refused('setup.stateInvalid', 'state.appReplace.orphans.0'));
  assert.throws(() => validateState({ ...emptyState(), appReplace: { roles: [], orphans: [], unnamed: false } }), refused('setup.stateInvalid', 'state.appReplace.unnamed'));
  assert.throws(() => validateState({ ...emptyState(), appReplace: { roles: [], orphans: [], key: 'x' } }), refused('setup.stateUnknownField', 'state.appReplace.key'));
});

test('an unknown field is refused, at every level, naming the field only', () => {
  assert.throws(() => validateState({ ...emptyState(), extra: 1 }), refused('setup.stateUnknownField', 'state.extra'));
  assert.throws(() => validateState({ ...emptyState(), ids: { siteId: 'a', vercelToken: 'x' } }), refused('setup.stateUnknownField', 'state.ids.vercelToken'));
  assert.throws(() => validateState({ ...emptyState(), steps: { deploy: { passedAt: '2026-11-20T10:00:00Z', check: 'x' } } }), refused('setup.stateUnknownField'));
  assert.throws(() => validateState({ ...emptyState(), answers: { plan: 'enterprise' } }), refused('setup.stateInvalid', 'state.answers.plan'));
  const root = tmp();
  writeFileSync(join(root, 'x'), '');
  assert.throws(() => writeState(root, { ...emptyState(), webhookSecret: 'x' }), refused('setup.stateUnknownField'));
});

test('no value field is accepted: no secret field exists, and a token-shaped string is refused anywhere', () => {
  for (const f of ['token', 'contentToken', 'webhookSecret', 'sessionSecret', 'vercelToken', 'password']) {
    assert.throws(() => validateState({ ...emptyState(), [f]: 'x' }), refused('setup.stateUnknownField'), f);
  }
  const pat = ['github', 'pat', 'INVENTED0123456789abcdefghijklmnop'].join('_');
  assert.throws(() => validateState({ ...emptyState(), ids: { siteRepo: pat } }), refused('setup.stateSecretRefused', 'state.ids.siteRepo'));
  assert.throws(
    () => validateState({ ...emptyState(), denyAdded: { settingsPath: '/x', rules: [`Bash(echo ${['ghp', 'INVENTED0123456789abcdefghij'].join('_')})`] } }),
    refused('setup.stateSecretRefused'),
  );
  assert.throws(() => validateState({ ...emptyState(), tokenExpiry: pat }), (e) => e instanceof StateError && !e.message.includes(pat));
});

test('an origin URL with userinfo is stored without it', () => {
  const root = tmp();
  writeState(root, { ...emptyState(), originUrl: `https://pelda:${['github', 'pat', 'INVENTED0123456789abcdefgh'].join('_')}@github.com/pelda/studio.git` });
  const raw = readFileSync(join(root, '.studio-setup', 'state.json'), 'utf8');
  assert.ok(!raw.includes('INVENTED') && !raw.includes('pelda:'));
  assert.equal(readState(root).originUrl, 'https://github.com/pelda/studio.git');
  assert.equal(stripUserinfo('https://x-access-token@github.com/a/b'), 'https://github.com/a/b');
  assert.equal(stripUserinfo('git@github.com:a/b.git'), 'github.com:a/b.git');
  assert.equal(stripUserinfo('https://github.com/a/b.git'), 'https://github.com/a/b.git');
  assert.throws(() => validateState({ ...emptyState(), originUrl: 'https://u:p@github.com/a/b' }), refused('setup.stateSecretRefused', 'state.originUrl'));
});

test('the lock: one writer; a live holder refuses, a gone one is taken over with a log line', async () => {
  const root = tmp();
  const a = acquireLock(root, { pid: 111, isAlive: () => true });
  assert.throws(() => acquireLock(root, { pid: 222, isAlive: () => true }), refused('setup.lockHeld'));
  const lines = [];
  const b = acquireLock(root, { pid: 222, isAlive: (p) => p !== 111, log: (l) => lines.push(l) });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /stale lock \(pid 111/);
  a.release(); // not its lock any more: left alone
  assert.equal(readFileSync(join(root, '.studio-setup', 'lock'), 'utf8').trim(), '222');
  b.release();
  assert.ok(!existsSync(join(root, '.studio-setup', 'lock')));
  await withLock(root, async () => assert.ok(existsSync(join(root, '.studio-setup', 'lock'))));
  assert.ok(!existsSync(join(root, '.studio-setup', 'lock')));
});

test('kill and resume: a killed holder leaves its lock, the next call takes it over and re-runs every passed check', async () => {
  const root = tmp();
  const child = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { acquireLock, emptyState, markPassed, writeState } from ${JSON.stringify(STATE)};
const root = ${JSON.stringify(root)};
acquireLock(root);
let s = emptyState();
for (const id of ['prereq', 'signin', 'repos']) s = markPassed(s, id, id + '-check');
writeState(root, s);
console.log('ready');
setInterval(() => {}, 1000);`,
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  await new Promise((done) => child.stdout.on('data', (c) => String(c).includes('ready') && done()));
  assert.throws(() => acquireLock(root), refused('setup.lockHeld'), 'a live holder keeps it');
  child.kill('SIGKILL');
  await new Promise((done) => child.on('exit', done));

  const lines = [];
  const lock = acquireLock(root, { log: (l) => lines.push(l) });
  assert.match(lines.join('\n'), new RegExp(`pid ${child.pid} is gone`));
  const ran = [];
  const check = (id, ok) => async () => (ran.push(id), ok);
  const r = await resume(readState(root), { prereq: check('prereq', true), signin: check('signin', false), repos: check('repos', true) });
  assert.deepEqual(ran, ['prereq', 'signin', 'repos'], 'every passed check runs again');
  assert.deepEqual(r.failed, ['signin']);
  assert.equal(r.next, 'signin', 'the walk restarts at the first failing step');
  writeState(root, r.state);
  assert.deepEqual(Object.keys(readState(root).steps), ['prereq', 'repos']);
  lock.release();

  const all = await resume(markPassed(emptyState(), 'prereq', 'x'), { prereq: async () => true });
  assert.equal(all.next, 'signin');
  const thrown = await resume(markPassed(emptyState(), 'prereq', 'x'), { prereq: async () => { throw new Error('net'); } });
  assert.equal(thrown.next, 'prereq');
});

// studio-self-host-setup 13.8: two walks find the same stale lock; the one that comes second must not take the first's.
test('a stale lock taken over by two walks at once ends with one holder', () => {
  const root = mkdtempSync(join(tmpdir(), 'setup-state-'));
  const dir = join(root, '.studio-setup');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'lock'), '999999\n');
  const alive = new Set([101, 102]);
  let a = null;
  // B judges the old holder dead; just then A does the same, takes the lock over and writes its own pid
  const isAliveB = (p) => {
    if (p === 999999 && a === null) a = acquireLock(root, { pid: 101, isAlive: (q) => alive.has(q), log: () => {} });
    return alive.has(p);
  };
  assert.throws(() => acquireLock(root, { pid: 102, isAlive: isAliveB, log: () => {} }), refused('setup.lockHeld'));
  assert.ok(a, 'A holds the lock');
  assert.equal(readFileSync(join(dir, 'lock'), 'utf8').trim(), '101', 'A keeps it; B put it back');
  assert.deepEqual(readdirSync(dir).filter((n) => n !== 'lock'), [], 'no claim file left');
  a.release();
  assert.ok(!existsSync(join(dir, 'lock')));
});

// studio-self-host-setup 15.4: the pid is written before the lock appears, by a link from a temp file of its own.
test('15.4: the lock appears already holding its pid, and no temp file is left behind', () => {
  const root = tmp();
  const dir = join(root, '.studio-setup');
  const a = acquireLock(root, { pid: 4242, isAlive: () => true });
  assert.equal(readFileSync(join(dir, 'lock'), 'utf8'), '4242\n');
  assert.equal(statSync(join(dir, 'lock')).nlink, 1, 'the temp link is gone');
  assert.equal(statSync(join(dir, 'lock')).mode & 0o777, 0o600);
  assert.throws(() => acquireLock(root, { pid: 4343, isAlive: () => true }), refused('setup.lockHeld'));
  assert.deepEqual(readdirSync(dir), ['lock'], 'a refused call leaves no temp file');
  a.release();
  assert.deepEqual(readdirSync(dir), []);
});

test('15.4: a reader racing a walk that takes and releases the lock never sees it without a pid', async () => {
  const root = tmp();
  const done = join(root, 'done');
  const child = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { writeFileSync } from 'node:fs';
import { acquireLock } from ${JSON.stringify(STATE)};
const root = ${JSON.stringify(root)};
for (let i = 0; i < 3000; i += 1) acquireLock(root, { isAlive: () => true }).release();
writeFileSync(${JSON.stringify(done)}, '');`,
    ],
    { stdio: 'ignore' },
  );
  const lock = join(root, '.studio-setup', 'lock');
  const stop = Date.now() + 20_000;
  let seen = 0;
  while (!existsSync(done) && Date.now() < stop) {
    let text;
    try {
      text = readFileSync(lock, 'utf8');
    } catch {
      continue;
    }
    seen += 1;
    assert.match(text, /^\d+\n$/, 'the lock holds its pid whenever it is seen');
  }
  await new Promise((r) => (child.exitCode !== null ? r() : child.on('exit', r)));
  assert.ok(existsSync(done), 'the walk finished');
  void seen;
});

test('the lock-held text names the lock file to delete when no walk runs', () => {
  for (const lang of ['hu', 'en']) assert.match(msg('lockHeld', {}, lang, 'setup'), /\.studio-setup\/lock/);
});

test('seed comes before env: the dev deployment env rebuilds renders the real pages from the store', () => {
  // measured in the 9.6 person walk: with env first, the dev build failed on the `mcp` page of an empty store
  assert.ok(STEPS.indexOf('seed') < STEPS.indexOf('env'));
  assert.ok(STEPS.indexOf('repos') < STEPS.indexOf('seed'), 'seed writes into the content repository repos made');
});

// ── selfhost-github-app-setup D6: the App ids in the state, and the step rename ──────────────────────────────────

test('ids.githubApp holds numbers and names only; any other field, a key or a bad value is refused naming the field', () => {
  const g = { owner: 'pelda-owner', ownerType: 'User', ownerId: 4242, read: { id: 9001, slug: 'pelda-site-read-0a0a', installation: 55 }, write: { id: 9002, slug: 'pelda-studio-write-0a0a' } };
  const base = { ...emptyState(), ids: { contentRepo: 'pelda-owner/pelda-tartalom', githubApp: g } };
  assert.deepEqual(validateState(base).ids.githubApp, g);
  const bad = [
    [{ ...g, pem: '-----BEGIN' }, 'state.ids.githubApp'],
    [{ ...g, read: { ...g.read, pem: 'x' } }, 'state.ids.githubApp.read'],
    [{ ...g, ownerType: 'Bot' }, 'state.ids.githubApp.ownerType'],
    [{ ...g, ownerId: '4242' }, 'state.ids.githubApp.ownerId'],
    [{ ...g, read: { ...g.read, id: 0 } }, 'state.ids.githubApp.read.id'],
    [{ ...g, read: { ...g.read, slug: 'Bad Slug' } }, 'state.ids.githubApp.read.slug'],
    [{ ...g, read: { ...g.read, installation: -1 } }, 'state.ids.githubApp.read.installation'],
    [{ ...g, owner: 'a/b' }, 'state.ids.githubApp.owner'],
  ];
  for (const [value, field] of bad) {
    assert.throws(() => validateState({ ...base, ids: { ...base.ids, githubApp: value } }), (e) => e instanceof StateError && e.field.startsWith(field), field);
  }
});

test('the step list has app where tokens was; a state naming tokens is read as app, an app mark kept', () => {
  assert.ok(STEPS.includes('app') && !STEPS.includes('tokens'));
  assert.equal(STEPS.indexOf('app'), STEPS.indexOf('site') + 1);
  const passed = { passedAt: '2026-11-20T10:00:00.000Z', check: 'x' };
  const later = { passedAt: '2026-12-01T10:00:00.000Z', check: 'y' };
  assert.deepEqual(migrateState({ ...emptyState(), steps: { tokens: passed } }).steps, { app: passed });
  assert.deepEqual(migrateState({ ...emptyState(), steps: { tokens: passed, app: later } }).steps, { app: later });
  const untouched = { ...emptyState(), steps: { app: later } };
  assert.equal(migrateState(untouched), untouched);
  assert.equal(migrateState(null), null);
});
