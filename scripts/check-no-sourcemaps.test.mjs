// editor-no-sourcemaps: each finding of check-no-sourcemaps.mjs fires on a fixture, and a clean one passes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { builderPaths, check } from './check-no-sourcemaps.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'check-no-sourcemaps.mjs');
const MINIFIED = `(()=>{${'var a=1;'.repeat(600)}})();`; // 4.8 KB on one line

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'nosm-'));
  for (const [p, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), body);
  }
  return root;
}

function codes(root, paths) {
  try {
    return check(root, paths).findings.map((f) => f.code);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('NS-OK a clean build output passes, small manifests are not measured', () => {
  const root = fixture({
    '.next/static/chunks/a.js': MINIFIED,
    '.next/static/BUILD/_buildManifest.js': 'self.__M = {\n a: 1,\n b: 2\n};\n',
    'public/favicon.svg': '<svg/>',
  });
  try {
    const r = check(root);
    assert.deepEqual(r.findings, []);
    assert.equal(r.counts.js, 2);
    assert.equal(r.counts.measured, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('NS0 no build output fails closed', () => {
  const root = fixture({ 'public/x.txt': 'x' });
  try {
    const r = check(root);
    assert.deepEqual(r.findings.map((f) => f.code), ['NS0']);
    assert.match(r.findings[0].detail, /run next build first/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('NS1 a .map file in the static output or in public/', () => {
  assert.deepEqual(codes(fixture({ '.next/static/chunks/a.js': MINIFIED, '.next/static/chunks/a.js.map': '{}' })), ['NS1']);
  assert.deepEqual(codes(fixture({ '.next/static/chunks/a.js': MINIFIED, 'public/x.css.map': '{}' })), ['NS1']);
});

test('NS2 a sourceMappingURL comment in JS or CSS', () => {
  assert.deepEqual(codes(fixture({ '.next/static/chunks/a.js': `${MINIFIED}\n//# sourceMappingURL=a.js.map` })), ['NS2']);
  assert.deepEqual(codes(fixture({ '.next/static/css/a.css': 'a{}/*# sourceMappingURL=a.css.map */' })), ['NS2']);
});

test('NS3 a readable chunk of 2 KB or more', () => {
  const readable = 'const a = 1;\n'.repeat(400);
  assert.deepEqual(codes(fixture({ '.next/static/chunks/a.js': readable })), ['NS3']);
});

test('NS4 the repo root or the home directory in a served file; the path is never printed', () => {
  const root = fixture({});
  mkdirSync(join(root, '.next/static/chunks'), { recursive: true });
  writeFileSync(join(root, '.next/static/chunks/a.js'), `${MINIFIED}"${root}/src/x.ts"`);
  try {
    const f = check(root).findings;
    assert.deepEqual(f.map((x) => x.code), ['NS4']);
    assert.equal(f[0].detail, 'contains the repo root');
    assert.ok(!f[0].detail.includes(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  // The home path is built at run time, so no home-directory path sits in the source file.
  const homeDir = `/${['home', 'builder'].join('/')}/`;
  const home = [{ kind: 'home directory', value: homeDir }];
  assert.deepEqual(codes(fixture({ 'public/x.json': `{"p":"${homeDir}app"}`, '.next/static/a.js': MINIFIED }), home), ['NS4']);
});

test('NS4 a short root is not found inside an address', () => {
  const short = [{ kind: 'repo root', value: '/w' }];
  const files = (text) => fixture({ 'public/a.svg': text, '.next/static/a.js': MINIFIED });
  assert.deepEqual(codes(files('xmlns="http://www.w3.org/2000/svg"'), short), []);
  assert.deepEqual(codes(files('"/w/src/x.ts"'), short), ['NS4']);
  assert.deepEqual(codes(files('"/w"'), short), ['NS4']);
});

test('NS-PATHS the root slash alone is never searched', () => {
  assert.ok(builderPaths('/').every((p) => p.value !== '/'));
});

test('NS-CLI exit codes: 0 clean, 1 finding, 2 usage', () => {
  const run = (args) => {
    try {
      execFileSync(process.execPath, [SCRIPT, ...args], { stdio: 'pipe' });
      return 0;
    } catch (e) {
      return e.status;
    }
  };
  const clean = fixture({ '.next/static/chunks/a.js': MINIFIED });
  const dirty = fixture({ '.next/static/chunks/a.js.map': '{}' });
  try {
    assert.equal(run(['--dir', clean]), 0);
    assert.equal(run(['--dir', dirty]), 1);
    assert.equal(run(['--nope']), 2);
  } finally {
    rmSync(clean, { recursive: true, force: true });
    rmSync(dirty, { recursive: true, force: true });
  }
});

test('NS-CONFIG next.config.ts keeps productionBrowserSourceMaps false, and build runs the check', () => {
  const root = join(HERE, '..');
  assert.match(readFileSync(join(root, 'next.config.ts'), 'utf8'), /^\s*productionBrowserSourceMaps: false,/m);
  const build = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts.build;
  // the locale gate runs first (site-second-language-guided D5); the source-map check still ends the build
  assert.match(build, /^npm run -s check:locale-content && next build && node scripts\/check-no-sourcemaps\.mjs$/);
});
