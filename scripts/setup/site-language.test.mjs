// site-second-language-guided 7.1: `npm run site:language`. A fixture tree and a file store on disk, so the real store
// choice, gate, renderer and descriptor validation run; git and `gh` are injected. Invented content only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

import { renderelMind } from '../berlo/init.mjs';
import { EXIT } from '../studio-admin/exit.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { createFileStore } from '../../src/lib/content-store/store-file.ts';
import { createLegalPage } from '../../src/lib/legal-pages/create.ts';
import { createMemoryAuditBackend } from '../../src/lib/studio/audit/index.ts';
import { defaultDeps, main, oneLine, withLocales } from './site-language.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
const SAMPLE = JSON.parse(readFileSync(join(ROOT, 'berlo-sablon', 'pelda.berlo.json'), 'utf8'));
const DESCRIPTOR = { ...SAMPLE, locales: ['hu'] };
const LOCALE_FILE = 'src/tenant/nyelvek.ts';
const localeFile = (locales) => renderelMind({ ...DESCRIPTOR, locales }, { alap: ROOT }).find((f) => f.ut === LOCALE_FILE).tartalom;
const sentence = (key, vars = {}) => msg(key, { language: msg('siteLanguageNameEn', {}, 'hu', 'setup'), ...vars }, 'hu', 'setup');

const CTX = {
  displayName: 'Minta',
  legalName: 'Minta Kft.',
  article: () => 'a',
  company: { email: 'iroda@pelda.example' },
  demo: false,
  host: 'vercel',
  countsVisits: false,
  limit: () => undefined,
};

const landing = (ids = ['hero', 'contact']) => ({
  path: 'landing',
  template: 'l1-landing',
  allow: ['landing-hero', 'landing-contact'],
  seo: { title: 'Kezdőlap', description: 'Minta leírás.' },
  blocks: ids.map((id) =>
    id === 'contact'
      ? { type: 'landing-contact', id, props: { title: 'Írjon', urlap: { adatkezeles: { href: '/adatkezeles', label: 'Tájékoztató' } } } }
      : { type: 'landing-hero', id, props: { title: 'Nyitó', cta: 'Árak', href: '/arak' } },
  ),
});
const menu = (locale) => ({
  v: 1,
  locale,
  entries: [
    { href: '/', label: locale === 'hu' ? 'Kezdőlap' : 'Home', order: 10 },
    { href: '/arak', label: locale === 'hu' ? 'Árak' : 'Prices', order: 20 },
  ],
});

const BASE_ONLY = { 'pages/landing.hu.json': landing(), 'nav.hu.json': menu('hu') };
const PREPARED = { ...BASE_ONLY, 'pages/landing.en.json': landing(), 'nav.en.json': menu('en') };
const BASE_CHANGED = { ...PREPARED, 'pages/landing.hu.json': landing(['hero', 'faq', 'contact']) };

function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), typeof content === 'string' ? content : JSON.stringify(content));
}

/** Every file under `dir` with its bytes: what "nothing else changed" is judged on. */
function snapshot(dir, base = dir, out = {}) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) snapshot(file, base, out);
    else out[relative(base, file)] = readFileSync(file, 'base64');
  }
  return out;
}

/** A site clone (edited after setup) and its content store, with the deps of one run. */
function site(t, { docs = PREPARED, descriptor = DESCRIPTOR, routed = descriptor.locales, dirty = [] } = {}) {
  const top = mkdtempSync(join(tmpdir(), 'site-language-switch-'));
  t.after(() => rmSync(top, { recursive: true, force: true }));
  const root = join(top, 'tree');
  const store = join(top, 'store');
  put(root, 'berlo.json', `${JSON.stringify(descriptor, null, 2)}\n`);
  put(root, LOCALE_FILE, localeFile(routed));
  put(root, 'src/tenant/extensions.ts', "// the site owner's own extension\n");
  put(root, 'src/tenant/brand.css', ':root { --own: #123456; }\n');
  put(root, 'src/tenant/fonts.ts', '// own fonts\n');
  put(root, 'messages/tenant/hu.json', '{"own":{"line":"Saját szöveg"}}\n');
  mkdirSync(join(store, 'pages'), { recursive: true });
  for (const [key, doc] of Object.entries(docs)) put(store, key, doc);
  const env = { PATH: process.env.PATH, STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: store };
  const gitCalls = [];
  const deps = {
    ...defaultDeps({ root, env }),
    git: async (args) => {
      gitCalls.push(args);
      return { code: 0, stdout: dirty.includes(args.at(-1)) ? ` M ${args.at(-1)}\n` : '' };
    },
    readState: () => null,
    legalContext: async () => CTX,
  };
  const text = (rel) => readFileSync(join(root, rel), 'utf8');
  return { root, store, deps, gitCalls, text, tree: () => snapshot(root), content: () => snapshot(store) };
}

const changedFiles = (before, after) => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((f) => before[f] !== after[f]).sort();
const result = (r) => JSON.parse(r.lines.at(-1));
const says = (r, text) => r.lines.includes(text);

/** A run that must change no file of the tree: its code and sentence. */
async function refused(s, argv, code, key, vars) {
  const before = s.tree();
  const r = await main(argv, s.deps);
  assert.equal(r.code, code, r.lines.join('\n'));
  assert.equal(result(r).key, `setup.${key}`);
  assert.ok(says(r, sentence(key, vars)), r.lines.join('\n'));
  assert.deepEqual(s.tree(), before, 'no file changed, none created');
  return r;
}

test('the locale file is the only rendered file a second language changes', () => {
  const render = (locales) => Object.fromEntries(renderelMind({ ...DESCRIPTOR, locales }, { alap: ROOT }).map((f) => [f.ut, Buffer.from(f.tartalom).toString('base64')]));
  assert.deepEqual(changedFiles(render(['hu']), render(['hu', 'en'])), [LOCALE_FILE]);
});

test("enable changes exactly berlo.json and the locale file; the site's own tenant layer stays byte for byte", async (t) => {
  const s = site(t);
  const before = s.tree();
  const r = await main(['enable', 'en'], s.deps);
  assert.equal(r.code, EXIT.OK, r.lines.join('\n'));
  assert.deepEqual(changedFiles(before, s.tree()), ['berlo.json', LOCALE_FILE]);
  assert.deepEqual(Object.keys(s.tree()).sort(), Object.keys(before).sort(), 'no file created');
  assert.deepEqual(JSON.parse(s.text('berlo.json')), { ...DESCRIPTOR, locales: ['hu', 'en'] });
  assert.equal(s.text(LOCALE_FILE), localeFile(['hu', 'en']));
  assert.ok(says(r, sentence('siteLanguageEnabled', { files: `berlo.json, ${LOCALE_FILE}` })));
  assert.deepEqual(result(r), { step: 'site-language-enable', exit: 0, key: 'setup.siteLanguageEnabled' });
  // only the two files are asked about, read-only
  assert.deepEqual(s.gitCalls, [['status', '--porcelain', '--', 'berlo.json'], ['status', '--porcelain', '--', LOCALE_FILE]]);
});

test('the descriptor keeps its bytes outside the locale list', () => {
  const text = '{\n  "id": "x",\n  "locales": [\n    "hu"\n  ],\n  "a": ["b"]\n}\n';
  assert.equal(withLocales(text, ['hu', 'en']), '{\n  "id": "x",\n  "locales": [\n    "hu",\n    "en"\n  ],\n  "a": ["b"]\n}\n');
  assert.equal(withLocales('{"id":"x", "locales": ["hu"]}', ['hu', 'en']), '{"id":"x", "locales": ["hu", "en"]}');
});

test('each refusal of enable changes no file and exits 4', async (t) => {
  const nothing = await refused(site(t, { docs: BASE_ONLY }), ['enable', 'en'], EXIT.REFUSED, 'siteLanguageNotPrepared');
  assert.ok(nothing.lines.some((l) => l.startsWith('  | [check:locale-content] ERROR en:')), "the gate's own lines");
  const { 'nav.en.json': _menu, ...half } = PREPARED;
  await refused(site(t, { docs: half }), ['enable', 'en'], EXIT.REFUSED, 'siteLanguageNotPrepared');
  await refused(site(t, { docs: BASE_CHANGED }), ['enable', 'en'], EXIT.REFUSED, 'siteLanguageLandingDiffers');
  for (const file of ['berlo.json', LOCALE_FILE]) {
    await refused(site(t, { dirty: [file] }), ['enable', 'en'], EXIT.REFUSED, 'siteLanguageDirty', { file });
  }
  await refused(site(t, { descriptor: { ...DESCRIPTOR, locales: ['hu', 'en'] } }), ['enable', 'en'], EXIT.REFUSED, 'siteLanguageAlreadyOn');
  await refused(site(t, { routed: ['hu', 'en'] }), ['enable', 'en'], EXIT.REFUSED, 'siteLanguageListsDiffer');
});

test('a descriptor the validation refuses for the new language: the field is named, nothing is written', async (t) => {
  const s = site(t, { descriptor: { ...DESCRIPTOR, demoCeg: { szoveg: { hu: 'Kitalált cég.' }, link: null } } });
  const before = s.tree();
  const r = await main(['enable', 'en'], s.deps);
  assert.equal(r.code, EXIT.REFUSED, r.lines.join('\n'));
  assert.equal(result(r).key, 'setup.siteLanguageDescriptorRefused');
  assert.ok(says(r, sentence('siteLanguageDescriptorRefused', { field: 'demoCeg' })), r.lines.join('\n'));
  assert.deepEqual(s.tree(), before);
});

test('a gate that fails after the write, or throws, puts both files back', async (t) => {
  const failing = async () => ({ exit: 1, lines: [{ level: 'ERROR', text: 'broken' }] });
  const throwing = async () => {
    throw new Error('boom');
  };
  for (const gate of [failing, throwing]) {
    const s = site(t);
    const before = s.tree();
    let written = null;
    s.deps.gate = async () => {
      written = s.tree();
      return gate();
    };
    const r = await main(['enable', 'en'], s.deps);
    assert.equal(r.code, EXIT.FAILED, r.lines.join('\n'));
    assert.deepEqual(changedFiles(before, written), ['berlo.json', LOCALE_FILE], 'the gate ran on the new files');
    assert.deepEqual(s.tree(), before);
    if (gate === failing) {
      assert.ok(says(r, sentence('siteLanguageGateFailed')));
      assert.ok(says(r, '  | [check:locale-content] ERROR broken'));
    }
  }
});

test('a usage error exits 2 and never echoes the argument', async (t) => {
  const s = site(t);
  for (const argv of [[], ['switch'], ['enable'], ['sync', 'en'], ['status', 'en', 'x'], ['status', '--lang', 'de']]) {
    await refused(s, argv, EXIT.USAGE, 'siteLanguageUsage');
  }
  for (const locale of ['de', 'hu']) {
    await refused(s, ['enable', locale], EXIT.USAGE, 'siteLanguageUnsupported', { allowed: 'angol (en)' });
  }
  const token = `ghp_${'a1'.repeat(18)}`;
  const r = await refused(s, ['enable', token], EXIT.USAGE, 'secretOnArgv');
  assert.ok(!r.lines.join('\n').includes(token));
});

test('gh not installed exits 3, gh not signed in exits 6, each with its sentence and no file changed', async (t) => {
  const missing = async () => {
    throw Object.assign(new Error('gh'), { key: 'setup.ghMissing' });
  };
  const signedOut = async () => ({ code: 4, stdout: '', stderr: 'To get started with GitHub CLI, please run:  gh auth login' });
  const cases = [
    [missing, EXIT.UNAVAILABLE, 'siteLanguageGhMissing'],
    [signedOut, EXIT.SIGN_IN_REQUIRED, 'siteLanguageSignIn'],
  ];
  for (const [gh, code, key] of cases) {
    for (const argv of [['status'], ['enable', 'en']]) {
      const s = site(t);
      s.deps.env = { PATH: process.env.PATH };
      s.deps.readState = () => ({ ids: { contentRepo: 'minta-ceg/minta-tartalom' } });
      s.deps.gh = gh;
      await refused(s, argv, code, key);
    }
  }
  assert.deepEqual([EXIT.UNAVAILABLE, EXIT.SIGN_IN_REQUIRED], [3, 6]);
});

test('no store setting exits 2; a store read that fails exits 1', async (t) => {
  const none = site(t, { descriptor: { ...DESCRIPTOR, id: 'minta' } });
  none.deps.env = { PATH: process.env.PATH };
  await refused(none, ['status'], EXIT.USAGE, 'siteLanguageNoStore');
  for (const argv of [['status'], ['enable', 'en']]) {
    const s = site(t);
    // a directory where the document should be: the read fails, it is not "missing"
    rmSync(join(s.store, 'pages/landing.en.json'));
    mkdirSync(join(s.store, 'pages/landing.en.json'));
    await refused(s, argv, EXIT.FAILED, 'siteLanguageStoreFailed');
  }
});

test('sync re-renders only the locale file after a hand edit, under the refusals of enable', async (t) => {
  // one language: no store is read
  const hand = site(t, { routed: ['hu', 'en'] });
  hand.deps.env = { PATH: process.env.PATH };
  const before = hand.tree();
  const r = await main(['sync'], hand.deps);
  assert.equal(r.code, EXIT.OK, r.lines.join('\n'));
  assert.deepEqual(changedFiles(before, hand.tree()), [LOCALE_FILE]);
  assert.equal(hand.text(LOCALE_FILE), localeFile(['hu']));
  assert.equal(result(r).key, 'setup.siteLanguageSynced');

  const two = { ...DESCRIPTOR, locales: ['hu', 'en'] };
  const ready = site(t, { descriptor: two, routed: ['hu'] });
  assert.equal((await main(['sync'], ready.deps)).code, EXIT.OK);
  assert.equal(ready.text(LOCALE_FILE), localeFile(['hu', 'en']));

  await refused(site(t, { descriptor: two, routed: ['hu'], docs: BASE_ONLY }), ['sync'], EXIT.REFUSED, 'siteLanguageNotPrepared');
  await refused(site(t, { descriptor: two, routed: ['hu'], docs: BASE_CHANGED }), ['sync'], EXIT.REFUSED, 'siteLanguageLandingDiffers');
  await refused(site(t, { routed: ['hu', 'en'], dirty: [LOCALE_FILE] }), ['sync'], EXIT.REFUSED, 'siteLanguageDirty', { file: LOCALE_FILE });
});

/* ── status ────────────────────────────────────────────────────────────────────────────────── */

/** The base language's privacy notice as the generator writes it, into the store. */
async function addNotice(s, context = CTX) {
  cpSync(join(ROOT, 'seed', 'pages'), join(s.store, 'pages'), { recursive: true, force: false });
  for (const stale of ['adatkezeles.hu.json', 'adatkezeles.en.json']) rmSync(join(s.store, 'pages', stale), { force: true });
  const editor = { id: 'e-1', kind: 'human', email: 'a@pelda.example', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] };
  const made = await createLegalPage(
    { store: createFileStore(s.store), subject: { origin: 'human', editor }, audit: { backend: createMemoryAuditBackend() } },
    'privacy',
    context,
  );
  assert.ok(made.ok, JSON.stringify(made));
  rmSync(join(s.store, 'pages/adatkezeles.en.json'), { force: true });
  return JSON.parse(readFileSync(join(s.store, 'pages/adatkezeles.hu.json'), 'utf8'));
}

/** `status`, asserted read-only. */
async function status(s) {
  const tree = s.tree();
  const content = s.content();
  const r = await main(['status'], s.deps);
  assert.equal(r.code, EXIT.OK, r.lines.join('\n'));
  assert.deepEqual([s.tree(), s.content()], [tree, content], 'status writes nothing');
  return r;
}

test('a store text shown on one line carries no control character or ANSI escape', () => {
  const esc = String.fromCharCode(27);
  const bell = String.fromCharCode(7);
  assert.equal(oneLine(`Pri${esc}[31mces${esc}[0m`), 'Prices');
  assert.equal(oneLine(`a${esc}]0;title${bell}b`), 'ab');
  assert.equal(oneLine(`a\r\n\tb  c${String.fromCharCode(0)}${String.fromCharCode(8)}`), 'a b c');
  assert.equal(oneLine('Árak és szolgáltatások'), 'Árak és szolgáltatások');
});

test('status lists the unlinked entry, the landing links, the privacy hold and the inherited frame', async (t) => {
  const s = site(t);
  await addNotice(s);
  const r = await status(s);
  for (const line of [
    sentence('siteLanguageStatusPrepared'),
    sentence('siteLanguageFrameInherited'),
    sentence('siteLanguageUnlinked', { labels: 'Prices' }),
    sentence('siteLanguageNotLiveReady'),
    sentence('siteLanguagePrivacyLink'),
  ]) {
    assert.ok(says(r, line), `${line}\n---\n${r.lines.join('\n')}`);
  }
  assert.ok(r.lines.some((l) => l.includes('/arak') && l.includes('/adatkezeles')), 'the links without a page');
  assert.ok(!says(r, sentence('siteLanguageOwnNotice')));
  assert.equal(result(r).key, 'setup.siteLanguageNotLiveReady');
});

test("a notice that is not the generator's reads as the firm's own wording", async (t) => {
  const s = site(t);
  const notice = await addNotice(s);
  notice.blocks[0].props.paragraphs[0] = 'A cég saját mondata.';
  put(s.store, 'pages/adatkezeles.hu.json', notice);
  const r = await status(s);
  assert.ok(says(r, sentence('siteLanguageOwnNotice')), r.lines.join('\n'));
  assert.ok(!says(r, sentence('siteLanguagePrivacyLink')));
});

test('a hidden variant holds the live step: the publish mode while off, the publish door once on', async (t) => {
  const cases = [
    [['hu'], 'siteLanguagePrivacyHiddenOff'],
    [['hu', 'en'], 'siteLanguagePrivacyHiddenOn'],
  ];
  for (const [locales, key] of cases) {
    const s = site(t, { descriptor: { ...DESCRIPTOR, locales } });
    const notice = await addNotice(s);
    put(s.store, 'pages/adatkezeles.en.json', { ...notice, publishAt: null });
    const r = await status(s);
    assert.ok(says(r, sentence(key)), r.lines.join('\n'));
    assert.ok(says(r, sentence('siteLanguageNotLiveReady')));
    assert.equal(result(r).key, 'setup.siteLanguageNotLiveReady');
    if (locales.length === 2) assert.ok(says(r, sentence('siteLanguageStatusOn')));

    // published, it no longer holds (`create_legal_page` wrote the source hidden)
    const { publishAt: _hidden, ...published } = notice;
    put(s.store, 'pages/adatkezeles.en.json', published);
    const after = await status(s);
    assert.ok(says(after, sentence('siteLanguageLiveReady')), after.lines.join('\n'));
    assert.equal(result(after).key, 'setup.siteLanguageLiveReady');
  }
});

test("the script's own company context judges a notice the generator wrote with it", async (t) => {
  const s = site(t);
  s.deps.legalContext = defaultDeps().legalContext;
  await addNotice(s, await s.deps.legalContext(createFileStore(s.store)));
  const r = await status(s);
  assert.ok(says(r, sentence('siteLanguagePrivacyLink')), r.lines.join('\n'));
});

test('status says not prepared, incomplete, a changed base landing, and differing lists', async (t) => {
  const one = await status(site(t, { docs: BASE_ONLY }));
  assert.ok(says(one, sentence('siteLanguageStatusNotPrepared')));
  assert.equal(one.lines.length, 2, 'the state and the result line');
  const { 'nav.en.json': _menu, ...half } = PREPARED;
  assert.equal(result(await status(site(t, { docs: half }))).key, 'setup.siteLanguageStatusIncomplete');
  assert.equal(result(await status(site(t, { docs: BASE_CHANGED }))).key, 'setup.siteLanguageLandingDiffers');
  const lists = await status(site(t, { routed: ['hu', 'en'] }));
  assert.ok(says(lists, sentence('siteLanguageListsDiffer')));
  assert.equal(result(lists).key, 'setup.siteLanguageListsDiffer');
});

test('the script records nothing in git, uploads nothing and renders no whole tenant layer', () => {
  const source = readFileSync(join(ROOT, 'scripts', 'setup', 'site-language.mjs'), 'utf8');
  assert.doesNotMatch(source, /commit|push|tenant:init|felulir/i);
});
