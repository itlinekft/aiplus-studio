// The run record, the start refusals, the live confirmation and the undo of the design recipe (selfhost-design-recipe
// 5.1, design D1 step 1, D6, D7). Every case builds its own throwaway site (`run-fixture.mjs`): real git, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { validatePage } from '../../src/lib/blocks/block-model.ts';
import { parsePageDocument } from '../../src/lib/blocks/parse-page.ts';
import { RESTORE_MAX_CHANGES } from '../../src/lib/studio/site-snapshot.ts';
import { SOURCE_MARKER } from '../setup/check-step.mjs';
import { CHECK_NOT_SPLIT, tupleLocales } from '../setup/locale-gate.mjs';
import { emptyState, writeState } from '../setup/state.mjs';
import { generatedLocales } from '../check-locale-content.mjs';
import { EXIT } from '../studio-admin/exit.mjs';
import { AFTER_FILES } from '../setup/update.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { allowFor } from '../../src/lib/blocks/templates.ts';
import { publishedState } from './content-paths.mjs';
import { DraftStop, RUN_RECORD, commitContent, removeLiveTypes, removeRunContent, writeDrafts } from './drafts.mjs';
import { createPreviewProxy } from './preview.mjs';
import { pushCode, pushContent } from './push.mjs';
import { DECLARATION_FILES, RESTORE_LIMIT, RunStop, confirmLive, defaultDeps, finishRun, globalsAfterUndo, isBlockFile, isRunCodePath, liveDeploymentIs, nextStep, readRun, recordSnapshot, runStatus, serverCurrentIs, servedDiff, servedMap, startRun, undoRun, verifyUndo, writeRun } from './run.mjs';
import { GLOBALS, HU, build, contentWritten, gitIn, page, passed, publish, put, site, started, studioPublishes, text } from './run-fixture.mjs';

const SCRIPT = join(import.meta.dirname, 'run.mjs');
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

/** Every page and draft of the content still reads and validates, and `dev` and `main` are on one commit. */
function sound(s) {
  for (const dir of ['pages', 'pages-draft']) {
    if (!existsSync(join(s.contentRoot, dir))) continue;
    for (const f of readdirSync(join(s.contentRoot, dir))) validatePage(parsePageDocument(text(s.contentRoot, `${dir}/${f}`)));
  }
  assert.equal(s.remote('dev'), s.remote('main'), 'dev and main are on one commit');
}

/** A run taken to the given stage on the Vercel route. */
async function upTo(stage) {
  const s = site();
  const { runDir } = await started(s);
  const out = { s, runDir };
  if (stage === 'started') return out;
  out.commit = build(s);
  passed(s, runDir, out.commit);
  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'dev', words: WORDS, deps: s.deps });
  if (stage === 'dev') return out;
  await contentWritten(s, runDir);
  await pushContent({ runDir, checkout: s.checkout, words: WORDS });
  if (stage === 'content') return out;
  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'main', words: WORDS, deps: s.deps });
  return out;
}

test('a new run refuses in the source repository, on uncommitted changes, on dev ≠ main and on failing checks, each with its sentence', async () => {
  const s = site();
  const go = (deps = s.deps) => startRun({ root: s.root, route: 'vercel', site: 'https://proba.example', deps });

  put(s.root, SOURCE_MARKER, '{}');
  const source = await stop(go());
  assert.deepEqual([source.key, source.say], ['source-repository', 'startSourceRepo']);
  s.git('clean', '-fdq');

  put(s.root, 'src/tenant/brand.css', ':root { --brand: red; }\n');
  assert.equal((await stop(go())).key, 'uncommitted-changes');
  s.git('checkout', '--quiet', '--', '.');

  // selfhost-design-recipe 8.6: a commit that is not on the live branch would ride into the run, on either route
  s.git('commit', '--quiet', '--allow-empty', '-m', 'ahead');
  for (const route of ['vercel', 'server']) {
    const ahead = await stop(startRun({ root: s.root, route, site: 'https://proba.example', deps: s.deps }));
    assert.deepEqual([ahead.key, ahead.say], ['head-not-live', 'startNotLive'], route);
  }
  s.git('push', '--quiet', 'origin', 'HEAD:refs/heads/dev');
  const differ = await stop(go());
  assert.deepEqual([differ.key, differ.say], ['branches-differ', 'startBranchesDiffer']);
  s.git('push', '--quiet', 'origin', 'HEAD:refs/heads/main');

  assert.equal((await stop(go({ ...s.deps, check: async () => false }))).key, 'checks-fail');
  assert.equal(s.git('rev-parse', '--abbrev-ref', 'HEAD'), 'main', 'a refusal changes nothing');
  assert.equal(existsSync(join(s.root, '.set')), false);

  // behind the live branch (somebody else's commit is live): not what is live either
  const live = s.git('rev-parse', 'HEAD');
  s.git('switch', '--quiet', '--detach', `${live}^`);
  assert.equal((await stop(go())).key, 'head-not-live');
  s.git('switch', '--quiet', 'main');

  const { runDir, record } = await go();
  assert.equal(s.git('rev-parse', '--abbrev-ref', 'HEAD'), record.branch);
  assert.equal(record.base, s.remote('main'), 'the run begins at the commit that is live');
  assert.deepEqual(JSON.parse(text(runDir, 'drafts/design/elo.json')), { schema: 1, blokkTipusok: ['tenant-old'] });
  // 8.13: the run folder will hold a copy of the content and the run's drafts: the person's alone (principle 4)
  if (process.platform !== 'win32') assert.equal(statSync(runDir).mode & 0o777, 0o700);
  assert.equal((await stop(go())).key, 'run-open', 'a second run is not started beside an open one');
  for (const lang of ['hu', 'en']) for (const k of ['startSourceRepo', 'startDirty', 'startBranchesDiffer', 'startNotLive', 'startChecksFail', 'runOpen']) assert.ok(msg(k, {}, lang, 'design').length > 20);
});

test('the same lists as the modules they mirror', () => {
  // 8.14: the lock is the update flow's to commit, never a design run's (nothing in the recipe changes it)
  for (const f of AFTER_FILES.filter((x) => x !== 'package-lock.json')) assert.ok(DECLARATION_FILES.includes(f), f);
  assert.ok(AFTER_FILES.includes('package-lock.json') && !isRunCodePath('package-lock.json') && !isBlockFile('package-lock.json', 'M'));
  assert.equal(RESTORE_LIMIT, RESTORE_MAX_CHANGES);
});

test('a closed session: the step is read back mid-build, after the dev push, between deploy and content, and before publish', async () => {
  const s = site();
  const { runDir } = await started(s);
  const step = async () => (await runStatus(s.root)).step;
  assert.equal(await step(), 'build', 'mid-build: no pass for the commit yet');
  for (const lang of ['hu', 'en']) {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, 'status', '--root', s.root, '--lang', lang], { encoding: 'utf8' });
    const out = r.stdout.trim().split('\n');
    assert.equal(JSON.parse(out.at(-1)).step, 'build', 'the result line keeps the token');
    assert.equal(out.at(-2), msg('runOpen', { run: readRun(runDir).id, step: msg('stepBuild', {}, lang, 'design') }, lang, 'design'), 'the person hears the step in words');
    assert.ok(!/\bbuild\b/.test(out.at(-2)), 'no token of ours in the sentence');
  }
  for (const k of ['stepSource', 'stepBuild', 'stepDev', 'stepContent', 'stepSnapshot', 'stepMain', 'stepConfirmLive', 'stepPublish', 'stepUndo']) for (const lang of ['hu', 'en']) assert.ok(msg(k, {}, lang, 'design').length > 8, k);
  const commit = build(s);
  assert.equal(await step(), 'build');
  passed(s, runDir, commit);
  assert.equal(await step(), 'dev');

  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'dev', words: WORDS, deps: s.deps });
  assert.notEqual(s.remote('dev'), s.remote('main'));
  assert.equal((await runStatus(s.root)).key, 'run-open');
  assert.equal(await step(), 'content', 'after the dev push, the deploy done or not: the content is next');
  // the start refusals are a new run's: the open run is offered, dev ≠ main is its own doing
  assert.equal((await stop(startRun({ root: s.root, route: 'vercel', site: 'https://proba.example', deps: s.deps }))).key, 'run-open');

  await contentWritten(s, runDir);
  assert.equal(await step(), 'content', 'written but not pushed');
  await pushContent({ runDir, checkout: s.checkout, words: WORDS });
  assert.equal(await step(), 'main');
  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'main', words: WORDS, deps: s.deps });
  assert.equal(await step(), 'confirm-live');

  // a 200 from the site proves nothing: without the confirmed deployment of exactly this commit the list stays
  const kept = await stop(confirmLive({ runDir, contentRoot: s.contentRoot, deps: s.deps }));
  assert.deepEqual([kept.key, kept.say], ['live-not-confirmed', 'liveNotConfirmed']);
  assert.ok(existsSync(join(s.contentRoot, 'design/elo.json')));
  await assert.rejects(finishRun({ runDir }), (e) => e.key === 'live-not-confirmed');

  s.state.live = commit;
  assert.deepEqual((await confirmLive({ runDir, contentRoot: s.contentRoot, deps: s.deps })).removed, ['design/elo.json']);
  assert.equal(existsSync(join(s.contentRoot, 'design/elo.json')), false);
  assert.equal(await step(), 'publish', 'before publish');
  // the end of a run ends its preview: a state that is still served is asked to stop, then the content copy goes
  put(runDir, 'preview/after-publish/content/pages/index.hu.json', page('index', 'Kedden jövünk.'));
  let stopped = 0;
  const serving = createPreviewProxy({ upstreamPort: 1, token: 'stop-token', onStop: () => (stopped += 1) });
  const port = await new Promise((ok) => serving.listen(0, '127.0.0.1', () => ok(serving.address().port)));
  put(runDir, 'preview/after-publish/server.json', { v: 1, state: 'after-publish', port, token: 'stop-token' });
  try {
    assert.equal((await finishRun({ runDir })).key, 'finished');
    assert.equal(stopped, 1, 'the served preview was asked to stop, with its token');
    assert.equal(existsSync(join(runDir, 'preview')), false, 'the content copy is gone');
  } finally {
    serving.close();
  }
  assert.deepEqual([(await runStatus(s.root)).key, await step()], ['run-finished', 'done']);
  const server = { ...readRun(runDir), route: 'server', state: 'open', snapshot: null, pushes: { dev: null, main: null, content: null } };
  assert.equal(nextStep(server, { head: commit, passCommit: commit, hasSource: true, contentWritten: false }), 'snapshot');
});

// selfhost-design-recipe 10.4: after a fix round's second push to main the first round's confirmation is stale.
test('the step is not "publish" while the newest push to main is not the commit confirmed live', () => {
  const [one, two] = ['a'.repeat(40), 'b'.repeat(40)];
  const facts = { head: two, passCommit: two, hasSource: true, contentWritten: true, listWritten: false };
  const record = (route, live) => ({ state: 'open', route, undo: null, snapshot: { id: 's' }, pushes: { dev: route === 'vercel' ? two : null, main: two, content: 'c'.repeat(40) }, liveTypesRemoved: true, live });
  for (const route of ['vercel', 'server']) {
    assert.equal(nextStep(record(route, { commit: one, at: 'x' }), facts), 'confirm-live', `${route}: the first round's commit was confirmed, not this one`);
    assert.equal(nextStep(record(route, null), facts), 'confirm-live', route);
    assert.equal(nextStep(record(route, { commit: two, at: 'x' }), facts), 'publish', route);
  }
});

test('the live commit: only the newest READY production deployment of exactly that commit, or the server naming it', () => {
  const a = 'a'.repeat(40);
  const b = 'b'.repeat(40);
  const d = (sha, created, state = 'READY', target = 'production') => ({ readyState: state, target, created, meta: { githubCommitSha: sha } });
  assert.equal(liveDeploymentIs([d(a, 2), d(b, 1)], a), true);
  assert.equal(liveDeploymentIs([d(b, 3), d(a, 2)], a), false, 'a newer production build of another commit');
  assert.equal(liveDeploymentIs([d(a, 2, 'BUILDING'), d(b, 1)], a), false, 'the old build still answers');
  assert.equal(liveDeploymentIs([d(a, 2, 'READY', null)], a), false, 'a preview deployment');
  assert.equal(liveDeploymentIs(undefined, a), false);
  assert.equal(serverCurrentIs(a.slice(0, 12), a), true);
  assert.equal(serverCurrentIs('none', a), false);
  assert.equal(serverCurrentIs(b.slice(0, 12), a), false);
});

// selfhost-design-recipe 8.13: the run ends here, so the content copy (published content and the run's unpublished
// drafts) goes and a served preview stops; `finish` refuses an undo that was never pushed and would never remove them.
test('undo before any push: the branch is just left, the preview is stopped and its content copy removed, nothing else changes', async () => {
  const { s, runDir } = await upTo('started');
  build(s);
  put(runDir, 'preview/after-deploy/content/pages/index.hu.json', page('index', 'Hétfőn jövünk.'));
  put(runDir, 'preview/after-publish/content/pages/index.hu.json', page('index', 'Kedden jövünk.'));
  let stopped = 0;
  const serving = createPreviewProxy({ upstreamPort: 1, token: 'stop-token', onStop: () => (stopped += 1) });
  const port = await new Promise((ok) => serving.listen(0, '127.0.0.1', () => ok(serving.address().port)));
  put(runDir, 'preview/after-publish/server.json', { v: 1, state: 'after-publish', port, token: 'stop-token' });
  try {
    const r = await undoRun({ root: s.root, runDir, deps: s.deps });
    assert.deepEqual([r.key, r.say], ['undo-branch-left', 'undoBranchLeft']);
    assert.equal(stopped, 1, 'the served preview was asked to stop, with its token');
    assert.equal(existsSync(join(runDir, 'preview')), false, 'the content copy is gone');
    await assert.rejects(finishRun({ runDir }), (e) => e.key === 'undo-not-pushed', 'nothing later would have removed it');
  } finally {
    serving.close();
  }
  assert.equal(s.git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
  assert.equal(readRun(runDir).state, 'undone');
  assert.equal(s.cgit('status', '--porcelain'), '');
  sound(s);
});

test('undo after dev: the content is taken back, the look returns, the block type stays, both branches end on the undo commit', async () => {
  const { s, runDir, commit } = await upTo('content');
  // the person rewrote one draft since: it is theirs now
  put(s.contentRoot, 'pages-draft/index.hu.json', page('index', 'Szerdán jövünk.'));
  s.cgit('commit', '--quiet', '-am', 'studio: a draft edited');

  const r = await undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps });
  assert.deepEqual([r.key, r.say], ['undo-commit-ready', 'undoKept']);
  assert.deepEqual(r.kept, ['pages-draft/index.hu.json'], 'an edited draft is named and kept');
  assert.deepEqual(r.removed, ['design/menu-javaslat.hu.json', 'pages-draft/uj.hu.json', 'pages/uj.hu.json']);
  assert.ok(existsSync(join(s.contentRoot, 'design/elo.json')), 'the list stays until the undo commit is live');

  // the look is back, the block files are as the run left them
  assert.equal(text(s.root, 'src/tenant/brand.css'), ':root { --brand: #114477; }\n');
  assert.match(text(s.root, 'src/tenant/layout/components/Header.tsx'), /the old header/);
  assert.equal(existsSync(join(s.root, 'src/tenant/layout/components/Hero.tsx')), false, 'a created look file nobody imports is gone');
  assert.equal(text(s.root, 'src/tenant/layout/styles/gallery-look.css'), '', 'a created look file a kept block imports is left empty');
  assert.match(text(s.root, 'src/tenant/tema.ts'), /tenant-gallery/);
  assert.match(text(s.root, 'src/tenant/layout/components/blocks/berloBlocks.tsx'), /tenant-gallery/);
  // a kept kit page is still styled: the kit's styles and their import line survive
  assert.match(text(s.root, 'src/tenant/layout/styles/kit.css'), /\.tenant-gallery \{ display: grid/);
  assert.equal(text(s.root, GLOBALS), '@import "../../brand.css";\n@import "./kit.css";\n\nbody { color: black; }\n');
  assert.equal(s.git('rev-list', '--count', `${commit}..HEAD`), '1', 'one undo commit');

  for (const target of ['dev', 'main']) assert.equal((await pushCode({ root: s.root, runDir, checkout: s.checkout, target, words: WORDS, deps: s.deps })).undo, true);
  assert.equal(s.remote('main'), r.commit);
  await assert.rejects(finishRun({ runDir }), (e) => e.key === 'live-not-confirmed');
  s.state.live = r.commit;
  await confirmLive({ runDir, contentRoot: s.contentRoot, deps: s.deps });
  assert.equal(existsSync(join(s.contentRoot, 'design/elo.json')), false, 'gone once the undo commit is confirmed live');
  assert.equal((await finishRun({ runDir })).key, 'undone');
  sound(s);
});

test('undo after main with a partial publish: no code is taken back until what visitors are served is the snapshot again', async () => {
  const { s, runDir, commit } = await upTo('main');
  s.state.live = commit;
  await confirmLive({ runDir, contentRoot: s.contentRoot, deps: s.deps });
  s.cgit('commit', '--quiet', '-am', 'design: list removed');
  publish(s, 'index');
  const snapshot = readRun(runDir).snapshot;
  assert.deepEqual(servedDiff(snapshot.served, servedMap(s.contentRoot)), [{ path: 'pages/index.hu.json', change: 'changed' }]);

  const need = await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps }));
  assert.deepEqual([need.key, need.say, need.detail.files, need.detail.snapshot], ['undo-restore-needed', 'undoRestoreNeeded', ['pages/index.hu.json'], 'snap-1']);
  const declined = await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, restore: 'none', deps: s.deps }));
  assert.deepEqual([declined.key, declined.say], ['undo-restore-declined', 'undoRestoreDeclined']);
  assert.equal(s.git('rev-parse', 'HEAD'), commit, 'a declined restore leaves the code as it is');
  assert.equal(readRun(runDir).undo, null);
  assert.ok(existsSync(join(s.contentRoot, 'design/menu-javaslat.hu.json')), 'and the content too');

  // the person's yes to the Studio's restore: the served page is the snapshot's again, the run's drafts and pages go with it
  put(s.contentRoot, 'pages/index.hu.json', page('index', 'Hétfőn jövünk.'));
  s.cgit('rm', '--quiet', 'content/pages-draft/uj.hu.json', 'content/pages/uj.hu.json');
  s.cgit('commit', '--quiet', '-am', 'studio: snapshot restored');
  const r = await undoRun({ root: s.root, runDir, checkout: s.checkout, restore: 'done', deps: s.deps });
  assert.equal(r.key, 'undo-commit-ready');
  assert.deepEqual(r.removed, ['design/menu-javaslat.hu.json'], 'the proposals are gone: a restore does not cover them');
  for (const target of ['dev', 'main']) await pushCode({ root: s.root, runDir, checkout: s.checkout, target, words: WORDS, deps: s.deps });
  assert.equal((await finishRun({ runDir })).key, 'undone');
  assert.equal((await undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps })).key, 'already-undone');
  sound(s);
});

test('an item the Studio cannot put back is named and goes on only with the person’s words; over the limit the restore is by hand', async () => {
  const { s, runDir } = await upTo('main');
  put(s.contentRoot, 'ceg.json', { v: 1, nev: 'Próba Kft.', telefon: null });
  s.cgit('commit', '--quiet', '-am', 'studio: restored, one field in another form');
  const differs = await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, restore: 'done', deps: s.deps }));
  assert.deepEqual([differs.key, differs.say, differs.detail.items], ['undo-content-differs', 'undoItemDiffers', [{ path: 'ceg.json', change: 'changed' }]]);
  assert.equal((await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, restore: 'done', accept: ['ceg.json'], deps: s.deps }))).key, 'answer-incomplete');
  const r = await undoRun({ root: s.root, runDir, checkout: s.checkout, restore: 'done', accept: ['ceg.json'], words: 'jó így, maradhat', deps: s.deps });
  assert.equal(r.key, 'undo-commit-ready');
  assert.equal(readRun(runDir).answers.at(-1).words, 'jó így, maradhat');
  assert.deepEqual(readRun(runDir).undo.accepted, ['ceg.json']);

  const big = await upTo('main');
  const record = readRun(big.runDir);
  const served = { ...record.snapshot.served };
  for (let i = 0; i <= RESTORE_LIMIT; i += 1) served[`pages/regi-${i}.hu.json`] = 'x';
  writeRun(big.runDir, { ...record, snapshot: { ...record.snapshot, served } });
  const byHand = await stop(undoRun({ root: big.s.root, runDir: big.runDir, checkout: big.s.checkout, deps: big.s.deps }));
  assert.deepEqual([byHand.key, byHand.say, byHand.detail.items.length], ['undo-restore-by-hand', 'undoRestoreByHand', RESTORE_LIMIT + 1]);
});

test('a later change to a path of the run stops the undo before it touches content, and names the file', async () => {
  // "something else" comes after the run: the run is finished, then a core update (or a second run) moves a file of it
  const { s, runDir, commit } = await upTo('main');
  s.state.live = commit;
  await confirmLive({ runDir, contentRoot: s.contentRoot, deps: s.deps });
  s.cgit('commit', '--quiet', '-am', 'design: list removed');
  assert.equal((await finishRun({ runDir })).key, 'finished');
  // it reaches the live branch, and the clone's main is pulled: the undo begins there, and step 0 names the file
  s.git('switch', '--quiet', 'main');
  s.git('merge', '--quiet', '--ff-only', commit);
  put(s.root, 'src/tenant/layout/components/Header.tsx', 'export const Header = () => null; // a core update moved it\n');
  s.git('commit', '--quiet', '-am', 'another change');
  s.git('push', '--quiet', 'origin', 'HEAD:refs/heads/main', 'HEAD:refs/heads/dev');
  const before = s.cgit('rev-parse', 'HEAD');
  const e = await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps }));
  assert.deepEqual([e.key, e.say, e.detail.files], ['undo-path-changed', 'undoPathChanged', ['src/tenant/layout/components/Header.tsx']]);
  assert.equal(s.cgit('rev-parse', 'HEAD'), before);
  assert.ok(existsSync(join(s.contentRoot, 'pages-draft/uj.hu.json')));
  assert.equal(readRun(runDir).undo, null);
});

test('served content: a hidden page and a publish time are ignored, a text is not; globals keeps only the block imports', () => {
  const s = site();
  const base = servedMap(s.contentRoot);
  put(s.contentRoot, 'pages/rejtett.hu.json', page('rejtett', 'Rejtve.', { publishAt: null }));
  put(s.contentRoot, 'pages/index.hu.json', page('index', 'Hétfőn jövünk.', { publishAt: '2026-12-01T08:00:00.000Z' }));
  put(s.contentRoot, 'editors.json', { titok: true });
  assert.deepEqual(servedDiff(base, servedMap(s.contentRoot)), []);
  put(s.contentRoot, 'nav.hu.json', { entries: [] });
  assert.deepEqual(servedDiff(base, servedMap(s.contentRoot)), [{ path: 'nav.hu.json', change: 'changed' }]);
  assert.equal(globalsAfterUndo('a { }\n', '@import "./design-blocks.css";\n@import "./hero.css";\nb { }\n'), '@import "./design-blocks.css";\na { }\n');
  assert.equal(globalsAfterUndo('@import "./kit.css";\na { }\n', '@import "./kit.css";\nb { }\n'), '@import "./kit.css";\na { }\n');
});

test('the list of live types is only the run’s own to remove, and the command line ends in one closed result', async () => {
  const { s, runDir } = await upTo('content');
  const run = (...args) => spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, ...args], { encoding: 'utf8' });
  const r = run('status', '--root', s.root, '--lang', 'en');
  const out = r.stdout.trim().split('\n');
  const result = JSON.parse(out.at(-1));
  assert.deepEqual([r.status, result.step, result.key, result.say, result.route], [0, 'main', 'run-open', 'runOpen', 'vercel']);
  assert.equal(out.at(-2), msg('runOpen', { run: result.run, step: msg('stepMain', {}, 'en', 'design') }, 'en', 'design'));
  assert.equal(run('undo', '--run', join(s.dir, 'elsewhere'), '--root', s.root).status, 2);
  assert.ok(readFileSync(join(runDir, 'run.json'), 'utf8').includes(WORDS), 'the person’s words are on record');

  put(s.contentRoot, 'design/elo.json', { schema: 1, blokkTipusok: [] });
  assert.throws(() => removeLiveTypes({ runDir, contentRoot: s.contentRoot }), (e) => e.key === 'live-types-not-own');
});

test('the content writer refuses to write for a run whose snapshot is not on record yet', async () => {
  const { s, runDir } = await upTo('started');
  const drafts = (...args) => {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', join(import.meta.dirname, 'drafts.mjs'), ...args], { encoding: 'utf8' });
    const out = r.stdout.trim().split('\n');
    return { result: JSON.parse(out.at(-1)), sentence: out.at(-2) };
  };
  const refused = drafts('--run', runDir, '--content', s.checkout, '--root', s.root, '--write');
  assert.deepEqual(refused.result, { step: 'drafts', exit: 4, key: 'snapshot-missing', say: 'snapshotFirst' });
  assert.equal(s.cgit('status', '--porcelain'), '');

  // 8.13: only a run folder of the clone is taken, for the plan too; and a folder without a run record has no snapshot
  const elsewhere = mkdtempSync(join(tmpdir(), 'design-not-a-run-'));
  put(elsewhere, 'drafts/pages-draft/uj.hu.json', page('uj', 'Ez nem egy futás mappája.'));
  for (const mode of [[], ['--write'], ['--remove-live-types'], ['--remove-run-content', 'all']]) {
    assert.deepEqual(drafts('--run', elsewhere, '--content', s.checkout, '--root', s.root, ...mode).result, { step: 'drafts', exit: 2, key: 'run-folder-outside' }, mode.join(' '));
  }
  const bare = join(s.root, '.set', 'design', 'no-record');
  put(bare, 'drafts/pages-draft/uj.hu.json', page('uj', 'Ennek a mappának nincs futásrekordja.'));
  assert.equal(drafts('--run', bare, '--content', s.checkout, '--root', s.root, '--write').result.key, 'snapshot-missing');
  assert.equal(s.cgit('status', '--porcelain'), '');
});

// selfhost-design-recipe 8.1: the Studio publishes into the content REMOTE; a checkout behind it is not what is served.
test('a content checkout behind its remote is not judged: the undo, the snapshot, the live step and the write stop and name the pull', async () => {
  const { s, runDir, commit } = await upTo('main');
  s.state.live = commit;
  const here = s.cgit('rev-parse', 'HEAD');
  studioPublishes(s, 'index', 'Csütörtökön jövünk.');

  const behind = await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps }));
  assert.deepEqual([behind.key, behind.say], ['content-behind', 'contentBehind']);
  assert.equal(readRun(runDir).undo, null, 'the undo did not begin');
  assert.deepEqual([s.cgit('rev-parse', 'HEAD'), s.cgit('status', '--porcelain'), s.git('rev-parse', 'HEAD')], [here, '', commit], 'nothing was touched');

  const cli = (script, ...args) => {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', join(import.meta.dirname, script), ...args], { encoding: 'utf8' });
    const out = r.stdout.trim().split('\n');
    return { status: r.status, result: JSON.parse(out.at(-1)), sentence: out.at(-2) };
  };
  const on = ['--run', runDir, '--content', s.checkout, '--root', s.root];
  for (const command of ['live', 'snapshot', 'undo']) {
    const r = cli('run.mjs', command, ...on, '--lang', 'en', ...(command === 'snapshot' ? ['--id', 'snap-2'] : []));
    assert.deepEqual([r.status, r.result.key, r.result.say, r.sentence], [4, 'content-behind', 'contentBehind', msg('contentBehind', {}, 'en', 'design')], command);
  }
  const write = cli('drafts.mjs', ...on, '--write');
  assert.deepEqual(write.result, { step: 'drafts', exit: 4, key: 'content-behind', say: 'contentBehind' });
  assert.ok(existsSync(join(s.contentRoot, 'design/elo.json')), 'the list was not removed on a stale checkout');
  for (const lang of ['hu', 'en']) assert.match(msg('contentBehind', {}, lang, 'design'), /git pull/);

  // after the pull the undo sees what visitors are served: the published edit is named, the code is not taken back
  s.cgit('pull', '--quiet', '--ff-only', 'origin', 'main');
  const need = await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps }));
  assert.deepEqual([need.key, need.detail.files], ['undo-restore-needed', ['pages/index.hu.json']]);
  assert.equal(s.git('rev-parse', 'HEAD'), commit);
});

// selfhost-design-recipe 8.7: the head of the undo is the newest commit of the run.
test('the undo takes the run’s own later commits with it: a local fix after the dev push, and dev ahead of main', async () => {
  // a fix the run made after its dev push, not pushed anywhere yet
  const a = await upTo('content');
  put(a.s.root, 'src/tenant/layout/components/Header.tsx', 'export const Header = () => null; // the new header, fixed\n');
  a.s.git('commit', '--quiet', '-am', 'design: a fix after the second look');
  const fix = a.s.git('rev-parse', 'HEAD');
  const r = await undoRun({ root: a.s.root, runDir: a.runDir, checkout: a.s.checkout, deps: a.s.deps });
  assert.equal(r.key, 'undo-commit-ready', 'the run’s own fix is not "something else"');
  assert.equal(readRun(a.runDir).undo.head, fix);
  assert.match(text(a.s.root, 'src/tenant/layout/components/Header.tsx'), /the old header/);
  assert.deepEqual(await verifyUndo(a.s.root, readRun(a.runDir), r.commit), []);
  for (const target of ['dev', 'main']) assert.equal((await pushCode({ root: a.s.root, runDir: a.runDir, checkout: a.s.checkout, target, words: WORDS, deps: a.s.deps })).undo, true);
  assert.equal(a.s.remote('main'), r.commit);

  // a second round went to dev and not to main; the clone is not on the run's branch (a detached checkout of it)
  const b = await upTo('main');
  put(b.s.root, 'src/tenant/brand.css', ':root { --brand: #336644; }\n');
  b.s.git('commit', '--quiet', '-am', 'design: the second round');
  const second = b.s.git('rev-parse', 'HEAD');
  passed(b.s, b.runDir, second);
  await pushCode({ root: b.s.root, runDir: b.runDir, checkout: b.s.checkout, target: 'dev', words: WORDS, deps: b.s.deps });
  assert.deepEqual([readRun(b.runDir).pushes.dev, readRun(b.runDir).pushes.main], [second, b.commit]);
  b.s.git('switch', '--quiet', '--detach', second);
  const u = await undoRun({ root: b.s.root, runDir: b.runDir, checkout: b.s.checkout, deps: b.s.deps });
  assert.equal(u.key, 'undo-commit-ready', 'dev ahead of main is the run’s own doing');
  assert.equal(readRun(b.runDir).undo.head, second);
  assert.equal(text(b.s.root, 'src/tenant/brand.css'), ':root { --brand: #114477; }\n');
});

// selfhost-design-recipe 10.1: on an open run's own branch a later commit is the run's only when the run made it. A
// core update that reached the branch (as both round 2 reviewers probed it) must never be taken back with the look.
test('an open run: a core update merged or fast-forwarded into the run’s branch, a merge, or a commit outside the run’s paths stops the undo, and the live branch keeps the update', async () => {
  const HEADER = 'src/tenant/layout/components/Header.tsx';
  /** A commit made in another clone reaches both remote branches, as a core update does; the site fetches it. */
  const elsewhere = (s, path, body) => {
    const other = mkdtempSync(join(s.dir, 'other-'));
    spawnSync('git', ['clone', '--quiet', `${s.root}.git`, other]);
    const og = gitIn(other);
    put(other, path, body);
    og('add', '-A');
    og('commit', '--quiet', '-m', 'core update');
    og('push', '--quiet', 'origin', 'HEAD:refs/heads/main', 'HEAD:refs/heads/dev');
    s.git('fetch', '--quiet', 'origin');
  };
  const onLive = (s, path) => spawnSync('git', ['-C', `${s.root}.git`, 'show', `refs/heads/main:${path}`], { encoding: 'utf8' });
  /** The undo stops at step 0 naming `files`: no content touched, no undo on record, nothing new for a push to take. */
  const stopped = async ({ s, runDir }, files, why) => {
    const content = s.cgit('rev-parse', 'HEAD');
    const code = s.git('rev-parse', 'HEAD');
    const e = await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps }));
    assert.deepEqual([e.key, e.say, e.detail.files], ['undo-path-changed', 'undoPathChanged', files], why);
    assert.equal(s.cgit('rev-parse', 'HEAD'), content, `${why}: the content is not touched`);
    assert.equal(s.git('rev-parse', 'HEAD'), code, `${why}: no undo commit`);
    assert.equal(readRun(runDir).undo, null, why);
    assert.ok(existsSync(join(s.contentRoot, 'pages-draft/uj.hu.json')), why);
  };

  // the test reviewer's probe: a core update outside the run's paths, fast-forwarded into the open run's branch
  const a = await upTo('main');
  elsewhere(a.s, 'src/lib/core.ts', 'export const security = "fixed";\n');
  a.s.git('merge', '--quiet', '--ff-only', 'origin/main');
  await stopped(a, ['src/lib/core.ts'], 'a core update fast-forwarded');
  assert.equal(onLive(a.s, 'src/lib/core.ts').stdout, 'export const security = "fixed";\n', 'the live branch keeps the core update');

  // the same on a path the run itself changed: only where it came from tells it apart from the run's own fix
  const b = await upTo('main');
  elsewhere(b.s, HEADER, 'export const Header = () => null; // a core update moved it\n');
  b.s.git('merge', '--quiet', '--ff-only', 'origin/main');
  await stopped(b, [HEADER], 'a core update on a path of the run');
  assert.match(onLive(b.s, HEADER).stdout, /a core update moved it/);

  // pulled by address, so no fetched `origin/main` knows of it: the remote itself is asked
  const f = await upTo('main');
  const other = mkdtempSync(join(f.s.dir, 'other-'));
  spawnSync('git', ['clone', '--quiet', `${f.s.root}.git`, other]);
  put(other, HEADER, 'export const Header = () => null; // a core update moved it\n');
  gitIn(other)('commit', '--quiet', '-am', 'core update');
  gitIn(other)('push', '--quiet', 'origin', 'HEAD:refs/heads/main', 'HEAD:refs/heads/dev');
  f.s.git('pull', '--quiet', '--ff-only', `${f.s.root}.git`, 'main');
  assert.equal(f.s.git('rev-parse', 'refs/remotes/origin/main'), f.commit, 'the fetched ref still names the run’s push');
  await stopped(f, [HEADER], 'a core update pulled by address');

  // the code reviewer's probe: the run fixed something locally, then the live branch with a core update was merged in
  const c = await upTo('main');
  put(c.s.root, 'src/tenant/brand.css', ':root { --brand: #336644; }\n');
  c.s.git('commit', '--quiet', '-am', 'design: a fix after the second look');
  elsewhere(c.s, 'src/lib/security-fix.ts', 'export const fixed = true;\n');
  c.s.git('merge', '--quiet', '--no-edit', 'origin/main');
  assert.equal(c.s.git('rev-list', '--merges', '--count', `${c.commit}..HEAD`), '1');
  await stopped(c, ['src/lib/security-fix.ts', 'src/tenant/brand.css'], 'the live branch merged into the run’s branch');
  assert.equal(onLive(c.s, 'src/lib/security-fix.ts').status, 0);

  // a merge is never the run's, even of local work on the run's own paths
  const d = await upTo('main');
  d.s.git('switch', '--quiet', '-c', 'side');
  put(d.s.root, HEADER, 'export const Header = () => null; // from a side branch\n');
  d.s.git('commit', '--quiet', '-am', 'side work');
  d.s.git('switch', '--quiet', readRun(d.runDir).branch);
  d.s.git('merge', '--quiet', '--no-ff', '--no-edit', 'side');
  await stopped(d, [HEADER], 'a merge commit');

  // the person's own commit on the branch, partly outside the run's paths: named, never silently removed
  const g = await upTo('main');
  put(g.s.root, 'src/tenant/extensions.ts', 'export const x = 2;\n');
  put(g.s.root, 'src/lib/own.ts', 'export const own = 1;\n');
  g.s.git('add', '-A');
  g.s.git('commit', '--quiet', '-m', 'unrelated');
  await stopped(g, ['src/lib/own.ts'], 'a commit outside the run’s paths');
  assert.equal(text(g.s.root, 'src/lib/own.ts'), 'export const own = 1;\n');
});

// selfhost-design-recipe 8.8: the own-server route from start to finish. The server is live BEFORE the content is
// written, so the first `live` has no list to remove yet, and the list the write then lays must still go.
test('own server: a wrong `current:` confirms nothing; the list written after the first live is removed by the second, and only then the run finishes', async () => {
  const s = site();
  const { runDir } = await started(s, 'server');
  const commit = build(s);
  passed(s, runDir, commit);
  const step = async () => (await runStatus(s.root)).step;
  const live = (...args) => {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, 'live', '--run', runDir, '--content', s.checkout, '--root', s.root, '--lang', 'en', ...args], { encoding: 'utf8' });
    const out = r.stdout.trim().split('\n');
    return { status: r.status, result: JSON.parse(out.at(-1)), sentence: out.at(-2) };
  };
  assert.equal(await step(), 'snapshot');
  recordSnapshot({ runDir, contentRoot: s.contentRoot, id: 'snap-1' });
  assert.equal(await step(), 'main');
  assert.equal(live('--server-current', commit).result.key, 'nothing-pushed');
  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'main', words: WORDS, deps: s.deps });
  assert.equal(await step(), 'content');

  // `deploy.sh status` names another commit, or nothing was handed in: not confirmed
  for (const args of [['--server-current', 'b'.repeat(12)], ['--server-current', 'none'], []]) {
    const wrong = live(...args);
    assert.deepEqual([wrong.status, wrong.result.key, wrong.sentence], [4, 'live-not-confirmed', msg('liveNotConfirmed', {}, 'en', 'design')], args.join(' '));
  }
  assert.equal(readRun(runDir).live, null);

  // the right one, before any draft is written: confirmed, nothing to remove, and no word of publishing yet
  const first = live('--server-current', commit.slice(0, 12));
  assert.deepEqual([first.status, first.result.key, first.result.removed, first.sentence], [0, 'live-confirmed', [], msg('liveConfirmedDraftsNext', {}, 'en', 'design')]);
  assert.notEqual(first.sentence, msg('liveConfirmed', {}, 'en', 'design'));
  assert.equal(await step(), 'content');

  await contentWritten(s, runDir);
  await pushContent({ runDir, checkout: s.checkout, words: WORDS });
  assert.ok(existsSync(join(s.contentRoot, 'design/elo.json')), 'the write laid the list');
  assert.equal(await step(), 'confirm-live', 'the list is still there: not yet the person’s turn to publish');
  await assert.rejects(finishRun({ runDir }), (e) => e.key === 'live-not-confirmed', 'a run does not finish with its list left behind');

  const second = live('--server-current', commit);
  assert.deepEqual([second.result.key, second.result.removed, second.sentence], ['live-confirmed', ['design/elo.json'], msg('askPushListGone', {}, 'en', 'design')]);
  assert.match(second.result.contentCommit, /^[0-9a-f]{40}$/, 'the removal is a commit that still has to be pushed');
  assert.equal(existsSync(join(s.contentRoot, 'design/elo.json')), false);
  assert.equal((await pushContent({ runDir, checkout: s.checkout, words: WORDS })).sent, true);
  assert.equal(await step(), 'publish');
  // asked again after the push (a resumed session): nothing is left to remove or to push, and now the person may publish
  const third = live('--server-current', commit);
  assert.deepEqual([third.result.key, third.result.removed, third.result.contentCommit, third.sentence], ['live-confirmed', [], null, msg('liveConfirmed', {}, 'en', 'design')]);
  assert.equal((await finishRun({ runDir })).key, 'finished');
  for (const lang of ['hu', 'en']) assert.ok(msg('liveConfirmedDraftsNext', {}, lang, 'design').length > 20);
});

// selfhost-design-recipe 10.5 (fold-in point 1): during an undo `live` says what is true of an undo. Its sentences of a
// go-live ("the drafts come next", "you may publish the drafts") are false there, and its question was missing.
test('the live step of an undo has its own sentences: the question for the removed list, then that the old look is live', async () => {
  const s = site();
  const { runDir } = await started(s, 'server');
  const commit = build(s);
  passed(s, runDir, commit);
  const live = (...args) => {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, 'live', '--run', runDir, '--content', s.checkout, '--root', s.root, '--lang', 'en', ...args], { encoding: 'utf8' });
    const out = r.stdout.trim().split('\n');
    return { status: r.status, result: JSON.parse(out.at(-1)), sentence: out.at(-2) };
  };
  recordSnapshot({ runDir, contentRoot: s.contentRoot, id: 'snap-1' });
  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'main', words: WORDS, deps: s.deps });
  live('--server-current', commit);
  await contentWritten(s, runDir);
  await pushContent({ runDir, checkout: s.checkout, words: WORDS });
  assert.ok(existsSync(join(s.contentRoot, 'design/elo.json')), 'the list is in the content when the undo starts');

  const u = await undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps });
  assert.equal(u.key, 'undo-commit-ready');
  await pushCode({ root: s.root, runDir, target: 'main', words: WORDS, deps: s.deps });
  await pushContent({ runDir, checkout: s.checkout, words: WORDS });

  // the deployment still names the run's commit: not confirmed, in the undo's own words
  const early = live('--server-current', commit);
  assert.deepEqual([early.status, early.result.key, early.sentence], [4, 'live-not-confirmed', msg('undoLiveNotConfirmed', {}, 'en', 'design')]);
  // confirmed: the list goes, and that removal is a content commit the person is asked about
  const first = live('--server-current', u.commit);
  assert.deepEqual([first.result.key, first.result.removed, first.sentence], ['live-confirmed', ['design/elo.json'], msg('askPushUndoListGone', {}, 'en', 'design')]);
  assert.match(first.result.contentCommit, /^[0-9a-f]{40}$/);
  assert.equal((await pushContent({ runDir, checkout: s.checkout, words: WORDS })).sent, true);
  // asked again (a resumed session): nothing left to push, and no word of drafts or of publishing
  const second = live('--server-current', u.commit);
  assert.deepEqual([second.result.key, second.result.removed, second.result.contentCommit, second.sentence], ['live-confirmed', [], null, msg('undoLiveConfirmed', {}, 'en', 'design')]);
  for (const key of ['liveConfirmed', 'liveConfirmedDraftsNext', 'askPushListGone']) assert.notEqual(second.sentence, msg(key, {}, 'en', 'design'));
  assert.equal((await finishRun({ runDir })).key, 'undone');
  for (const key of ['askPushUndoListGone', 'undoLiveConfirmed', 'undoLiveNotConfirmed']) for (const lang of ['hu', 'en']) assert.ok(msg(key, {}, lang, 'design').length > 30, `${lang} ${key}`);
});

// selfhost-design-recipe 10.5 (fold-in point 12): a clone that stands on another branch is the agent's own to clear.
test('an undo off the run’s commit is refused without a sentence for the person: nobody else changed anything', async () => {
  const { s, runDir } = await upTo('dev');
  s.git('switch', '--quiet', 'main');
  const e = await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps }));
  assert.deepEqual([e.key, e.say], ['undo-not-on-run', null]);
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, 'undo', '--run', runDir, '--content', s.checkout, '--root', s.root, '--lang', 'en'], { encoding: 'utf8' });
  assert.deepEqual(r.stdout.trim().split('\n').map((l) => JSON.parse(l)), [{ step: 'run', exit: 4, key: 'undo-not-on-run', branch: readRun(runDir).branch }], 'one line: the result, with the branch to switch to');
});

// selfhost-design-recipe 8.9: an empty module breaks a named import of a kept block file.
test('the undo keeps a created module that a kept block file imports, empties only style sheets, and its commit is type-checked before the push', async () => {
  const s = site();
  const { runDir } = await started(s);
  const FRAME = 'src/tenant/layout/components/GalleryFrame.tsx';
  const FRAME_TEXT = "import '../styles/gallery-frame.css';\nimport { ring } from './ring';\nexport const GalleryFrame = () => ring;\n";
  // the run's new block imports a look component the run created, which imports its own style sheet and a helper
  put(s.root, FRAME, FRAME_TEXT);
  put(s.root, 'src/tenant/layout/components/ring.ts', 'export const ring = null;\n');
  put(s.root, 'src/tenant/layout/styles/gallery-frame.css', '.gallery-frame { outline: 1px solid; }\n');
  const commit = build(s);
  put(s.root, 'src/tenant/layout/components/blocks/kitBlocks.tsx', "import '../../styles/gallery-look.css';\nimport { GalleryFrame } from '../GalleryFrame';\nexport const Gallery = GalleryFrame;\n");
  s.git('commit', '--quiet', '-am', 'design: the gallery in its frame');
  const head = s.git('rev-parse', 'HEAD');
  assert.notEqual(head, commit);
  passed(s, runDir, head);
  const push = (target) => pushCode({ root: s.root, runDir, checkout: s.checkout, target, words: WORDS, deps: s.deps });
  await push('dev');

  const r = await undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps });
  assert.equal(r.key, 'undo-commit-ready');
  assert.equal(text(s.root, FRAME), FRAME_TEXT, 'the module a kept block imports is as the run left it');
  assert.equal(text(s.root, 'src/tenant/layout/components/ring.ts'), 'export const ring = null;\n', 'and so is what that module imports');
  assert.equal(text(s.root, 'src/tenant/layout/styles/gallery-frame.css'), '', 'a style sheet it imports is emptied: an empty sheet breaks nothing');
  assert.equal(text(s.root, 'src/tenant/layout/styles/gallery-look.css'), '');
  assert.equal(existsSync(join(s.root, 'src/tenant/layout/components/Hero.tsx')), false, 'a created look file nobody imports is gone');
  assert.match(text(s.root, 'src/tenant/layout/components/Header.tsx'), /the old header/);
  assert.deepEqual(await verifyUndo(s.root, readRun(runDir), r.commit), []);

  // the undo commit does not leave the machine when the site no longer type-checks
  s.state.types = false;
  const red = await stop(push('dev'));
  assert.deepEqual([red.key, red.say], ['undo-types-fail', 'undoChecksFail']);
  assert.equal(s.remote('dev'), head);
  s.state.types = true;
  for (const target of ['dev', 'main']) assert.equal((await push(target)).undo, true);
  assert.equal(s.remote('main'), r.commit);
});

// selfhost-design-recipe 10.2: the undo type-checks before it records its commit, so a refused undo is never a dead end.
test('an undo that would break a kept block’s import keeps the modified module and names it; one that cannot type-check makes nothing and can be planned again, down to a pushed undo', async () => {
  const HEADER = 'src/tenant/layout/components/Header.tsx';
  const KIT = 'src/tenant/layout/components/blocks/kitBlocks.tsx';
  /** A run whose new block imports an export the run added to an EXISTING look module. */
  const built = async () => {
    const s = site();
    const { runDir } = await started(s);
    build(s);
    put(s.root, HEADER, 'export const Header = () => null; // the new header\nexport const Badge = () => null;\n');
    put(s.root, KIT, "import '../../styles/gallery-look.css';\nimport { Badge } from '../Header';\nexport const Gallery = Badge;\n");
    s.git('commit', '--quiet', '-am', 'design: the gallery with the header’s badge');
    const head = s.git('rev-parse', 'HEAD');
    passed(s, runDir, head);
    await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'dev', words: WORDS, deps: s.deps });
    await contentWritten(s, runDir);
    await pushContent({ runDir, checkout: s.checkout, words: WORDS });
    // stands in for `tsc`: the tree type-checks while every name the kept block imports from the header is exported there
    const typecheck = async () => s.state.types && (!/\bBadge\b/.test(text(s.root, KIT)) || /export const Badge/.test(text(s.root, HEADER)));
    return { s, runDir, head, deps: { ...s.deps, typecheck } };
  };
  const push = ({ s, runDir, deps }, target) => pushCode({ root: s.root, runDir, checkout: s.checkout, target, words: WORDS, deps });

  // the modified module a kept block imports stays as the run left it, and the person hears which
  const a = await built();
  const r = await undoRun({ root: a.s.root, runDir: a.runDir, checkout: a.s.checkout, deps: a.deps });
  assert.deepEqual([r.key, r.note, r.modules], ['undo-commit-ready', 'undoModulesKept', [HEADER]]);
  assert.match(text(a.s.root, HEADER), /export const Badge/, 'kept as the run left it');
  assert.equal(text(a.s.root, 'src/tenant/brand.css'), ':root { --brand: #114477; }\n', 'the rest of the look is back');
  assert.equal(a.s.git('status', '--porcelain'), '');
  assert.deepEqual(await verifyUndo(a.s.root, readRun(a.runDir), r.commit), []);

  // the checks refuse the unpushed undo commit; a fix is committed on the branch; the undo is planned again and goes out
  a.s.state.check = false;
  const red = await stop(push(a, 'dev'));
  assert.deepEqual([red.key, red.say], ['checks-fail', 'undoChecksFail']);
  put(a.s.root, 'src/tenant/layout/styles/kit.css', '.tenant-gallery { display: grid; gap: 8px; }\n');
  a.s.git('commit', '--quiet', '-am', 'design: the fix the checks asked for');
  const fix = a.s.git('rev-parse', 'HEAD');
  a.s.state.check = true;
  assert.equal((await stop(push(a, 'dev'))).key, 'undo-not-verified', 'a commit on top of the undo is not the undo');
  const again = await undoRun({ root: a.s.root, runDir: a.runDir, checkout: a.s.checkout, deps: a.deps });
  assert.deepEqual([again.key, again.commit, again.modules], ['undo-commit-ready', fix, [HEADER]], 'planned again over the fix');
  assert.equal(a.s.git('status', '--porcelain'), '');
  for (const target of ['dev', 'main']) assert.equal((await push(a, target)).undo, true);
  assert.deepEqual([a.s.remote('dev'), a.s.remote('main')], [fix, fix], 'the undo is on both branches');
  a.s.state.live = fix;
  await confirmLive({ runDir: a.runDir, contentRoot: a.s.contentRoot, deps: a.deps });
  assert.equal((await finishRun({ runDir: a.runDir })).key, 'undone');
  // once it left the machine the undo commit is final
  assert.equal((await undoRun({ root: a.s.root, runDir: a.runDir, checkout: a.s.checkout, deps: a.deps })).key, 'already-undone');

  // nothing type-checks: no commit, no record of one, the tree and the content as they were, and a true sentence
  const b = await built();
  b.s.state.types = false;
  const content = b.s.cgit('rev-parse', 'HEAD');
  const e = await stop(undoRun({ root: b.s.root, runDir: b.runDir, checkout: b.s.checkout, deps: b.deps }));
  assert.deepEqual([e.key, e.say], ['undo-types-fail', 'undoTypesFail']);
  assert.equal(b.s.git('rev-parse', 'HEAD'), b.head, 'no undo commit');
  assert.equal(b.s.git('status', '--porcelain'), '', 'the tree is as it was');
  assert.match(text(b.s.root, 'src/tenant/brand.css'), /#225533/);
  assert.equal(readRun(b.runDir).undo.commit, null);
  assert.equal(b.s.cgit('rev-parse', 'HEAD'), content, 'the content is not touched');
  assert.ok(existsSync(join(b.s.contentRoot, 'pages-draft/uj.hu.json')));
  for (const lang of ['hu', 'en']) assert.ok(msg('undoTypesFail', {}, lang, 'design').length > 40 && msg('undoModulesKept', { files: 'x' }, lang, 'design').includes('x'));
  // the way out the sentence names: a fix on the run's branch, then the undo again
  put(b.s.root, KIT, "import '../../styles/gallery-look.css';\nexport const Gallery = () => null;\n");
  b.s.git('commit', '--quiet', '-am', 'design: the gallery without the badge');
  b.s.state.types = true;
  const u = await undoRun({ root: b.s.root, runDir: b.runDir, checkout: b.s.checkout, deps: b.deps });
  assert.deepEqual([u.key, u.modules], ['undo-commit-ready', []]);
  assert.match(text(b.s.root, HEADER), /the old header/, 'nothing imports the badge any more: the header is the old one');
  for (const target of ['dev', 'main']) assert.equal((await push(b, target)).undo, true);
  assert.equal(b.s.remote('main'), u.commit);
});

// ── a finished run and its undo (selfhost-design-recipe 11.1 and group 12) ─────────────────────────────────────────

const HEADER = 'src/tenant/layout/components/Header.tsx';
const KIT = 'src/tenant/layout/components/blocks/kitBlocks.tsx';
const KIT_FIXED = "import '../../styles/gallery-look.css';\nexport const Gallery = () => null;\n";
/** A file of the core, outside every path a run may change. */
const CORE = 'src/lib/core-update.ts';

/**
 * A run whose new block imports an export the run added to an existing look module, taken to `finished`. The clone
 * then stands on `main` with the run pulled in, or (`onMain: false`) still on the run's old branch with a local `main`
 * that was never pulled, as `finish` leaves it.
 */
async function finishedRun({ onMain = true } = {}) {
  const s = site();
  const { runDir } = await started(s);
  build(s);
  put(s.root, HEADER, 'export const Header = () => null; // the new header\nexport const Badge = () => null;\n');
  put(s.root, KIT, "import '../../styles/gallery-look.css';\nimport { Badge } from '../Header';\nexport const Gallery = Badge;\n");
  s.git('commit', '--quiet', '-am', 'design: the gallery with the header’s badge');
  const head = s.git('rev-parse', 'HEAD');
  passed(s, runDir, head);
  // stands in for `tsc`: the tree type-checks while every name the kept block imports from the header is exported there
  const typecheck = async () => s.state.types && (!/\bBadge\b/.test(text(s.root, KIT)) || /export const Badge/.test(text(s.root, HEADER)));
  const deps = { ...s.deps, typecheck };
  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'dev', words: WORDS, deps });
  await contentWritten(s, runDir);
  await pushContent({ runDir, checkout: s.checkout, words: WORDS });
  await pushCode({ root: s.root, runDir, checkout: s.checkout, target: 'main', words: WORDS, deps });
  s.state.live = head;
  const live = await confirmLive({ runDir, contentRoot: s.contentRoot, deps });
  await commitContent(s.checkout, 'content', live.removed, 'design: the live block-type list removed');
  await pushContent({ runDir, checkout: s.checkout, words: WORDS });
  assert.equal((await finishRun({ runDir })).key, 'finished');
  if (onMain) {
    s.git('switch', '--quiet', 'main');
    s.git('merge', '--quiet', '--ff-only', head);
  }
  return { s, runDir, head, deps };
}
const undo = ({ s, runDir, deps }) => undoRun({ root: s.root, runDir, checkout: s.checkout, deps });
const push = ({ s, runDir, deps }, target) => pushCode({ root: s.root, runDir, checkout: s.checkout, target, words: WORDS, deps });

/** From a ready undo commit of a finished run to `undone`: both code pushes, the content push, the confirmed live commit. */
async function toUndone(x, commit) {
  for (const target of ['dev', 'main']) assert.equal((await push(x, target)).undo, true, target);
  assert.deepEqual([x.s.remote('dev'), x.s.remote('main')], [commit, commit], 'the undo is on both branches');
  assert.equal((await pushContent({ runDir: x.runDir, checkout: x.s.checkout, words: WORDS })).sent, true, 'the run’s content taken back is pushed');
  x.s.state.live = commit;
  const r = await confirmLive({ runDir: x.runDir, contentRoot: x.s.contentRoot, deps: x.deps });
  assert.deepEqual([r.undo, r.commit], [true, commit]);
  assert.equal((await finishRun({ runDir: x.runDir })).key, 'undone');
  assert.equal(x.s.git('rev-parse', '--abbrev-ref', 'HEAD'), 'main', 'the undo stayed on main');
  assert.equal(text(x.s.root, 'src/tenant/brand.css'), ':root { --brand: #114477; }\n', 'the old look is back');
  assert.match(text(x.s.root, 'src/tenant/tema.ts'), /tenant-gallery/, 'the block type stayed');
  sound(x.s);
}

/** What the update flow does from another machine: a commit reaches `origin`'s `main` and `dev`. Returns the commit. */
function coreUpdate(s, path, value) {
  const other = mkdtempSync(join(s.dir, 'other-'));
  spawnSync('git', ['clone', '--quiet', `${s.root}.git`, other]);
  const git = gitIn(other);
  put(other, path, value);
  git('add', '-A');
  git('commit', '--quiet', '-m', 'core update');
  git('push', '--quiet', 'origin', 'HEAD:refs/heads/main', 'HEAD:refs/heads/dev');
  return git('rev-parse', 'HEAD');
}

/** Everything an undo call can touch: the clone, the content checkout, the run record and both remotes. */
const everything = (x) => ({
  code: x.s.git('rev-parse', 'HEAD'), branch: x.s.git('rev-parse', '--abbrev-ref', 'HEAD'), tree: x.s.git('status', '--porcelain'),
  content: x.s.cgit('rev-parse', 'HEAD'), contentTree: x.s.cgit('status', '--porcelain'), drafts: existsSync(join(x.s.contentRoot, 'pages-draft/uj.hu.json')),
  record: readFileSync(join(x.runDir, 'run.json'), 'utf8'), remote: [x.s.remote('dev'), x.s.remote('main')],
});
const onRemoteMain = (s, path) => spawnSync('git', ['-C', `${s.root}.git`, 'cat-file', '-e', `refs/heads/main:${path}`]).status === 0;

// selfhost-design-recipe 11.1: a FINISHED run is undone on `main`, and its refused or type-failing undo has the same
// way out as an open run's: a fix committed where the undo runs, then the undo again.
test('a finished run: an undo that cannot type-check, or whose commit the checks refuse, is made again over a fix on main and ends in a pushed undo; a foreign commit still stops it', async () => {
  const finished = finishedRun;
  // (1) nothing type-checks: no commit; `live` does not call the design commit the undo; a fix on main; a pushed undo
  const b = await finished();
  b.s.state.types = false;
  const e = await stop(undo(b));
  assert.deepEqual([e.key, e.say], ['undo-types-fail', 'undoTypesFail']);
  assert.deepEqual([b.s.git('rev-parse', 'HEAD'), b.s.git('status', '--porcelain'), readRun(b.runDir).undo.commit], [b.head, '', null]);
  // the design commit is still the one that is live: that is not "visitors see the old look again"
  const liveBefore = readRun(b.runDir).live;
  const early = await stop(confirmLive({ runDir: b.runDir, contentRoot: b.s.contentRoot, deps: b.deps }));
  assert.deepEqual([early.key, early.say], ['nothing-pushed', 'undoLiveNotConfirmed']);
  assert.deepEqual(readRun(b.runDir).live, liveBefore, 'nothing is recorded as confirmed');
  put(b.s.root, KIT, "import '../../styles/gallery-look.css';\nexport const Gallery = () => null;\n");
  b.s.git('commit', '--quiet', '-am', 'design: the gallery without the badge');
  b.s.state.types = true;
  const u = await undo(b);
  assert.deepEqual([u.key, u.modules], ['undo-commit-ready', []], 'planned over the fix on main');
  assert.match(text(b.s.root, HEADER), /the old header/);
  assert.deepEqual(await verifyUndo(b.s.root, readRun(b.runDir), u.commit), []);
  await toUndone(b, u.commit);

  // (2) the checks refuse the unpushed undo commit; the fix is committed on top of it; planned again, pushed
  const a = await finished();
  const first = await undo(a);
  assert.deepEqual([first.key, first.modules, readRun(a.runDir).undo.from], ['undo-commit-ready', [HEADER], a.head]);
  a.s.state.check = false;
  const red = await stop(push(a, 'dev'));
  assert.deepEqual([red.key, red.say], ['checks-fail', 'undoChecksFail']);
  put(a.s.root, 'src/tenant/layout/styles/kit.css', '.tenant-gallery { display: grid; gap: 8px; }\n');
  a.s.git('commit', '--quiet', '-am', 'design: the fix the checks asked for');
  const fix = a.s.git('rev-parse', 'HEAD');
  a.s.state.check = true;
  const again = await undo(a);
  assert.deepEqual([again.key, again.commit, again.modules], ['undo-commit-ready', fix, [HEADER]], 'planned again over the fix');
  await toUndone(a, fix);

  // (3) the bound is the open run's: after a failed undo, a commit that is not the run's own still stops the next one
  const stopped = async (x, files, why) => {
    const content = x.s.cgit('rev-parse', 'HEAD');
    const code = x.s.git('rev-parse', 'HEAD');
    const stopAt = await stop(undo(x));
    assert.deepEqual([stopAt.key, stopAt.say, stopAt.detail.files], ['undo-path-changed', 'undoPathChanged', files], why);
    assert.deepEqual([x.s.cgit('rev-parse', 'HEAD'), x.s.git('rev-parse', 'HEAD'), readRun(x.runDir).undo.commit], [content, code, null], why);
  };
  const failed = async () => {
    const x = await finished();
    x.s.state.types = false;
    assert.equal((await stop(undo(x))).key, 'undo-types-fail');
    x.s.state.types = true;
    return x;
  };
  // outside the run's paths
  const c = await failed();
  put(c.s.root, 'src/lib/own.ts', 'export const own = 1;\n');
  put(c.s.root, KIT, "import '../../styles/gallery-look.css';\nexport const Gallery = () => null;\n");
  c.s.git('add', '-A');
  c.s.git('commit', '--quiet', '-m', 'a fix that also touches the core');
  await stopped(c, ['src/lib/own.ts'], 'a commit partly outside the run’s paths');
  // from the remote, on a path of the run: a core update pulled into main
  const d = await failed();
  const other = mkdtempSync(join(d.s.dir, 'other-'));
  spawnSync('git', ['clone', '--quiet', `${d.s.root}.git`, other]);
  put(other, HEADER, 'export const Header = () => null; // a core update moved it\nexport const Badge = () => null;\n');
  gitIn(other)('commit', '--quiet', '-am', 'core update');
  gitIn(other)('push', '--quiet', 'origin', 'HEAD:refs/heads/main', 'HEAD:refs/heads/dev');
  d.s.git('pull', '--quiet', '--ff-only', 'origin', 'main');
  await stopped(d, [HEADER], 'a core update pulled into main');
  assert.match(spawnSync('git', ['-C', `${d.s.root}.git`, 'show', `refs/heads/main:${HEADER}`], { encoding: 'utf8' }).stdout, /a core update moved it/, 'the live branch keeps the update');

  // (4) the undo began on main: on the run's old branch it does not go on, with the fix committed there or without
  const g = await failed();
  g.s.git('switch', '--quiet', readRun(g.runDir).branch);
  assert.deepEqual((await stop(undo(g))).detail, { branch: 'main' }, 'no second undo commit beside the first branch');
  put(g.s.root, KIT, KIT_FIXED);
  g.s.git('commit', '--quiet', '-am', 'design: the gallery without the badge');
  const off = await stop(undo(g));
  assert.deepEqual([off.key, off.say, off.detail.branch], ['undo-not-live', 'undoNotLive', 'main']);
  assert.equal(readRun(g.runDir).undo.commit, null);

  // (5) a fix in a file the undo takes back does not help: the new plan takes the fix back too, the tree is the same
  const h = await finished();
  const made = await undo(h);
  put(h.s.root, 'src/tenant/brand.css', ':root { --brand: #336644; }\n');
  h.s.git('commit', '--quiet', '-am', 'a fix in a look file');
  const same = await undo(h);
  assert.equal(same.key, 'undo-commit-ready');
  assert.equal(h.s.git('diff', '--name-only', made.commit, same.commit), '', 'the same tree as the first undo commit');
  assert.equal(text(h.s.root, 'src/tenant/brand.css'), ':root { --brand: #114477; }\n');
});

// selfhost-design-recipe 12.1 (review-reports/foldin3.md, first point): `finish` leaves the clone on the run's old
// branch with a local `main` that was never pulled. An undo begun there made its commit and took the content back,
// and its push was then refused for good once the live branch had moved.
test('a finished run’s undo begins only on a main that is the live branch: the run’s old branch, a main that was not pulled and a detached commit are refused before anything is touched, and after the pull it ends in a pushed undo', async () => {
  const x = await finishedRun({ onMain: false });
  const update = coreUpdate(x.s, CORE, 'export const coreUpdate = 1;\n');
  const refused = async (why) => {
    const before = everything(x);
    const e = await stop(undo(x));
    assert.deepEqual([e.key, e.say, e.detail], ['undo-not-live', 'undoNotLive', { branch: 'main' }], why);
    assert.deepEqual(everything(x), before, `${why}: nothing was touched`);
  };
  await refused('the run’s old branch, as `finish` leaves the clone');
  // the refusal is a sentence for the person, in their language, and one closed result line
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, 'undo', '--run', x.runDir, '--content', x.s.checkout, '--root', x.s.root, '--lang', 'hu'], { encoding: 'utf8' });
  const out = r.stdout.trim().split('\n');
  assert.deepEqual([r.status, out.length, JSON.parse(out.at(-1)), out.at(-2)], [4, 2, { step: 'run', exit: 4, key: 'undo-not-live', say: 'undoNotLive', branch: 'main' }, msg('undoNotLive', {}, 'hu', 'design')]);
  for (const lang of ['hu', 'en']) assert.ok(msg('undoNotLive', {}, lang, 'design').length > 60 && !msg('undoNotLive', {}, lang, 'design').includes('{'), `${lang}: a whole sentence with nothing to fill`);
  x.s.git('switch', '--quiet', 'main');
  assert.notEqual(x.s.git('rev-parse', 'HEAD'), update);
  await refused('a local main that was not pulled');
  x.s.git('fetch', '--quiet', 'origin');
  x.s.git('switch', '--quiet', '--detach', 'origin/main');
  await refused('a detached commit, even the live one');

  // the way out the sentence names: main, pulled
  x.s.git('switch', '--quiet', 'main');
  x.s.git('pull', '--quiet', '--ff-only', 'origin', 'main');
  assert.equal(x.s.git('rev-parse', 'HEAD'), update);
  // an uncommitted change is refused there too, with its own sentence, and stays as it is
  put(x.s.root, 'src/tenant/brand.css', ':root { --brand: #000000; }\n');
  const dirty = everything(x);
  const d = await stop(undo(x));
  assert.deepEqual([d.key, d.say], ['uncommitted-changes', 'undoTreeDirty']);
  assert.deepEqual(everything(x), dirty, 'a dirty tree: nothing was touched');
  x.s.git('restore', '--quiet', '--', 'src/tenant/brand.css');
  // a finished run with no undo on record is offered for undoing, on the live branch
  const idle = await runStatus(x.s.root);
  assert.deepEqual([idle.key, idle.say, idle.step, idle.branch, idle.undoPushed], ['run-finished', 'runFinished', 'done', 'main', undefined]);
  const u = await undo(x);
  assert.deepEqual([u.key, u.modules, readRun(x.runDir).undo.from], ['undo-commit-ready', [HEADER], update], 'the undo began on the live commit, and the record says so');
  assert.equal(text(x.s.root, CORE), 'export const coreUpdate = 1;\n', 'the core update stays');
  assert.deepEqual(await verifyUndo(x.s.root, readRun(x.runDir), u.commit), []);
  await toUndone(x, u.commit);
  assert.ok(onRemoteMain(x.s, CORE), 'the live branch keeps the core update');
});

// selfhost-design-recipe 12.2 (review-reports/foldin3.md, second point; code4.md, Optional): a commit that reached the
// live branch after the run (a core update on a file the run never touched) is not the undo's to judge. It was there
// when the undo began, so no retry stops on it and none takes it back.
test('a finished run after a later pushed core commit: the undo that could not type-check, or whose commit the checks refused, is made again over the fix; the core commit stays and stops no retry', async () => {
  const later = async () => {
    const x = await finishedRun();
    const update = coreUpdate(x.s, CORE, 'export const coreUpdate = 1;\n');
    x.s.git('pull', '--quiet', '--ff-only', 'origin', 'main');
    return { ...x, update };
  };
  const kept = (x) => {
    assert.equal(text(x.s.root, CORE), 'export const coreUpdate = 1;\n', 'the core update is in the clone');
    assert.ok(onRemoteMain(x.s, CORE), 'and on the live branch');
  };

  // (a) nothing type-checks: nothing is touched but the record, which now names where the undo began
  const a = await later();
  a.s.state.types = false;
  const before = everything(a);
  const e = await stop(undo(a));
  assert.deepEqual([e.key, e.say], ['undo-types-fail', 'undoTypesFail']);
  const { record: saved, ...rest } = everything(a);
  assert.deepEqual(rest, (({ record, ...r }) => r)(before), 'the clone, the content and the remotes are as they were');
  assert.equal(JSON.parse(saved).undo.commit, null);
  // a retry with no new commit, and one over the fix: neither stops on the core commit
  assert.equal((await stop(undo(a))).key, 'undo-types-fail', 'the same stop, not `undo-path-changed`');
  assert.equal(readRun(a.runDir).undo.from, a.update, 'the record names the commit the undo began on');
  // foldin3, smaller 2: a new session hears that the undo is under way, not that the run is finished and can be undone
  const st = await runStatus(a.s.root);
  assert.deepEqual([st.key, st.say, st.step, st.branch, st.undoPushed], ['run-finished', 'runUndoOpen', 'undo', 'main', []]);
  const line = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, 'status', '--root', a.s.root, '--lang', 'hu'], { encoding: 'utf8' }).stdout.trim().split('\n');
  assert.equal(line.at(-2), msg('runUndoOpen', { run: readRun(a.runDir).id }, 'hu', 'design'));
  assert.notEqual(line.at(-2), msg('runFinished', { run: readRun(a.runDir).id }, 'hu', 'design'));
  for (const lang of ['hu', 'en']) assert.ok(msg('runUndoOpen', { run: 'x' }, lang, 'design').includes('x') && msg('runUndoOpen', { run: 'x' }, lang, 'design').length > 40, lang);
  put(a.s.root, KIT, KIT_FIXED);
  a.s.git('commit', '--quiet', '-am', 'design: the gallery without the badge');
  a.s.state.types = true;
  const u = await undo(a);
  assert.deepEqual([u.key, u.modules], ['undo-commit-ready', []], 'planned over the fix');
  assert.equal(readRun(a.runDir).undo.from, a.update, 'the commit the undo began on still bounds it');
  assert.equal(a.s.git('diff', '--name-only', a.update, u.commit, '--', CORE), '', 'the undo commit leaves the core file alone');
  assert.match(text(a.s.root, HEADER), /the old header/);
  assert.equal(text(a.s.root, KIT), KIT_FIXED, 'the fix stays: it is in a block file');
  assert.deepEqual(await verifyUndo(a.s.root, readRun(a.runDir), u.commit), []);
  await toUndone(a, u.commit);
  kept(a);

  // (b) the first call passes; the checks refuse its unpushed commit; the fix is committed on top; planned again
  const b = await later();
  const first = await undo(b);
  assert.deepEqual([first.key, first.modules, readRun(b.runDir).undo.from], ['undo-commit-ready', [HEADER], b.update]);
  b.s.state.check = false;
  const red = await stop(push(b, 'dev'));
  assert.deepEqual([red.key, red.say], ['checks-fail', 'undoChecksFail']);
  put(b.s.root, 'src/tenant/layout/styles/kit.css', '.tenant-gallery { display: grid; gap: 8px; }\n');
  b.s.git('commit', '--quiet', '-am', 'design: the fix the checks asked for');
  const fix = b.s.git('rev-parse', 'HEAD');
  b.s.state.check = true;
  const again = await undo(b);
  assert.deepEqual([again.key, again.commit, again.modules, readRun(b.runDir).undo.from], ['undo-commit-ready', fix, [HEADER], b.update], 'planned again over the fix');
  // a session that closes after the first push reads from the status line which push is made
  assert.deepEqual((await runStatus(b.s.root)).undoPushed, []);
  assert.equal((await push(b, 'dev')).undo, true);
  assert.deepEqual((await runStatus(b.s.root)).undoPushed, ['dev']);
  await toUndone(b, fix);
  kept(b);
});

// selfhost-design-recipe group 12, the same rule one step on: the live branch can move AFTER the undo began. The undo
// then stands on the newer live commit, or is refused before anything is touched; it never ends in a push that cannot
// be made, and it never takes the newer commit back.
test('the live branch moves after a finished run’s undo began: pulled, the undo begins again there; not pulled, it is refused before anything is touched; a fix rebased onto it is still the fix', async () => {
  const stoppedOnce = async () => {
    const x = await finishedRun();
    x.s.state.types = false;
    assert.equal((await stop(undo(x))).key, 'undo-types-fail');
    x.s.state.types = true;
    assert.equal(readRun(x.runDir).undo.from, x.head);
    return { ...x, update: coreUpdate(x.s, CORE, 'export const coreUpdate = 1;\n') };
  };
  const fixed = (x) => {
    put(x.s.root, KIT, KIT_FIXED);
    x.s.git('commit', '--quiet', '-am', 'design: the gallery without the badge');
  };

  // pulled, nothing of the clone's own on top: the undo begins again on the newer live commit
  const a = await stoppedOnce();
  a.s.git('pull', '--quiet', '--ff-only', 'origin', 'main');
  const u = await undo(a);
  assert.deepEqual([u.key, u.modules, readRun(a.runDir).undo.from], ['undo-commit-ready', [HEADER], a.update]);
  await toUndone(a, u.commit);
  assert.ok(onRemoteMain(a.s, CORE), 'the live branch keeps the update');

  // not pulled, the fix committed on the old live commit: refused before anything is touched (its push could not be made)
  const b = await stoppedOnce();
  fixed(b);
  const before = everything(b);
  const e = await stop(undo(b));
  assert.deepEqual([e.key, e.say, e.detail], ['undo-not-live', 'undoNotLive', { branch: 'main' }]);
  assert.deepEqual(everything(b), before, 'nothing was touched');
  // the way out: the fix rebased onto the live branch. The update under it is live, the fix on top is the undo's own
  b.s.git('pull', '--quiet', '--rebase', 'origin', 'main');
  const v = await undo(b);
  assert.deepEqual([v.key, v.modules, readRun(b.runDir).undo.from], ['undo-commit-ready', [], b.update]);
  assert.deepEqual(await verifyUndo(b.s.root, readRun(b.runDir), v.commit), []);
  await toUndone(b, v.commit);
  assert.ok(onRemoteMain(b.s, CORE), 'the live branch keeps the update');

  // an update that moved a file of the run stops the undo for good, as at its first call: step 0 names the file
  const c = await stoppedOnce();
  coreUpdate(c.s, HEADER, 'export const Header = () => null; // a core update moved it\nexport const Badge = () => null;\n');
  c.s.git('pull', '--quiet', '--ff-only', 'origin', 'main');
  const still = everything(c);
  const f = await stop(undo(c));
  assert.deepEqual([f.key, f.say, f.detail.files], ['undo-path-changed', 'undoPathChanged', [HEADER]]);
  assert.deepEqual(everything(c), still, 'nothing was touched');
});

// selfhost-design-recipe 12.3 (review-reports/code4.md, Required): `main` is not a branch the run owns. A commit that
// is only in the clone when the undo would begin (the person's, another session's) was counted as the run's own by the
// retry and taken back.
test('a finished run’s undo never takes back a commit that was on main before it began: a main ahead of the live branch is refused before anything is touched; set aside or pushed first, the commit outlives every retry', async () => {
  const OWN = 'src/tenant/person-own.css';
  const OWN_TEXT = '.own { color: teal; }\n';
  const ahead = async () => {
    const x = await finishedRun();
    put(x.s.root, OWN, OWN_TEXT);
    x.s.git('add', '-A');
    x.s.git('commit', '--quiet', '-m', 'the person’s own change');
    return x;
  };

  // refused whether the undo would type-check or not (code4's two reproductions both began here)
  const a = await ahead();
  for (const types of [false, true]) {
    a.s.state.types = types;
    const before = everything(a);
    const e = await stop(undo(a));
    assert.deepEqual([e.key, e.say, e.detail], ['undo-not-live', 'undoNotLive', { branch: 'main' }], `types ${types}`);
    assert.deepEqual(everything(a), before, 'nothing was touched');
    assert.equal(text(a.s.root, OWN), OWN_TEXT);
  }
  // way out 1: the commit is set aside on a branch of its own, and main is the live branch again
  a.s.git('switch', '--quiet', '-c', 'own-work');
  a.s.git('branch', '--quiet', '-f', 'main', 'origin/main');
  a.s.git('switch', '--quiet', 'main');
  a.s.state.types = false;
  assert.equal((await stop(undo(a))).key, 'undo-types-fail');
  put(a.s.root, KIT, KIT_FIXED);
  a.s.git('commit', '--quiet', '-am', 'design: the gallery without the badge');
  a.s.state.types = true;
  const u = await undo(a);
  assert.deepEqual([u.key, readRun(a.runDir).undo.from], ['undo-commit-ready', a.head]);
  await toUndone(a, u.commit);
  assert.equal(a.s.git('show', `own-work:${OWN}`), OWN_TEXT.trim(), 'the commit set aside is as it was');
  assert.equal(onRemoteMain(a.s, OWN), false, 'and did not ride to the live branch with the undo');

  // way out 2: the person's commit goes live first. It was on main when the undo began: code4's A (a retry with no new
  // commit) and B (a retry over a fix on top of a refused undo commit) both leave it where it is
  const b = await ahead();
  b.s.git('push', '--quiet', 'origin', 'HEAD:refs/heads/main', 'HEAD:refs/heads/dev');
  const own = b.s.git('rev-parse', 'HEAD');
  b.s.state.types = false;
  assert.equal((await stop(undo(b))).key, 'undo-types-fail');
  assert.equal(readRun(b.runDir).undo.from, own);
  b.s.state.types = true;
  const plain = await undo(b);
  assert.deepEqual([plain.key, plain.modules, text(b.s.root, OWN)], ['undo-commit-ready', [HEADER], OWN_TEXT], 'A: the retry keeps the file');
  b.s.state.check = false;
  assert.equal((await stop(push(b, 'dev'))).key, 'checks-fail');
  put(b.s.root, 'src/tenant/layout/styles/kit.css', '.tenant-gallery { display: grid; gap: 8px; }\n');
  b.s.git('commit', '--quiet', '-am', 'design: the fix the checks asked for');
  const fix = b.s.git('rev-parse', 'HEAD');
  b.s.state.check = true;
  const again = await undo(b);
  assert.deepEqual([again.key, again.commit, readRun(b.runDir).undo.from, text(b.s.root, OWN)], ['undo-commit-ready', fix, own, OWN_TEXT], 'B: the retry over the fix keeps it too');
  await toUndone(b, fix);
  assert.ok(onRemoteMain(b.s, OWN), 'the person’s file is still on the live branch');
});

// selfhost-design-recipe 11.1 (foldin2, smaller 4): a foreign commit that leaves no file different has no file to name.
test('a commit from the remote that changes no file stops the undo with a sentence about a commit, in the person’s language, not a list of files', async () => {
  const { s, runDir, commit } = await upTo('main');
  const other = mkdtempSync(join(s.dir, 'other-'));
  spawnSync('git', ['clone', '--quiet', `${s.root}.git`, other]);
  gitIn(other)('commit', '--quiet', '--allow-empty', '-m', 'deploy again');
  gitIn(other)('push', '--quiet', 'origin', 'HEAD:refs/heads/main', 'HEAD:refs/heads/dev');
  s.git('pull', '--quiet', '--ff-only', 'origin', 'main');
  assert.notEqual(s.git('rev-parse', 'HEAD'), commit);
  const e = await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps }));
  assert.deepEqual([e.key, e.say, e.detail.files], ['undo-path-changed', 'undoCommitNotOwn', []]);
  assert.equal(readRun(runDir).undo, null);
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, 'undo', '--run', runDir, '--content', s.checkout, '--root', s.root, '--lang', 'hu'], { encoding: 'utf8' });
  const out = r.stdout.trim().split('\n');
  assert.deepEqual([r.status, JSON.parse(out.at(-1)).key, out.at(-2)], [4, 'undo-path-changed', msg('undoCommitNotOwn', {}, 'hu', 'design')]);
  for (const lang of ['hu', 'en']) {
    const sentence = msg('undoCommitNotOwn', {}, lang, 'design');
    assert.ok(sentence.length > 40 && !sentence.includes('{'), `${lang}: a whole sentence with nothing to fill`);
  }
  assert.doesNotMatch(out.at(-2), /a commit that is not/, 'no English aside in the Hungarian sentence');
});

test('the type check of an undo commit is the clone’s own compiler over the site’s project; no compiler is a no', async () => {
  const root = mkdtempSync(join(tmpdir(), 'design-types-'));
  assert.equal(await defaultDeps(root).typecheck(), false, 'no compiler in the clone');
  // stands in for `tsc`: passes only for the site's project, with no emit, started in the clone, with no key of the parent
  put(root, 'node_modules/typescript/bin/tsc', "const ok = process.argv.slice(2).join(' ') === '-p tsconfig.json --noEmit' && !require('node:fs').existsSync('type-error') && !Object.keys(process.env).some((k) => /KEY|TOKEN|SECRET/.test(k));\nprocess.exit(ok ? 0 : 1);\n");
  process.env.STUDIO_NEWSLETTER_API_KEY = 'not-a-real-key';
  try {
    assert.equal(await defaultDeps(root).typecheck(), true);
    put(root, 'type-error', '');
    assert.equal(await defaultDeps(root).typecheck(), false);
  } finally {
    delete process.env.STUDIO_NEWSLETTER_API_KEY;
  }
});

// selfhost-design-recipe 8.15: the hard case of the run tests (`.claude/rules/proof-beyond-happy-path.md`). The other
// cases use core block types only; here a draft uses the type the run itself adds, a page with it is published, and
// the undo leaves that page behind. "Known" is what the clone declares at a commit, never this tree's own tenant.
test('a draft with the run’s new block type: written only against the clone’s declarations, and the page left behind by the undo still reads', async () => {
  const s = site();
  const { runDir } = await started(s);
  const declaredAt = (commit) => [...s.git('show', `${commit}:src/tenant/tema.ts`).matchAll(/'(tenant-[a-z-]+)'/g)].map((m) => m[1]);
  const knownAt = (commit) => [...allowFor('l2-solution'), ...declaredAt(commit)];
  const reads = (commit) => {
    let pages = 0;
    for (const dir of ['pages', 'pages-draft']) {
      if (!existsSync(join(s.contentRoot, dir))) continue;
      for (const f of readdirSync(join(s.contentRoot, dir))) pages += validatePage(parsePageDocument(text(s.contentRoot, `${dir}/${f}`)), knownAt(commit)) ? 1 : 0;
    }
    return pages;
  };
  const gallery = page('galeria', 'A kertjeink képei.', { allow: [...allowFor('l2-solution'), 'tenant-gallery'] });
  gallery.blocks.push({ id: 'b1', type: 'tenant-gallery', props: { items: [{ key: 'k1', alt: 'Tavaszi kert' }] } });
  put(join(runDir, 'drafts'), 'pages-draft/galeria.hu.json', gallery);
  const base = readRun(runDir).base;
  const commit = build(s);
  assert.deepEqual([declaredAt(base), declaredAt(commit)], [['tenant-old'], ['tenant-old', 'tenant-gallery']]);
  passed(s, runDir, commit);
  const push = (target) => pushCode({ root: s.root, runDir, checkout: s.checkout, target, words: WORDS, deps: s.deps });
  const pushDrafts = () => pushContent({ runDir, checkout: s.checkout, words: WORDS });
  await push('dev');
  recordSnapshot({ runDir, contentRoot: s.contentRoot, id: 'snap-1' });

  // against the declarations of the code that is live the draft does not read: nothing is written
  const write = (at) => writeDrafts({ runDir, contentRoot: s.contentRoot, expectState: publishedState(s.contentRoot), siteLocales: HU, knownTypes: knownAt(at) });
  assert.throws(() => write(base), (e) => e instanceof DraftStop && e.key === 'draft-invalid' && e.detail.files.join() === 'pages-draft/galeria.hu.json');
  assert.equal(s.cgit('status', '--porcelain'), '');
  const written = write(commit);
  assert.deepEqual(written.newPages, ['galeria', 'uj']);
  assert.ok(written.written.includes('pages/galeria.hu.json') && written.written.includes('design/elo.json'));
  assert.deepEqual(JSON.parse(text(s.contentRoot, 'design/elo.json')).blokkTipusok, ['tenant-old'], 'the Studio still holds the new type back');
  await commitContent(s.checkout, 'content', written.written, 'design: drafts');
  await pushDrafts();
  await push('main');
  s.state.live = commit;
  const live = await confirmLive({ runDir, contentRoot: s.contentRoot, deps: s.deps });
  await commitContent(s.checkout, 'content', live.removed, 'design: list removed');
  await pushDrafts();

  // the person publishes the new page, the one that uses the new type (the Studio writes it into the content remote)
  publish(s, 'galeria');
  s.cgit('push', '--quiet', 'origin', 'HEAD:refs/heads/main');
  assert.equal(reads(commit), 5, 'two pages, three drafts and hidden pages: all read under the new code');

  // the undo: the published page is named; the person keeps it, and says so
  const need = await stop(undoRun({ root: s.root, runDir, checkout: s.checkout, deps: s.deps }));
  assert.deepEqual([need.key, need.detail.items], ['undo-restore-needed', [{ path: 'pages/galeria.hu.json', change: 'added' }]]);
  const r = await undoRun({ root: s.root, runDir, checkout: s.checkout, restore: 'by-hand', accept: ['pages/galeria.hu.json'], words: 'a galéria oldal maradjon', deps: s.deps });
  assert.equal(r.key, 'undo-commit-ready');
  assert.deepEqual(r.removed, ['design/menu-javaslat.hu.json', 'pages-draft/index.hu.json', 'pages-draft/uj.hu.json', 'pages/uj.hu.json']);
  assert.ok(existsSync(join(s.contentRoot, 'pages/galeria.hu.json')), 'the published page with the new type is left behind');

  // the look is back and the type is still declared and rendered, so the page left behind reads; had the undo taken
  // the declarations back too (the base), that page would be unreadable
  assert.equal(text(s.root, 'src/tenant/brand.css'), ':root { --brand: #114477; }\n');
  assert.deepEqual(declaredAt(r.commit), ['tenant-old', 'tenant-gallery']);
  assert.match(s.git('show', `${r.commit}:src/tenant/layout/components/blocks/berloBlocks.tsx`), /'tenant-gallery': Gallery/);
  assert.equal(reads(r.commit), 2);
  assert.throws(() => reads(base), /tenant-gallery/);
  assert.deepEqual(await verifyUndo(s.root, readRun(runDir), r.commit), []);

  for (const target of ['dev', 'main']) assert.equal((await push(target)).undo, true);
  assert.equal((await pushDrafts()).sent, true);
  s.state.live = r.commit;
  await confirmLive({ runDir, contentRoot: s.contentRoot, deps: s.deps });
  assert.equal((await finishRun({ runDir })).key, 'undone');
  assert.equal(s.remote('dev'), s.remote('main'));
});

// selfhost-design-recipe 8.15: the guards around the run record and the snapshot fail closed, with their sentence.
test('an unreadable run record is a stop and never "no run"; a snapshot after a write is refused; a start without the ignore line names its way out', async () => {
  const { s, runDir } = await upTo('dev');
  const cli = (...args) => {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, ...args, '--root', s.root, '--lang', 'en'], { encoding: 'utf8' });
    const out = r.stdout.trim().split('\n');
    return { status: r.status, result: JSON.parse(out.at(-1)), sentence: out.at(-2) };
  };

  // the snapshot must not hold the run's own drafts: after a write it is not recorded
  const good = text(runDir, 'run.json');
  writeDrafts({ runDir, contentRoot: s.contentRoot, expectState: publishedState(s.contentRoot), siteLocales: HU });
  const late = await stop((async () => recordSnapshot({ runDir, contentRoot: s.contentRoot, id: 'snap-late' }))());
  assert.deepEqual([late.key, late.say, late.code], ['snapshot-after-write', 'snapshotAfterWrite', 4]);
  s.cgit('add', '-A');
  s.cgit('commit', '--quiet', '-m', 'design: drafts, written before any snapshot');
  const said = cli('snapshot', '--run', runDir, '--content', s.checkout, '--id', 'snap-late');
  assert.deepEqual([said.status, said.result.key, said.result.say, said.sentence], [4, 'snapshot-after-write', 'snapshotAfterWrite', msg('snapshotAfterWrite', {}, 'en', 'design')]);
  assert.equal(readRun(runDir).snapshot, null);
  // 10.5 (fold-in point 11): the way out the skill names. Taking the run's content back never takes the list of live
  // types, so the list is taken back by its own command, and only then is the write record empty for a snapshot.
  const copy = mkdtempSync(join(tmpdir(), 'design-late-'));
  put(copy, 'run.json', text(runDir, 'run.json'));
  put(copy, RUN_RECORD, text(runDir, RUN_RECORD));
  removeRunContent({ runDir: copy, contentRoot: s.contentRoot, scope: 'all' });
  assert.equal((await stop((async () => recordSnapshot({ runDir: copy, contentRoot: s.contentRoot, id: 'snap-late' }))())).key, 'snapshot-after-write', 'the list is still on the write record');
  removeLiveTypes({ runDir: copy, contentRoot: s.contentRoot });
  assert.equal(recordSnapshot({ runDir: copy, contentRoot: s.contentRoot, id: 'snap-late' }).kept, false, 'now the snapshot is recorded');
  s.cgit('checkout', '--quiet', '--', 'content');

  // uncommitted content: the run's commands say the sentence of the writer's refusal
  put(s.contentRoot, 'pages/index.hu.json', page('index', 'Valaki épp átírja.'));
  for (const command of ['snapshot', 'live', 'undo']) {
    const dirty = cli(command, '--run', runDir, '--content', s.checkout, ...(command === 'snapshot' ? ['--id', 'snap-2'] : []));
    assert.deepEqual([dirty.status, dirty.result.key, dirty.result.say, dirty.sentence], [4, 'content-checkout-dirty', 'contentDirty', msg('contentDirty', {}, 'en', 'design')], command);
  }
  s.cgit('checkout', '--quiet', '--', 'content/pages/index.hu.json');

  // the record: unreadable, or of another shape
  for (const bad of ['{', '[]', JSON.stringify({ ...JSON.parse(good), v: 2 }), JSON.stringify({ ...JSON.parse(good), state: 'paused' }), JSON.stringify({ ...JSON.parse(good), base: 'main' }), JSON.stringify({ ...JSON.parse(good), pushes: null })]) {
    put(runDir, 'run.json', bad);
    assert.throws(() => readRun(runDir), (e) => e instanceof RunStop && e.key === 'run-record-unreadable' && e.code === 2);
    for (const args of [['status'], ['finish', '--run', runDir], ['undo', '--run', runDir, '--content', s.checkout], ['live', '--run', runDir, '--content', s.checkout]]) {
      assert.deepEqual([cli(...args).status, cli(...args).result.key], [2, 'run-record-unreadable'], args[0]);
    }
    // and a new run is not started beside a record nobody can read
    assert.equal((await stop(startRun({ root: s.root, route: 'vercel', site: 'https://proba.example', deps: s.deps }))).key, 'run-record-unreadable');
  }
  put(runDir, 'run.json', good);
  assert.equal(readRun(runDir).state, 'open');
  // the write record: unreadable is a stop of the run's commands too
  put(runDir, RUN_RECORD, '{');
  assert.deepEqual([cli('status').status, cli('status').result.key], [2, 'source-unreadable']);

  // a clone whose `.gitignore` does not ignore `.set/`: the start names the way out
  const t = site();
  put(t.root, '.gitignore', 'node_modules/\n');
  t.git('commit', '--quiet', '-am', 'the ignore line is gone');
  for (const b of ['main', 'dev']) t.git('push', '--quiet', 'origin', `HEAD:refs/heads/${b}`);
  const open = await stop(startRun({ root: t.root, route: 'vercel', site: 'https://proba.example', deps: t.deps }));
  assert.deepEqual([open.key, open.say, existsSync(join(t.root, '.set'))], ['set-folder-not-ignored', 'setFolderNotIgnored', false]);
  for (const lang of ['hu', 'en']) for (const k of ['setFolderNotIgnored', 'snapshotAfterWrite', 'contentDirty']) assert.ok(msg(k, {}, lang, 'design').length > 20);
});

/** A commit that reaches only one branch of `origin`, from another machine. */
function reaches(s, branch, path, value) {
  const other = mkdtempSync(join(s.dir, 'other-'));
  spawnSync('git', ['clone', '--quiet', '--branch', branch, `${s.root}.git`, other]);
  const git = gitIn(other);
  put(other, path, value);
  git('add', '-A');
  git('commit', '--quiet', '-m', `only ${branch}`);
  git('push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`);
  return git('rev-parse', 'HEAD');
}

// selfhost-design-recipe, review of group 12, Required 1: the undo commit is on `dev` and the live branch then moves.
// No commit the scripts can make fits both branches without a force or a merge, so the undo says so and stops.
test('a finished run’s undo already on dev, then the live branch moves: a named stop with its own sentence, pulled or not', async () => {
  const x = await finishedRun();
  const u = await undo(x);
  assert.equal((await push(x, 'dev')).undo, true);
  reaches(x.s, 'main', CORE, 'export const coreUpdate = 1;\n');
  assert.equal((await stop(push(x, 'main'))).key, 'push-not-fast-forward');
  const before = everything(x);
  const e = await stop(undo(x));
  assert.deepEqual([e.key, e.say, e.detail], ['undo-live-moved', 'undoLiveMoved', { commit: u.commit }]);
  assert.deepEqual(everything(x), before, 'nothing was touched');
  x.s.git('pull', '--quiet', '--rebase', 'origin', 'main');
  assert.equal((await stop(undo(x))).key, 'undo-live-moved');
});

// Required 2: a `dev` that has what `main` lacks would refuse the undo's first push, after the content was taken back.
test('a finished run’s undo on the Vercel route is refused before anything is touched while dev has a commit main lacks', async () => {
  const x = await finishedRun();
  reaches(x.s, 'dev', CORE, 'export const onlyDev = 1;\n');
  const before = everything(x);
  const e = await stop(undo(x));
  assert.deepEqual([e.key, e.say, e.detail], ['undo-branches-differ', 'undoBranchesDiffer', { branch: 'dev' }]);
  assert.deepEqual(everything(x), before, 'nothing was touched');
  assert.equal(readRun(x.runDir).undo, null);
});

// ── site-second-language-guided D5: the check of a two-language site gives the locale gate, and only it, a store ────
const REPO = join(import.meta.dirname, '..', '..');
const LOCALE_TOKEN = ['ghp', 'FAKEfakeFAKEfakeFAKEfakeFAKEfake0000'].join('_');
const SPLIT_CHAIN = 'npm run check:content-mirror && npm run check:locale-content && npm run check:tenant';

/**
 * A self-hosted site clone with its content store, and stand-ins for `gh` and `npm` on PATH that write every child's
 * arguments and whole environment down. `gh repo clone` copies the store, and answers only with its config folder (the
 * Linux case). `npm run <gate>` runs the real mirror check and the real locale gate on the tree.
 */
function localeSite({ locales = ['hu', 'en'], check = SPLIT_CHAIN, enLanding = true, contentRepo = 'pelda/tartalom' } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'design-locale-'));
  const root = join(base, 'site');
  const store = join(base, 'store');
  for (const f of ['pages/landing.hu.json', 'pages/landing.en.json', 'nav.hu.json', 'nav.en.json']) {
    if (f === 'pages/landing.en.json' && !enLanding) continue;
    mkdirSync(join(store, 'content', f, '..'), { recursive: true });
    cpSync(join(REPO, 'content', f), join(store, 'content', f));
  }
  put(root, 'berlo.json', `${JSON.stringify({ id: 'berlo', locales })}\n`);
  put(root, 'src/tenant/nyelvek.ts', `export const locales = [${locales.map((l) => `'${l}'`).join(', ')}] as const;\n`);
  put(root, 'package.json', `${JSON.stringify({ name: 'site', private: true, type: 'module', scripts: { check } })}\n`);
  put(root, 'locale-gate.mjs', `import { runGate } from ${JSON.stringify(new URL('../check-locale-content.mjs', import.meta.url).href)};
const result = await runGate({ root: process.cwd(), env: process.env });
for (const l of result.lines) console.log(\`[locale-gate] \${l.level} \${l.text}\`);
process.exit(result.exit);
`);
  for (const f of ['content-sync.mjs', 'check-content-mirror.mjs']) {
    mkdirSync(join(root, 'scripts'), { recursive: true });
    cpSync(join(REPO, 'scripts', f), join(root, 'scripts', f));
  }
  mkdirSync(join(root, 'src', 'data'), { recursive: true });
  // the mirror is synced once, then the Studio writes to the store: no self-hosted walk keeps the mirror in step
  const sync = spawnSync(process.execPath, ['scripts/content-sync.mjs'], { cwd: root, env: { ...process.env, STUDIO_CONTENT_STORE_PATH: store }, encoding: 'utf8' });
  assert.equal(sync.status, 0, sync.stderr);
  cpSync(join(REPO, 'content', 'pages/landing.hu.json'), join(store, 'content', 'pages/uj-lap.hu.json'));
  if (contentRepo) writeState(root, { ...emptyState(), ids: { contentRepo } });
  const bin = join(base, 'bin');
  const log = join(base, 'children.log');
  const out = join(base, 'gates.out');
  put(bin, 'gh', `#!/usr/bin/env bash
{ echo "CHILD gh $*"; env; echo END; } >> "${log}"
if [ -z "$GH_CONFIG_DIR" ]; then echo "To get started with GitHub CLI, please sign in: gh auth login" >&2; exit 4; fi
if [ "$1 $2" = "auth token" ]; then echo "${LOCALE_TOKEN}"; exit 0; fi
if [ "$1 $2" = "repo clone" ]; then stat -c %a "$4" > "${base}/clone-mode" 2>/dev/null; cp -R "${store}/." "$4"; exit 0; fi
exit 1
`);
  put(bin, 'npm', `#!/usr/bin/env bash
{ echo "CHILD npm $*"; env; echo END; } >> "${log}"
case "$*" in
  "run check:content-mirror") "${process.execPath}" scripts/check-content-mirror.mjs >> "${out}" 2>&1 ;;
  "run check:locale-content") "${process.execPath}" --experimental-strip-types locale-gate.mjs >> "${out}" 2>&1 ;;
  "run check:tenant") [ ! -e tenant-red ] ;;
  "run check") echo "the whole check" >> "${out}"; [ ! -e whole-red ] ;;
  *) exit 1 ;;
esac
`);
  chmodSync(join(bin, 'gh'), 0o755);
  chmodSync(join(bin, 'npm'), 0o755);
  const children = () => (existsSync(log) ? readFileSync(log, 'utf8') : '').split('END\n').filter((c) => c.trim() !== '').map((c) => ({ head: c.split('\n')[0], body: c }));
  /** Runs `fn` with the stand-ins first on PATH; `ghConfig: false` is a parent without the gh config folder. */
  const withTools = async (fn, { ghConfig = true } = {}) => {
    const before = { PATH: process.env.PATH, GH_CONFIG_DIR: process.env.GH_CONFIG_DIR, STORE: process.env.STUDIO_CONTENT_STORE_PATH };
    process.env.PATH = `${bin}:${before.PATH}`;
    if (ghConfig) process.env.GH_CONFIG_DIR = join(base, 'gh-config');
    else delete process.env.GH_CONFIG_DIR;
    // the walk's own environment is never the source of a child's store
    process.env.STUDIO_CONTENT_STORE_PATH = join(base, 'not-this-one');
    try {
      return await fn();
    } finally {
      process.env.PATH = before.PATH;
      for (const [k, v] of [['GH_CONFIG_DIR', before.GH_CONFIG_DIR], ['STUDIO_CONTENT_STORE_PATH', before.STORE]]) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  };
  const cloneFolders = () => (existsSync(join(root, '.set', 'design')) ? readdirSync(join(root, '.set', 'design')) : []);
  return { base, root, store, children, withTools, cloneFolders, gatesOut: () => (existsSync(out) ? readFileSync(out, 'utf8') : ''), done: () => rmSync(base, { recursive: true, force: true }) };
}

test('the check of a two-language site: one child per gate in the chain\'s order, a shallow gh clone of the content repository, and the store path for the locale gate alone; a drifted mirror does not stop it', async (t) => {
  const s = localeSite();
  t.after(s.done);
  assert.equal(await s.withTools(() => defaultDeps(s.root).check()), true, s.gatesOut());
  const children = s.children();
  const heads = children.map((c) => c.head);
  assert.equal(heads.length, 4);
  assert.match(heads[0], /^CHILD gh repo clone pelda\/tartalom \S+\.locale-store-\S+ -- --depth 1 --quiet$/);
  assert.deepEqual(heads.slice(1), ['CHILD npm run check:content-mirror', 'CHILD npm run check:locale-content', 'CHILD npm run check:tenant']);
  const clone = heads[0].split(' ')[5];
  const storePath = (c) => /^STUDIO_CONTENT_STORE_PATH=(.*)$/m.exec(c.body)?.[1] ?? null;
  assert.deepEqual(children.map(storePath), [null, null, clone, null], 'the mirror check gets no store; the locale gate gets the clone');
  // the gate read the clone and passed; the mirror check ran as it does today (its second layer unchecked, not red)
  const out = s.gatesOut();
  assert.match(out, /\[locale-gate\] INFO read the content store: store-clone \(/);
  assert.match(out, /\[locale-gate\] INFO en: the landing is published and the menu is in step/);
  assert.match(out, /A TÜKÖR A TÁRHOZ KÉPEST ELLENŐRIZETLEN/);
  assert.doesNotMatch(out, /sign in/i);
  // C6: the token is in no child's arguments or environment, gh was never asked for it, and gh alone keeps its config folder
  for (const c of children) {
    assert.ok(!c.body.includes(LOCALE_TOKEN), c.head);
    assert.doesNotMatch(c.body, /^STUDIO_CONTENT_(GITHUB_TOKEN|BACKEND|REPO)=/m, c.head);
    assert.equal(/^GH_CONFIG_DIR=/m.test(c.body), c.head.startsWith('CHILD gh'), c.head);
  }
  assert.ok(!heads.some((h) => h.includes('auth token')));
  assert.deepEqual(s.cloneFolders(), [], 'the clone is gone after a passing run');
  assert.ok(!existsSync(clone));
  // the clone holds the client's content: its folder was made owner-only before gh wrote into it
  if (process.platform === 'linux') assert.equal(readFileSync(join(s.base, 'clone-mode'), 'utf8').trim(), '700');
});

test('the check of a two-language site stops at the first red gate, removes the clone, and without a store it proves nothing', async (t) => {
  // the store lacks the second language's landing: the locale gate is red, the gate after it does not start
  const lacking = localeSite({ enLanding: false });
  t.after(lacking.done);
  assert.equal(await lacking.withTools(() => defaultDeps(lacking.root).check()), false);
  assert.deepEqual(lacking.children().map((c) => c.head.split(' ').slice(0, 4).join(' ')), ['CHILD gh repo clone', 'CHILD npm run check:content-mirror', 'CHILD npm run check:locale-content']);
  assert.match(lacking.gatesOut(), /ERROR en: the landing pages\/landing\.en\.json is missing/);
  assert.deepEqual(lacking.cloneFolders(), [], 'the clone is gone after a failing run');
  // a later gate red: the same
  const red = localeSite();
  t.after(red.done);
  put(red.root, 'tenant-red', '');
  assert.equal(await red.withTools(() => defaultDeps(red.root).check()), false);
  assert.equal(red.children().length, 4);
  assert.deepEqual(red.cloneFolders(), []);
  // gh cannot clone (no config folder in the walk's environment): no gate starts, nothing is left behind
  const signedOut = localeSite();
  t.after(signedOut.done);
  assert.equal(await signedOut.withTools(() => defaultDeps(signedOut.root).check(), { ghConfig: false }), false);
  assert.deepEqual(signedOut.children().map((c) => c.head.split(' ').slice(0, 4).join(' ')), ['CHILD gh repo clone']);
  assert.deepEqual(signedOut.cloneFolders(), []);
  // no setup state: no clone and no store path; the gate judges the tree by its own rules and refuses it
  const noState = localeSite({ contentRepo: null });
  t.after(noState.done);
  assert.equal(await noState.withTools(() => defaultDeps(noState.root).check()), false);
  assert.ok(noState.children().every((c) => c.head.startsWith('CHILD npm') && !/^STUDIO_CONTENT_STORE_PATH=/m.test(c.body)));
  assert.match(noState.gatesOut(), /ERROR no readable content store/);
});

test('one language: the check is one npm run check child, no clone and no store, whatever the chain\'s shape', async (t) => {
  for (const check of [SPLIT_CHAIN, 'node tools/own-check.mjs']) {
    const s = localeSite({ locales: ['hu'], check });
    t.after(s.done);
    assert.equal(await s.withTools(() => defaultDeps(s.root).check()), true);
    const children = s.children();
    assert.deepEqual(children.map((c) => c.head), ['CHILD npm run check']);
    assert.doesNotMatch(children[0].body, /^(STUDIO_CONTENT_|GH_CONFIG_DIR=)/m);
    assert.deepEqual(s.cloneFolders(), []);
    put(s.root, 'whole-red', '');
    assert.equal(await s.withTools(() => defaultDeps(s.root).check()), false);
  }
});

test('two languages and a check script that cannot be split: the walk stops with the setup sentence and starts no child, at the start and at a push', async (t) => {
  for (const check of ['npm run check:content-mirror && node tools/own-check.mjs', '']) {
    const s = localeSite({ check });
    t.after(s.done);
    const e = await stop(s.withTools(() => defaultDeps(s.root).check()));
    assert.deepEqual([e.key, e.say, e.namespace, e.code], ['check-not-split', CHECK_NOT_SPLIT, 'setup', EXIT.REFUSED]);
    assert.deepEqual(s.children(), []);
    assert.deepEqual(s.cloneFolders(), []);
  }
  for (const lang of ['hu', 'en']) {
    const sentence = msg(CHECK_NOT_SPLIT, {}, lang, 'setup');
    assert.ok(sentence.length > 40 && !sentence.includes('{'), lang);
  }
  // the start of a run and the push of an undo run the same `deps.check`: the stop is theirs too, and nothing leaves
  const unsplit = localeSite({ check: 'node tools/own-check.mjs' });
  t.after(unsplit.done);
  const live = site();
  const check = () => unsplit.withTools(() => defaultDeps(unsplit.root).check());
  const refused = await stop(startRun({ root: live.root, route: 'vercel', site: 'https://proba.example', deps: { ...live.deps, check } }));
  assert.deepEqual([refused.key, refused.namespace], ['check-not-split', 'setup']);
  const { runDir } = await started(live);
  const commit = build(live);
  passed(live, runDir, commit);
  await pushCode({ root: live.root, runDir, checkout: live.checkout, target: 'dev', words: WORDS, deps: live.deps });
  await undoRun({ root: live.root, runDir, deps: live.deps });
  const pushed = await stop(pushCode({ root: live.root, runDir, checkout: live.checkout, target: 'dev', words: WORDS, deps: { ...live.deps, check } }));
  assert.deepEqual([pushed.key, pushed.say, pushed.namespace], ['check-not-split', CHECK_NOT_SPLIT, 'setup']);
  assert.equal(live.remote('dev'), commit);
  assert.deepEqual(unsplit.children(), []);
  // with a prepared store the same real check lets the undo through
  const ready = localeSite();
  t.after(ready.done);
  await pushCode({ root: live.root, runDir, checkout: live.checkout, target: 'dev', words: WORDS, deps: { ...live.deps, check: () => ready.withTools(() => defaultDeps(ready.root).check()) } });
  assert.notEqual(live.remote('dev'), commit);
  assert.match(readFileSync(join(REPO, 'scripts', 'design', 'push.mjs'), 'utf8'), /deps = defaultDeps\(root\)/);
});

test('the walks read the locale tuple as the gate does', () => {
  for (const source of [
    "export const locales = ['hu', 'en'] as const;\n",
    'export const locales = ["hu"] as const;\n',
    "// generated\nexport const locales = [\n  'hu',\n  'en',\n] as const;\nexport const defaultLocale = 'hu';\n",
    'export const locales = [] as const;',
    "export const locales = ['hu', en] as const;",
    "export const locales = ['hu', 'en'];",
    '',
  ]) assert.deepEqual(tupleLocales(source), generatedLocales(source), source);
});
