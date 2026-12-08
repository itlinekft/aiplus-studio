// The merging kit install (selfhost-design-recipe D2). Runs in every site's tree too, so it reads only core files:
// each case renders a fresh tenant layer from a shipped theme into a temp folder. Invented content only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

import { renderelMind } from '../berlo/init.mjs';
import { installShippedKit, readKit } from './install-kit.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const SCRIPT = join(import.meta.dirname, 'install-kit.mjs');
const SAMPLE = JSON.parse(readFileSync(join(ROOT, 'berlo-sablon', 'pelda.berlo.json'), 'utf8'));
const BLOCKS = 'src/tenant/layout/components/blocks';
const GLOBALS = 'src/tenant/layout/styles/globals.css';
const THEME = 'src/tenant/tema.ts';
const LIMITS = 'src/tenant/tartalmi-iranymutatas.ts';

function put(root, path, content) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

function tree(theme = 'asztalos') {
  const root = mkdtempSync(join(tmpdir(), 'install-kit-'));
  for (const f of renderelMind(SAMPLE, { alap: join(ROOT, 'berlo-sablon'), ev: 2026, tema: theme })) put(root, f.ut, f.tartalom);
  return root;
}

function drafts(pages) {
  const dir = mkdtempSync(join(tmpdir(), 'install-kit-drafts-'));
  pages.forEach((p, i) => put(dir, `lap-${i}.hu.json`, JSON.stringify(p)));
  return dir;
}

const page = (template, ...blocks) => ({ path: 'proba', template, blocks: blocks.map(([type, props], i) => ({ id: `b${i}`, type, props })) });
const FIRST = () =>
  drafts([
    page('l1-landing', ['tenant-gallery', { title: 'Munkáink', items: [{ key: 'a', title: 'Konyha' }] }], ['tenant-faq', { title: 'Kérdések', items: [{ key: 'q', title: 'Mennyi idő?', text: 'Hat hét.' }] }]),
  ]);

const read = (root, p) => readFileSync(join(root, p), 'utf8');
const files = (root, dir = root) =>
  Object.fromEntries(
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = join(dir, e.name);
      return e.isDirectory() ? Object.entries(files(root, p)) : [[relative(root, p), readFileSync(p, 'base64')]];
    }),
  );
let imported = 0;
const load = async (root, p, name) => (await import(`${pathToFileURL(join(root, p)).href}?v=${imported++}`))[name];
/** A fresh copy of the limits table: `tema.ts` imports it without the cache-busting query. */
const limitsOf = async (root) => (await load(root, LIMITS, 'tartalmiIranymutatas')).blokkok;
const syntaxErrors = (root, p) => ts.transpileModule(read(root, p), { fileName: p, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX } }).diagnostics;

function refused(root, dir, key, detail) {
  const before = files(root);
  assert.throws(
    () => installShippedKit({ root, drafts: dir }),
    (e) => {
      assert.equal(e.key, key);
      assert.deepEqual(e.detail, detail);
      return true;
    },
  );
  assert.deepEqual(files(root), before, 'a refusal changes nothing');
}

const edit = (root, p, from, to) => {
  const s = read(root, p);
  assert.ok(s.includes(from), `${p}: ${from}`);
  put(root, p, s.replace(from, to));
};

test('IK-1 asztalos: the theme keeps its own type, and the chosen kit types are added beside it', async () => {
  const root = tree();
  const own = await limitsOf(root);
  const r = installShippedKit({ root, drafts: FIRST() });
  assert.deepEqual(r.types, ['tenant-faq', 'tenant-gallery']);

  const theme = await load(root, THEME, 'tema');
  assert.deepEqual(theme.blockTypes.map((t) => t.type), ['tenant-galeria', 'tenant-faq', 'tenant-gallery']);
  assert.deepEqual(theme.blockTypes[0], { type: 'tenant-galeria', label: 'Galéria', templates: ['l1-landing'] });
  assert.deepEqual(theme.blockTypes[2], { type: 'tenant-gallery', label: 'Képgaléria', templates: ['l1-landing'], renderer: `${BLOCKS}/kitBlocks.tsx` });
  assert.deepEqual(theme.kepMintak, { 'tenant-galeria': ['items/*/kep'], 'tenant-faq': ['kep'], 'tenant-gallery': ['items/*/kep', 'kep'] });

  const limits = await limitsOf(root);
  assert.deepEqual(limits['tenant-galeria'], own['tenant-galeria']);
  assert.equal(limits['tenant-gallery']['items/*/title'].maxKarakter, 20);
  assert.equal(limits['tenant-faq']['items/*/title'].maxKarakter, 20);

  const table = read(root, `${BLOCKS}/berloBlocks.tsx`);
  assert.match(table, /'tenant-galeria': BerloGaleriaBlock,\n\s+'tenant-faq': KitFaqBlock,\n\s+'tenant-gallery': KitGalleryBlock,/);
  assert.match(table, /import \{ KitFaqBlock, KitGalleryBlock \} from '\.\/kitBlocks';/);
  assert.deepEqual(syntaxErrors(root, `${BLOCKS}/berloBlocks.tsx`), []);

  assert.match(read(root, GLOBALS), /@import "\.\.\/\.\.\/brand\.css";\n\n\/\*[^*]*\*\/\n@import "\.\/kit\.css";/);
  for (const f of readKit().files) assert.equal(read(root, f.target), readFileSync(join(import.meta.dirname, 'kit', f.template), 'utf8'), f.target);
});

test('IK-2 a theme with no type of its own gets the limits file and its import', async () => {
  const root = tree('alap');
  installShippedKit({ root, drafts: FIRST() });
  const theme = await load(root, THEME, 'tema');
  assert.deepEqual(theme.blockTypes.map((t) => t.type), ['tenant-faq', 'tenant-gallery']);
  assert.equal(theme.tartalmiIranymutatas.blokkok['tenant-faq']['items/*/text'].maxKarakter, 20);
  assert.match(read(root, THEME), /import \{ tartalmiIranymutatas \} from '\.\/tartalmi-iranymutatas\.ts';/);
  assert.deepEqual(syntaxErrors(root, THEME), []);
  assert.deepEqual(syntaxErrors(root, `${BLOCKS}/berloBlocks.tsx`), []);
});

for (const theme of ['asztalos', 'alap']) {
  test(`IK-3 ${theme}: a second install over a first only adds and widens`, async () => {
    const root = tree(theme);
    const dir = FIRST();
    installShippedKit({ root, drafts: dir });
    assert.deepEqual(installShippedKit({ root, drafts: dir }).files, [], 'the same drafts change nothing');

    const long = 'Egy jóval hosszabb kérdés, mint az első tervben volt?';
    installShippedKit({
      root,
      drafts: drafts([
        page('l2-solution', ['tenant-faq', { title: 'Rövid', note: 'Új mező', items: [{ key: 'q', title: long }] }], ['tenant-callout', { title: 'Hívjon' }]),
      ]),
    });
    const data = await load(root, THEME, 'tema');
    const faq = data.blockTypes.find((t) => t.type === 'tenant-faq');
    assert.deepEqual(faq.templates, ['l1-landing', 'l2-solution']);
    assert.deepEqual(data.blockTypes.find((t) => t.type === 'tenant-gallery').templates, ['l1-landing']);
    assert.ok(data.blockTypes.some((t) => t.type === 'tenant-callout'));
    const limits = await limitsOf(root);
    assert.equal(limits['tenant-faq']['items/*/title'].maxKarakter, Math.ceil((long.length * 1.5) / 5) * 5);
    assert.equal(limits['tenant-faq'].title.maxKarakter, 20, 'a shorter text does not narrow');
    assert.equal(limits['tenant-faq'].note, undefined, 'a field of an installed type gets no new limit');
    assert.equal(limits['tenant-callout'].title.maxKarakter, 20);
    assert.match(read(root, `${BLOCKS}/berloBlocks.tsx`), /import \{ KitFaqBlock, KitGalleryBlock, KitCalloutBlock \} from '\.\/kitBlocks';/);
    assert.equal(read(root, GLOBALS).match(/kit\.css/g).length, 1);
  });
}

test('IK-4 an edited kit file stops the install', () => {
  for (const f of readKit().files) {
    const root = tree();
    installShippedKit({ root, drafts: FIRST() });
    put(root, f.target, `${read(root, f.target)}/* saját */\n`);
    refused(root, FIRST(), 'kit-file-edited', { file: f.target });
  }
});

test('IK-5 a type name already taken stops the install and names the type', () => {
  const registered = tree();
  edit(registered, `${BLOCKS}/berloBlocks.tsx`, "'tenant-galeria': BerloGaleriaBlock,", "'tenant-galeria': BerloGaleriaBlock,\n  'tenant-gallery': BerloGaleriaBlock,");
  refused(registered, FIRST(), 'type-name-taken', { type: 'tenant-gallery' });

  const declared = tree();
  edit(declared, THEME, "type: 'tenant-galeria'", "type: 'tenant-faq'");
  edit(declared, THEME, "kepMintak: { 'tenant-galeria': ['items/*/kep'] },", '');
  refused(declared, FIRST(), 'type-name-taken', { type: 'tenant-faq' });

  const manifest = tree();
  edit(manifest, 'src/tenant/extensions.ts', 'blockTypes: [],', "blockTypes: [{ type: 'tenant-faq', label: 'Saját', templates: ['l1-landing'] }],");
  refused(manifest, FIRST(), 'type-name-taken', { type: 'tenant-faq' });
});

test('IK-6 a file that cannot be merged safely stops the install and is named', () => {
  const cases = [
    [GLOBALS, '@import "../../brand.css";', ''],
    [`${BLOCKS}/berloBlocks.tsx`, "'tenant-galeria': BerloGaleriaBlock,", '...OTHERS,'],
    [THEME, 'blockTypes: [', 'blockTypes: [...OTHERS, '],
    [THEME, '  tartalmiIranymutatas,\n', '  tartalmiIranymutatas: { blokkok: {} },\n'],
    [LIMITS, 'blokkok: {', 'blokkok: {\n    ...OTHERS,'],
    ['src/tenant/index.ts', '...tema,', ''],
  ];
  for (const [file, from, to] of cases) {
    const root = tree();
    edit(root, file, from, to);
    refused(root, FIRST(), 'unmergeable', { file });
  }
});

// selfhost-design-recipe 8.14: the doc script is a child like the others (C6 rule 8): the closed environment only.
test('IK-8 the extension-point document is regenerated by a child that gets no key of the parent', () => {
  const root = tree();
  // stands in for `scripts/berlo/bovitmenyek.mjs --doc`: writes down what it was started with
  put(root, 'scripts/berlo/bovitmenyek.mjs', "import { mkdirSync, writeFileSync } from 'node:fs';\nmkdirSync('docs', { recursive: true });\nwriteFileSync('docs/extension-points.md', JSON.stringify({ args: process.argv.slice(2), keys: Object.keys(process.env).filter((k) => /KEY|TOKEN|SECRET/.test(k)).sort(), path: Boolean(process.env.PATH) }));\n");
  process.env.STUDIO_NEWSLETTER_API_KEY = 'not-a-real-key';
  process.env.STUDIO_CONTENT_GITHUB_TOKEN = 'not-a-real-token';
  try {
    const done = installShippedKit({ root, drafts: FIRST() });
    assert.ok(done.files.includes('docs/extension-points.md'));
    assert.deepEqual(JSON.parse(read(root, 'docs/extension-points.md')), { args: ['--doc'], keys: [], path: true });
  } finally {
    delete process.env.STUDIO_NEWSLETTER_API_KEY;
    delete process.env.STUDIO_CONTENT_GITHUB_TOKEN;
  }
});

test('IK-7 the command ends in one JSON result line', () => {
  const run = (...args) => {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
    const result = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.equal(r.status, result.exit);
    return result;
  };
  const root = tree();
  const done = run('--root', root, '--drafts', FIRST());
  assert.equal(done.key, 'installed');
  assert.ok(done.files.includes(THEME));
  assert.equal(run('--root', root, '--drafts', drafts([page('l1-landing', ['landing-hero', {}])])).key, 'nothing-to-install');
  assert.deepEqual(run('--root', root), { step: 'install-kit', exit: 2, key: 'usage' });
  // 8.15: a refusal the person can meet names its sentence
  const edited = tree();
  run('--root', edited, '--drafts', FIRST());
  const kitFile = readKit().files[0].target;
  put(edited, kitFile, `${read(edited, kitFile)}/* saját */\n`);
  assert.deepEqual(run('--root', edited, '--drafts', FIRST()), { step: 'install-kit', exit: 4, key: 'kit-file-edited', say: 'kitFileEdited', file: kitFile });
  const taken = tree();
  edit(taken, `${BLOCKS}/berloBlocks.tsx`, "'tenant-galeria': BerloGaleriaBlock,", "'tenant-galeria': BerloGaleriaBlock,\n  'tenant-gallery': BerloGaleriaBlock,");
  assert.deepEqual(run('--root', taken, '--drafts', FIRST()), { step: 'install-kit', exit: 4, key: 'type-name-taken', say: 'kitTypeTaken', type: 'tenant-gallery' });
  const odd = tree();
  edit(odd, GLOBALS, '@import "../../brand.css";', '');
  assert.deepEqual(run('--root', odd, '--drafts', FIRST()), { step: 'install-kit', exit: 4, key: 'unmergeable', say: 'kitUnmergeable', file: GLOBALS });
  const broken = drafts([]);
  put(broken, 'rossz.hu.json', '{');
  assert.deepEqual(run('--root', root, '--drafts', broken), { step: 'install-kit', exit: 2, key: 'drafts-unreadable', file: 'rossz.hu.json' });
});
