// The local preview of a design run (selfhost-design-recipe D4). The unit tests are on the content copy, the code copy,
// the child environment, the content-apply step and the proxy; the two builds run in the proof. Runs in every site's
// tree too: throwaway folders, core block types only, the site languages named here. Invented content only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { allowFor } from '../../src/lib/blocks/templates.ts';
import { chooseStore } from '../check-locale-content-store.mjs';
import { runGate } from '../check-locale-content.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { isPublicContentPath, listTree, publishedState, sha256, treeHash } from './content-paths.mjs';
import { writeDrafts } from './drafts.mjs';
import { PreviewStop, STATES, assertRunFolder, assetNames, copyCode, copyPublicContent, createPreviewProxy, fetchAssets, injectBanner, isEnvPath, localiseLinks, localiseLocation, prepare, previewEnv, setFolderIgnored, siteHosts, stop } from './preview.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const HU = ['hu'];
const DRAFT_SENTENCE = 'Ez a mondat csak a vázlatban áll.';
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

function put(root, path, value) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof value === 'string' || Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, 2)}\n`);
}
const text = (root, path) => readFileSync(join(root, path), 'utf8');
const hashes = (dir) => Object.fromEntries(listTree(dir).files.map((f) => [f, sha256(readFileSync(join(dir, f)))]));

/** A clone root with an ignored `.set/`, a run folder with drafts, and a content checkout that also holds private files. */
function fixture({ ignore = '.set/\n' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'preview-clone-'));
  put(root, '.gitignore', `node_modules/\n${ignore}`);
  const runDir = join(root, '.set', 'design', 'run-1');
  const checkout = mkdtempSync(join(tmpdir(), 'preview-content-'));
  const contentRoot = join(checkout, 'content');
  put(contentRoot, 'pages/kapcsolat.hu.json', page('kapcsolat', 'Hétfőn.'));
  put(contentRoot, 'pages/rolunk.hu.json', page('rolunk', 'Régóta.'));
  put(contentRoot, 'nav.hu.json', { entries: [{ href: '/kapcsolat', label: 'Kapcsolat', order: 1 }] });
  put(contentRoot, 'ceg.json', { v: 1, telefon: PHONE });
  put(contentRoot, 'oldal.json', { v: 1, allapot: 'epul' });
  // what must never reach the copy
  put(contentRoot, 'editors.json', { editors: [{ id: 'e1', email: 'valaki@pelda.example' }] });
  put(contentRoot, 'studio/audit/2026-12.json', { rows: [] });
  put(contentRoot, 'urlap/bekuldesek.json', { rows: [{ email: 'latogato@pelda.example' }] });
  put(contentRoot, 'newsletter/subscribers.json', { rows: [] });
  put(contentRoot, 'pages-draft/rolunk.hu.json', page('rolunk', 'A személy saját vázlata.'));
  put(contentRoot, 'ceg-javaslat.json', { v: 1 });
  put(contentRoot, '.env', 'STUDIO_NEWSLETTER_API_KEY=not-a-real-key\n');
  put(contentRoot, 'pages/.env.hu.json', '{}');
  // the run's content
  put(runDir, 'drafts/pages-draft/kapcsolat.hu.json', page('kapcsolat', DRAFT_SENTENCE));
  put(runDir, 'drafts/pages-draft/arak.hu.json', page('arak', 'Az új lap mondata.'));
  put(runDir, 'drafts/design/menu-javaslat.hu.json', { entries: [{ href: '/kapcsolat', label: 'Kapcsolat', order: 1 }, { href: '/arak', label: 'Árak', order: 2 }] });
  put(runDir, 'drafts/company.json', { telefon: OTHER_PHONE });
  put(runDir, 'drafts/oldal-keret-draft.hu.json', { v: 1, fejlec: { gomb: 'Kérj felmérést' } });
  put(runDir, 'drafts/design/elo.json', { schema: 1, blokkTipusok: [] });
  return { root, runDir, checkout, contentRoot, copy: (state) => join(runDir, 'preview', state, 'content') };
}

// ── the content copy ───────────────────────────────────────────────────────────────────────────

test('COPY only the allowlist reaches the copy: no editor record, Studio or form data, draft, proposal or env file', () => {
  const f = fixture();
  const dest = join(f.runDir, 'preview', 'x', 'content');
  const copied = copyPublicContent(f.contentRoot, dest);
  assert.deepEqual(copied, ['ceg.json', 'nav.hu.json', 'oldal.json', 'pages/kapcsolat.hu.json', 'pages/rolunk.hu.json']);
  assert.deepEqual(listTree(dest).files, copied);
  for (const p of ['editors.json', 'studio/audit/2026-12.json', 'urlap/bekuldesek.json', 'pages-draft/rolunk.hu.json', 'ceg-javaslat.json', '.env', 'pages/.env.hu.json', 'design/elo.json', 'pages/../editors.json', 'pages/a/b.hu.json']) {
    assert.equal(isPublicContentPath(p), false, p);
  }
});

test('COPY a symbolic link in the content is never followed', () => {
  const f = fixture();
  symlinkSync(join(f.contentRoot, 'editors.json'), join(f.contentRoot, 'kereso.json'));
  const copied = copyPublicContent(f.contentRoot, join(f.runDir, 'preview', 'x', 'content'));
  assert.ok(!copied.includes('kereso.json'));
});

// ── the two states ─────────────────────────────────────────────────────────────────────────────

test('STATES a draft-only sentence is in the after-publish copy and not in the after-deploy one; the content repo is unchanged', async () => {
  const f = fixture();
  const before = hashes(f.checkout);
  const state = publishedState(f.contentRoot);
  const r = await prepare({ root: f.root, runDir: f.runDir, contentRoot: f.contentRoot, siteLocales: HU });
  assert.deepEqual(r.refusals, []);
  assert.equal(r.publishedState, state);

  const [deploy, publish] = STATES.map(f.copy);
  assert.ok(!text(deploy, 'pages/kapcsolat.hu.json').includes(DRAFT_SENTENCE));
  assert.ok(text(deploy, 'pages/kapcsolat.hu.json').includes('Hétfőn.'));
  assert.ok(text(publish, 'pages/kapcsolat.hu.json').includes(DRAFT_SENTENCE));
  // the new page: absent before publishing, live after it
  assert.ok(!existsSync(join(deploy, 'pages/arak.hu.json')));
  assert.ok(!('publishAt' in JSON.parse(text(publish, 'pages/arak.hu.json'))));
  // the menu and company proposals and the frame are applied in the after-publish copy only
  assert.equal(JSON.parse(text(deploy, 'nav.hu.json')).entries.length, 1);
  assert.equal(JSON.parse(text(publish, 'nav.hu.json')).entries.length, 2);
  assert.equal(JSON.parse(text(deploy, 'ceg.json')).telefon, PHONE);
  assert.equal(JSON.parse(text(publish, 'ceg.json')).telefon, OTHER_PHONE);
  assert.equal(JSON.parse(text(publish, 'oldal-keret.hu.json')).fejlec.gomb, 'Kérj felmérést');
  assert.ok(!existsSync(join(deploy, 'oldal-keret.hu.json')));
  // both copies are marked live, the person's site state is not
  for (const copy of [deploy, publish]) assert.equal(JSON.parse(text(copy, 'oldal.json')).allapot, 'elo');
  // neither copy holds a private file or the person's own draft, and the live-type list is not laid on the copy
  for (const copy of [deploy, publish]) {
    const files = listTree(copy).files;
    assert.ok(!files.includes('editors.json') && !files.some((p) => p.startsWith('studio/') || p.startsWith('urlap/') || p.startsWith('.env')), files.join());
    assert.ok(!existsSync(join(copy, 'pages-draft/rolunk.hu.json')) && !existsSync(join(copy, 'design/elo.json')));
  }
  assert.deepEqual(hashes(f.checkout), before, 'the content checkout is byte for byte what it was');
});

// selfhost-design-recipe 8.2: prepare, write, prepare. After the write the checkout holds the run's hidden new page.
test('STATES after the content write the run’s new page is still shown in the after-publish copy, and a hidden page of the person’s stays hidden', async () => {
  const f = fixture();
  // a hidden page of the person's own that the run has a draft for: publishing its draft does not make it visible
  put(f.contentRoot, 'pages/titkos.hu.json', page('titkos', 'A saját rejtett lapom.', { publishAt: null }));
  put(f.runDir, 'drafts/pages-draft/titkos.hu.json', page('titkos', 'Az új szöveg a rejtett lapra.'));
  // the fixture's unjudged company proposal of the person would stop the real write (`person-draft-exists`)
  rmSync(join(f.contentRoot, 'ceg-javaslat.json'));
  const first = await prepare({ root: f.root, runDir: f.runDir, contentRoot: f.contentRoot, siteLocales: HU });
  const shown = (copy) => JSON.parse(text(copy, 'pages/arak.hu.json'));
  assert.ok(!('publishAt' in shown(f.copy('after-publish'))), 'before the write');

  const w = writeDrafts({ runDir: f.runDir, contentRoot: f.contentRoot, expectState: first.publishedState, siteLocales: HU });
  assert.ok(w.written.includes('pages/arak.hu.json'));
  assert.equal(JSON.parse(text(f.contentRoot, 'pages/arak.hu.json')).publishAt, null, 'the checkout holds the run’s hidden page');

  const second = await prepare({ root: f.root, runDir: f.runDir, contentRoot: f.contentRoot, siteLocales: HU });
  assert.deepEqual(second.refusals, []);
  assert.deepEqual(second.applied, first.applied);
  assert.equal(second.publishedState, first.publishedState, 'the run’s own writes do not move the fingerprint');
  const [deploy, publish] = STATES.map(f.copy);
  assert.ok(!('publishAt' in shown(publish)), 'after the write the new page is visible in the after-publish copy');
  assert.ok(text(publish, 'pages/arak.hu.json').includes('Az új lap mondata.'));
  assert.equal(shown(deploy).publishAt, null, 'and still hidden in the after-deploy copy');
  const own = JSON.parse(text(publish, 'pages/titkos.hu.json'));
  assert.deepEqual([own.publishAt, text(publish, 'pages/titkos.hu.json').includes('Az új szöveg a rejtett lapra.')], [null, true]);
});

test('STATES a draft the core refuses to publish is listed with its sentence, and the rest is still applied', async () => {
  const f = fixture();
  const { seo: _none, ...withoutSeo } = page('arak', 'Az új lap mondata.');
  put(f.runDir, 'drafts/pages-draft/arak.hu.json', withoutSeo);
  const r = await prepare({ root: f.root, runDir: f.runDir, contentRoot: f.contentRoot, siteLocales: HU });
  assert.equal(r.refusals.length, 1);
  assert.equal(r.refusals[0].what, 'page');
  assert.equal(r.refusals[0].page, 'arak');
  assert.ok(typeof r.refusals[0].message === 'string' && r.refusals[0].message.length > 0);
  assert.ok(text(f.copy('after-publish'), 'pages/kapcsolat.hu.json').includes(DRAFT_SENTENCE));
});

test("STATES a forbidden file among the run's drafts stops the preview too", async () => {
  const f = fixture();
  put(f.runDir, 'drafts/nav.hu.json', { entries: [] });
  await assert.rejects(prepare({ root: f.root, runDir: f.runDir, contentRoot: f.contentRoot, siteLocales: HU }), (e) => e.key === 'path-refused');
});

// ── where the copy lives ───────────────────────────────────────────────────────────────────────

test("IGNORE `.set/` is ignored in this tree's `.gitignore` and in the one the release writes", () => {
  assert.equal(setFolderIgnored(ROOT), true);
  const release = join(ROOT, 'scripts', 'studio-core', 'kiemel.mjs');
  // the release script is not shipped: in a released clone the root `.gitignore` above IS the released one
  if (existsSync(release)) {
    const list = /join\(KI, '\.gitignore'\),[\s\S]*?\]\.join\('\\n'\)/.exec(readFileSync(release, 'utf8'))?.[0] ?? '';
    assert.match(list, /'\.set\/'/, 'the released .gitignore no longer lists .set/');
  }
});

// selfhost-design-recipe 10.4: a temp or home folder is often reached through a link (`/tmp` on a Mac).
test('IGNORE a run folder named through a symbolic link is the same folder; one that leads out of the clone is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'design-link-'));
  const root = join(dir, 'site');
  put(root, '.gitignore', '.set/\n');
  mkdirSync(join(root, '.set', 'design', 'r1'), { recursive: true });
  symlinkSync(root, join(dir, 'link'));
  assert.doesNotThrow(() => assertRunFolder(root, join(dir, 'link', '.set', 'design', 'r1')), 'the run named through a link');
  assert.doesNotThrow(() => assertRunFolder(join(dir, 'link'), join(root, '.set', 'design', 'r1')), 'the clone named through a link');
  // a run folder that is itself a link to a folder elsewhere
  mkdirSync(join(dir, 'elsewhere'));
  symlinkSync(join(dir, 'elsewhere'), join(root, '.set', 'design', 'r2'));
  assert.throws(() => assertRunFolder(root, join(root, '.set', 'design', 'r2')), (e) => e.key === 'run-folder-outside');
});

test('IGNORE without the ignore line, or outside `.set/design/`, the preview does not start and copies nothing', async () => {
  for (const ignore of ['', '.set/\n!.set/design/\n', '# .set/\n']) {
    const f = fixture({ ignore });
    assert.equal(setFolderIgnored(f.root), false, JSON.stringify(ignore));
    await assert.rejects(prepare({ root: f.root, runDir: f.runDir, contentRoot: f.contentRoot, siteLocales: HU }), (e) => e instanceof PreviewStop && e.key === 'set-folder-not-ignored');
    assert.ok(!existsSync(join(f.runDir, 'preview')));
  }
  const f = fixture();
  for (const runDir of [join(f.root, 'design-run'), join(f.root, '.set', 'run-1'), join(f.root, '.set', 'design', 'a', 'b'), f.checkout]) {
    await assert.rejects(prepare({ root: f.root, runDir, contentRoot: f.contentRoot, siteLocales: HU }), (e) => e instanceof PreviewStop && e.key === 'run-folder-outside');
  }
});

// ── the code copy and the environment ──────────────────────────────────────────────────────────

test('CODE an env file never reaches the code copy, nor does anything git ignores', async () => {
  const root = mkdtempSync(join(tmpdir(), 'preview-code-'));
  const git = (...a) => spawnSync('git', ['-C', root, ...a], { encoding: 'utf8' });
  git('init', '--quiet');
  put(root, '.gitignore', 'node_modules/\n.set/\n.next/\n');
  put(root, 'package.json', '{}');
  put(root, 'src/app/page.tsx', 'export default null;');
  put(root, 'src/untracked.ts', 'export {};');
  put(root, '.env', 'STUDIO_MAIL_KEY=not-a-real-key\n');
  put(root, '.env.local', 'X=1\n');
  put(root, '.env.production', 'X=1\n');
  put(root, '.env.example', 'X=\n');
  put(root, 'deploy/.env.vps', 'X=1\n');
  put(root, '.env.d/key', 'X=1\n');
  put(root, '.set/design/run-1/preview/x', 'copy');
  put(root, '.next/cache', 'x');
  put(root, 'node_modules/pkg/index.js', 'module.exports = 1;');
  put(root, 'node_modules/pkg/.env', 'X=1\n');
  put(root, 'node_modules/.cache/tool/state', 'x');
  symlinkSync(join(root, '.env'), join(root, 'src', 'settings'));
  symlinkSync('page.tsx', join(root, 'src', 'app', 'alias.tsx'));
  // a tracked env file is left out as well
  git('add', '-f', '.env', '.env.local', 'package.json');
  const dest = join(root, '.set', 'design', 'run-1', 'preview', 'after-deploy', 'code');
  await copyCode({ root, dest });
  const { files, links } = listTree(dest);
  assert.deepEqual(files, ['.gitignore', 'node_modules/pkg/index.js', 'package.json', 'src/app/page.tsx', 'src/untracked.ts']);
  assert.deepEqual(links, ['src/app/alias.tsx']);
  assert.ok(![...files, ...links].some(isEnvPath));
  for (const p of ['.env', '.env.local', 'a/.env.production', '.ENV', '.env.d/key']) assert.equal(isEnvPath(p), true, p);
  for (const p of ['src/env.ts', 'docs/.environment', 'a.env']) assert.equal(isEnvPath(p), false, p);
});

test('ENV the build and the server get the closed environment plus the file store, and no key of the parent', () => {
  const env = previewEnv('/x/content', {
    PATH: '/usr/bin',
    HOME: '/home/x',
    STUDIO_NEWSLETTER_API_KEY: 'not-a-real-key',
    STUDIO_CONTENT_GITHUB_TOKEN: 'not-a-real-token',
    STUDIO_CONTENT_BACKEND: 'git',
    STUDIO_CONTENT_REPO: 'x/y',
    BLOB_READ_WRITE_TOKEN: 'not-a-real-token',
    NEXT_PUBLIC_ANALYTICS_ID: 'G-X',
    VERCEL_TOKEN: 'not-a-real-token',
  });
  assert.deepEqual(env, { PATH: '/usr/bin', HOME: '/home/x', STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: '/x/content' });
});

// ── the locale gate in the preview's build (`site-second-language-guided` D5, choice `file-env`) ──

test('ENV on a two-locale site the locale gate reads the preview content directory, and passes or fails by what it holds', async () => {
  const base = mkdtempSync(join(tmpdir(), 'preview-locale-'));
  const documents = ['nav.hu.json', 'nav.en.json', 'pages/landing.hu.json', 'pages/landing.en.json'];
  // the code copy of a set-up site: two languages, its own id, and a complete content/ the gate must not read
  const code = join(base, 'code');
  put(code, 'berlo.json', { id: 'proba-oldal', locales: ['hu', 'en'] });
  put(code, 'src/tenant/nyelvek.ts', 'export const locales = ["hu", "en"] as const;\n');
  for (const d of documents) put(code, `content/${d}`, text(ROOT, `seed/${d}`));
  const contentRepo = join(base, 'content-repo');
  for (const d of documents) put(contentRepo, d, text(ROOT, `seed/${d}`));
  const contentDir = join(base, 'after-deploy', 'content');
  copyPublicContent(contentRepo, contentDir);

  const env = previewEnv(contentDir, { PATH: process.env.PATH, HOME: '/home/x', STUDIO_CONTENT_STORE_PATH: contentRepo });
  const chosen = chooseStore({ env, root: code });
  assert.deepEqual([chosen.choice, chosen.dir], ['file-env', contentDir]);
  const passed = await runGate({ root: code, env });
  assert.equal(passed.exit, 0, JSON.stringify(passed.lines));
  assert.match(passed.lines[0].text, /read the content store: file-env /);

  rmSync(join(contentDir, 'nav.en.json'));
  rmSync(join(contentDir, 'pages', 'landing.en.json'));
  const failed = await runGate({ root: code, env });
  assert.equal(failed.exit, 1);
  const errors = failed.lines.filter((l) => l.level === 'ERROR').map((l) => l.text);
  assert.equal(errors.length, 2, JSON.stringify(failed.lines));
  assert.match(errors[0], /^en: the landing pages\/landing\.en\.json is missing/);
  assert.match(errors[1], /^en: the menu nav\.en\.json is missing/);
});

// ── the pictures ───────────────────────────────────────────────────────────────────────────────

test('ASSETS a picture comes from the live site by its hash name; a wrong body or a missing one is listed, not kept', async () => {
  const good = Buffer.from('an invented picture');
  const name = `${sha256(good)}.png`;
  const wrong = `${'a'.repeat(64)}.jpg`;
  const gone = `${'b'.repeat(64)}.webp`;
  const copy = mkdtempSync(join(tmpdir(), 'preview-assets-'));
  put(copy, 'pages/a.hu.json', { blocks: [{ props: { kep: `/api/assets/${name}`, other: `https://x.example/api/assets/${wrong}?w=640`, third: `/api/assets/${gone}` } }] });
  assert.deepEqual(assetNames(copy), [name, wrong, gone].sort());
  const asked = [];
  const fetchImpl = async (url) => {
    asked.push(url);
    if (url.endsWith(gone)) return { ok: false, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, arrayBuffer: async () => good };
  };
  const r = await fetchAssets({ site: 'https://pelda.example/valami', names: assetNames(copy), copies: [copy], fetchImpl });
  assert.deepEqual(r, { fetched: [name], missing: [wrong, gone].sort() });
  assert.ok(asked.every((u) => u.startsWith('https://pelda.example/api/assets/')));
  assert.deepEqual(listTree(join(copy, '.assets')).files, [name]);
  await assert.rejects(fetchAssets({ site: 'http://pelda.example', names: [], copies: [copy], fetchImpl }), (e) => e.key === 'site-invalid');
  await assert.rejects(fetchAssets({ site: 'https://user:pw@pelda.example', names: [], copies: [copy], fetchImpl }), (e) => e.key === 'site-invalid');
});

// selfhost-design-recipe 8.14: the 20 MB limit holds while the body is read, not after it is all in memory.
test('ASSETS a picture over the limit is given up while it is read: by its declared length, or at the limit of the stream', async () => {
  const copy = mkdtempSync(join(tmpdir(), 'preview-assets-'));
  const [declared, endless, small] = ['c', 'd'].map((c) => `${c.repeat(64)}.png`).concat(`${sha256(Buffer.from('small picture'))}.png`);
  const MB = 1024 * 1024;
  let pulled = 0;
  let cancelled = false;
  let bodyTouched = false;
  const fetchImpl = async (url) => {
    if (url.endsWith(declared)) {
      return { ok: true, headers: new Headers({ 'content-length': String(21 * MB) }), get body() { bodyTouched = true; return null; }, arrayBuffer: async () => { bodyTouched = true; return new ArrayBuffer(0); } };
    }
    if (url.endsWith(endless)) {
      // no length declared, and it never ends by itself
      const body = new ReadableStream({ pull: (c) => { pulled += 1; c.enqueue(new Uint8Array(MB)); }, cancel: () => { cancelled = true; } }, { highWaterMark: 0 });
      return { ok: true, headers: new Headers(), body, arrayBuffer: async () => assert.fail('the whole body is never asked for') };
    }
    return new Response(Buffer.from('small picture'));
  };
  const r = await fetchAssets({ site: 'https://pelda.example', names: [declared, endless, small], copies: [copy], fetchImpl });
  assert.deepEqual(r, { fetched: [small], missing: [declared, endless] });
  assert.equal(bodyTouched, false, 'a declared length over the limit: the body is not read');
  assert.ok(pulled >= 20 && pulled <= 22 && cancelled, `the stream is cut at the limit (${pulled} MB read)`);
  assert.deepEqual(listTree(join(copy, '.assets')).files, [small]);
});

// ── the proxy ──────────────────────────────────────────────────────────────────────────────────

test('PROXY pure: the banner follows <body>, own-domain links go local, text and other hosts stay', () => {
  const html =
    '<html><body class="x"><a href="https://www.pelda.example/arak/">Árak</a><a href="https://pelda.example">Főoldal</a>' +
    "<form action='https://pelda.example/api/urlap'></form><a href=\"https://pelda.example.evil.test/x\">x</a>" +
    '<a href="https://masik.example/">m</a><p>https://pelda.example/szoveg</p></body></html>';
  const out = localiseLinks(html, siteHosts('https://pelda.example'), 'http://127.0.0.1:4000');
  assert.ok(out.includes('href="http://127.0.0.1:4000/arak/"'));
  assert.ok(out.includes('href="http://127.0.0.1:4000"'));
  assert.ok(out.includes("action='http://127.0.0.1:4000/api/urlap'"));
  assert.ok(out.includes('href="https://pelda.example.evil.test/x"') && out.includes('href="https://masik.example/"'));
  assert.ok(out.includes('<p>https://pelda.example/szoveg</p>'));
  const banner = injectBanner(html, 'A <b> & "c"');
  assert.match(banner, /<body class="x"><div data-design-preview-banner[^>]*>A &lt;b&gt; &amp; &quot;c&quot;<\/div><a /);
  assert.equal(injectBanner('no body here', 'x'), 'no body here');
  assert.equal(localiseLocation('http://localhost:3999/arak/', [], 3999, 'http://127.0.0.1:4000'), 'http://127.0.0.1:4000/arak/');
  assert.equal(localiseLocation('https://www.pelda.example/arak/', siteHosts('https://pelda.example'), 3999, 'http://127.0.0.1:4000'), 'http://127.0.0.1:4000/arak/');
  assert.equal(localiseLocation('https://masik.example/', siteHosts('https://pelda.example'), 3999, 'http://127.0.0.1:4000'), 'https://masik.example/');
});

const listen = (server, host = '127.0.0.1') => new Promise((ok) => server.listen(0, host, () => ok(server.address().port)));
const request = (port, path, options = {}) =>
  new Promise((done, fail) => {
    const r = http.request({ host: '127.0.0.1', port, path, ...options }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('error', fail);
    r.end();
  });

test('PROXY on loopback: each state names itself in the banner, links stay local, other bodies pass untouched, stop needs the token', async () => {
  const seen = [];
  const upstream = http.createServer((req, res) => {
    seen.push({ host: req.headers.host, encoding: req.headers['accept-encoding'] });
    if (req.url === '/style.css') return res.writeHead(200, { 'content-type': 'text/css' }).end('body{color:red} /* https://pelda.example/x */');
    if (req.url === '/regi/') return res.writeHead(308, { location: 'https://pelda.example/uj/' }).end();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<html><body><a href="https://pelda.example/arak/">Árak</a></body></html>');
  });
  // the preview server is started with `-H localhost`, and the proxy reaches it under that name
  const upstreamPort = await listen(upstream, 'localhost');
  const hosts = siteHosts('https://pelda.example');
  let stopped = 0;
  const bodies = {};
  const servers = [upstream];
  try {
    for (const [state, key] of [['after-deploy', 'previewBannerAfterDeploy'], ['after-publish', 'previewBannerAfterPublish']]) {
      const proxy = createPreviewProxy({ upstreamPort, hosts, banner: msg(key, {}, 'hu', 'design'), token: 'secret-token', onStop: () => (stopped += 1) });
      servers.push(proxy);
      const port = await listen(proxy);
      assert.equal(proxy.address().address, '127.0.0.1');
      const pageRes = await request(port, '/');
      bodies[state] = pageRes.body;
      assert.ok(pageRes.body.includes('data-design-preview-banner'));
      assert.ok(pageRes.body.includes(`href="http://127.0.0.1:${port}/arak/"`));
      assert.equal(Number(pageRes.headers['content-length']), Buffer.byteLength(pageRes.body));
      const css = await request(port, '/style.css');
      assert.equal(css.body, 'body{color:red} /* https://pelda.example/x */');
      assert.equal((await request(port, '/regi/')).headers.location, `http://127.0.0.1:${port}/uj/`);
      assert.equal((await request(port, '/__design-preview/stop', { method: 'POST' })).status, 404);
      assert.equal((await request(port, '/__design-preview/stop', { method: 'POST', headers: { 'x-design-preview-token': 'wrong' } })).status, 404);
      assert.equal(stopped, 0);

      // 8.13: only its own Host is answered (a page in the person's browser cannot read it under another name), and
      // the links are built from the proxy's own address, never from the header
      const before = seen.length;
      for (const host of ['evil.example', `evil.example:${port}`, `127.0.0.1:${port + 1}`, `127.0.0.1:${port}.evil.example`, `"><script>:${port}`]) {
        const other = await request(port, '/', { headers: { host } });
        assert.deepEqual([other.status, other.body.includes('Árak')], [421, false], host);
        assert.equal((await request(port, '/regi/', { headers: { host } })).headers.location, undefined, host);
        assert.equal((await request(port, '/__design-preview/stop', { method: 'POST', headers: { host, 'x-design-preview-token': 'secret-token' } })).status, 421, host);
      }
      assert.equal(seen.length, before, 'a request under another name never reaches the preview server');
      assert.equal(stopped, 0);
      assert.ok((await request(port, '/', { headers: { host: `localhost:${port}` } })).body.includes(`href="http://localhost:${port}/arak/"`));
      assert.ok((await request(port, '/', { headers: { host: `LOCALHOST:${port}` } })).body.includes(`href="http://localhost:${port}/arak/"`));
    }
    assert.notEqual(bodies['after-deploy'], bodies['after-publish'], 'the two states carry different banners');
    assert.ok(seen.every((s) => s.host === `localhost:${upstreamPort}` && s.encoding === 'identity'));

    // without a banner (the check after go-live) the page is only localised
    const plain = createPreviewProxy({ upstreamPort, hosts, banner: null, token: 'secret-token', onStop: () => (stopped += 1) });
    servers.push(plain);
    const port = await listen(plain);
    assert.ok(!(await request(port, '/')).body.includes('data-design-preview-banner'));

    // stop: the record's token reaches the running preview, and the record is removed
    const runDir = mkdtempSync(join(tmpdir(), 'preview-stop-'));
    put(runDir, 'preview/after-deploy/server.json', { v: 1, state: 'after-deploy', port, token: 'secret-token' });
    assert.equal(await stop({ runDir, state: 'after-deploy' }), true);
    assert.equal(stopped, 1);
    assert.ok(!existsSync(join(runDir, 'preview/after-deploy/server.json')));
    assert.equal(await stop({ runDir, state: 'after-deploy' }), false, 'nothing recorded: nothing to stop');
  } finally {
    for (const s of servers) s.close();
  }
});

test('CATALOGUE the banner sentences exist in both languages and differ per state', () => {
  for (const lang of ['hu', 'en']) {
    const [a, b] = ['previewBannerAfterDeploy', 'previewBannerAfterPublish'].map((k) => msg(k, {}, lang, 'design'));
    assert.ok(a.length > 20 && b.length > 20 && a !== b);
  }
});

// ── serve, stop and restart ────────────────────────────────────────────────────────────────────

const SCRIPT = join(import.meta.dirname, 'preview.mjs');
/** Stands in for the built site's `next start`: the sitemap, two pages, and `/arak/` broken when a marker file exists. */
const FAKE_NEXT = `
const http = require('node:http');
const { existsSync } = require('node:fs');
const port = Number(process.argv[process.argv.indexOf('-p') + 1]);
require('node:fs').writeFileSync('upstream-port', String(port));
if (process.argv[process.argv.indexOf('-H') + 1] !== 'localhost') process.exit(9);
if (Object.keys(process.env).some((k) => /KEY|TOKEN|SECRET/.test(k))) process.exit(8);
http.createServer((req, res) => {
  if (req.url === '/sitemap.xml') return res.writeHead(200, { 'content-type': 'application/xml' }).end('<urlset><url><loc>https://pelda.example/</loc></url><url><loc>https://pelda.example/arak/</loc></url></urlset>');
  if (req.url === '/arak/' && existsSync('broken')) return res.writeHead(500).end('x');
  res.writeHead(200, { 'content-type': 'text/html' }).end('<html><body><a href="https://pelda.example/arak/">' + process.env.STUDIO_CONTENT_BACKEND + '</a></body></html>');
}).listen(port, 'localhost');
`;

/** Starts `serve` and resolves with its first result line; `exited` resolves with the exit code. */
function startServe(args) {
  const child = spawn(process.execPath, [SCRIPT, 'serve', ...args], { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, STUDIO_NEWSLETTER_API_KEY: 'not-a-real-key' } });
  let out = '';
  const exited = new Promise((done) => child.on('exit', (code) => done(code)));
  const result = new Promise((done, fail) => {
    child.stdout.setEncoding('utf8').on('data', (c) => {
      out += c;
      if (out.includes('\n')) done(JSON.parse(out.split('\n')[0]));
    });
    child.on('exit', () => fail(new Error(`serve exited before a result: ${out}`)));
  });
  return { child, result, exited };
}

test('SERVE on an OS-assigned loopback port with the banner; a second serve restarts it; stop ends it; a broken page stops after-deploy', { timeout: 60_000 }, async () => {
  const f = fixture();
  for (const state of STATES) {
    put(f.runDir, `preview/${state}/code/.next/BUILD_ID`, 'x');
    put(f.runDir, `preview/${state}/code/node_modules/next/dist/bin/next`, FAKE_NEXT);
    put(f.runDir, `preview/${state}/content/oldal.json`, { v: 1, allapot: 'elo' });
    put(f.runDir, `preview/${state}/build.json`, { v: 1, state, commit: 'a'.repeat(40), drafts: 'd1', publishedState: 'p1' });
  }
  put(f.runDir, 'preview/state.json', { v: 1, publishedState: 'p1', drafts: 'd1' });
  const args = (state) => ['--run', f.runDir, '--root', f.root, '--state', state, '--site', 'https://pelda.example'];
  const record = () => JSON.parse(text(f.runDir, 'preview/after-deploy/server.json'));
  const running = [];
  try {
    const first = startServe(args('after-deploy'));
    running.push(first.child);
    const a = await first.result;
    assert.equal(a.key, 'serving');
    assert.match(a.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.equal(a.pages, 2);
    const port = Number(new URL(a.url).port);
    const body = (await request(port, '/')).body;
    assert.ok(body.includes(msg('previewBannerAfterDeploy', {}, 'hu', 'design').slice(0, 30)));
    assert.ok(body.includes(`href="http://127.0.0.1:${port}/arak/"`) && body.includes('>file<'), 'links stay local, and the server reads the file store');
    assert.equal(record().port, port);
    // 10.4: the site's own server behind the proxy is a loopback listener too, and answers only under its own name
    const upstreamPort = Number(text(f.runDir, 'preview/after-deploy/code/upstream-port'));
    const direct = (host) => new Promise((done) => http.get({ host: 'localhost', port: upstreamPort, path: '/', headers: { host } }, (r) => done(r.resume().statusCode)).on('error', () => done(0)));
    assert.deepEqual([await direct(`localhost:${upstreamPort}`), await direct(`127.0.0.1:${upstreamPort}`), await direct('evil.example'), await direct(`evil.example:${upstreamPort}`)], [200, 200, 421, 421]);
    assert.equal(statSync(join(f.runDir, 'preview/after-deploy/server.json')).mode & 0o077, 0, 'the record with the stop token is owner-only');

    const second = startServe([...args('after-deploy'), '--no-banner']);
    running.push(second.child);
    const b = await second.result;
    assert.equal(b.key, 'serving');
    assert.equal(await first.exited, 0, 'the earlier preview of the state was stopped');
    assert.ok(!(await request(Number(new URL(b.url).port), '/')).body.includes('data-design-preview-banner'));

    const stopped = spawnSync(process.execPath, [SCRIPT, 'stop', '--run', f.runDir, '--root', f.root], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(stopped.stdout.trim()), { step: 'preview', exit: 0, key: 'stopped', stopped: ['after-deploy'] });
    assert.equal(await second.exited, 0);
    assert.ok(!existsSync(join(f.runDir, 'preview/after-deploy/server.json')));

    // the banner speaks the person's language (`--lang`); an unknown language is a wrong call
    const english = startServe([...args('after-deploy'), '--lang', 'en']);
    running.push(english.child);
    const served = await english.result;
    assert.equal(served.key, 'serving');
    assert.ok((await request(Number(new URL(served.url).port), '/')).body.includes(msg('previewBannerAfterDeploy', {}, 'en', 'design').slice(0, 30)));
    const wrong = spawnSync(process.execPath, [SCRIPT, 'serve', ...args('after-deploy'), '--lang', 'de'], { encoding: 'utf8' });
    assert.deepEqual([wrong.status, JSON.parse(wrong.stdout.trim().split('\n').at(-1)).key], [2, 'usage']);
    assert.equal(JSON.parse(spawnSync(process.execPath, [SCRIPT, 'stop', '--run', f.runDir, '--root', f.root, '--lang', 'en'], { encoding: 'utf8' }).stdout.trim()).key, 'stopped');
    assert.equal(await english.exited, 0);

    // a published page that stops answering under the new code: after-deploy stops with the page named
    for (const state of STATES) put(f.runDir, `preview/${state}/code/broken`, '');
    const broken = startServe(args('after-deploy'));
    running.push(broken.child);
    assert.deepEqual(await broken.result, { step: 'preview', exit: 4, key: 'page-not-200', state: 'after-deploy', pages: [{ path: '/arak/', status: 500 }] });
    assert.equal(await broken.exited, 4);
    // the after-publish state serves, and lists the page (a refusal there is the comparison's to judge)
    const publish = startServe(args('after-publish'));
    running.push(publish.child);
    const c = await publish.result;
    assert.equal(c.key, 'serving');
    assert.deepEqual(c.notOk, [{ path: '/arak/', status: 500 }]);
    // the end of a run: the preview is stopped and the content copies are gone
    const cleaned = spawnSync(process.execPath, [SCRIPT, 'clean', '--run', f.runDir, '--root', f.root], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(cleaned.stdout.trim()), { step: 'preview', exit: 0, key: 'cleaned', stopped: ['after-publish'] });
    assert.equal(await publish.exited, 0);
    assert.ok(!existsSync(join(f.runDir, 'preview')) && existsSync(join(f.runDir, 'drafts')));
  } finally {
    for (const c of running) c.kill('SIGTERM');
  }
});

// ── the build (selfhost-design-recipe 8.5, 8.15) ───────────────────────────────────────────────

/** Stands in for the site's `npm run build`: it leaves a build behind and writes down what it was given. */
const FAKE_BUILD = `
const fs = require('node:fs');
fs.mkdirSync('.next', { recursive: true });
fs.writeFileSync('.next/BUILD_ID', 'x');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === 'node_modules' || e.name === '.next' ? [] : e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));
fs.writeFileSync('.next/given.json', JSON.stringify({ env: Object.keys(process.env), backend: process.env.STUDIO_CONTENT_BACKEND, dir: process.env.STUDIO_CONTENT_DIR, files: walk('.').sort() }));
`;
/** Stands in for the core's page-structure check: it fails when the content copy holds a page named `rossz`. */
const FAKE_STRUCTURE_CHECK = `
import { existsSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[process.argv.indexOf('--dir') + 1];
process.exit(existsSync(join(dir, 'pages', 'rossz.hu.json')) || process.env.STUDIO_CONTENT_DIR !== dir ? 1 : 0);
`;

test('BUILD refuses a dirty tree, builds the committed code with the closed environment, and records the commit and the drafts it built; serve carries them', { timeout: 120_000 }, async () => {
  const f = fixture();
  const git = (...a) => {
    const r = spawnSync('git', ['-C', f.root, '-c', 'user.name=Teszt', '-c', 'user.email=teszt@pelda.example', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${a[0]}: ${r.stderr}`);
    return r.stdout.trim();
  };
  put(f.root, 'package.json', { name: 'proba-oldal', private: true, scripts: { build: 'node build.js' } });
  put(f.root, 'build.js', FAKE_BUILD);
  put(f.root, 'scripts/check-lap-szerkezet.mjs', FAKE_STRUCTURE_CHECK);
  put(f.root, 'src/tenant/brand.css', ':root { --brand: #114477; }\n');
  put(f.root, '.env', 'STUDIO_MAIL_KEY=not-a-real-key\n');
  put(f.root, 'node_modules/next/dist/bin/next', FAKE_NEXT);
  git('init', '--quiet', '-b', 'main');
  // the env file is even tracked here: it still never travels into the code copy
  git('add', '-A', '--', '.gitignore', 'package.json', 'build.js', 'scripts', 'src', '.env');
  git('commit', '--quiet', '-m', 'the site');
  const cli = (command, ...args) => {
    const r = spawnSync(process.execPath, [SCRIPT, command, '--run', f.runDir, '--root', f.root, ...args], { encoding: 'utf8', env: { ...process.env, STUDIO_NEWSLETTER_API_KEY: 'not-a-real-key' } });
    return JSON.parse(r.stdout.trim().split('\n').at(-1));
  };
  const built = (state) => join(f.runDir, 'preview', state, 'build.json');

  assert.deepEqual(cli('build', '--state', 'after-publish'), { step: 'preview', exit: 2, key: 'not-prepared' });
  const prepared = await prepare({ root: f.root, runDir: f.runDir, contentRoot: f.contentRoot, siteLocales: HU });
  const drafts = treeHash(join(f.runDir, 'drafts'));
  assert.equal(JSON.parse(text(f.runDir, 'preview/state.json')).drafts, drafts, 'prepare writes down which drafts it laid on the copy');

  // an uncommitted change would be built and never be in the commit the sheet names
  put(f.root, 'src/tenant/brand.css', ':root { --brand: #000; }\n');
  assert.deepEqual(cli('build', '--state', 'after-publish'), { step: 'preview', exit: 4, key: 'uncommitted-changes' });
  assert.ok(!existsSync(built('after-publish')) && !existsSync(join(f.runDir, 'preview/after-publish/code')));
  git('commit', '--quiet', '-am', 'design: the new look');
  const commit = git('rev-parse', 'HEAD');

  assert.deepEqual(cli('build', '--state', 'after-publish'), { step: 'preview', exit: 0, key: 'built', state: 'after-publish', files: 5, commit });
  assert.deepEqual(JSON.parse(readFileSync(built('after-publish'), 'utf8')), { v: 1, state: 'after-publish', commit, drafts, publishedState: prepared.publishedState });
  const given = JSON.parse(text(f.runDir, 'preview/after-publish/code/.next/given.json'));
  assert.deepEqual([given.backend, given.dir], ['file', f.copy('after-publish')], 'the build reads the file store over the state’s copy');
  assert.ok(!given.env.includes('STUDIO_NEWSLETTER_API_KEY') && !given.env.some((k) => /^STUDIO_(?!CONTENT_(BACKEND|DIR)$)/.test(k)), 'no key of the parent reaches the build');
  assert.deepEqual(given.files, ['./.gitignore', './build.js', './package.json', './scripts/check-lap-szerkezet.mjs', './src/tenant/brand.css'], 'the committed code, and no env file');

  // the window before publishing: a content copy the new code cannot lay out stops the after-deploy build
  put(f.copy('after-deploy'), 'pages/rossz.hu.json', page('rossz', 'Ezt az új kód nem tudja megjeleníteni.'));
  assert.deepEqual(cli('build', '--state', 'after-deploy'), { step: 'preview', exit: 4, key: 'page-structure-failed', state: 'after-deploy' });
  assert.ok(!existsSync(built('after-deploy')) && !existsSync(join(f.runDir, 'preview/after-deploy/code/.next')), 'nothing was built');

  // serve carries what was built; a prepare with other drafts since the build is not what was built
  const serving = startServe(['--run', f.runDir, '--root', f.root, '--state', 'after-publish']);
  try {
    assert.equal((await serving.result).key, 'serving');
    const record = JSON.parse(text(f.runDir, 'preview/after-publish/server.json'));
    assert.deepEqual([record.commit, record.drafts, record.publishedState], [commit, drafts, prepared.publishedState]);
  } finally {
    serving.child.kill('SIGTERM');
  }
  put(f.runDir, 'drafts/pages-draft/kapcsolat.hu.json', page('kapcsolat', 'Ezt a mondatot nem építettük be.'));
  await prepare({ root: f.root, runDir: f.runDir, contentRoot: f.contentRoot, siteLocales: HU });
  const stale = startServe(['--run', f.runDir, '--root', f.root, '--state', 'after-publish']);
  try {
    assert.deepEqual(await stale.result, { step: 'preview', exit: 2, key: 'build-stale', state: 'after-publish' });
  } finally {
    stale.child.kill('SIGTERM');
  }
});
