// check:content-mirror's second layer on the reduced served-set copy (site-second-language-guided D5, task 9.4).
//
// The hosted rollout's runner branch hands its gate run `STUDIO_CONTENT_STORE_PATH=.locale-store`: a copy of the
// store clone's served set inside the tree, made by `copyServedSet`. This test runs the real mirror check on a fixture
// tree against that copy. The check finds its tree from its own location, so the fixture carries a copy of the two
// scripts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { copyServedSet, mirroredFiles, storeContentRoot, walkJson } from './content-sync.mjs';

const SCRIPTS = import.meta.dirname;
const SERVED = {
  'pages/landing.hu.json': '{"path":"landing","locale":"hu"}\n',
  'pages/landing.en.json': '{"path":"landing","locale":"en"}\r\n',
  'articles/elso.json': '{"slug":"elso"}\n',
  'nav.hu.json': '{"items":[]}\n',
  'nav.en.json': '{"items":[]}\n',
  'sarokkartyak/a.json': '{"id":"a"}\n',
  'sarokkartya.json': '{"default":"a"}\n',
  'oldal.json': '{"allapot":"elo"}\n',
};
// what a store clone holds beside the served set: none of it may leave the store
const STORE_ONLY = {
  'editors.json': '{"editors":[{"email":"editor@store-only.example","passwordHash":"x"}]}\n',
  'audit/2026-12.json': '[{"who":"editor@store-only.example"}]\n',
  'pages-draft/landing.hu.json': '{"draft":true}\n',
  'pages-archive/regi.hu.json': '{"archived":true}\n',
  'articles-draft/x.json': '{"draft":true}\n',
  'articles-archive/y.json': '{"archived":true}\n',
  'szabalyok/hang.json': '{"rule":1}\n',
  'site-snapshots/s1.json': '{"snapshot":1}\n',
  'design/telepites.json': '{"telepitesek":[]}\n',
};

const write = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};

/** A fixture tree whose `content/` mirror equals a fixture store clone (synced with the tree's own sync script). */
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'content-mirror-'));
  const tree = join(root, 'tree');
  const clone = join(root, 'clone');
  for (const [rel, text] of Object.entries({ ...SERVED, ...STORE_ONLY })) write(storeContentRoot(clone), rel, text);
  for (const f of ['content-sync.mjs', 'check-content-mirror.mjs']) {
    mkdirSync(join(tree, 'scripts'), { recursive: true });
    cpSync(join(SCRIPTS, f), join(tree, 'scripts', f));
  }
  mkdirSync(join(tree, 'src', 'data'), { recursive: true });
  const env = { ...process.env, STUDIO_CONTENT_STORE_PATH: clone };
  const sync = spawnSync(process.execPath, ['scripts/content-sync.mjs'], { cwd: tree, env, encoding: 'utf8' });
  assert.equal(sync.status, 0, sync.stderr);
  const copy = join(tree, '.locale-store');
  /** The mirror check in the tree, with the relative path the rollout's gate command names. */
  const check = () => {
    const r = spawnSync(process.execPath, ['scripts/check-content-mirror.mjs'], { cwd: tree, env: { ...process.env, STUDIO_CONTENT_STORE_PATH: '.locale-store' }, encoding: 'utf8' });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };
  return { root, tree, clone, copy, check, done: () => rmSync(root, { recursive: true, force: true }) };
}

test('copyServedSet writes the served set only, byte for byte, and the mirror check passes on the copy with the relative path', () => {
  const f = fixture();
  try {
    const copied = copyServedSet(storeContentRoot(f.clone), storeContentRoot(f.copy));
    assert.deepEqual(copied, Object.keys(SERVED).sort());
    assert.deepEqual(copied, mirroredFiles(storeContentRoot(f.clone)));
    // the copy holds exactly those files (walked raw, not through the filter that made it)
    assert.deepEqual(walkJson(storeContentRoot(f.copy)), copied);
    for (const rel of copied) assert.ok(readFileSync(join(storeContentRoot(f.copy), rel)).equals(readFileSync(join(storeContentRoot(f.clone), rel))), rel);
    for (const rel of Object.keys(STORE_ONLY)) {
      assert.ok(existsSync(join(storeContentRoot(f.clone), rel)), rel);
      assert.ok(!existsSync(join(storeContentRoot(f.copy), rel)), rel);
      assert.ok(!existsSync(join(storeContentRoot(f.copy), rel.split('/')[0])), rel);
    }
    const r = f.check();
    assert.equal(r.status, 0, r.out);
    // the second layer ran (no "unchecked" warning) and compared the whole served set
    assert.match(r.out, new RegExp(`a tükör EGYEZIK a tárral — ${copied.length} fájl`));
    assert.doesNotMatch(r.out, /ELLENŐRIZETLEN/);
  } finally {
    f.done();
  }
});

test('one served file missing from the copy: the mirror check fails and names the file', () => {
  const f = fixture();
  try {
    copyServedSet(storeContentRoot(f.clone), storeContentRoot(f.copy));
    rmSync(join(storeContentRoot(f.copy), 'pages/landing.en.json'));
    const r = f.check();
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /ERROR 1 fájl CSAK a repóban van: pages\/landing\.en\.json/);
  } finally {
    f.done();
  }
});

test('a file outside the served set in the clone does not reach the copy and does not fail the check; without the copy the second layer is unchecked, not green', () => {
  const f = fixture();
  try {
    // written to the clone after the tree's sync: the mirror never saw them
    write(storeContentRoot(f.clone), 'editors.json', '{"editors":[{"email":"new@store-only.example"}]}\n');
    write(storeContentRoot(f.clone), 'pages-draft/uj.hu.json', '{"draft":"new"}\n');
    write(storeContentRoot(f.clone), 'jegyzet.txt', 'not json\n');
    const before = f.check();
    assert.equal(before.status, 0, before.out);
    assert.match(before.out, /A TÜKÖR A TÁRHOZ KÉPEST ELLENŐRIZETLEN/);
    const copied = copyServedSet(storeContentRoot(f.clone), storeContentRoot(f.copy));
    assert.deepEqual(copied, Object.keys(SERVED).sort());
    assert.ok(!existsSync(join(storeContentRoot(f.copy), 'pages-draft')) && !existsSync(join(storeContentRoot(f.copy), 'editors.json')) && !existsSync(join(storeContentRoot(f.copy), 'jegyzet.txt')));
    const r = f.check();
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /a tükör EGYEZIK a tárral/);
  } finally {
    f.done();
  }
});

test('copyServedSet on a content root that does not exist copies nothing', () => {
  const root = mkdtempSync(join(tmpdir(), 'content-mirror-empty-'));
  try {
    assert.deepEqual(copyServedSet(join(root, 'no-such', 'content'), join(root, 'to', 'content')), []);
    assert.ok(!existsSync(join(root, 'to')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
