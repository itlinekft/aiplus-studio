// selfhost-update-path: the update walk on real throwaway git repositories, with a throwaway SSH signing key. An
// invented upstream ("up") publishes signed release tags; a person's clone renames origin to upstream, pushes to its
// own bare "site" repository, and works on top. npm is stubbed; git, the lock and the state file are real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { EXIT } from '../studio-admin/exit.mjs';
import { checkGates, cleanState, defaultDeps, failureReport, main, parseArgs, signerLine, signerLines, STATE_VERSION, UPDATE_FILE } from './update.mjs';
import { STORE_ENV } from './spawn.mjs';

const ID = ['-c', 'user.name=Pelda Kiado', '-c', 'user.email=kiado@pelda.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'init.defaultBranch=main'];
const git = (cwd, ...args) => execFileSync('git', [...ID, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const read = (root, rel) => readFileSync(join(root, rel), 'utf8');

const OWNERSHIP = {
  mag: ['src/lib/**'],
  magEgyeb: ['SECURITY.md', '.gitattributes', 'tulajdon.json', 'scripts/**'],
  berlo: ['src/tenant/**', 'docs/extension-points.md'],
  kivetMag: [],
  generaltFajlok: ['src/lib/gen.generated.json'],
};
const ATTRS = 'src/tenant/** merge=ours\ndocs/extension-points.md merge=ours\npackage-lock.json merge=ours\n';
const security = (line) => `# Security\n\n## Verifying a release\n\nSave this line as \`allowed_signers\`:\n\n\`\`\`\n${line}\n\`\`\`\n\n## Reporting\n\nPrivately.\n`;
const lines = (n, tag) => Array.from({ length: n }, (_, i) => `line ${i + 1}${tag && i === 4 ? ` ${tag}` : ''}`).join('\n') + '\n';

function keypair(dir, name) {
  const key = join(dir, name);
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', key]);
  const [type, body] = readFileSync(`${key}.pub`, 'utf8').trim().split(/\s+/);
  return { key, line: `kiado@pelda.invalid ${type} ${body}` };
}

function signedTag(cwd, tag, key) {
  git(cwd, '-c', 'gpg.format=ssh', '-c', `user.signingkey=${key}`, 'tag', '-s', tag, '-m', `release ${tag}`);
}

/**
 * The upstream: v1.0.0 and v1.1.0, both signed with the publisher key. v1.1.0 changes a core file, a core file the
 * person will also change (send.ts line 5), a tenant file the person will also change (Landing.tsx), a tenant file the
 * person never touches (theme.css), and README.md (neither list); it deletes src/lib/old.ts.
 */
function makeUpstream(base, { securityLine } = {}) {
  const up = join(base, 'up');
  mkdirSync(up);
  git(up, 'init', '-q', '-b', 'main');
  const pub = keypair(base, 'publisher');
  write(up, 'tulajdon.json', `${JSON.stringify(OWNERSHIP, null, 2)}\n`);
  write(up, '.gitattributes', ATTRS);
  write(up, '.gitignore', '.studio-setup/\n');
  write(up, 'SECURITY.md', securityLine === undefined ? security(pub.line) : securityLine);
  write(up, 'src/lib/core.ts', lines(10));
  write(up, 'src/lib/send.ts', lines(10));
  write(up, 'src/lib/old.ts', lines(3));
  write(up, 'src/tenant/Landing.tsx', lines(10));
  write(up, 'src/tenant/theme.css', lines(3));
  write(up, 'README.md', lines(10));
  write(up, 'package.json', '{"name":"pelda","version":"1.0.0"}\n');
  write(up, 'package-lock.json', '{"version":"1.0.0"}\n');
  git(up, 'add', '-A');
  git(up, 'commit', '-q', '-m', 'release v1.0.0');
  signedTag(up, 'v1.0.0', pub.key);
  write(up, 'src/lib/core.ts', lines(10).replace('line 9', 'line 9 upstream'));
  write(up, 'src/lib/send.ts', lines(10, 'upstream fix'));
  write(up, 'src/tenant/Landing.tsx', lines(10, 'upstream fix'));
  write(up, 'src/tenant/theme.css', lines(3).replace('line 1', 'line 1 upstream'));
  write(up, 'README.md', lines(10, 'upstream'));
  write(up, 'package-lock.json', '{"version":"1.1.0"}\n');
  git(up, 'rm', '-q', 'src/lib/old.ts');
  git(up, 'add', '-A');
  git(up, 'commit', '-q', '-m', 'release v1.1.0');
  signedTag(up, 'v1.1.0', pub.key);
  return { up, pub };
}

/** The person's clone at `tag`, as the setup walk leaves it: upstream renamed, the own site repository as origin. */
function makeSite(base, up, { tag = 'v1.0.0', driver = true } = {}) {
  const person = join(base, 'person');
  const site = join(base, 'site.git');
  git(base, 'clone', '-q', up, person);
  git(person, 'switch', '-q', '-C', 'main', tag);
  git(person, 'remote', 'rename', 'origin', 'upstream');
  git(base, 'init', '-q', '--bare', '-b', 'main', site);
  git(person, 'remote', 'add', 'origin', site);
  for (const [k, v] of [['user.name', 'Pelda Szemely'], ['user.email', 'szemely@pelda.invalid'], ['commit.gpgsign', 'false']]) git(person, 'config', k, v);
  if (driver) git(person, 'config', 'merge.ours.driver', 'true');
  git(person, 'push', '-q', 'origin', 'main', 'main:dev');
  return { person, site };
}

function personCommit(person, edits, message = 'own work') {
  for (const [rel, text] of Object.entries(edits)) {
    if (text === null) git(person, 'rm', '-q', rel);
    else write(person, rel, text);
  }
  git(person, 'add', '-A');
  git(person, 'commit', '-q', '-m', message);
  git(person, 'push', '-q', 'origin', 'main');
}

function fixture(opts = {}) {
  const base = mkdtempSync(join(tmpdir(), 'studio-update-'));
  const { up, pub } = makeUpstream(base, opts);
  const { person, site } = makeSite(base, up, opts);
  return { base, up, pub, person, site, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

/** The real transports of the clone, with npm stubbed: `npmAnswers[command]` or a pass; `npmCalls` records them. */
function depsFor(person, { npm = {} } = {}) {
  const calls = [];
  const d = defaultDeps(person);
  d.npm = async (args) => {
    const key = args.join(' ');
    calls.push(key);
    const a = npm[key];
    if (typeof a === 'function') return a();
    return a ?? { code: 0, stdout: '', stderr: '' };
  };
  d.npmCalls = calls;
  return d;
}

async function run(deps, ...argv) {
  const r = await main([...argv, '--lang', 'en'], deps);
  const result = JSON.parse(r.lines[r.lines.length - 1]);
  return { exit: r.code, key: result.key, step: result.step, text: r.lines.slice(0, -1).join('\n') };
}

const headOf = (cwd, rev = 'HEAD') => git(cwd, 'rev-parse', rev);
const stateOf = (person) => JSON.parse(read(person, join('.studio-setup', UPDATE_FILE)));

// ── units ─────────────────────────────────────────────────────────────────────────────────────────────────────────

test('signerLines returns every valid key line of the fixed block and rejects malformed lines', () => {
  const line = 'kiado@pelda.invalid ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIBMxnR1w7qAgyc7h4rNPboe9RLQXirJ5ys87Ij1QHlGW';
  const second = 'other@pelda.invalid ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIBMx';
  assert.equal(signerLine(security(line)), line);
  assert.equal(signerLine(security(line).replace(/\n/g, '\r\n')), line);
  assert.equal(signerLine('# Security\n\nno block\n'), null);
  assert.equal(signerLine(security(`${line} extra`)), null);
  assert.equal(signerLine(security('ssh-ed25519 AAAA')), null);
  assert.deepEqual(signerLines(security(`${line}\n${second}`)), [line, second]);
  assert.equal(signerLine(security(`${line}\n${second}`)), line, 'signerLine still returns the first line');
  assert.deepEqual(signerLines(security(`${line}\nbad line`)), [], 'any malformed line rejects the block');
  assert.equal(signerLine('## Verifying a release\n\n## Reporting\n```\n' + line + '\n```\n'), null, 'a fence under the next heading is not the block');
});

test('parseArgs: closed values, flags only where they belong', () => {
  assert.deepEqual(parseArgs(['merge', '--tag', 'v1.2.3', '--core-edits', 'keep']).flags, { '--tag': 'v1.2.3', '--core-edits': 'keep' });
  assert.throws(() => parseArgs(['merge', '--tag', 'latest']), (e) => e.key === 'setup.flagInvalid' && e.exit === EXIT.USAGE);
  assert.throws(() => parseArgs(['merge', '--core-edits', 'drop']), (e) => e.key === 'setup.flagInvalid');
  assert.throws(() => parseArgs(['push']), (e) => e.key === 'setup.flagMissing' && e.exit === EXIT.USAGE);
  assert.throws(() => parseArgs(['merge', '--target', 'preview']), (e) => e.key === 'setup.flagUnknown');
  assert.throws(() => parseArgs(['status', '--force', 'yes']), (e) => e.key === 'setup.flagUnknown');
  assert.throws(() => parseArgs(['pull']), (e) => e.key === 'setup.stepUnknown');
  assert.throws(() => parseArgs([]), (e) => e.key === 'setup.updateUsage');
});

test('cleanState keeps tags and commit ids only, with its version', () => {
  const sha = 'a'.repeat(40);
  assert.deepEqual(cleanState({ from: 'v1.0.0', to: 'v1.1.0; rm -rf', preMergeHead: sha, checkedHead: 'HEAD', x: 1 }), { v: STATE_VERSION, from: 'v1.0.0', preMergeHead: sha });
});

test('--help prints the usage and does nothing else', async () => {
  const r = await main(['--help', '--lang', 'en'], { exists: () => { throw new Error('touched'); } });
  assert.equal(r.code, EXIT.OK);
  assert.match(r.lines[0], /update\.mjs <command>/);
});

// ── status ────────────────────────────────────────────────────────────────────────────────────────────────────────

test('status: a newer release, a core edit and a tenant file whose upstream change would be dropped; nothing changes', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  personCommit(f.person, { 'src/lib/core.ts': lines(10).replace('line 1\n', 'line 1 mine\n'), 'src/tenant/Landing.tsx': lines(10).replace('line 1\n', 'line 1 mine\n') });
  const before = headOf(f.person);
  const r = await run(depsFor(f.person), 'status');
  assert.deepEqual([r.exit, r.key, r.step], [EXIT.OK, 'setup.updateAvailable', 'update-status']);
  assert.match(r.text, /you are on v1\.0\.0, the newest is v1\.1\.0/);
  assert.match(r.text, /src\/lib\/core\.ts \(edited\)/);
  assert.match(r.text, /src\/tenant\/Landing\.tsx is your file, and the release changed it too\. The update keeps your version.*git diff v1\.0\.0 v1\.1\.0 -- src\/tenant\/Landing\.tsx/);
  assert.doesNotMatch(r.text, /theme\.css is your file/, 'a tenant file only upstream changed arrives, so it is not named');
  const hu = await main(['status', '--lang', 'hu'], depsFor(f.person));
  assert.match(hu.lines.join('\n'), /src\/lib\/core\.ts \(módosítva\)/, 'the kind word in the person\'s language');
  assert.doesNotMatch(r.text, /package-lock\.json is your file/);
  assert.equal(headOf(f.person), before);
  assert.equal(git(f.person, 'status', '--porcelain'), '');
});

test('status: already on the newest release; a tag the person made is not a release', async (t) => {
  const f = fixture({ tag: 'v1.1.0' });
  t.after(f.cleanup);
  git(f.person, 'tag', 'v9.0.0');
  const r = await run(depsFor(f.person), 'status');
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.updateUpToDate']);
  assert.match(r.text, /\(v1\.1\.0\)/);
});

test('no upstream remote: every command stops with updateNoUpstream (2)', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  git(f.person, 'remote', 'remove', 'upstream');
  for (const argv of [['status'], ['merge'], ['after'], ['push', '--target', 'preview']]) {
    const r = await run(depsFor(f.person), ...argv);
    assert.deepEqual([r.exit, r.key], [EXIT.USAGE, 'setup.updateNoUpstream'], argv.join(' '));
  }
});

test('the source repository is refused with 4', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  write(f.person, 'services/provisioner/package.json', '{}\n');
  const r = await run(depsFor(f.person), 'status');
  assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.sourceRepoRefused']);
});

test('a state file of another shape is not guessed at', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  write(f.person, join('.studio-setup', UPDATE_FILE), '{"v": 0, "to": "v1.1.0"}\n');
  const r = await run(depsFor(f.person), 'after');
  assert.deepEqual([r.exit, r.key], [EXIT.USAGE, 'setup.updateStateUnknown']);
});

// ── merge ─────────────────────────────────────────────────────────────────────────────────────────────────────────

test('merge: a core edit stops it with 4 and nothing changes; --core-edits keep merges and carries it', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  const mine = lines(10).replace('line 1\n', 'line 1 mine\n');
  personCommit(f.person, { 'src/lib/core.ts': mine });
  const before = headOf(f.person);
  const refused = await run(depsFor(f.person), 'merge');
  assert.deepEqual([refused.exit, refused.key], [EXIT.REFUSED, 'setup.updateCoreEditsRefused']);
  assert.match(refused.text, /src\/lib\/core\.ts \(edited\)/);
  assert.equal(headOf(f.person), before);
  const r = await run(depsFor(f.person), 'merge', '--core-edits', 'keep');
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.updateMerged']);
  assert.equal(read(f.person, 'src/lib/core.ts'), mine.replace('line 9', 'line 9 upstream'), 'both changes, different hunks');
  assert.equal(git(f.person, 'rev-list', '--count', '--merges', `${before}..HEAD`), '1', 'a merge commit, never a fast-forward');
  assert.equal(stateOf(f.person).to, 'v1.1.0');
  assert.equal(stateOf(f.person).preMergeHead, before);
});

test('merge, the customise-then-update walk 2: the tenant file keeps the person\'s copy, and the dropped upstream change is named', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  const mine = lines(10).replace('line 5', 'line 5 mine');
  personCommit(f.person, { 'src/tenant/Landing.tsx': mine, 'package-lock.json': '{"version":"1.0.0","mine":true}\n' });
  const r = await run(depsFor(f.person), 'merge');
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.updateMerged']);
  assert.equal(read(f.person, 'src/tenant/Landing.tsx'), mine);
  assert.match(r.text, /src\/tenant\/Landing\.tsx is your file.*git diff v1\.0\.0 v1\.1\.0 -- src\/tenant\/Landing\.tsx/);
  assert.equal(read(f.person, 'src/tenant/theme.css'), lines(3).replace('line 1', 'line 1 upstream'), 'upstream-only change arrives');
  assert.doesNotMatch(r.text, /package-lock\.json is your file/, 'the lock is rebuilt by after, not reported');
  assert.equal(existsSync(join(f.person, 'src/lib/old.ts')), false);
});

test('merge: generated files rebuilt by after (lastmod.generated.json, docs/extension-points.md) are not reported as dropped tenant changes', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  // Simulate a release where both upstream and tenant already track src/data/lastmod.generated.json (merge=ours).
  write(f.up, '.gitattributes', read(f.up, '.gitattributes') + 'src/data/lastmod.generated.json merge=ours\n');
  write(f.up, 'src/data/lastmod.generated.json', '{"head":"v1.2"}\n');
  git(f.up, 'add', '.gitattributes', 'src/data/lastmod.generated.json');
  git(f.up, 'commit', '-q', '-m', 'v1.2 lastmod');
  signedTag(f.up, 'v1.2.0', f.pub.key);
  assert.equal((await run(depsFor(f.person), 'merge', '--tag', 'v1.2.0')).exit, EXIT.OK);
  git(f.person, 'push', '-q', 'origin', 'main');
  // Next release (v1.3.0) and tenant both modify lastmod.generated.json.
  write(f.up, 'src/data/lastmod.generated.json', '{"head":"v1.3"}\n');
  git(f.up, 'add', 'src/data/lastmod.generated.json');
  git(f.up, 'commit', '-q', '-m', 'v1.3 lastmod');
  signedTag(f.up, 'v1.3.0', f.pub.key);
  personCommit(f.person, { 'src/data/lastmod.generated.json': '{"head":"mine"}\n' });
  const r = await run(depsFor(f.person), 'merge', '--tag', 'v1.3.0');
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.updateMerged']);
  assert.doesNotMatch(r.text, /lastmod\.generated\.json/, 'rebuilt generated file must not appear in dropped report');
});

test('merge, the customise-then-update walk 4: without the driver the merge sets it, and the tenant file does not conflict', async (t) => {
  const f = fixture({ driver: false });
  t.after(f.cleanup);
  personCommit(f.person, { 'src/tenant/Landing.tsx': lines(10).replace('line 5', 'line 5 mine') });
  const s = await run(depsFor(f.person), 'status');
  assert.match(s.text, /merge driver \(merge\.ours\.driver\) is not set/);
  const r = await run(depsFor(f.person), 'merge');
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.updateMerged']);
  assert.match(r.text, /I set git's merge driver/);
  assert.equal(git(f.person, 'config', '--local', 'merge.ours.driver'), 'true');
});

test('merge: an unsigned tag, a tag signed by another key, and a renamed tag object are refused with 4', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  const before = headOf(f.person);
  git(f.up, 'commit', '-q', '--allow-empty', '-m', 'unsigned');
  git(f.up, 'tag', '-a', 'v1.2.0', '-m', 'release v1.2.0');
  const unsigned = await run(depsFor(f.person), 'merge', '--tag', 'v1.2.0');
  assert.deepEqual([unsigned.exit, unsigned.key], [EXIT.REFUSED, 'setup.updateTagUnverified']);
  const other = keypair(f.base, 'intruder');
  git(f.up, 'commit', '-q', '--allow-empty', '-m', 'foreign');
  signedTag(f.up, 'v1.3.0', other.key);
  const foreign = await run(depsFor(f.person), 'merge', '--tag', 'v1.3.0');
  assert.deepEqual([foreign.exit, foreign.key], [EXIT.REFUSED, 'setup.updateTagUnverified']);
  // an old signed object published under a newer name: the object names itself v1.1.0
  git(f.up, 'update-ref', 'refs/tags/v9.9.9', headOf(f.up, 'refs/tags/v1.1.0'));
  const replay = await run(depsFor(f.person), 'merge', '--tag', 'v9.9.9');
  assert.deepEqual([replay.exit, replay.key], [EXIT.REFUSED, 'setup.updateTagUnverified']);
  assert.equal(headOf(f.person), before);
});

test('merge: a release in use with no key block cannot verify anything (4)', async (t) => {
  const f = fixture({ securityLine: '# Security\n\nNo key here.\n' });
  t.after(f.cleanup);
  const r = await run(depsFor(f.person), 'merge');
  assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.updateSignerMissing']);
});

test('merge: a key edited in the working tree is not used; the release in use\'s committed SECURITY.md is', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  const other = keypair(f.base, 'intruder');
  git(f.up, 'commit', '-q', '--allow-empty', '-m', 'foreign');
  signedTag(f.up, 'v1.3.0', other.key);
  write(f.person, 'SECURITY.md', security(other.line));
  git(f.person, 'update-index', '--assume-unchanged', 'SECURITY.md');
  const r = await run(depsFor(f.person), 'merge', '--tag', 'v1.3.0', '--core-edits', 'keep');
  assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.updateTagUnverified']);
});

test('merge refuses a dirty tree, another branch, a main behind origin, and an older tag', async (t) => {
  const f = fixture({ tag: 'v1.1.0' });
  t.after(f.cleanup);
  const older = await run(depsFor(f.person), 'merge', '--tag', 'v1.0.0');
  assert.deepEqual([older.exit, older.key], [EXIT.REFUSED, 'setup.updateTagNotNewer']);
  const unknown = await run(depsFor(f.person), 'merge', '--tag', 'v7.0.0');
  assert.deepEqual([unknown.exit, unknown.key], [EXIT.USAGE, 'setup.updateTagUnknown']);
  write(f.person, 'README.md', 'dirty\n');
  const dirty = await run(depsFor(f.person), 'merge');
  assert.deepEqual([dirty.exit, dirty.key], [EXIT.REFUSED, 'setup.updateTreeDirty']);
  git(f.person, 'checkout', '-q', '--', 'README.md');
  git(f.person, 'switch', '-q', '-c', 'feature');
  const branch = await run(depsFor(f.person), 'merge');
  assert.deepEqual([branch.exit, branch.key], [EXIT.REFUSED, 'setup.updateNotOnMain']);
  git(f.person, 'switch', '-q', 'main');
  const other = join(f.base, 'other');
  git(f.base, 'clone', '-q', '-b', 'main', f.site, other);
  git(other, 'commit', '-q', '--allow-empty', '-m', 'from another machine');
  git(other, 'push', '-q', 'origin', 'main');
  const behind = await run(depsFor(f.person), 'merge');
  assert.deepEqual([behind.exit, behind.key], [EXIT.REFUSED, 'setup.updateBehindOrigin']);
});

test('merge: git refusing to start leaves nothing behind and shows git\'s reason', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  const deps = depsFor(f.person);
  const realGit = deps.git;
  deps.git = async (args) => (args[0] === 'merge' && args[1] === '--no-ff' ? { code: 128, stdout: '', stderr: 'fatal: refusing to merge for a test reason' } : realGit(args));
  const before = headOf(f.person);
  const r = await run(deps, 'merge');
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.updateMergeFailed']);
  assert.match(r.text, /\| fatal: refusing to merge for a test reason/);
  assert.equal(headOf(f.person), before);
  assert.deepEqual(stateOf(f.person), { v: STATE_VERSION });
});

// ── conflicts, resolve, abort ─────────────────────────────────────────────────────────────────────────────────────

test('resolve: a conflicted core file takes upstream\'s side; an own file waits for the person', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  personCommit(f.person, { 'src/lib/send.ts': lines(10, 'my fix'), 'README.md': lines(10, 'mine') });
  const m = await run(depsFor(f.person), 'merge', '--core-edits', 'keep');
  assert.deepEqual([m.exit, m.key], [EXIT.FAILED, 'setup.updateConflicts']);
  assert.match(m.text, /core src\/lib\/send\.ts, your site -, other files of yours README\.md/);
  const early = await run(depsFor(f.person), 'after');
  assert.deepEqual([early.exit, early.key], [EXIT.REFUSED, 'setup.updateMergeInProgress']);
  const r1 = await run(depsFor(f.person), 'resolve');
  assert.deepEqual([r1.exit, r1.key], [EXIT.FAILED, 'setup.updateOwnConflictsLeft']);
  assert.match(r1.text, /These core files took the release's version: src\/lib\/send\.ts/);
  assert.equal(read(f.person, 'src/lib/send.ts'), lines(10, 'upstream fix'));
  assert.ok(existsSync(join(f.person, '.git', 'MERGE_HEAD')), 'nothing committed while an own file is unmerged');
  write(f.person, 'README.md', lines(10, 'mine and upstream'));
  git(f.person, 'add', 'README.md');
  const r2 = await run(depsFor(f.person), 'resolve');
  assert.deepEqual([r2.exit, r2.key], [EXIT.OK, 'setup.updateResolved']);
  assert.equal(existsSync(join(f.person, '.git', 'MERGE_HEAD')), false);
});

test('resolve: a core file the person edited and upstream deleted is deleted; a tenant file the person deleted stays deleted', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  // a delete on one side and a change on the other conflicts with or without the driver (modify/delete)
  personCommit(f.person, { 'src/lib/old.ts': 'mine\n', 'src/tenant/Landing.tsx': null });
  const m = await run(depsFor(f.person), 'merge', '--core-edits', 'keep');
  assert.deepEqual([m.exit, m.key], [EXIT.FAILED, 'setup.updateConflicts']);
  const r = await run(depsFor(f.person), 'resolve');
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.updateResolved']);
  assert.equal(existsSync(join(f.person, 'src/lib/old.ts')), false);
  assert.equal(existsSync(join(f.person, 'src/tenant/Landing.tsx')), false);
});

test('abort restores the state before the merge; with no merge it refuses', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  personCommit(f.person, { 'README.md': lines(10, 'mine') });
  const before = headOf(f.person);
  const m = await run(depsFor(f.person), 'merge');
  assert.equal(m.key, 'setup.updateConflicts');
  const a = await run(depsFor(f.person), 'abort');
  assert.deepEqual([a.exit, a.key], [EXIT.OK, 'setup.updateAborted']);
  assert.equal(headOf(f.person), before);
  assert.equal(git(f.person, 'status', '--porcelain'), '');
  const again = await run(depsFor(f.person), 'abort');
  assert.deepEqual([again.exit, again.key], [EXIT.REFUSED, 'setup.updateNoMergeInProgress']);
});

test('a conflicted tulajdon.json blocks neither abort nor resolve: the rule is read from the committed tree', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  const rule = (glob) => `${JSON.stringify({ ...OWNERSHIP, kivetMag: [{ glob }] }, null, 2)}\n`;
  write(f.up, 'tulajdon.json', rule('src/lib/theirs/**'));
  git(f.up, 'commit', '-q', '-am', 'release v1.2.0');
  signedTag(f.up, 'v1.2.0', f.pub.key);
  personCommit(f.person, { 'tulajdon.json': rule('src/lib/mine/**') });
  const before = headOf(f.person);
  const m = await run(depsFor(f.person), 'merge', '--core-edits', 'keep');
  assert.deepEqual([m.exit, m.key], [EXIT.FAILED, 'setup.updateConflicts']);
  assert.match(read(f.person, 'tulajdon.json'), /^<<<<<<< /m, 'the working-tree rule holds conflict markers');
  const a = await run(depsFor(f.person), 'abort');
  assert.deepEqual([a.exit, a.key], [EXIT.OK, 'setup.updateAborted']);
  assert.equal(headOf(f.person), before);
  assert.equal((await run(depsFor(f.person), 'merge', '--core-edits', 'keep')).key, 'setup.updateConflicts');
  const r = await run(depsFor(f.person), 'resolve');
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.updateResolved']);
  assert.equal(read(f.person, 'tulajdon.json'), rule('src/lib/theirs/**'));
});

test('resolve finishes only the merge that merge started', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  personCommit(f.person, { 'src/lib/send.ts': lines(10, 'my fix') });
  assert.equal((await run(depsFor(f.person), 'merge', '--core-edits', 'keep')).key, 'setup.updateConflicts');
  git(f.person, 'merge', '--abort');
  write(f.up, 'README.md', lines(10, 'later, not a release'));
  git(f.up, 'commit', '-q', '-am', 'after v1.1.0');
  git(f.person, 'fetch', '-q', 'upstream');
  try {
    git(f.person, 'merge', '--no-ff', '--no-commit', 'upstream/main');
  } catch {
    // a conflict also leaves the hand-started merge in progress
  }
  assert.ok(existsSync(join(f.person, '.git', 'MERGE_HEAD')));
  const r = await run(depsFor(f.person), 'resolve');
  assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.updateMergeNotOurs']);
});

test('merge: a release two steps behind a key rotation names the next release to step through', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  const rotated = keypair(f.base, 'publisher-2');
  write(f.up, 'SECURITY.md', security(rotated.line));
  git(f.up, 'commit', '-q', '-am', 'release v1.2.0: the new key');
  signedTag(f.up, 'v1.2.0', f.pub.key);
  git(f.up, 'commit', '-q', '--allow-empty', '-m', 'release v1.3.0');
  signedTag(f.up, 'v1.3.0', rotated.key);
  const r = await run(depsFor(f.person), 'merge');
  assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.updateTagUnverified']);
  assert.match(r.text, /merge the next release first: merge --tag v1\.1\.0/);
  const named = await run(depsFor(f.person), 'merge', '--tag', 'v1.1.0', '--core-edits', 'keep');
  assert.notEqual(named.key, 'setup.updateTagUnverified');
});

test('merge: a tag name written in the tag message is not the tag\'s name', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  git(f.up, 'commit', '-q', '--allow-empty', '-m', 'release v1.2.0');
  git(f.up, '-c', 'gpg.format=ssh', '-c', `user.signingkey=${f.pub.key}`, 'tag', '-s', 'v1.2.0', '-m', 'release v1.2.0', '-m', 'tag v9.0.0');
  git(f.up, 'update-ref', 'refs/tags/v9.0.0', headOf(f.up, 'refs/tags/v1.2.0'));
  const before = headOf(f.person);
  const r = await run(depsFor(f.person), 'merge', '--tag', 'v9.0.0');
  assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.updateTagUnverified']);
  assert.equal(headOf(f.person), before);
});

test('merge: a release signed by a second listed signer in SECURITY.md verifies cleanly', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  const second = keypair(f.base, 'publisher-second');
  write(f.up, 'SECURITY.md', security(`${f.pub.line}\n${second.line}`));
  git(f.up, 'commit', '-q', '-am', 'release v1.2.0: add second signer');
  signedTag(f.up, 'v1.2.0', f.pub.key);
  git(f.up, 'commit', '-q', '--allow-empty', '-m', 'release v1.3.0: signed by second publisher');
  signedTag(f.up, 'v1.3.0', second.key);
  const step1 = await run(depsFor(f.person), 'merge', '--tag', 'v1.2.0', '--core-edits', 'keep');
  assert.equal(step1.exit, EXIT.OK);
  const step2 = await run(depsFor(f.person), 'merge', '--tag', 'v1.3.0', '--core-edits', 'keep');
  assert.equal(step2.exit, EXIT.OK);
});

// ── after and push ────────────────────────────────────────────────────────────────────────────────────────────────

test('after: installs, checks, commits only the lock and generated files, records the checked commit; then preview before production', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  const m = await run(depsFor(f.person), 'merge');
  assert.equal(m.key, 'setup.updateMerged');
  const early = await run(depsFor(f.person), 'push', '--target', 'preview');
  assert.deepEqual([early.exit, early.key], [EXIT.REFUSED, 'setup.updateNotChecked']);
  const deps = depsFor(f.person, {
    npm: {
      'install --no-audit --no-fund': () => (write(f.person, 'package-lock.json', '{"version":"1.1.0","rebuilt":true}\n'), { code: 0, stdout: '', stderr: '' }),
      'run -s tenant:extensions -- --doc': () => (write(f.person, 'docs/extension-points.md', '# generated\n'), { code: 0, stdout: '', stderr: '' }),
    },
  });
  const merged = headOf(f.person);
  const a = await run(deps, 'after');
  assert.deepEqual([a.exit, a.key], [EXIT.OK, 'setup.updateChecksOk']);
  assert.deepEqual(deps.npmCalls, [
    'install --no-audit --no-fund',
    'run -s lastmod',
    'run -s pages:utak',
    'run -s tenant:extensions -- --doc',
    'run -s lastmod -- --check',
    'run -s check',
    'exec -- tsc --noEmit -p .',
  ]);
  assert.deepEqual(git(f.person, 'diff', '--name-only', merged, 'HEAD').split('\n').sort(), ['docs/extension-points.md', 'package-lock.json']);
  assert.equal(stateOf(f.person).checkedHead, headOf(f.person));
  const prod = await run(depsFor(f.person), 'push', '--target', 'production');
  assert.deepEqual([prod.exit, prod.key], [EXIT.REFUSED, 'setup.updatePreviewFirst']);
  const pre = await run(depsFor(f.person), 'push', '--target', 'preview');
  assert.deepEqual([pre.exit, pre.key], [EXIT.OK, 'setup.updatePushed']);
  assert.equal(git(f.site, 'rev-parse', 'dev'), headOf(f.person));
  assert.notEqual(git(f.site, 'rev-parse', 'main'), headOf(f.person));
  const live = await run(depsFor(f.person), 'push', '--target', 'production');
  assert.deepEqual([live.exit, live.key], [EXIT.OK, 'setup.updatePushed']);
  assert.equal(git(f.site, 'rev-parse', 'main'), headOf(f.person));
});

test('after: a failing check records nothing and shows the output tail; a stray change stops it; a new commit needs after again', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  await run(depsFor(f.person), 'merge');
  const long = Array.from({ length: 80 }, (_, i) => `out ${i + 1}`).join('\n');
  const failing = await run(depsFor(f.person, { npm: { 'run -s check': { code: 1, stdout: long, stderr: '' } } }), 'after');
  assert.deepEqual([failing.exit, failing.key], [EXIT.FAILED, 'setup.updateChecksFailed']);
  assert.match(failing.text, /A check failed: npm run check/);
  assert.match(failing.text, /\| out 80/);
  assert.doesNotMatch(failing.text, /\| out 20\n/, 'only the last lines');
  assert.equal(stateOf(f.person).checkedHead, undefined);
  const stray = await run(depsFor(f.person, { npm: { 'run -s check': () => (write(f.person, 'src/tenant/x.ts', 'x\n'), { code: 0, stdout: '', stderr: '' }) } }), 'after');
  assert.deepEqual([stray.exit, stray.key], [EXIT.FAILED, 'setup.updateLeftChanges']);
  assert.match(stray.text, /src\/tenant\/x\.ts/);
  rmSync(join(f.person, 'src/tenant/x.ts'));
  const ok = await run(depsFor(f.person), 'after');
  assert.equal(ok.key, 'setup.updateChecksOk');
  personCommit(f.person, { 'src/tenant/y.ts': 'y\n' }, 'more own work');
  const pushed = await run(depsFor(f.person), 'push', '--target', 'preview');
  assert.deepEqual([pushed.exit, pushed.key], [EXIT.REFUSED, 'setup.updateNotChecked']);
});

test('after: the generated files are committed before the checks, which run on a clean tree; a manifest that never settles stops', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  await run(depsFor(f.person), 'merge');
  let stamp = 0;
  const regenerate = () => (write(f.person, 'src/lib/gen.generated.json', `{"stamp":${(stamp += 1)}}\n`), { code: 0, stdout: '', stderr: '' });
  let cleanAtCheck = null;
  const deps = depsFor(f.person, {
    npm: {
      'run -s lastmod': regenerate,
      'run -s check': () => ((cleanAtCheck = git(f.person, 'status', '--porcelain') === ''), { code: 0, stdout: '', stderr: '' }),
    },
  });
  const merged = headOf(f.person);
  const a = await run(deps, 'after');
  assert.deepEqual([a.exit, a.key], [EXIT.OK, 'setup.updateChecksOk']);
  assert.equal(cleanAtCheck, true, 'npm run check saw the committed tree');
  assert.deepEqual(git(f.person, 'diff', '--name-only', merged, 'HEAD').split('\n'), ['src/lib/gen.generated.json']);
  assert.equal(stateOf(f.person).checkedHead, headOf(f.person));

  const restless = depsFor(f.person, { npm: { 'run -s lastmod': regenerate, 'run -s lastmod -- --check': { code: 1, stdout: '', stderr: '' } } });
  const before = headOf(f.person);
  const r = await run(restless, 'after');
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.updateChecksFailed']);
  assert.match(r.text, /npm run lastmod -- --check/);
  assert.equal(restless.npmCalls.filter((c) => c === 'run -s lastmod').length, 3, 'three rounds, then it stops');
  assert.ok(!restless.npmCalls.includes('run -s check'), 'no check runs on a tree that did not settle');
  assert.equal(stateOf(f.person).checkedHead, undefined);
  assert.notEqual(headOf(f.person), before);
});

test('push: a moved remote branch is never overwritten', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  await run(depsFor(f.person), 'merge');
  assert.equal((await run(depsFor(f.person), 'after')).key, 'setup.updateChecksOk');
  const other = join(f.base, 'other');
  git(f.base, 'clone', '-q', '-b', 'dev', f.site, other);
  git(other, 'commit', '-q', '--allow-empty', '-m', 'someone else on dev');
  git(other, 'push', '-q', 'origin', 'dev');
  const moved = headOf(other);
  const r = await run(depsFor(f.person), 'push', '--target', 'preview');
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.updatePushRejected']);
  assert.equal(git(f.site, 'rev-parse', 'dev'), moved);
});

test('the update state file is owner-only and holds tags and commit ids only', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  await run(depsFor(f.person), 'merge');
  const s = stateOf(f.person);
  assert.deepEqual(Object.keys(s).sort(), ['from', 'preMergeHead', 'to', 'v']);
  if (process.platform !== 'win32') {
    const { statSync } = await import('node:fs');
    assert.equal(statSync(join(f.person, '.studio-setup', UPDATE_FILE)).mode & 0o777, 0o600);
  }
});

// ── a release that renames a tenant file (english-public-names D12) ──────────────────────────────────────────────

/** v1.2.0 on top of the fixture's upstream: the tenant file `Landing.tsx` moves to `Home.tsx`, content unchanged. */
function renameRelease(f) {
  git(f.up, 'mv', 'src/tenant/Landing.tsx', 'src/tenant/Home.tsx');
  git(f.up, 'commit', '-q', '-m', 'release v1.2.0');
  signedTag(f.up, 'v1.2.0', f.pub.key);
}

test('merge across a release that renames a tenant file the person edited: it stops on "deleted by them" and the person keeps the content', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  renameRelease(f);
  const own = lines(10).replace('line 9', 'line 9 own text');
  personCommit(f.person, { 'src/tenant/Landing.tsx': own });
  const m = await run(depsFor(f.person), 'merge', '--tag', 'v1.2.0');
  assert.deepEqual([m.exit, m.key], [EXIT.FAILED, 'setup.updateConflicts'], m.text);
  assert.equal(git(f.person, 'status', '--porcelain', '--', 'src/tenant/Landing.tsx'), 'UD src/tenant/Landing.tsx', 'modified by us, deleted by them');
  assert.equal(read(f.person, 'src/tenant/Landing.tsx'), own, 'the person\'s own content stays on the old path');
});

test('mutation: the same merge without the strategy options goes through silently, so the options are what the test above proves', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  renameRelease(f);
  personCommit(f.person, { 'src/tenant/Landing.tsx': lines(10).replace('line 9', 'line 9 own text') });
  const deps = depsFor(f.person);
  deps.mergeOptions = [];
  const m = await run(deps, 'merge', '--tag', 'v1.2.0');
  // git's default strategy detects the rename and merges with no conflict: the walk never stops for the person
  assert.equal(m.key, 'setup.updateMerged', m.text);
  assert.equal(existsSync(join(f.person, 'src/tenant/Landing.tsx')), false);
});

// `tenant-extension-gaps` U2, U3: every gate of the check chain runs, and each red gate is named with its own lines.
test('checkGates splits a chain of plain npm run steps; anything else runs the whole check', () => {
  assert.deepEqual(checkGates('{"scripts":{"check":"npm run check:a && npm run check:b"}}'), ['check:a', 'check:b']);
  assert.equal(checkGates('{"scripts":{"check":"npm run check:a && node x.mjs"}}'), null);
  assert.equal(checkGates('{"scripts":{}}'), null);
  assert.equal(checkGates('{"name":"x"}'), null);
  assert.equal(checkGates('not json'), null);
});

test('failureReport: one heading per red gate with its failure lines; a lone gate without them shows its tail', () => {
  const r = failureReport([
    { command: 'npm run check:authz', code: 1, lines: ['ok 1 - a', 'not ok 2 - NM-EN', 'ok 3 - b', '[check:authz] ERROR a selftest failed'] },
    { command: 'npm run check:lap-szerkezet', code: 1, lines: ['[check:lap-szerkezet] ERROR H4 — the props key "x"', 'done'] },
  ]);
  assert.equal(r[0], '── npm run check:authz (exit 1)');
  assert.ok(r.includes('not ok 2 - NM-EN') && r.includes('[check:authz] ERROR a selftest failed'));
  assert.ok(r.includes('── npm run check:lap-szerkezet (exit 1)'));
  assert.ok(r.includes('[check:lap-szerkezet] ERROR H4 — the props key "x"'));
  const many = Array.from({ length: 40 }, (_, i) => `not ok ${i}`);
  const capped = failureReport([{ command: 'a', code: 1, lines: many }, { command: 'b', code: 2, lines: [] }]);
  assert.ok(capped.includes('… 15 more failure line(s)'));
  const lone = Array.from({ length: 80 }, (_, i) => `out ${i + 1}`);
  assert.deepEqual(failureReport([{ command: 'npm run check', code: 1, lines: lone }]), lone.slice(-60));
});

test('after: a red gate does not hide the gates after it, and every red gate is named', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  await run(depsFor(f.person), 'merge');
  personCommit(f.person, { 'package.json': '{"name":"pelda","version":"1.0.0","scripts":{"check":"npm run check:a && npm run check:b && npm run check:c"}}\n' }, 'own check chain');
  const deps = depsFor(f.person, {
    npm: {
      'run -s check:a': { code: 1, stdout: 'not ok 1 - NM-EN\n', stderr: '' },
      'run -s check:c': { code: 1, stdout: '[check:c] ERROR H4 — the props key "tierNote"\n', stderr: '' },
    },
  });
  const r = await run(deps, 'after');
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.updateChecksFailed']);
  assert.ok(['run -s check:a', 'run -s check:b', 'run -s check:c', 'exec -- tsc --noEmit -p .'].every((c) => deps.npmCalls.includes(c)), deps.npmCalls.join(' | '));
  assert.ok(!deps.npmCalls.includes('run -s check'), 'the chain is not run as one command');
  assert.match(r.text, /A check failed: npm run check:a, npm run check:c/);
  assert.match(r.text, /── npm run check:a \(exit 1\)/);
  assert.match(r.text, /not ok 1 - NM-EN/);
  assert.match(r.text, /ERROR H4 — the props key "tierNote"/);
  assert.equal(stateOf(f.person).checkedHead, undefined);
  const green = await run(depsFor(f.person), 'after');
  assert.equal(green.key, 'setup.updateChecksOk');
});

test('push: production triggers a Vercel production deploy (bypassing SHA deduplication), preview does not, and trigger failure fails closed', async (t) => {
  const f = fixture();
  t.after(f.cleanup);
  await run(depsFor(f.person), 'merge');
  assert.equal((await run(depsFor(f.person), 'after')).key, 'setup.updateChecksOk');

  let triggered = 0;
  const preDeps = { ...depsFor(f.person), triggerProductionDeploy: async () => ((triggered += 1), { ok: true }) };
  const pre = await run(preDeps, 'push', '--target', 'preview');
  assert.deepEqual([pre.exit, pre.key], [EXIT.OK, 'setup.updatePushed']);
  assert.equal(triggered, 0, 'preview push must not trigger production deploy');

  const failDeps = { ...depsFor(f.person), triggerProductionDeploy: async () => ({ ok: false, key: 'setup.vercelLoginMissing', exit: EXIT.FAILED }) };
  const failed = await run(failDeps, 'push', '--target', 'production');
  assert.deepEqual([failed.exit, failed.key], [EXIT.FAILED, 'setup.vercelLoginMissing']);

  const okDeps = { ...depsFor(f.person), triggerProductionDeploy: async () => ((triggered += 1), { ok: true }) };
  const live = await run(okDeps, 'push', '--target', 'production');
  assert.deepEqual([live.exit, live.key], [EXIT.OK, 'setup.updatePushed']);
  assert.equal(triggered, 1, 'production push triggers Vercel deploy');
});

// ── site-second-language-guided D5: the locale gate, and only it, gets the store ──────────────────────────────────
// These cases set the update state by hand instead of running `merge`: `after` asks only that the release is merged.
const TWO_LANGUAGES = {
  'berlo.json': '{"id":"pelda","locales":["hu","en"]}\n',
  'src/tenant/nyelvek.ts': "export const locales = ['hu', 'en'] as const;\n",
};
const CHAIN = 'npm run check:nav && npm run check:content-mirror && npm run check:locale-content && npm run check:tenant';
const pkgWith = (check) => `${JSON.stringify({ name: 'pelda', version: '1.0.0', scripts: { check } })}\n`;
const FAKE_TOKEN = ['ghp', 'FAKEfakeFAKEfakeFAKEfakeFAKEfake0000'].join('_');
const SETTINGS = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'pelda/tartalom', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: FAKE_TOKEN };

function mergedSite(edits) {
  const f = fixture();
  personCommit(f.person, edits, 'the site');
  write(f.person, join('.studio-setup', UPDATE_FILE), `${JSON.stringify({ v: STATE_VERSION, from: 'v1.0.0', to: 'v1.0.0' })}\n`);
  return f;
}

/** `depsFor` with the second parameter of the `npm` dep recorded, and the store settings injected. */
function depsWithStore(person, { npm = {}, settings = SETTINGS } = {}) {
  const d = defaultDeps(person);
  const calls = [];
  d.npm = async (args, extra) => {
    const key = args.join(' ');
    calls.push({ key, args, extra });
    return npm[key] ?? { code: 0, stdout: '', stderr: '' };
  };
  d.asked = 0;
  d.localeStoreSettings = async () => ((d.asked += 1), settings);
  d.calls = calls;
  return d;
}

test('after, two languages: the gate list holds check:locale-content, and that gate alone gets the store settings; the token is in no argv', async (t) => {
  const f = mergedSite({ ...TWO_LANGUAGES, 'package.json': pkgWith(CHAIN) });
  t.after(f.cleanup);
  assert.deepEqual(checkGates(pkgWith(CHAIN)), ['check:nav', 'check:content-mirror', 'check:locale-content', 'check:tenant']);
  const deps = depsWithStore(f.person);
  const r = await run(deps, 'after');
  assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.updateChecksOk'], r.text);
  const gates = deps.calls.filter((c) => c.key.startsWith('run -s check:')).map((c) => c.key);
  assert.deepEqual(gates, ['run -s check:nav', 'run -s check:content-mirror', 'run -s check:locale-content', 'run -s check:tenant']);
  for (const c of deps.calls) {
    if (c.key === 'run -s check:locale-content') assert.deepEqual(c.extra, SETTINGS);
    else assert.equal(c.extra, undefined, c.key);
    assert.ok(!c.args.some((a) => a.includes(FAKE_TOKEN)), c.key);
  }
  assert.deepEqual(Object.keys(SETTINGS).filter((k) => !STORE_ENV.includes(k)), [], 'the settings are STORE_ENV names');
  assert.equal(deps.asked, 1);
  assert.ok(!r.text.includes(FAKE_TOKEN));
});

test('after, two languages: a red locale gate is named under its own heading, and the gates after it still run', async (t) => {
  const f = mergedSite({ ...TWO_LANGUAGES, 'package.json': pkgWith(CHAIN) });
  t.after(f.cleanup);
  const deps = depsWithStore(f.person, { npm: { 'run -s check:locale-content': { code: 1, stdout: '', stderr: '[check:locale-content] ERROR en: the landing pages/landing.en.json is missing. To fix: prepare the content\n' } } });
  const r = await run(deps, 'after');
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.updateChecksFailed']);
  assert.match(r.text, /── npm run check:locale-content \(exit 1\)/);
  assert.match(r.text, /ERROR en: the landing pages\/landing\.en\.json is missing/);
  assert.ok(deps.calls.some((c) => c.key === 'run -s check:tenant'));
  assert.ok(!r.text.includes(FAKE_TOKEN));
});

test('after, two languages: store settings that cannot be read make the locale gate red, and the other gates still run (U3)', async (t) => {
  const f = mergedSite({ ...TWO_LANGUAGES, 'package.json': pkgWith(CHAIN) });
  t.after(f.cleanup);
  const deps = depsWithStore(f.person);
  deps.localeStoreSettings = async () => {
    throw new Error(`gh said ${FAKE_TOKEN}`);
  };
  const r = await run(deps, 'after');
  assert.deepEqual([r.exit, r.key], [EXIT.FAILED, 'setup.updateChecksFailed'], r.text);
  assert.match(r.text, /npm run check:locale-content/);
  assert.match(r.text, /store settings could not be read/);
  assert.ok(!r.text.includes(FAKE_TOKEN));
  const ran = deps.calls.map((c) => c.key);
  assert.deepEqual(ran.filter((k) => k.startsWith('run -s check:')), ['run -s check:nav', 'run -s check:content-mirror', 'run -s check:tenant']);
  assert.equal(stateOf(f.person).checkedHead, undefined);
});

test('after, one language: no store is asked for and no child gets one, split chain or not', async (t) => {
  for (const check of [CHAIN, 'node tools/own-check.mjs']) {
    const f = mergedSite({ 'berlo.json': '{"id":"pelda","locales":["hu"]}\n', 'src/tenant/nyelvek.ts': "export const locales = ['hu'] as const;\n", 'package.json': pkgWith(check) });
    t.after(f.cleanup);
    const deps = depsWithStore(f.person);
    const r = await run(deps, 'after');
    assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.updateChecksOk'], r.text);
    assert.equal(deps.asked, 0);
    assert.ok(deps.calls.every((c) => c.extra === undefined));
    // a chain that cannot be split keeps the whole-check fallback
    assert.equal(deps.calls.some((c) => c.key === 'run -s check'), check !== CHAIN);
  }
});

test('after, two languages and a check script that cannot be split: the walk stops with the sentence before the check and starts no check child', async (t) => {
  for (const edits of [TWO_LANGUAGES, { 'berlo.json': '{"id":"pelda","locales":["hu"]}\n', 'src/tenant/nyelvek.ts': TWO_LANGUAGES['src/tenant/nyelvek.ts'] }]) {
    const f = mergedSite({ ...edits, 'package.json': pkgWith('npm run check:nav && node tools/own-check.mjs') });
    t.after(f.cleanup);
    const deps = depsWithStore(f.person);
    const r = await run(deps, 'after');
    assert.deepEqual([r.exit, r.key], [EXIT.REFUSED, 'setup.siteLanguageCheckNotSplit'], r.text);
    assert.match(r.text, /The site has a second language, and the check command in package\.json is not a plain chain of checks/);
    assert.deepEqual(deps.calls.filter((c) => /check|tsc/.test(c.key) && c.key !== 'run -s lastmod -- --check'), []);
    assert.equal(deps.asked, 0);
    assert.equal(stateOf(f.person).checkedHead, undefined);
  }
});

test('after, the Linux case: gh answers only with its config folder, the npm children never get it; the gate passes on the walk\'s settings and nobody is told to sign in', async (t) => {
  const f = mergedSite({ ...TWO_LANGUAGES, 'package.json': pkgWith(CHAIN) });
  t.after(f.cleanup);
  const { writeState, emptyState } = await import('./state.mjs');
  writeState(f.person, { ...emptyState(), ids: { contentRepo: 'pelda/tartalom' } });
  const bin = join(f.base, 'bin');
  const log = join(f.base, 'children.log');
  // every child writes its name, arguments and whole environment; gh refuses without its config folder
  write(bin, 'gh', `#!/usr/bin/env bash
{ echo "CHILD gh $*"; env; echo END; } >> "${log}"
if [ -z "$GH_CONFIG_DIR" ]; then echo "To get started with GitHub CLI, please sign in: gh auth login" >&2; exit 4; fi
if [ "$1 $2" = "auth token" ]; then echo "${FAKE_TOKEN}"; exit 0; fi
if [ "$1" = "api" ]; then echo '{"default_branch":"main"}'; exit 0; fi
exit 1
`);
  write(bin, 'npm', `#!/usr/bin/env bash
{ echo "CHILD npm $*"; env; echo END; } >> "${log}"
if [ "$*" = "run -s check:locale-content" ]; then
  if [ "$STUDIO_CONTENT_BACKEND" = "git" ] && [ -n "$STUDIO_CONTENT_GITHUB_TOKEN" ] && [ "$STUDIO_CONTENT_REPO" = "pelda/tartalom" ] && [ "$STUDIO_CONTENT_BRANCH" = "main" ]; then
    echo "[check:locale-content] INFO read the content store: git-env"; exit 0
  fi
  echo "[check:locale-content] ERROR gh is not signed in. Run: gh auth login (sign in)" >&2; exit 1
fi
exit 0
`);
  execFileSync('chmod', ['755', join(bin, 'gh'), join(bin, 'npm')]);
  const before = { PATH: process.env.PATH, GH_CONFIG_DIR: process.env.GH_CONFIG_DIR, token: process.env.STUDIO_CONTENT_GITHUB_TOKEN };
  process.env.PATH = `${bin}:${before.PATH}`;
  process.env.GH_CONFIG_DIR = join(f.base, 'gh-config');
  // a token in the walk's own environment is not inherited by any child either
  process.env.STUDIO_CONTENT_GITHUB_TOKEN = ['ghp', 'PARENTparentPARENTparentPARENTparent1'].join('_');
  try {
    const r = await run(defaultDeps(f.person), 'after');
    assert.deepEqual([r.exit, r.key], [EXIT.OK, 'setup.updateChecksOk'], r.text);
    assert.doesNotMatch(r.text, /sign in/i);
    assert.ok(!r.text.includes(FAKE_TOKEN));
    const children = read(f.base, 'children.log').split('END\n').filter((c) => c.trim() !== '').map((c) => ({ head: c.split('\n')[0], body: c }));
    const withToken = children.filter((c) => c.body.includes(FAKE_TOKEN)).map((c) => c.head);
    assert.deepEqual(withToken, ['CHILD npm run -s check:locale-content'], 'the token is in one child\'s environment, and in no argv');
    for (const c of children) {
      assert.ok(!c.head.includes(FAKE_TOKEN), c.head);
      assert.ok(!c.body.includes('ghp_PARENT'), c.head);
      if (c.head.startsWith('CHILD npm')) assert.doesNotMatch(c.body, /^GH_CONFIG_DIR=/m, c.head);
      if (c.head.startsWith('CHILD gh')) assert.match(c.body, /^GH_CONFIG_DIR=/m, c.head);
      if (c.head !== 'CHILD npm run -s check:locale-content') assert.doesNotMatch(c.body, /^STUDIO_CONTENT_/m, c.head);
    }
    assert.ok(children.some((c) => c.head === 'CHILD gh auth token'));
    assert.ok(children.some((c) => c.head === 'CHILD npm run -s check:content-mirror'));
  } finally {
    process.env.PATH = before.PATH;
    for (const [k, v] of [['GH_CONFIG_DIR', before.GH_CONFIG_DIR], ['STUDIO_CONTENT_GITHUB_TOKEN', before.token]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
