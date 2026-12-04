// selfhost-update-path D2, D3: the one core rule, the core comparison, and the warning check built on them. Invented
// ownership data and throwaway git repositories only; no test reads this tree's own tenant files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { compareReleases, coreEdits, ownership, releaseInUse } from './core-files.mjs';
import { report } from '../check-core-edits.mjs';

const DATA = {
  mag: ['src/lib/**', 'src/app/[locale]/{layout,page}.tsx'],
  magEgyeb: ['package.json', 'scripts/{check-a,check-b}.mjs'],
  berlo: ['src/tenant/**', 'src/app/[locale]/(berlo)/**'],
  kivetMag: [{ glob: 'src/lib/**/*.berlo.test.ts', indok: 'invented' }],
  generaltFajlok: ['src/lib/x.generated.json'],
};

test('ownership: core minus the carve-outs, the generated files and package.json; tenant from its own list', () => {
  const o = ownership(DATA);
  assert.equal(o.isCore('src/lib/a/b.ts'), true);
  assert.equal(o.isCore('src/app/[locale]/page.tsx'), true);
  assert.equal(o.isCore('scripts/check-b.mjs'), true);
  assert.equal(o.isCore('scripts/check-c.mjs'), false);
  assert.equal(o.isCore('src/lib/a/b.berlo.test.ts'), false, 'kivetMag');
  assert.equal(o.isCore('src/lib/x.generated.json'), false, 'a generated file');
  assert.equal(o.isCore('package.json'), false, 'each site adds its own dependencies');
  assert.equal(o.isTenant('src/tenant/layout/Landing.tsx'), true);
  assert.equal(o.isTenant('src/app/[locale]/(berlo)/ajanlat/page.tsx'), true);
  assert.equal(o.isTenant('src/lib/a.ts'), false);
  assert.deepEqual(o.generated, ['src/lib/x.generated.json']);
});

test('ownership: the English ownership.json shape reads the same as the legacy one (english-public-names D5)', () => {
  const english = {
    core: DATA.mag,
    coreOther: DATA.magEgyeb,
    tenant: ['src/tenant/**', 'src/app/[locale]/(tenant)/**'],
    coreExceptions: [{ glob: 'src/lib/**/*.berlo.test.ts', reason: 'invented' }],
    generatedFiles: DATA.generaltFajlok,
  };
  const o = ownership(english);
  assert.equal(o.isCore('src/lib/a/b.ts'), true);
  assert.equal(o.isCore('src/lib/a/b.berlo.test.ts'), false, 'coreExceptions');
  assert.equal(o.isTenant('src/app/[locale]/(tenant)/ajanlat/page.tsx'), true);
  assert.deepEqual(o.generated, ['src/lib/x.generated.json']);
});

test('ownership: the pre-v0.14 tenant homes count as the tenant\'s, never as core (english-public-names D12)', () => {
  const o = ownership({ core: ['src/lib/**'], coreOther: ['scripts/berlo/**'], tenant: ['src/tenant/**'] });
  for (const f of ['messages/berlo/hu.json', 'src/app/[locale]/(berlo)/a/page.tsx', 'src/app/api/berlo/x/route.ts', 'scripts/berlo/kapuk/k.mjs', 'plugin-berlo/skills/s/SKILL.md', 'docs/bovitesi-pontok.md']) {
    assert.equal(o.isTenant(f), true, f);
    assert.equal(o.isCore(f), false, f);
  }
  assert.equal(o.isCore('scripts/berlo/init.mjs'), true, 'the core scripts folder stays core');
});

test('ownership(root) reads ownership.json first, then the legacy tulajdon.json', () => {
  const root = mkdtempSync(join(tmpdir(), 'core-files-own-'));
  try {
    put(root, 'tulajdon.json', JSON.stringify({ mag: ['legacy/**'] }));
    assert.equal(ownership(root).isCore('legacy/a.ts'), true);
    put(root, 'ownership.json', JSON.stringify({ core: ['english/**'] }));
    assert.equal(ownership(root).isCore('english/a.ts'), true);
    assert.equal(ownership(root).isCore('legacy/a.ts'), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('compareReleases orders numerically', () => {
  assert.deepEqual(['v0.13.30', 'v0.13.3', 'v0.2.0', 'v1.0.0'].sort(compareReleases), ['v0.2.0', 'v0.13.3', 'v0.13.30', 'v1.0.0']);
});

const ID = ['-c', 'user.name=Pelda', '-c', 'user.email=pelda@pelda.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false'];
const sh = (cwd, ...args) => execFileSync('git', [...ID, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const put = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const gitIn = (root) => async (args) => {
  try {
    return { code: 0, stdout: execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    return { code: e.status ?? 1, stdout: String(e.stdout ?? '') };
  }
};

function repo() {
  const root = mkdtempSync(join(tmpdir(), 'core-files-'));
  sh(root, 'init', '-q', '-b', 'main');
  put(root, 'tulajdon.json', JSON.stringify(DATA));
  put(root, 'src/lib/a.ts', 'a\n');
  put(root, 'src/lib/b.ts', 'b\n');
  put(root, 'src/tenant/t.ts', 't\n');
  put(root, 'package.json', '{}\n');
  sh(root, 'add', '-A');
  sh(root, 'commit', '-q', '-m', 'release');
  sh(root, 'tag', '-a', 'v1.0.0', '-m', 'release');
  return root;
}

test('coreEdits: an edited, a deleted and an untracked added core file; tenant and package.json changes are not core', async (t) => {
  const root = repo();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  put(root, 'src/lib/a.ts', 'a mine\n');
  rmSync(join(root, 'src/lib/b.ts'));
  put(root, 'src/lib/new.ts', 'new\n');
  put(root, 'src/tenant/t.ts', 't mine\n');
  put(root, 'package.json', '{"dependencies":{}}\n');
  const edits = await coreEdits(gitIn(root), 'v1.0.0', ownership(DATA).isCore);
  assert.deepEqual(edits, [
    { file: 'src/lib/a.ts', kind: 'edited' },
    { file: 'src/lib/b.ts', kind: 'deleted' },
    { file: 'src/lib/new.ts', kind: 'added' },
  ]);
  assert.equal(await releaseInUse(gitIn(root)), 'v1.0.0');
});

test('check:core-edits warns per file and never fails; it is silent on a clean core and skips the source repository', async (t) => {
  const root = repo();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const clean = await report(root, gitIn(root));
  assert.equal(clean.length, 1);
  assert.match(clean[0], /OK no core file differs from v1\.0\.0/);
  put(root, 'src/lib/a.ts', 'a mine\n');
  const warned = await report(root, gitIn(root));
  assert.match(warned[0], /WARN src\/lib\/a\.ts: edited since v1\.0\.0 .*extension home/);
  assert.match(warned[warned.length - 1], /never fails/);
  put(root, 'services/provisioner/package.json', '{}\n');
  assert.match((await report(root, gitIn(root)))[0], /INFO source repository, skipped/);
});

test('check:core-edits with no release tag or no git says so and does not throw', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'core-files-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  put(root, 'tulajdon.json', JSON.stringify(DATA));
  const lines = await report(root, gitIn(root));
  assert.match(lines[0], /INFO no merged release tag/);
  const out = execFileSync(process.execPath, [join(import.meta.dirname, '..', 'check-core-edits.mjs')], { encoding: 'utf8' });
  assert.match(out, /check:core-edits/);
});
