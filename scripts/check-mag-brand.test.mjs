import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, test } from 'node:test';
import { BRAND_FILE, RELEASE_LIB, SOURCE_MARKER, brandPattern, isSourceRepo, loadBrand, loadM16, m16Hits } from './check-mag-brand.mjs';

const roots = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

/** A fixture tree: `files` maps a relative path to its content. */
function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'check-mag-brand-'));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return root;
}

const marker = { [SOURCE_MARKER]: '{"name":"provisioner"}' };
// Invented literals: the test itself carries no real brand entry.
const sample = ['acme-brand', 'Példa Kft.'];

describe('loadBrand', () => {
  test('the source repo with the file reads the brand list', () => {
    const root = tree({ ...marker, [BRAND_FILE]: JSON.stringify({ brand: sample, private: ['some-org'] }) });
    assert.equal(isSourceRepo(root), true);
    assert.deepEqual(loadBrand(root), { mode: 'source', brand: sample });
  });

  test('the source repo without the file fails, naming the file', () => {
    const r = loadBrand(tree({ ...marker }));
    assert.equal(r.mode, 'error');
    assert.match(r.message, /scripts\/studio-core\/brand\.json/);
  });

  test('a tenant tree (no marker) is outside: no list is read, even when a brand file lies there', () => {
    assert.deepEqual(loadBrand(tree({ 'package.json': '{}' })), { mode: 'outside' });
    assert.deepEqual(loadBrand(tree({ [BRAND_FILE]: JSON.stringify({ brand: sample }) })), { mode: 'outside' });
  });

  test('an empty brand list in the source repo fails closed and builds no pattern', () => {
    const r = loadBrand(tree({ ...marker, [BRAND_FILE]: JSON.stringify({ brand: [], private: [] }) }));
    assert.equal(r.mode, 'error');
    assert.match(r.message, /brand\.json.*empty/);
  });

  test('a file without a brand key, with a blank entry, or broken JSON fails', () => {
    for (const content of [JSON.stringify({ private: [] }), JSON.stringify({ brand: ['ok', ' '] }), '{ broken']) {
      const r = loadBrand(tree({ ...marker, [BRAND_FILE]: content }));
      assert.equal(r.mode, 'error', content);
      assert.match(r.message, /brand\.json/);
    }
  });
});

describe('brandPattern', () => {
  test('an empty list builds no pattern', () => {
    assert.equal(brandPattern([]), null);
    assert.equal(brandPattern(undefined), null);
    assert.equal(brandPattern(['']), null);
  });

  test('matches case-insensitively and escapes regex characters', () => {
    const re = brandPattern(['acme.dev', 'Példa Kft.']);
    assert.equal(re.test('see ACME.DEV here'), true);
    assert.equal(re.test('acmexdev'), false);
    assert.equal(re.test('a példa kft. sor'), true);
    assert.equal(re.test('an unrelated line'), false);
  });
});

// ── M16 (`studio-open-licence` D5) ─────────────────────────────────────────────────────────────────────

const HERE = import.meta.dirname;
const SOURCE = resolve(HERE, '..');
// `release-lib.mjs` does not ship: in a tenant tree or the public line these fixtures cannot be built.
const LIB_SKIP = existsSync(join(SOURCE, RELEASE_LIB)) ? false : 'scripts/studio-core/release-lib.mjs is absent: not the source repo';
/** The release module and its one dependency, copied into a fixture tree. */
const libFiles = () => (LIB_SKIP ? {} : { [RELEASE_LIB]: null, 'scripts/env-leltar.mjs': null });
function sourceTree(brandFile, files) {
  const root = tree({ ...marker, [BRAND_FILE]: JSON.stringify(brandFile), ...files });
  for (const rel of Object.keys(libFiles())) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    copyFileSync(join(SOURCE, rel), join(root, rel));
  }
  return root;
}
// Built at run time, so this file itself never holds an id or a brand-file entry.
const BOARD = ['stb', '1234'].join('-');
const PRIVATE = ['sample', 'private', 'repo'].join('-');
const COMPANY = ['IT', 'Line'].join('');
const on = { brand: sample, private: [PRIVATE], m16: true };

describe('loadM16', () => {
  test('a tenant tree is outside, even with a brand file that switches M16 on', () => {
    assert.deepEqual(loadM16(tree({ [BRAND_FILE]: JSON.stringify(on) })), { mode: 'outside' });
  });

  test('the switch off: no "m16" key, or a value other than true', () => {
    for (const m16 of [undefined, false, 'true', 1]) {
      assert.deepEqual(loadM16(tree({ ...marker, [BRAND_FILE]: JSON.stringify({ brand: sample, private: [], m16 }) })), { mode: 'off' });
    }
  });

  test('switched on: both lists are read', () => {
    assert.deepEqual(loadM16(tree({ ...marker, [BRAND_FILE]: JSON.stringify(on) })), { mode: 'on', brand: sample, private: [PRIVATE] });
  });

  test('a blank private entry fails closed, naming the file and no value', () => {
    const r = loadM16(tree({ ...marker, [BRAND_FILE]: JSON.stringify({ ...on, private: [PRIVATE, ' '] }) }));
    assert.equal(r.mode, 'error');
    assert.match(r.message, /brand\.json/);
    assert.equal(r.message.includes(PRIVATE), false);
  });
});

describe('m16Hits', () => {
  test('a hit names the path, the line and the category, never the text', { skip: LIB_SKIP }, async () => {
    const root = sourceTree(on, {
      'src/a.ts': `export const a = 1;\n// see ${BOARD} for the reason\n`,
      'src/b.ts': `// the store lives in ${PRIVATE.toUpperCase()}\n`,
      'src/c.ts': `// ${COMPANY} is the company form, masked\n`,
    });
    const r = await m16Hits(root, ['src/a.ts', 'src/b.ts', 'src/c.ts']);
    assert.equal(r.mode, 'on');
    assert.deepEqual(r.hits, [
      { path: 'src/a.ts', line: 2, category: 'board-id' },
      { path: 'src/b.ts', line: 1, category: 'brand' },
    ]);
    assert.equal(JSON.stringify(r).includes(BOARD), false);
  });

  test('a clean tree has no hit', { skip: LIB_SKIP }, async () => {
    const root = sourceTree(on, { 'src/a.ts': 'export const a = 1; // a plain comment\n' });
    assert.deepEqual(await m16Hits(root, ['src/a.ts']), { mode: 'on', hits: [] });
  });

  test('the switch off reads nothing', async () => {
    const root = sourceTree({ ...on, m16: false }, { 'src/a.ts': `// ${BOARD}\n` });
    assert.deepEqual(await m16Hits(root, ['src/a.ts']), { mode: 'off', hits: [] });
  });

  test('a tenant tree is skipped, and the release module is never loaded there', async () => {
    const root = tree({ [BRAND_FILE]: JSON.stringify(on), 'src/a.ts': `// ${BOARD}\n` });
    assert.deepEqual(await m16Hits(root, ['src/a.ts']), { mode: 'outside', hits: [] });
  });
});

describe('check-mag.mjs with M16', () => {
  /** A minimal tree `check-mag.mjs` passes on: a core glob over `src/`, the scripts, a preset, a git index. */
  function gateTree(extra) {
    const root = tree({
      'ownership.json': JSON.stringify({ core: ['src/**'], coreOther: ['scripts/check-mag.mjs', 'scripts/check-mag-brand.mjs', 'scripts/theme-api-doc.mjs'], tenant: [], tenantEntryPoints: [] }),
      'package.json': '{}',
      '.gitattributes': 'package-lock.json merge=ours\n',
      'preset/README.md': 'preset\n',
      'src/a.ts': `export const a = 1;\n// see ${BOARD} here\n`,
      ...extra,
    });
    mkdirSync(join(root, 'scripts'), { recursive: true });
    for (const f of ['check-mag.mjs', 'check-mag-brand.mjs', 'theme-api-doc.mjs']) copyFileSync(join(HERE, f), join(root, 'scripts', f));
    execFileSync('git', ['init', '-q'], { cwd: root });
    return root;
  }
  const run = (root) => spawnSync(process.execPath, [join(root, 'scripts', 'check-mag.mjs')], { cwd: root, encoding: 'utf8' });

  test('a copy in a tree without scripts/studio-core/ runs without an import error', () => {
    const root = gateTree({});
    const r = run(root);
    assert.equal(existsSync(join(root, 'scripts', 'studio-core')), false);
    assert.doesNotMatch(r.stderr, /ERR_MODULE_NOT_FOUND|Cannot find module/);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /not the source repo/);
  });

  test('in the source repo with the switch on, a hit fails the gate as path:line and category', { skip: LIB_SKIP }, () => {
    const root = gateTree({});
    for (const rel of Object.keys(libFiles())) {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      copyFileSync(join(SOURCE, rel), join(root, rel));
    }
    mkdirSync(dirname(join(root, SOURCE_MARKER)), { recursive: true });
    writeFileSync(join(root, SOURCE_MARKER), '{}');
    writeFileSync(join(root, BRAND_FILE), JSON.stringify(on));
    const r = run(root);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /^ERROR M16 src\/a\.ts:2 board-id /m);
    assert.equal(r.stderr.includes(BOARD), false);
    writeFileSync(join(root, BRAND_FILE), JSON.stringify({ ...on, m16: false }));
    const off = run(root);
    assert.equal(off.status, 0, off.stderr);
    assert.match(off.stdout, /M16 is off/);
  });
});
