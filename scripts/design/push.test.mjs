// The push command of the design recipe (selfhost-design-recipe 5.2, design D6): nothing leaves the machine without a
// pass for exactly that commit or a verified undo commit, and never by force. Real git on throwaway sites, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

import { msg } from '../studio-admin/messages.mjs';
import { RUN_RECORD, commitContent, removeLiveTypes } from './drafts.mjs';
import { passHolds, pushCode, pushContent } from './push.mjs';
import { publishedState } from './content-paths.mjs';
import { RunStop, confirmLive, readRun, recordSnapshot, undoRun, verifyUndo, writeRun } from './run.mjs';
import { build, contentWritten, page, passed, put, site, started, studioPublishes, text } from './run-fixture.mjs';

const SCRIPT = join(import.meta.dirname, 'push.mjs');
const WORDS = 'igen, mehet';

async function stop(promise) {
  try {
    await promise;
  } catch (e) {
    assert.ok(e instanceof RunStop, String(e?.stack ?? e));
    return e;
  }
  assert.fail('expected a stop');
}

test('a code push needs a pass for exactly the checked-out commit', async () => {
  const s = site();
  const { runDir } = await started(s);
  const commit = build(s);
  const push = (target) => pushCode({ root: s.root, runDir, checkout: s.checkout, target, words: WORDS, deps: s.deps });
  const before = s.remote('dev');

  const none = await stop(push('dev'));
  assert.deepEqual([none.key, none.say], ['no-pass', 'pushRefusedNoPass']);
  passed(s, runDir, commit);
  assert.equal(passHolds(runDir, commit), true);

  // a change after the yes: another commit has no pass
  put(s.root, 'src/tenant/brand.css', ':root { --brand: #000; }\n');
  assert.equal((await stop(push('dev'))).key, 'uncommitted-changes');
  s.git('commit', '--quiet', '-am', 'one more fix');
  assert.equal((await stop(push('dev'))).key, 'no-pass');
  // a draft changed after the yes: the sheet no longer covers the drafts
  s.git('reset', '--quiet', '--hard', commit);
  put(join(runDir, 'drafts'), 'pages-draft/index.hu.json', page('index', 'Pénteken jövünk.'));
  assert.equal((await stop(push('dev'))).key, 'no-pass');
  put(join(runDir, 'drafts'), 'pages-draft/index.hu.json', page('index', 'Kedden jövünk.'));
  assert.equal(s.remote('dev'), before, 'nothing was pushed');

  assert.equal((await stop(push('main'))).key, 'dev-first', 'the live branch only takes what is on the Studio branch');
  assert.equal((await stop(pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'dev', words: ' ', deps: s.deps }))).key, 'usage');
  assert.deepEqual(await push('dev'), { commit, target: 'dev', sent: true, undo: false });
  assert.equal(s.remote('dev'), commit);
  await push('main');
  assert.equal(s.remote('main'), commit);
  assert.deepEqual(readRun(runDir).answers.map((a) => a.step), ['push-dev', 'push-main']);
});

test('it never forces, and never sends a path outside the tenant layer', async () => {
  const s = site();
  const { runDir } = await started(s);
  // somebody else moved the Studio branch meanwhile
  const bare = (...args) => spawnSync('git', ['-C', `${s.root}.git`, '-c', 'user.name=t', '-c', 'user.email=t@pelda.invalid', ...args], { encoding: 'utf8' }).stdout.trim();
  const other = bare('commit-tree', '-m', 'elsewhere', `${s.remote('dev')}^{tree}`, '-p', s.remote('dev'));
  bare('update-ref', 'refs/heads/dev', other);
  const commit = build(s);
  passed(s, runDir, commit);
  const e = await stop(pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'dev', words: WORDS, deps: s.deps }));
  assert.deepEqual([e.key, e.say], ['push-not-fast-forward', 'pushNotFastForward']);
  assert.equal(s.remote('dev'), other, 'the remote branch is as it was');
  for (const flag of ['--force', '-f', '--force-with-lease']) {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, '--run', runDir, '--root', s.root, '--target', 'dev', '--words', WORDS, flag], { encoding: 'utf8' });
    assert.deepEqual([r.status, JSON.parse(r.stdout.trim().split('\n').at(-1)).key], [2, 'usage'], flag);
  }

  const t = site();
  const run = await started(t);
  put(t.root, 'src/lib/core-file.ts', 'export const x = 1;\n');
  const c = build(t);
  passed(t, run.runDir, c);
  const outside = await stop(pushCode({ root: t.root, runDir: run.runDir, checkout: t.checkout, target: 'dev', words: WORDS, deps: t.deps }));
  assert.deepEqual([outside.key, outside.say, outside.detail.files], ['paths-outside', 'pushOutsidePaths', ['src/lib/core-file.ts']]);

  // 8.14: the lock does not pass the gate, alone or beside the run's own files: a `resolved` address could point anywhere
  const u = site();
  const lock = await started(u);
  put(u.root, 'package-lock.json', { lockfileVersion: 3, packages: { 'node_modules/next': { resolved: 'https://registry.pelda.invalid/next.tgz' } } });
  const withLock = build(u);
  passed(u, lock.runDir, withLock);
  const locked = await stop(pushCode({ root: u.root, runDir: lock.runDir, checkout: u.checkout, target: 'dev', words: WORDS, deps: u.deps }));
  assert.deepEqual([locked.key, locked.detail.files], ['paths-outside', ['package-lock.json']]);
  assert.equal(u.remote('dev'), u.remote('main'), 'nothing left the machine');
});

test('an undo commit goes only when it is exactly the undo: one that touches a declaration is refused', async () => {
  const s = site();
  const { runDir } = await started(s);
  const commit = build(s);
  passed(s, runDir, commit);
  const push = (target) => pushCode({ root: s.root, runDir, checkout: s.checkout, target, words: WORDS, deps: s.deps });
  await push('dev');
  const undo = await undoRun({ root: s.root, runDir, deps: s.deps });
  assert.deepEqual(await verifyUndo(s.root, readRun(runDir), undo.commit), []);

  // the same commit, with a declaration taken back too: a page that uses the type would become unreadable
  put(s.root, 'src/tenant/tema.ts', "export const blockTypes = ['tenant-old'];\n");
  s.git('commit', '--quiet', '-a', '--amend', '--no-edit');
  const record = readRun(runDir);
  writeRun(runDir, { ...record, undo: { ...record.undo, commit: s.git('rev-parse', 'HEAD') } });
  const e = await stop(push('dev'));
  assert.deepEqual([e.key, e.say, e.detail.files], ['undo-not-verified', 'undoNotVerified', ['src/tenant/tema.ts']]);
  assert.equal(s.remote('dev'), commit);

  // the true undo commit, but the checks fail on it
  s.git('reset', '--quiet', '--hard', undo.commit);
  writeRun(runDir, record);
  s.state.check = false;
  const red = await stop(push('dev'));
  assert.deepEqual([red.key, red.say], ['checks-fail', 'undoChecksFail']);
  s.state.check = true;
  // once an undo is on record, the run's own old commit no longer goes anywhere
  s.git('reset', '--quiet', '--hard', commit);
  assert.equal((await stop(push('main'))).key, 'undo-not-verified');
  s.git('reset', '--quiet', '--hard', undo.commit);
  assert.equal((await push('dev')).undo, true);
  await push('main');
  assert.deepEqual([s.remote('dev'), s.remote('main')], [undo.commit, undo.commit]);
});

test('a content push: after the snapshot, the closed write list only, no force', async () => {
  const s = site();
  const { runDir } = await started(s);
  const push = () => pushContent({ runDir, checkout: s.checkout, words: WORDS });
  const early = await stop(push());
  assert.deepEqual([early.key, early.say], ['snapshot-missing', 'snapshotFirst']);
  const contentCommit = await contentWritten(s, runDir);

  put(s.contentRoot, 'ceg.json', { v: 1, nev: 'Más Kft.' });
  s.cgit('commit', '--quiet', '-am', 'not ours to write');
  const outside = await stop(push());
  assert.deepEqual([outside.key, outside.detail.files], ['paths-outside', ['content/ceg.json']]);
  s.cgit('reset', '--quiet', '--hard', contentCommit);

  assert.deepEqual(await push(), { commit: contentCommit, target: 'content', sent: true });
  assert.equal(spawnSync('git', ['-C', `${s.checkout}.git`, 'rev-parse', 'refs/heads/main'], { encoding: 'utf8' }).stdout.trim(), contentCommit);
  assert.equal(readRun(runDir).pushes.content, contentCommit);
});

// selfhost-design-recipe 8.3: the content push judges content, not only paths.
const contentRemote = (s, path = null) => spawnSync('git', ['-C', `${s.checkout}.git`, ...(path ? ['cat-file', '-e', `refs/heads/main:${path}`] : ['rev-parse', 'refs/heads/main'])], { encoding: 'utf8' });

test('a content push refuses what the run did not write: an edited or deleted published page, a deleted live-type list', async () => {
  const s = site();
  const { runDir } = await started(s);
  // a draft and a hidden page of the person's own, already in the content repository
  put(s.contentRoot, 'pages-draft/sajat.hu.json', page('sajat', 'A saját piszkozatom.'));
  put(s.contentRoot, 'pages/rejtett.hu.json', page('rejtett', 'A saját rejtett lapom.', { publishAt: null }));
  s.cgit('add', '-A');
  s.cgit('commit', '--quiet', '-m', 'studio: the person’s own work');
  s.cgit('push', '--quiet', 'origin', 'HEAD:refs/heads/main');
  const written = await contentWritten(s, runDir);
  const before = contentRemote(s).stdout.trim();

  const refused = async (label, act, files) => {
    act();
    s.cgit('add', '-A');
    s.cgit('commit', '--quiet', '-m', label);
    const e = await stop(pushContent({ runDir, checkout: s.checkout, words: WORDS }));
    assert.deepEqual([e.key, e.say, e.detail.files], ['content-not-run-written', 'pushContentNotOwn', files], label);
    assert.equal(contentRemote(s).stdout.trim(), before, `${label}: nothing was pushed`);
    s.cgit('reset', '--quiet', '--hard', written);
  };
  const gone = (...paths) => () => paths.forEach((p) => rmSync(join(s.contentRoot, p)));

  await refused('the edited live page', () => put(s.contentRoot, 'pages/index.hu.json', page('index', 'Közzétéve a gomb nélkül.')), ['content/pages/index.hu.json']);
  await refused('the deleted page', gone('pages/index.hu.json'), ['content/pages/index.hu.json']);
  await refused('the deleted live-type list', gone('design/elo.json'), ['content/design/elo.json']);
  await refused('a draft of the run rewritten by hand', () => put(s.contentRoot, 'pages-draft/uj.hu.json', page('uj', 'Nem ezt írta a munka.')), ['content/pages-draft/uj.hu.json']);
  await refused('the run’s hidden page made visible', () => put(s.contentRoot, 'pages/uj.hu.json', page('uj', 'Ez egy új lap.')), ['content/pages/uj.hu.json']);
  await refused('a page added by hand', () => put(s.contentRoot, 'pages/kezi.hu.json', page('kezi', 'Kézzel tett lap.')), ['content/pages/kezi.hu.json']);
  await refused('the person’s draft and hidden page deleted', gone('pages-draft/sajat.hu.json', 'pages/rejtett.hu.json'), ['content/pages-draft/sajat.hu.json', 'content/pages/rejtett.hu.json']);
  await refused('the person’s hidden page rewritten', () => put(s.contentRoot, 'pages/rejtett.hu.json', page('rejtett', 'Átírva.', { publishAt: null })), ['content/pages/rejtett.hu.json']);

  assert.equal((await pushContent({ runDir, checkout: s.checkout, words: WORDS })).sent, true, 'what the writer wrote goes');
  for (const lang of ['hu', 'en']) assert.match(msg('pushContentNotOwn', { files: 'content/pages/index.hu.json' }, lang, 'design'), /content\/pages\/index\.hu\.json/);
});

test('the run’s own later content commits still go: the removed list after the confirmed live commit, the undo’s removals', async () => {
  const s = site();
  const { runDir } = await started(s);
  const commit = build(s);
  passed(s, runDir, commit);
  const pushC = () => pushContent({ runDir, checkout: s.checkout, words: WORDS });
  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'dev', words: WORDS, deps: s.deps });
  await contentWritten(s, runDir);
  await pushC();
  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'main', words: WORDS, deps: s.deps });

  // the list removed by the writer's own command, but nobody confirmed the live commit: it does not leave the machine
  const ledger = text(runDir, RUN_RECORD);
  const atPush = s.cgit('rev-parse', 'HEAD');
  const early = removeLiveTypes({ runDir, contentRoot: s.contentRoot });
  await commitContent(s.checkout, 'content', early.removed, 'design: the list removed too early');
  const e = await stop(pushC());
  assert.deepEqual([e.key, e.detail.files], ['content-not-run-written', ['content/design/elo.json']]);
  assert.equal(contentRemote(s, 'content/design/elo.json').status, 0, 'the list is still in the content repository');
  s.cgit('reset', '--quiet', '--hard', atPush);
  put(runDir, RUN_RECORD, ledger);

  s.state.live = commit;
  const live = await confirmLive({ runDir, contentRoot: s.contentRoot, deps: s.deps });
  assert.deepEqual(live.removed, ['design/elo.json']);
  await commitContent(s.checkout, 'content', live.removed, 'design: the live block-type list removed');
  assert.equal((await pushC()).sent, true);
  assert.notEqual(contentRemote(s, 'content/design/elo.json').status, 0, 'the list is gone from the content repository');

  const undo = await undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps });
  assert.deepEqual(undo.removed, ['design/menu-javaslat.hu.json', 'pages-draft/index.hu.json', 'pages-draft/uj.hu.json', 'pages/uj.hu.json']);
  assert.equal((await pushC()).sent, true, 'the undo’s own removals go');
  assert.notEqual(contentRemote(s, 'content/pages/uj.hu.json').status, 0);
  assert.equal(contentRemote(s, 'content/pages/index.hu.json').status, 0, 'the published page was never touched');
});

// selfhost-design-recipe 8.4: a yes holds only for what the person saw.
test('a published edit after the yes stops the code push to dev and to main, and the content write; the write reads the state from the pass', async () => {
  const s = site();
  const { runDir } = await started(s);
  // the command reads the site languages of this tree, and a menu proposal needs every one of them: left out here
  rmSync(join(runDir, 'drafts', 'design', 'menu-javaslat.hu.json'));
  const commit = build(s);
  passed(s, runDir, commit);
  const push = (target, checkout = s.checkout) => pushCode({ root: s.root, runDir, checkout, target, words: WORDS, deps: s.deps });
  const drafts = (...args) => {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', join(import.meta.dirname, 'drafts.mjs'), '--run', runDir, '--content', s.checkout, ...args], { encoding: 'utf8', cwd: s.root });
    return JSON.parse(r.stdout.trim().split('\n').at(-1));
  };
  assert.equal((await stop(push('dev', null))).key, 'usage', 'a pass cannot be judged without the content checkout');
  await push('dev');

  // the person edits and publishes a page in the Studio between the second look and the go-live
  studioPublishes(s, 'index', 'Szombaton is jövünk.');
  assert.equal((await stop(push('main'))).key, 'content-behind', 'a checkout behind the Studio is not what was compared');
  s.cgit('pull', '--quiet', '--ff-only', 'origin', 'main');
  const changed = await stop(push('main'));
  assert.deepEqual([changed.key, changed.say], ['published-state-changed', 'publishedChanged']);
  assert.notEqual(s.remote('main'), commit, 'the live branch did not move');
  // 10.4: the old bytes laid back by hand, uncommitted. The gate judges the checkout's commit, never the files on disk.
  put(s.contentRoot, 'pages/index.hu.json', page('index', 'Hétfőn jövünk.'));
  const dirty = await stop(push('main'));
  assert.deepEqual([dirty.key, dirty.say], ['content-checkout-dirty', 'contentDirty']);
  assert.notEqual(s.remote('main'), commit, 'the live branch did not move');
  s.cgit('checkout', '--quiet', '--', 'content/pages/index.hu.json');

  // the same for the content write: the state comes from the pass, never from what the caller says
  recordSnapshot({ runDir, contentRoot: s.contentRoot, id: 'snap-1' });
  const head = s.cgit('rev-parse', 'HEAD');
  assert.deepEqual(drafts('--write', '--expect-state', publishedState(s.contentRoot)), { step: 'drafts', exit: 2, key: 'usage' }, 'the caller cannot hand in a state');
  assert.deepEqual(drafts('--write'), { step: 'drafts', exit: 4, key: 'published-state-changed', say: 'publishedChanged' });
  assert.deepEqual([s.cgit('rev-parse', 'HEAD'), s.cgit('status', '--porcelain')], [head, ''], 'nothing was written');

  // a new comparison on the new state, and a new yes: both go again
  passed(s, runDir, commit);
  await push('main');
  assert.equal(s.remote('main'), commit);
});

test('a draft edit after the yes stops the content write and the code push', async () => {
  const s = site();
  const { runDir } = await started(s);
  // the command reads the site languages of this tree, and a menu proposal needs every one of them: left out here
  rmSync(join(runDir, 'drafts', 'design', 'menu-javaslat.hu.json'));
  const commit = build(s);
  const drafts = (...args) => {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', join(import.meta.dirname, 'drafts.mjs'), '--run', runDir, '--content', s.checkout, ...args], { encoding: 'utf8', cwd: s.root });
    return JSON.parse(r.stdout.trim().split('\n').at(-1));
  };
  recordSnapshot({ runDir, contentRoot: s.contentRoot, id: 'snap-1' });
  assert.deepEqual(drafts('--write'), { step: 'drafts', exit: 4, key: 'no-pass', say: 'writeRefusedNoPass' }, 'nobody has said yes yet');
  passed(s, runDir, commit);

  put(join(runDir, 'drafts'), 'pages-draft/index.hu.json', page('index', 'Ezt a mondatot senki nem látta.'));
  assert.deepEqual(drafts('--write'), { step: 'drafts', exit: 4, key: 'no-pass', say: 'writeRefusedNoPass' });
  assert.equal(s.cgit('status', '--porcelain'), '', 'nothing was written');
  assert.equal((await stop(pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'dev', words: WORDS, deps: s.deps }))).key, 'no-pass');

  put(join(runDir, 'drafts'), 'pages-draft/index.hu.json', page('index', 'Kedden jövünk.'));
  const done = drafts('--write');
  assert.deepEqual([done.key, done.written], ['written', ['design/elo.json', 'pages-draft/index.hu.json', 'pages-draft/uj.hu.json', 'pages/uj.hu.json']]);
  for (const lang of ['hu', 'en']) assert.ok(msg('writeRefusedNoPass', {}, lang, 'design').length > 20);
});

test('pushCode on vercel triggers production deploy on main (not dev or server) and fails closed when trigger fails', async () => {
  const s = site();
  const { runDir } = await started(s);
  const commit = build(s);
  passed(s, runDir, commit);

  let triggered = 0;
  const depsOk = { ...s.deps, triggerProductionDeploy: async () => ((triggered += 1), { ok: true }) };
  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'dev', words: WORDS, deps: depsOk });
  assert.equal(triggered, 0, 'dev push does not trigger production deploy');

  const depsFail = { ...s.deps, triggerProductionDeploy: async () => ({ ok: false, key: 'setup.vercelLoginMissing' }) };
  const err = await stop(pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'main', words: WORDS, deps: depsFail }));
  assert.deepEqual([err.key, err.say], ['vercel-deploy-failed', 'pushFailed']);
  assert.equal(readRun(runDir).pushes.main, null, 'failed trigger leaves pushes.main unrecorded so retry succeeds');

  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'main', words: WORDS, deps: depsOk });
  assert.equal(triggered, 1, 'main push on vercel triggers production deploy');
  assert.equal(readRun(runDir).pushes.main, commit);

  // server route does not call Vercel production trigger
  const srv = site();
  const { runDir: srvRun } = await started(srv, 'server');
  const srvCommit = build(srv);
  passed(srv, srvRun, srvCommit);
  let srvTriggered = 0;
  await pushCode({
    root: srv.root,
    runDir: srvRun,
    checkout: srv.checkout,
    target: 'main',
    words: WORDS,
    deps: { ...srv.deps, triggerProductionDeploy: async () => ((srvTriggered += 1), { ok: true }) },
  });
  assert.equal(srvTriggered, 0, 'server route must not invoke Vercel trigger');
});
