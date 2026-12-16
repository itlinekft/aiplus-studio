/** Tests of the local content snapshot (`tenant-extension-points` 3.9). `SN-xx` ids for the mutation proof. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

import { SNAPSHOT, snapshot, tarGyoker, titokKeres, valogat, winTar } from './snapshot.mjs';

// Secret-shaped test inputs are built at run time, so no token or key shape sits in the source file.
const KEY_HEADER = ['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' ');
const FAKE_TOKEN = ['ghp', 'abcdefghijklmnopqrstuvwx'].join('_');
const HASH = '{ "schema": 1, "editors": [{ "id": "a", "hash": "scrypt$16384$8$1$c2FsdA$ZGVyaXZlZGtleWRlcml2ZWQ" }] }';
function tar(fajlok) {
  const d = mkdtempSync(join(tmpdir(), 'sn-tar-'));
  for (const [r, t] of Object.entries(fajlok)) {
    mkdirSync(dirname(join(d, r)), { recursive: true });
    writeFileSync(join(d, r), t);
  }
  return d;
}
const ALAP = {
  'content/pages/landing.hu.json': '{"slug":"landing"}',
  'content/pages-draft/landing.hu.json': '{"draft":true}',
  'content/nav.hu.json': '{}',
  'content/ceg.json': '{"nev":"Példa Kft"}',
  'content/szabalyok/irany.json': '{"kepStilus":"x"}',
  'content/editors.json': HASH,
  'content/studio/plugin.json': '{}',
  'README.md': 'repo',
};

test('SN-01 the allow list: served content, company data and copy rules in; editors.json, drafts and the rest out', () => {
  const { be, kimarad } = valogat(Object.keys(ALAP).filter((k) => k.startsWith('content/')).map((k) => k.slice(8)));
  assert.deepEqual(be.sort(), ['ceg.json', 'nav.hu.json', 'pages/landing.hu.json', 'szabalyok/irany.json']);
  assert.deepEqual(kimarad.sort(), ['editors.json', 'pages-draft/landing.hu.json', 'studio/plugin.json']);
  // the never list wins even over an allow list that would take everything
  assert.deepEqual(valogat(['editors.json', 'pages-draft/a.json', 'pages/a.json'], ['editors.json', 'pages-draft', 'pages']).be, ['pages/a.json']);
});

test('SN-02 secret-shaped lines are named by file and line; ordinary content passes', () => {
  assert.match(titokKeres('editors.json', HASH)[0], /^ERROR S1 editors\.json:1 looks like a password hash/);
  assert.match(titokKeres('ceg.json', `x\n${KEY_HEADER}`)[0], /^ERROR S1 ceg\.json:2 looks like a private key/);
  assert.match(titokKeres('a.json', `"k": "${FAKE_TOKEN}"`)[0], /an API token/);
  assert.match(titokKeres('a.json', '"apiKey": "abcd1234efgh"')[0], /a secret-named field/);
  assert.deepEqual(titokKeres('pages/x.json', '{"title":"Jelszó-kezelés a gyakorlatban","body":"token alapú belépés"}'), []);
});

test('SN-03 a directory source: the snapshot written, the source untouched, editors.json absent; the store root found one level down', () => {
  const src = tar(ALAP);
  const gy = mkdtempSync(join(tmpdir(), 'sn-gy-'));
  try {
    const r = snapshot({ tar: src, gyoker: gy, sync: false, naplo: () => {} });
    assert.equal(r.be.length, 4);
    assert.ok(existsSync(join(gy, SNAPSHOT, 'content', 'pages', 'landing.hu.json')));
    assert.ok(!existsSync(join(gy, SNAPSHOT, 'content', 'editors.json')));
    assert.ok(!existsSync(join(gy, SNAPSHOT, 'content', 'pages-draft')));
    assert.equal(readFileSync(join(src, 'content', 'editors.json'), 'utf8'), HASH);
    const kulso = tar({ 'tar-main/content/pages/a.hu.json': '{}' });
    assert.equal(tarGyoker(kulso), join(kulso, 'tar-main'));
    rmSync(kulso, { recursive: true, force: true });
  } finally {
    rmSync(src, { recursive: true, force: true });
    rmSync(gy, { recursive: true, force: true });
  }
});

test('SN-04 a secret inside an allowed file refuses the whole snapshot, and nothing is written', () => {
  const src = tar({ ...ALAP, 'content/ceg.json': '{"nev":"x","smtpPassword":"x","token":"abcdefgh12345678"}' });
  const gy = mkdtempSync(join(tmpdir(), 'sn-gy-'));
  try {
    assert.throws(() => snapshot({ tar: src, gyoker: gy, sync: false, naplo: () => {} }), /ERROR S1 ceg\.json:1 looks like a secret-named field/);
    assert.ok(!existsSync(join(gy, SNAPSHOT)));
  } finally {
    rmSync(src, { recursive: true, force: true });
    rmSync(gy, { recursive: true, force: true });
  }
});

test('SN-05 a zip and a git repo are sources too; a symlink inside is never followed', () => {
  const src = tar(ALAP);
  if (process.platform !== 'win32') {
    symlinkSync('/etc/passwd', join(src, 'content', 'pages', 'kifele.hu.json'));
  }
  const zip = join(mkdtempSync(join(tmpdir(), 'sn-zip-')), 'tar.zip');
  if (process.platform === 'win32') {
    execFileSync(winTar(), ['-a', '-cf', zip, '.'], { cwd: src });
  } else {
    execFileSync('zip', ['-q', '-r', '-y', zip, '.'], { cwd: src });
  }
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: src });
  execFileSync('git', ['add', '-A'], { cwd: src });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-q', '-m', 'x'], { cwd: src });
  const gy = mkdtempSync(join(tmpdir(), 'sn-gy-'));
  try {
    const z = snapshot({ tar: zip, gyoker: gy, sync: false, naplo: () => {} });
    assert.deepEqual(z.be.sort(), ['ceg.json', 'nav.hu.json', 'pages/landing.hu.json', 'szabalyok/irany.json']);
    const g = snapshot({ tar: pathToFileURL(src).href, gyoker: gy, sync: false, naplo: () => {} });
    assert.equal(g.be.length, 4);
    assert.match(readFileSync(join(gy, SNAPSHOT, 'forras.json'), 'utf8'), /"forras": "git file:\/\/.* @ [0-9a-f]{7}"/);
  } finally {
    for (const d of [src, dirname(zip), gy]) rmSync(d, { recursive: true, force: true });
  }
});

test('SN-06 winTar resolves Windows System32 bsdtar so Git Bash GNU tar never shadows it', () => {
  const p = winTar({ SystemRoot: 'C:\\Windows' });
  assert.match(p, /System32[\\/]tar\.exe$/i);
  assert.notEqual(p, 'tar');
});
