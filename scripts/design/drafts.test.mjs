// The content writer of the design recipe (selfhost-design-recipe D3): one test per allowed and per refused path.
// Runs in every site's tree too: each case builds its own throwaway run folder and content root, uses core block types
// only, and names the site languages itself. Invented content only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { allowFor } from '../../src/lib/blocks/templates.ts';
import { createFileStore } from '../../src/lib/content-store/store-file.ts';
import { readCegJavaslat } from '../../src/lib/studio/ceg-javaslat.ts';
import { eloBlokkTipusok } from '../../src/lib/studio/elo-tipusok.ts';
import { menuJavaslatOlvas } from '../../src/lib/nav/menu-javaslat.ts';
import { listTree, publishedState, sha256, writeKind } from './content-paths.mjs';
import { DraftStop, RUN_RECORD, assertWritable, planDrafts, readRecord, removeLiveTypes, writeDrafts } from './drafts.mjs';
import { recordSnapshot } from './run.mjs';
import { build, passed, page as sitePage, site, started } from './run-fixture.mjs';

const SCRIPT = join(import.meta.dirname, 'drafts.mjs');
const HU = ['hu'];
// A phone-shaped value built at run time, so no phone number sits in the source file.
const PHONE = ['+36', '1', '234', '5678'].join(' ');
const OTHER_PHONE = ['+36', '30', '999', '8877'].join(' ');

const page = (path, sentence, extra = {}) => ({
  path,
  template: 'l2-solution',
  allow: [...allowFor('l2-solution')],
  seo: { title: 'Próba lap', description: 'Egy próba lap leírása.' },
  blocks: [{ id: 'b0', type: 'solution-faq', props: { items: [{ key: 'k', q: 'Mikor jöttök?', a: sentence }] } }],
  ...extra,
});
const MENU = { entries: [{ href: '/kapcsolat', label: 'Kapcsolat', order: 1 }] };
const LIVE = { schema: 1, blokkTipusok: ['tenant-gallery'] };

function put(root, path, value) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
}
const read = (root, path) => JSON.parse(readFileSync(join(root, path), 'utf8'));

/** A run folder with `drafts/` and a content root holding one published page, a menu and the company data. */
function fixture(drafts = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'design-run-'));
  const contentRoot = mkdtempSync(join(tmpdir(), 'design-content-'));
  mkdirSync(join(runDir, 'drafts'));
  for (const [p, v] of Object.entries(drafts)) put(join(runDir, 'drafts'), p, v);
  put(contentRoot, 'pages/kapcsolat.hu.json', page('kapcsolat', 'Hétfőn.'));
  put(contentRoot, 'nav.hu.json', MENU);
  put(contentRoot, 'ceg.json', { v: 1, telefon: PHONE });
  put(contentRoot, 'editors.json', { editors: [] });
  const snapshot = () => Object.fromEntries(listTree(contentRoot).files.map((f) => [f, sha256(readFileSync(join(contentRoot, f)))]));
  const plan = (o = {}) => planDrafts({ source: join(runDir, 'drafts'), contentRoot, record: readRecord(runDir), siteLocales: HU, ...o });
  const write = (o = {}) => writeDrafts({ runDir, contentRoot, expectState: publishedState(contentRoot), siteLocales: HU, ...o });
  return { runDir, contentRoot, snapshot, plan, write, draft: (p, v) => put(join(runDir, 'drafts'), p, v) };
}

const stops = (key, check = () => true) => (e) => e instanceof DraftStop && e.key === key && check(e.detail);

// ── the allowed paths ──────────────────────────────────────────────────────────────────────────

test('ALLOWED a page draft of an existing page: the draft is written, the published page is untouched', () => {
  const f = fixture({ 'pages-draft/kapcsolat.hu.json': page('kapcsolat', 'Kedden.'), 'design/elo.json': LIVE });
  const before = f.snapshot();
  const r = f.write();
  assert.deepEqual(r.written.sort(), ['design/elo.json', 'pages-draft/kapcsolat.hu.json']);
  assert.deepEqual(r.newPages, []);
  assert.equal(read(f.contentRoot, 'pages-draft/kapcsolat.hu.json').blocks[0].props.items[0].a, 'Kedden.');
  assert.equal(f.snapshot()['pages/kapcsolat.hu.json'], before['pages/kapcsolat.hu.json']);
});

test('ALLOWED a page the site does not have: created HIDDEN with its draft, and visitors are served the same as before', () => {
  const f = fixture({ 'pages-draft/arak__telen.hu.json': page('arak/telen', 'Télen is.'), 'design/elo.json': LIVE });
  const state = publishedState(f.contentRoot);
  const r = f.write();
  assert.deepEqual(r.newPages, ['arak/telen']);
  assert.equal(read(f.contentRoot, 'pages/arak__telen.hu.json').publishAt, null);
  assert.ok(!('publishAt' in read(f.contentRoot, 'pages-draft/arak__telen.hu.json')));
  assert.equal(publishedState(f.contentRoot), state, 'a hidden page does not move the published state');
});

test('ALLOWED the frame draft', () => {
  const f = fixture({ 'oldal-keret-draft.hu.json': { v: 1, fejlec: { gomb: 'Kérj felmérést' } }, 'design/elo.json': LIVE });
  f.write();
  assert.equal(read(f.contentRoot, 'oldal-keret-draft.hu.json').fejlec.gomb, 'Kérj felmérést');
  assert.ok(!existsSync(join(f.contentRoot, 'oldal-keret.hu.json')), 'the published frame is never written');
});

test('ALLOWED the menu proposals, which the Studio reads; the published menu is unchanged', async () => {
  const f = fixture({ 'design/menu-javaslat.hu.json': { entries: [{ href: '/kapcsolat', label: 'Elérhetőség', order: 1 }] }, 'design/elo.json': LIVE });
  const before = f.snapshot();
  f.write();
  const proposal = await menuJavaslatOlvas(createFileStore(f.contentRoot), 'hu');
  assert.equal(proposal?.entries[0].label, 'Elérhetőség');
  assert.equal(f.snapshot()['nav.hu.json'], before['nav.hu.json']);
});

test('ALLOWED the company proposal is built with the core and `readCegJavaslat` accepts it; `ceg.json` is unchanged', async () => {
  const f = fixture({ 'company.json': { telefon: OTHER_PHONE }, 'design/elo.json': LIVE });
  const before = f.snapshot();
  const r = f.write();
  assert.ok(r.written.includes('ceg-javaslat.json'));
  const proposal = await readCegJavaslat(createFileStore(f.contentRoot));
  assert.deepEqual(proposal?.mezok, ['telefon']);
  assert.equal(proposal?.valtozas.telefon, OTHER_PHONE);
  assert.equal(f.snapshot()['ceg.json'], before['ceg.json']);
  assert.ok(!existsSync(join(f.contentRoot, 'company.json')), 'the source name is not a content path');
});

test('ALLOWED the live block-type list, read by the Studio guard, and removed again only as the run\'s own', async () => {
  const f = fixture({ 'design/elo.json': LIVE });
  f.write();
  assert.deepEqual([...(await eloBlokkTipusok(createFileStore(f.contentRoot)))], ['tenant-gallery']);
  assert.deepEqual(removeLiveTypes(f).removed, ['design/elo.json']);
  assert.ok(!existsSync(join(f.contentRoot, 'design/elo.json')));
  put(f.contentRoot, 'design/elo.json', { schema: 1, blokkTipusok: [] });
  assert.throws(() => removeLiveTypes(f), stops('live-types-not-own'));
  assert.ok(existsSync(join(f.contentRoot, 'design/elo.json')));
});

// ── the refused paths ──────────────────────────────────────────────────────────────────────────

const REFUSED_SOURCES = [
  ['the published menu', 'nav.hu.json', MENU],
  ['the published company data', 'ceg.json', { v: 1, telefon: OTHER_PHONE }],
  ['a ready company proposal', 'ceg-javaslat.json', { v: 1 }],
  ['a published page', 'pages/kapcsolat.hu.json', page('kapcsolat', 'Szerdán.')],
  ['the published frame', 'oldal-keret.hu.json', { v: 1 }],
  ['the site state', 'oldal.json', { v: 1, allapot: 'elo' }],
  ['the editor records', 'editors.json', { editors: [] }],
  ['a Studio record', 'studio/audit.json', {}],
  ['an article', 'articles/hir.hu.json', {}],
  ['an archived page', 'pages-archive/kapcsolat.hu.json', page('kapcsolat', 'Szerdán.')],
  ['another file of the design folder', 'design/terv.json', {}],
  ['a nested draft path', 'pages-draft/a/b.hu.json', page('a/b', 'Szerdán.')],
  ['a draft that is not JSON by name', 'pages-draft/kapcsolat.hu.txt', 'x'],
  ['an image store file', '.assets/kep.png', 'x'],
];
for (const [what, path, value] of REFUSED_SOURCES) {
  test(`REFUSED ${what} (${path}): the run stops and nothing is written`, () => {
    const f = fixture({ 'pages-draft/kapcsolat.hu.json': page('kapcsolat', 'Kedden.'), 'design/elo.json': LIVE, [path]: value });
    const before = f.snapshot();
    assert.throws(() => f.write(), stops('path-refused', (d) => d.files.includes(path)));
    assert.deepEqual(f.snapshot(), before);
    assert.ok(!existsSync(join(f.runDir, RUN_RECORD)));
  });
}

test('REFUSED a symbolic link among the drafts is never read through', () => {
  const f = fixture({ 'design/elo.json': LIVE });
  symlinkSync(join(f.contentRoot, 'editors.json'), join(f.runDir, 'drafts', 'pages-draft-link.json'));
  assert.throws(() => f.plan(), stops('path-refused', (d) => d.files.includes('pages-draft-link.json')));
});

test('REFUSED the second wall: a target off the list, under another kind, or behind a link out of the content root', () => {
  const f = fixture();
  for (const path of ['nav.hu.json', 'ceg.json', 'editors.json', 'pages-draft/../editors.json', '../x.json', 'pages-draft/x.hu.json/', '/etc/x.json']) {
    assert.equal(writeKind(path), null, path);
    assert.throws(() => assertWritable(f.contentRoot, { path, kind: 'page-draft', bytes: Buffer.from('') }), stops('path-refused'), path);
  }
  assert.throws(() => assertWritable(f.contentRoot, { path: 'pages/kapcsolat.hu.json', kind: 'page-draft' }), stops('path-refused'));
  // an existing published page is never a hidden-page target, whatever the caller says
  assert.throws(() => assertWritable(f.contentRoot, { path: 'pages/kapcsolat.hu.json', kind: 'hidden-page' }), stops('path-refused'));
  const outside = mkdtempSync(join(tmpdir(), 'design-outside-'));
  symlinkSync(outside, join(f.contentRoot, 'pages-draft'));
  assert.throws(() => assertWritable(f.contentRoot, { path: 'pages-draft/kapcsolat.hu.json', kind: 'page-draft' }), stops('path-refused'));
  assert.deepEqual(readdirSync(outside), []);
});

// ── the person's work and the published state ──────────────────────────────────────────────────

test('PERSON a draft the person already has is named and kept; nothing of the run is written', () => {
  const f = fixture({ 'pages-draft/kapcsolat.hu.json': page('kapcsolat', 'Kedden.'), 'oldal-keret-draft.hu.json': { v: 1, fejlec: { gomb: 'Új gomb' } }, 'design/elo.json': LIVE });
  put(f.contentRoot, 'pages-draft/kapcsolat.hu.json', page('kapcsolat', 'A saját vázlatom.'));
  const before = f.snapshot();
  assert.throws(() => f.write(), stops('person-draft-exists', (d) => d.files.join() === 'pages-draft/kapcsolat.hu.json'));
  assert.deepEqual(f.snapshot(), before);
});

test('PERSON an unapplied menu or company proposal is kept; an applied menu proposal may be replaced', () => {
  const f = fixture({ 'design/menu-javaslat.hu.json': MENU, 'company.json': { telefon: OTHER_PHONE }, 'design/elo.json': LIVE });
  put(f.contentRoot, 'design/menu-javaslat.hu.json', { entries: [{ href: '/kapcsolat', label: 'Régi javaslat', order: 1 }] });
  put(f.contentRoot, 'ceg-javaslat.json', { v: 1, id: 'someone-else' });
  assert.throws(() => f.write(), stops('person-draft-exists', (d) => d.files.join() === 'ceg-javaslat.json,design/menu-javaslat.hu.json'));
  put(f.contentRoot, 'design/menu-javaslat.hu.json', { entries: [{ href: '/kapcsolat', label: 'Régi javaslat', order: 1 }], alkalmazva: '2026-12-01T10:00:00.000Z' });
  assert.throws(() => f.write(), stops('person-draft-exists', (d) => d.files.join() === 'ceg-javaslat.json'));
});

test('PERSON the run replaces its own untouched draft, and keeps one the person edited after it', () => {
  const f = fixture({ 'pages-draft/kapcsolat.hu.json': page('kapcsolat', 'Kedden.'), 'pages-draft/arak.hu.json': page('arak', 'Olcsón.'), 'design/elo.json': LIVE });
  f.write();
  f.draft('pages-draft/kapcsolat.hu.json', page('kapcsolat', 'Szerdán.'));
  f.draft('pages-draft/arak.hu.json', page('arak', 'Drágán.'));
  assert.deepEqual(f.write().written.sort(), ['pages-draft/arak.hu.json', 'pages-draft/kapcsolat.hu.json', 'pages/arak.hu.json']);
  assert.equal(read(f.contentRoot, 'pages/arak.hu.json').publishAt, null);
  assert.deepEqual(f.write().written, [], 'a second run with nothing new writes nothing');
  put(f.contentRoot, 'pages-draft/kapcsolat.hu.json', page('kapcsolat', 'A személy átírta.'));
  f.draft('pages-draft/kapcsolat.hu.json', page('kapcsolat', 'Csütörtökön.'));
  assert.throws(() => f.write(), stops('person-draft-exists'));
});

test('STATE a published edit after the comparison sends the run back: nothing is written', () => {
  const f = fixture({ 'pages-draft/kapcsolat.hu.json': page('kapcsolat', 'Kedden.'), 'design/elo.json': LIVE });
  const compared = f.plan().publishedState;
  put(f.contentRoot, 'pages/kapcsolat.hu.json', page('kapcsolat', 'A személy közben átírta.'));
  const before = f.snapshot();
  assert.throws(() => f.write({ expectState: compared }), stops('published-state-changed'));
  assert.deepEqual(f.snapshot(), before);
  for (const [path, value] of [['nav.hu.json', { entries: [] }], ['ceg.json', { v: 1 }], ['oldal-keret.hu.json', { v: 1 }]]) {
    const g = fixture();
    const state = publishedState(g.contentRoot);
    put(g.contentRoot, path, value);
    assert.notEqual(publishedState(g.contentRoot), state, path);
  }
  const g = fixture();
  const state = publishedState(g.contentRoot);
  put(g.contentRoot, 'editors.json', { editors: [{ id: 'x' }] });
  put(g.contentRoot, 'pages-draft/kapcsolat.hu.json', page('kapcsolat', 'Vázlat.'));
  assert.equal(publishedState(g.contentRoot), state, 'what visitors are not served does not move the state');
});

test('STATE a write without the compared fingerprint is refused', () => {
  const f = fixture({ 'design/elo.json': LIVE });
  assert.throws(() => f.write({ expectState: undefined }), stops('usage'));
});

// ── the content rules ──────────────────────────────────────────────────────────────────────────

test('RULE a menu proposal needs every site language', () => {
  const f = fixture({ 'design/menu-javaslat.hu.json': MENU, 'design/elo.json': LIVE });
  assert.throws(() => f.plan({ siteLocales: ['hu', 'en'] }), stops('menu-proposal-languages', (d) => d.locales.join() === 'en'));
  f.draft('design/menu-javaslat.en.json', MENU);
  assert.equal(f.plan({ siteLocales: ['hu', 'en'] }).writes.filter((w) => w.kind === 'menu-proposal').length, 2);
});

test('RULE content is not written before the live block-type list is there', () => {
  const f = fixture({ 'pages-draft/kapcsolat.hu.json': page('kapcsolat', 'Kedden.') });
  assert.throws(() => f.plan(), stops('live-types-missing'));
});

test('RULE a draft the new code cannot read, a draft of another language, and a wrong company field are refused by name', () => {
  const unknownType = page('kapcsolat', 'Kedden.');
  unknownType.blocks.push({ id: 'b1', type: 'tenant-not-declared-anywhere', props: {} });
  assert.throws(() => fixture({ 'pages-draft/kapcsolat.hu.json': unknownType, 'design/elo.json': LIVE }).plan(), stops('draft-invalid'));
  assert.throws(() => fixture({ 'pages-draft/kapcsolat.hu.json': page('masik', 'Kedden.'), 'design/elo.json': LIVE }).plan(), stops('draft-invalid'));
  assert.throws(() => fixture({ 'pages-draft/kapcsolat.de.json': page('kapcsolat', 'Am Dienstag.'), 'design/elo.json': LIVE }).plan(), stops('unknown-locale'));
  assert.throws(() => fixture({ 'company.json': { v: 1, telefon: OTHER_PHONE }, 'design/elo.json': LIVE }).plan(), stops('company-invalid', (d) => d.fields.join() === 'v'));
  assert.throws(() => fixture({ 'company.json': { email: 'not an address' }, 'design/elo.json': LIVE }).plan(), stops('company-invalid', (d) => d.fields.join() === 'email'));
  assert.throws(() => fixture({ 'design/elo.json': { schema: 1, blokkTipusok: ['solution-faq'] } }).plan(), stops('live-types-invalid'));
});

test('BH-27 & BH-28: newPages is deduplicated across locales, and l4-content missing header.backdrop is refused at plan time', () => {
  const f = fixture({
    'pages-draft/arlista.hu.json': page('arlista', 'Árlista.'),
    'pages-draft/arlista.en.json': page('arlista', 'Price list.'),
    'design/elo.json': LIVE,
  });
  const plan = f.plan({ siteLocales: ['hu', 'en'] });
  assert.deepEqual(plan.newPages, ['arlista']);

  const badContent = {
    path: 'arlista',
    template: 'l4-content',
    allow: ['content-section'],
    seo: { title: 'Árlista', description: 'Árak.' },
    header: { title: 'Árlista' },
    blocks: [{ id: 's1', type: 'content-section', props: { title: 'Árak', body: [] } }],
  };
  assert.throws(
    () => fixture({ 'pages-draft/arlista.hu.json': badContent, 'design/elo.json': LIVE }).plan({ knownTypes: ['content-section'] }),
    stops('draft-invalid'),
  );
});

// ── the command ────────────────────────────────────────────────────────────────────────────────

function cli(args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  return { status: r.status, result: JSON.parse(r.stdout.trim().split('\n').at(-1)), stderr: r.stderr };
}

test('CLI in a git checkout: the plan writes nothing, the write commits exactly its paths, a forbidden path exits 4', async () => {
  // a run of a site with its content checkout and that checkout's remote (`run-fixture.mjs`)
  const s = site();
  const { runDir } = await started(s);
  // the command reads the site languages of this tree, and a menu proposal needs every one of them: left out here
  rmSync(join(runDir, 'drafts', 'design', 'menu-javaslat.hu.json'));
  const git = (...a) => ({ stdout: `${s.cgit(...a)}\n` });
  const base = ['--run', runDir, '--content', s.checkout, '--root', s.root];

  const plan = cli(base);
  assert.equal(plan.status, 0);
  assert.equal(plan.result.key, 'plan');
  assert.deepEqual(plan.result.newPages, ['uj']);
  assert.equal(git('status', '--porcelain').stdout.trim(), '');

  assert.equal(cli([...base, '--write', '--expect-state', plan.result.publishedState]).status, 2, 'the state is the passed sheet’s, never the caller’s');
  recordSnapshot({ runDir, contentRoot: s.contentRoot, id: 'snap-1' });
  assert.equal(cli([...base, '--write']).result.key, 'no-pass', 'no write before the person’s yes');
  passed(s, runDir, build(s));
  const done = cli([...base, '--write']);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(done.result.key, 'written');
  assert.deepEqual(git('show', '--name-only', '--format=', 'HEAD').stdout.trim().split('\n').sort(), ['content/design/elo.json', 'content/pages-draft/index.hu.json', 'content/pages-draft/uj.hu.json', 'content/pages/uj.hu.json']);
  assert.equal(git('rev-parse', 'HEAD').stdout.trim(), done.result.commit);
  assert.equal(git('status', '--porcelain').stdout.trim(), '');

  put(join(runDir, 'drafts'), 'ceg.json', { v: 1 });
  passed(s, runDir, s.git('rev-parse', 'HEAD'));
  const refused = cli([...base, '--write']);
  assert.equal(refused.status, 4);
  assert.deepEqual(refused.result, { step: 'drafts', exit: 4, key: 'path-refused', files: ['ceg.json'] });
  assert.equal(git('rev-parse', 'HEAD').stdout.trim(), done.result.commit);
});

// selfhost-design-recipe 8.15: the guards of the writer fail closed, and a refusal the person can meet names its sentence.
test('CLI the error paths: an unreadable write record, a content folder that is no checkout, uncommitted content changes', async () => {
  const s = site();
  const { runDir } = await started(s);
  rmSync(join(runDir, 'drafts', 'design', 'menu-javaslat.hu.json'));
  const base = ['--run', runDir, '--content', s.checkout, '--root', s.root];
  recordSnapshot({ runDir, contentRoot: s.contentRoot, id: 'snap-1' });
  passed(s, runDir, build(s));
  const head = s.cgit('rev-parse', 'HEAD');
  const untouched = () => assert.deepEqual([s.cgit('rev-parse', 'HEAD'), s.cgit('status', '--porcelain')], [head, '']);

  // the record of what the run wrote: unreadable, or of another shape, is never "nothing written"
  for (const bad of ['{', JSON.stringify({ v: 1, written: { 'pages-draft/index.hu.json': 7 } }), JSON.stringify({ v: 2, written: {} }), JSON.stringify({ v: 1, written: {}, removed: { 'design/elo.json': 'x' } })]) {
    put(runDir, RUN_RECORD, bad);
    assert.throws(() => readRecord(runDir), stops('source-unreadable', (d) => d.files.join() === RUN_RECORD));
    for (const mode of [[], ['--write'], ['--remove-live-types'], ['--remove-run-content', 'all']]) {
      assert.deepEqual(cli([...base, ...mode]).result, { step: 'drafts', exit: 2, key: 'source-unreadable', files: [RUN_RECORD] }, mode.join(' '));
    }
    untouched();
  }
  rmSync(join(runDir, RUN_RECORD));

  // not a git checkout: nothing can be committed by name there
  const plain = mkdtempSync(join(tmpdir(), 'design-plain-'));
  put(plain, 'content/pages/index.hu.json', sitePage('index', 'Hétfőn jövünk.'));
  for (const mode of [['--write'], ['--remove-live-types'], ['--remove-run-content', 'all']]) {
    assert.deepEqual(cli(['--run', runDir, '--content', plain, '--root', s.root, ...mode]).result, { step: 'drafts', exit: 2, key: 'content-not-a-checkout' }, mode.join(' '));
  }

  // an uncommitted change in the content root: the commit would not hold the run's paths only
  put(s.contentRoot, 'pages/index.hu.json', sitePage('index', 'Valaki épp átírja.'));
  for (const mode of [['--write'], ['--remove-live-types'], ['--remove-run-content', 'all']]) {
    assert.deepEqual(cli([...base, ...mode]).result, { step: 'drafts', exit: 4, key: 'content-checkout-dirty', say: 'contentDirty' }, mode.join(' '));
  }
  assert.equal(s.cgit('rev-parse', 'HEAD'), head);
  assert.equal(existsSync(join(s.contentRoot, 'pages-draft')), false, 'nothing was written beside the foreign change');
  s.cgit('checkout', '--quiet', '--', 'content/pages/index.hu.json');

  // the person's own draft, and a company field that is not valid: each names its sentence and what it is about
  put(s.contentRoot, 'pages-draft/index.hu.json', sitePage('index', 'A saját vázlatom.'));
  s.cgit('add', '-A');
  s.cgit('commit', '--quiet', '-m', 'studio: a draft of the person');
  s.cgit('push', '--quiet', 'origin', 'HEAD:refs/heads/main');
  assert.deepEqual(cli(base).result, { step: 'drafts', exit: 4, key: 'person-draft-exists', say: 'personDraftExists', files: ['pages-draft/index.hu.json'] });
  put(join(runDir, 'drafts'), 'company.json', { email: 'not an address' });
  const company = cli(base).result;
  assert.deepEqual([company.exit, company.key, company.say, company.fields.includes('email')], [4, 'company-invalid', 'companyInvalid', true]);
});
