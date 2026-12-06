/**
 * Tests of `npm run tenant:migrate-names` (english-public-names 4.1–4.4). The `MN-xx` ids are what a reader greps for.
 *
 * The tree tests copy this repo's files (without `services/`, so the copy is a tenant tree, not the source repo) into a
 * temp git repo, turn the tenant part into the OLD layout (a fixture: an old manifest, the old homes, the old API
 * imports, old `.gitattributes` lines), and run the tree's own migration and gates on it. Two states: before the
 * v0.14 merge (old paths only) and after it (the tenant's old files beside the release's new samples).
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

import {
  MIRROR_MANIFEST,
  TABLE,
  TENANT_PATHS,
  declaredOldNames,
  linkedPaths,
  mapApiPath,
  oldPathPresent,
  rewriteDeclaredLiterals,
  rewriteGitattributes,
  rewriteLiteral,
  rewritePrefixTests,
  rewriteReferences,
  scopeFiles,
} from './migrate-names.mjs';

const SRC = resolve(import.meta.dirname, '..', '..');
// The fixture is built from this tree's own files, so it holds only where the tree is the core preset: a tenant tree's
// own src/tenant and messages differ, and the rollout gate runs the unit tests there (measured 2026-12-03: MN-10 and
// MN-11 red in three tenant trees after a clean merge and `tenant:migrate-names`).
const CORE_TREE = /\bid:\s*["']pelda["']/.test(readFileSync(join(SRC, 'src/tenant/identity.ts'), 'utf8'));
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }).trim();
const run = (cwd, script, ...args) => spawnSync(process.execPath, ['--experimental-strip-types', join(cwd, script), ...args], { cwd, encoding: 'utf8' });

// ── unit ───────────────────────────────────────────────────────────────────────────────────────

test('MN-01 the tenant path rows: every new path is in the ownership file’s tenant list; the core rows are not moved', () => {
  const own = JSON.parse(readFileSync(join(SRC, 'ownership.json'), 'utf8'));
  const tenant = own.tenant.map((g) => g.replace(/\/\*\*$/, ''));
  for (const { new: neu } of TENANT_PATHS) assert.ok(tenant.some((t) => neu === t || neu.startsWith(`${t}/`)), `${neu} is not tenant-owned`);
  assert.ok(!TENANT_PATHS.some((p) => p.old.startsWith('src/lib/') || p.old === 'tulajdon.json'));
  assert.equal(mapApiPath('src/lib/berlo-api'), 'src/lib/tenant-api');
  assert.equal(mapApiPath('src/lib/berlo-api/kapu.ts'), 'src/lib/tenant-api/gate.ts');
  assert.equal(mapApiPath('src/lib/berlo-api/kozos'), 'src/lib/tenant-api/shared');
  assert.equal(mapApiPath('src/lib/berlo-api/komponens/KapcsolatUrlap'), 'src/lib/tenant-api/components/ContactForm');
  assert.equal(mapApiPath('src/lib/other'), null);
});

test('MN-02 the manifest scan: keys, item fields, shorthand keys and path values move; descriptions and other strings stay', () => {
  const src = `import type { BerloBovitmenyek } from '../lib/tenant-szerzodes.ts';
export const bovitmenyek = {
  // a comment with blokkTipusok: and 'src/app/(berlo)/x'
  blokkTipusok: [{ tipus: 'berlo-galeria', cimke: 'Gallery', sablonok: ['l1-landing'] }],
  "sablonok": [{ "kulcs": "berlo-kampany", "cimke": "Campaign", "allow": ["berlo-galeria"] }],
  lapok: [{ ut: '/kamara', fajl: 'src/app/[locale]/(berlo)/kamara/page.tsx', leiras: 'src/app/(berlo) is named here' }],
  vegpontok: [{ ut: '/api/berlo/foglalas', fajl: 'src/app/api/berlo/foglalas/route.ts', leiras: 'x' }],
  kapuk: [{ nev: 'proba', fajl: 'scripts/berlo/kapuk/proba.mjs', leiras: 'x' }],
  skillek: [{ nev: 'video', leiras: 'x' }],
  segedek: [{ fajl: 'src/app/[locale]/(berlo)/_shared/**', leiras: 'x' }],
  integraciok,
  hosztok,
} satisfies BerloBovitmenyek;`;
  assert.deepEqual(declaredOldNames(src, ['bovitmenyek']).sort(), ['berlo-galeria', 'berlo-kampany']);
  const out = rewriteLiteral(src, ['bovitmenyek'], { all: true, paths: true });
  assert.match(out, /blockTypes: \[\{ type: 'berlo-galeria', label: 'Gallery', templates: \['l1-landing'\] \}\]/);
  assert.match(out, /"templates": \[\{ "key": "berlo-kampany", "label": "Campaign", "allow": \["berlo-galeria"\] \}\]/);
  assert.match(out, /pages: \[\{ path: '\/kamara', file: 'src\/app\/\[locale\]\/\(tenant\)\/kamara\/page\.tsx', description: 'src\/app\/\(berlo\) is named here' \}\]/);
  assert.match(out, /endpoints: \[\{ path: '\/api\/tenant\/foglalas', file: 'src\/app\/api\/tenant\/foglalas\/route\.ts'/);
  assert.match(out, /gates: \[\{ name: 'proba', file: 'scripts\/tenant-gates\/proba\.mjs'/);
  assert.match(out, /skills: \[\{ name: 'video', description: 'x' \}\]/);
  assert.match(out, /helpers: \[\{ file: 'src\/app\/\[locale\]\/\(tenant\)\/_shared\/\*\*'/);
  assert.match(out, /integrations: integraciok,\n {2}hosts: hosztok,/);
  assert.match(out, /a comment with blokkTipusok: and 'src\/app\/\(berlo\)\/x'/, 'a comment is not rewritten');
  assert.equal(rewriteLiteral(out, ['bovitmenyek'], { all: true, paths: true }), out, 'a second pass changes nothing');
});

test('MN-03 a theme literal: only blokkTipusok and its items move (JSON-quoted keys too); the rest of the theme stays', () => {
  const src = `export const tema: TemaAdat = {\n  tartalmiIranymutatas,\n  blokkTipusok: [\n  {\n    "tipus": "berlo-hero",\n    "cimke": "Hero",\n    "sablonok": ["l1-landing"]\n  }\n],\n  kepMintak: { 'berlo-hero': ['kep'] },\n};`;
  assert.deepEqual(declaredOldNames(src, ['tema']), ['berlo-hero']);
  const out = rewriteLiteral(src, ['tema'], { all: false, paths: false });
  assert.match(out, /blockTypes: \[\n {2}\{\n {4}"type": "berlo-hero",\n {4}"label": "Hero",\n {4}"templates": \["l1-landing"\]/);
  assert.match(out, /tartalmiIranymutatas,/);
  assert.match(out, /kepMintak: \{ 'berlo-hero'/);
});

test('MN-04 declared literals and prefix tests: whole literals only; an undeclared berlo- string stays', () => {
  const src = `const a = 'berlo-galeria'; const b = "berlo-galeria-x"; const c = \`berlo-galeria\`; const d = 'berlo-snapshot';
if (t.startsWith('berlo-')) {} const r = /^berlo-/; const s = 'xberlo-galeria';`;
  const out = rewritePrefixTests(rewriteDeclaredLiterals(src, ['berlo-galeria']));
  assert.match(out, /const a = 'tenant-galeria'; const b = "berlo-galeria-x"; const c = `tenant-galeria`; const d = 'berlo-snapshot';/);
  assert.match(out, /startsWith\('tenant-'\)/);
  assert.match(out, /\/\^tenant-\//);
  assert.match(out, /'xberlo-galeria'/);
});

test('MN-05 API references: alias, relative and new URL forms; the names each file takes, and only those', () => {
  const layout = `import { cegAdatok, type CegNezet, szukit as sz } from '@/lib/berlo-api';
import { cn } from '@/lib/berlo-api/kozos';
import Urlap, { type UrlapAdat } from '@/lib/berlo-api/komponens/KapcsolatUrlap';
const x = { cegAdatok: 1 }; // the object key shares the name: word-bounded, so it moves too (tsc catches a miss)
export const v: CegNezet = cegAdatok(); const meresKore = 'local'; sz('a'); x.cegAdatok;`;
  const out = rewriteReferences(layout, 'src/tenant/layout/A.tsx', 'src/tenant/layout/A.tsx');
  assert.match(out, /import \{ companyDetails, type CompanyView, toLocalized as sz \} from '@\/lib\/tenant-api';/);
  assert.match(out, /import \{ cn \} from '@\/lib\/tenant-api\/shared';/);
  assert.match(out, /import Urlap, \{ type ContactFormData \} from '@\/lib\/tenant-api\/components\/ContactForm';/);
  assert.match(out, /export const v: CompanyView = companyDetails\(\);/);
  assert.match(out, /const meresKore = 'local';/, 'a name the file did not import stays');
  assert.match(out, /x\.cegAdatok;/, 'a property access stays');
  const gate = `const { osszesBlokkTipus, urlFor } = await import(new URL('../../../src/lib/berlo-api/kapu.ts', import.meta.url).href);
osszesBlokkTipus(); import x from './helper.mjs';`;
  const g = rewriteReferences(gate, 'scripts/tenant-gates/a.mjs', 'scripts/berlo/kapuk/a.mjs');
  assert.match(g, /const \{ allBlockTypes, urlFor \} = await import\(new URL\('\.\.\/\.\.\/src\/lib\/tenant-api\/gate\.ts', import\.meta\.url\)\.href\);/);
  assert.match(g, /allBlockTypes\(\);/);
  assert.match(g, /from '\.\/helper\.mjs'/);
  const rel = `export { cegAdatok } from '../../lib/berlo-api/index.ts';\nimport * as api from '../../lib/berlo-api';\napi.osszesSablonKulcs();`;
  const r = rewriteReferences(rel, 'src/tenant/x/a.ts', 'src/tenant/x/a.ts');
  assert.match(r, /export \{ companyDetails as cegAdatok \} from '\.\.\/\.\.\/lib\/tenant-api\/index\.ts';/);
  assert.match(r, /from '\.\.\/\.\.\/lib\/tenant-api';\napi\.allTemplateKeys\(\);/);
  assert.equal(rewriteReferences(out, 'src/tenant/layout/A.tsx', 'src/tenant/layout/A.tsx'), out, 'a second pass changes nothing');
});

test('MN-06 .gitattributes: the old homes (escaped or not) name the new homes, a moved line already present is dropped', () => {
  const txt = '# head\nsrc/tenant/** merge=ours\nsrc/app/\\[locale\\]/(berlo)/** merge=ours\nsrc/app/[locale]/(berlo)/** merge=ours\nmessages/berlo/** merge=ours\nmessages/tenant/** merge=ours\ndocs/bovitesi-pontok.md merge=ours\n';
  const out = rewriteGitattributes(txt);
  assert.equal(out, '# head\nsrc/tenant/** merge=ours\nsrc/app/\\[locale\\]/(tenant)/** merge=ours\nmessages/tenant/** merge=ours\ndocs/extension-points.md merge=ours\n');
  assert.equal(rewriteGitattributes(out), out);
});

// ── the tree tests ─────────────────────────────────────────────────────────────────────────────

/** This repo's files (tracked and untracked, not ignored) without `services/` and `openspec/`, as a tenant tree. */
function copyRepo(dest) {
  const list = (...a) => execFileSync('git', ['ls-files', '-z', ...a], { cwd: SRC, encoding: 'utf8' }).split('\0').filter(Boolean);
  const indexed = new Set(list('--cached'));
  for (const f of new Set([...indexed, ...list('--others', '--exclude-standard')])) {
    if (f.startsWith('services/') || f.startsWith('openspec/')) continue;
    const from = join(SRC, f);
    let buf;
    try {
      // a file a sandbox masks (`.env*`) is not a regular file: its committed bytes stand in; an untracked one is skipped
      if (statSync(from).isFile()) buf = readFileSync(from);
      else if (indexed.has(f)) buf = execFileSync('git', ['show', `:${f}`], { cwd: SRC, stdio: ['ignore', 'pipe', 'ignore'] });
      else continue;
    } catch {
      continue; // deleted in the working tree
    }
    mkdirSync(dirname(join(dest, f)), { recursive: true });
    writeFileSync(join(dest, f), buf);
  }
  symlinkSync(realpathSync(join(SRC, 'node_modules')), join(dest, 'node_modules'));
}

const OLD_MANIFEST = `/** The tenant's own manifest (fixture, old layout). */
import type { BerloBovitmenyek } from '../lib/tenant-szerzodes.ts';
import { hosztok } from './hosztok.ts';
import { integraciok } from './integraciok.ts';

export const bovitmenyek = {
  blokkTipusok: [{ tipus: 'berlo-galeria', cimke: 'Gallery', sablonok: ['l1-landing'], renderelo: 'src/tenant/layout/components/blocks/berloBlocks.tsx' }],
  sablonok: [{ kulcs: 'berlo-kampany', cimke: 'Campaign', allow: ['solution-definition', 'berlo-galeria'] }],
  lapok: [{ ut: '/kamara', fajl: 'src/app/[locale]/(berlo)/kamara/page.tsx', leiras: 'The chamber campaign page.' }],
  vegpontok: [{ ut: '/api/berlo/foglalas', fajl: 'src/app/api/berlo/foglalas/route.ts', leiras: 'Forwards a booking.' }],
  kapuk: [{ nev: 'proba', fajl: 'scripts/berlo/kapuk/proba.mjs', leiras: 'Checks that the gallery is declared.' }],
  skillek: [],
  segedek: [],
  integraciok,
  hosztok,
} satisfies BerloBovitmenyek;
`;

const FIXTURE = {
  'src/tenant/bovitmenyek.ts': OLD_MANIFEST,
  'src/app/[locale]/(berlo)/kamara/page.tsx': `import Urlap, { type UrlapAdat } from '@/lib/berlo-api/komponens/KapcsolatUrlap';\n\nexport default function Page() {\n  const data: UrlapAdat | null = null;\n  return <Urlap data={data as never} />;\n}\n`,
  'src/app/api/berlo/foglalas/route.ts': `export async function POST() {\n  return new Response(null, { status: 204 });\n}\n`,
  'scripts/berlo/kapuk/proba.mjs': `const { osszesBlokkTipus } = await import(new URL('../../../src/lib/berlo-api/kapu.ts', import.meta.url).href);\nif (!osszesBlokkTipus().includes('berlo-galeria')) {\n  console.error('ERROR the gallery is not declared');\n  process.exit(1);\n}\n`,
  'src/tenant/layout/components/CegSor.tsx': `import { cegAdatok, type CegNezet } from '@/lib/berlo-api';\n\nconst MARK = 'berlo-snapshot';\nexport function CegSor(): string {\n  const c: CegNezet = cegAdatok();\n  return \`\${MARK} \${String(c)}\`;\n}\n`,
  'src/tenant/tartalmi-iranymutatas.ts': `export const tartalmiIranymutatas = { blokkok: { 'berlo-galeria': { title: { maxKarakter: 20 } } } };\n`,
  'content/fixture/galeria.json': `{"blocks":[{"type":"berlo-galeria","props":{}}],"template":"berlo-kampany","note":"berlo-kft"}\n`,
};

const NEW_HOME_LINE = (p) => `${p.replace(/[[\]]/g, '\\$&')}/** merge=ours`;

/**
 * The old-layout tenant tree, committed. `after`: the state after the v0.14 merge (the release's new samples beside the
 * tenant's kept old files; `.gitattributes` the new one with the tenant's old lines left in); else before it (old
 * paths only, the old `.gitattributes`).
 */
function tenantTree(after) {
  // the real path: the command's main guard compares `argv[1]` with its resolved module URL, so under a symlinked
  // temp folder it would run nothing and exit 0 (measured 2026-12-06: MN-12 red in a tree built under such a folder)
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'migrate-names-')));
  const tree = join(base, 'tree');
  const outside = join(base, 'outside');
  mkdirSync(outside);
  writeFileSync(join(outside, 'sentinel.txt'), 'untouched\n');
  copyRepo(tree);
  const w = (f, s) => {
    mkdirSync(dirname(join(tree, f)), { recursive: true });
    writeFileSync(join(tree, f), s);
  };
  // MN-10 is a self-hoster on the file backend (content/ is the store); MN-11 keeps the content mirror's manifest
  if (!after) rmSync(join(tree, MIRROR_MANIFEST), { force: true });
  for (const [f, s] of Object.entries(FIXTURE)) w(f, s);
  const lp = 'src/tenant/layout/components/blocks/LandingPage.tsx';
  w(lp, readFileSync(join(tree, lp), 'utf8').replaceAll("startsWith('tenant-')", "startsWith('berlo-')"));
  // the tenant's own catalogue, different from the sample
  for (const l of ['hu', 'en']) {
    const sample = JSON.parse(readFileSync(join(tree, `messages/tenant/${l}.json`), 'utf8'));
    w(`messages/berlo/${l}.json`, `${JSON.stringify({ ...sample, fixtureOwn: `own ${l}` }, null, 2)}\n`);
  }
  w('docs/bovitesi-pontok.md', '# the old page\n');
  // the folder homes (the manifest and the page are single files)
  const homes = TENANT_PATHS.filter((p) => !p.old.includes('.'));
  const attr = readFileSync(join(tree, '.gitattributes'), 'utf8');
  const oldLines = homes.map((p) => NEW_HOME_LINE(p.old)).concat('docs/bovitesi-pontok.md merge=ours');
  if (after) w('.gitattributes', `${attr}${oldLines.join('\n')}\n`);
  else {
    let t = attr;
    for (const p of homes) t = t.replace(`${NEW_HOME_LINE(p.new)}\n`, `${NEW_HOME_LINE(p.old)}\n`);
    w('.gitattributes', t.replace('docs/extension-points.md merge=ours', 'docs/bovitesi-pontok.md merge=ours'));
    for (const f of ['src/tenant/extensions.ts', 'messages/tenant/hu.json', 'messages/tenant/en.json', 'docs/extension-points.md']) rmSync(join(tree, f));
  }
  git(tree, 'init', '-q');
  writeFileSync(join(tree, '.git/info/exclude'), 'node_modules\n');
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'old layout');
  return { base, tree, outside, w, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

const ls = (d) => readdirSync(d, { recursive: true }).sort();

for (const after of [false, true]) {
  const state = after ? 'after the v0.14 merge (old tenant files beside the new samples)' : 'before the merge (old paths only)';
  test(`MN-1${after ? 1 : 0} the tree ${state}: migrated, gates green, second run a no-op, nothing outside written`, { timeout: 120_000, skip: CORE_TREE ? false : 'in a tenant tree the fixture cannot be built from the site\'s own files' }, () => {
    const t = tenantTree(after);
    try {
      const own = JSON.parse(readFileSync(join(t.tree, 'messages/berlo/hu.json'), 'utf8'));
      // unmigrated: EX0 stops check:extensions first; check:mag warns M18 on every old API spelling
      const ex0 = run(t.tree, 'scripts/berlo/bovitmenyek.mjs');
      assert.equal(ex0.status, 1);
      assert.match(ex0.stderr, /^ERROR EX0 \S+: this tree still uses the old \(Hungarian\) tenant names: run `npm run tenant:migrate-names`/);
      const magBefore = run(t.tree, 'scripts/check-mag.mjs');
      assert.match(magBefore.stderr, /WARN M18 src\/tenant\/layout\/components\/CegSor\.tsx → @\/lib\/berlo-api \(.*npm run tenant:migrate-names\)/);
      assert.match(magBefore.stderr, /WARN M18 src\/app\/\[locale\]\/\(berlo\)\/kamara\/page\.tsx → @\/lib\/berlo-api\/komponens\/KapcsolatUrlap/);
      assert.match(magBefore.stderr, /WARN M18 scripts\/berlo\/kapuk\/proba\.mjs → \.\.\/\.\.\/\.\.\/src\/lib\/berlo-api\/kapu\.ts/);
      assert.doesNotMatch(magBefore.stderr, /ERROR M15/, 'M15 lets the v0.14 compatibility path through (tenantApi.surface)');
      const srcStatus = git(SRC, 'status', '--porcelain');
      const outsideBefore = ls(t.base).filter((x) => !x.startsWith('tree'));

      const m = run(t.tree, 'scripts/berlo/migrate-names.mjs');
      assert.equal(m.status, 0, m.stderr);
      assert.match(m.stdout, /src\/tenant\/bovitmenyek\.ts → src\/tenant\/extensions\.ts/);
      assert.match(m.stdout, /docs\/extension-points\.md: regenerated/);
      if (after) assert.match(m.stdout, /messages\/berlo\/hu\.json → messages\/tenant\/hu\.json \(the tenant's file replaces the release's sample\)/);
      assert.equal(oldPathPresent(t.tree), null);
      const r = (f) => readFileSync(join(t.tree, f), 'utf8');

      const man = r('src/tenant/extensions.ts');
      assert.match(man, /import type \{ TenantExtensions \} from '\.\.\/lib\/tenant-szerzodes\.ts';/);
      assert.match(man, /export const extensions = \{/);
      assert.match(man, /blockTypes: \[\{ type: 'tenant-galeria', label: 'Gallery', templates: \['l1-landing'\], renderer: /);
      assert.match(man, /templates: \[\{ key: 'tenant-kampany', label: 'Campaign', allow: \['solution-definition', 'tenant-galeria'\] \}\]/);
      assert.match(man, /pages: \[\{ path: '\/kamara', file: 'src\/app\/\[locale\]\/\(tenant\)\/kamara\/page\.tsx'/);
      assert.match(man, /endpoints: \[\{ path: '\/api\/tenant\/foglalas', file: 'src\/app\/api\/tenant\/foglalas\/route\.ts'/);
      assert.match(man, /gates: \[\{ name: 'proba', file: 'scripts\/tenant-gates\/proba\.mjs'/);
      assert.match(man, /integrations: integraciok,\n {2}hosts: hosztok,\n\} satisfies TenantExtensions;/);
      assert.match(r('src/tenant/layout/components/blocks/LandingPage.tsx'), /startsWith\('tenant-'\)/);
      assert.doesNotMatch(r('src/tenant/layout/components/blocks/LandingPage.tsx'), /berlo-/);
      const ceg = r('src/tenant/layout/components/CegSor.tsx');
      assert.match(ceg, /import \{ companyDetails, type CompanyView \} from '@\/lib\/tenant-api';/);
      assert.match(ceg, /const c: CompanyView = companyDetails\(\);/);
      assert.match(ceg, /'berlo-snapshot'/, 'an undeclared berlo- string stays');
      const gate = r('scripts/tenant-gates/proba.mjs');
      assert.match(gate, /const \{ allBlockTypes \} = await import\(new URL\('\.\.\/\.\.\/src\/lib\/tenant-api\/gate\.ts', import\.meta\.url\)\.href\);/);
      assert.match(gate, /includes\('tenant-galeria'\)/);
      assert.match(r('src/app/[locale]/(tenant)/kamara/page.tsx'), /import Urlap, \{ type ContactFormData \} from '@\/lib\/tenant-api\/components\/ContactForm';/);
      assert.ok(existsSync(join(t.tree, 'src/app/api/tenant/foglalas/route.ts')));
      assert.match(r('src/tenant/tartalmi-iranymutatas.ts'), /'tenant-galeria'/);
      // the file backend rewrites the store's documents; a mirror stays as synced (the store is read through D4)
      assert.equal(r('content/fixture/galeria.json'), after ? FIXTURE['content/fixture/galeria.json'] : '{"blocks":[{"type":"tenant-galeria","props":{}}],"template":"tenant-kampany","note":"berlo-kft"}\n');
      assert.deepEqual(JSON.parse(r('messages/tenant/hu.json')), own, 'the tenant’s catalogue wins over the sample');
      const attr = r('.gitattributes');
      assert.doesNotMatch(attr, /berlo\)|messages\/berlo|scripts\/berlo|plugin-berlo|bovitesi/);
      for (const line of ['src/app/\\[locale\\]/(tenant)/** merge=ours', 'scripts/tenant-gates/** merge=ours', 'docs/extension-points.md merge=ours']) assert.ok(attr.includes(`${line}\n`), line);
      const attrLines = attr.split('\n').filter((x) => x && !x.startsWith('#'));
      assert.equal(new Set(attrLines).size, attrLines.length, 'no duplicate line');

      // the gates on the migrated tree
      const ex = run(t.tree, 'scripts/berlo/bovitmenyek.mjs');
      assert.equal(ex.status, 0, ex.stderr + ex.stdout);
      assert.match(ex.stdout, /1 block type\(s\), 1 template\(s\), 1 page\(s\), 1 endpoint\(s\), 1 gate\(s\)/);
      const mag = run(t.tree, 'scripts/check-mag.mjs');
      assert.equal(mag.status, 0, mag.stderr + mag.stdout);
      assert.doesNotMatch(mag.stderr, /M18|M6/);

      // nothing outside the tree
      assert.equal(git(SRC, 'status', '--porcelain'), srcStatus);
      assert.deepEqual(ls(t.base).filter((x) => !x.startsWith('tree')), outsideBefore);
      assert.equal(readFileSync(join(t.outside, 'sentinel.txt'), 'utf8'), 'untouched\n');

      // a second run changes nothing
      git(t.tree, 'add', '-A');
      git(t.tree, 'commit', '-q', '-m', 'migrated');
      const again = run(t.tree, 'scripts/berlo/migrate-names.mjs');
      assert.equal(again.status, 0, again.stderr);
      assert.match(again.stdout, /already uses the English names: nothing changed/);
      assert.equal(git(t.tree, 'status', '--porcelain'), '');
    } finally {
      t.cleanup();
    }
  });
}

test('MN-15 content/ is rewritten only where it is the store: a tree with the mirror manifest leaves it alone', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'mn15-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '-q');
  for (const [f, text] of [['src/tenant/tema.ts', 'export const tema = {};\n'], ['content/pages/a.hu.json', '{"blocks":[]}\n']]) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), text);
  }
  git(root, 'add', '-A');
  assert.deepEqual(scopeFiles(root).sort(), ['content/pages/a.hu.json', 'src/tenant/tema.ts'], 'file backend: content/ is the store');
  mkdirSync(dirname(join(root, MIRROR_MANIFEST)), { recursive: true });
  writeFileSync(join(root, MIRROR_MANIFEST), '{"files":{}}\n');
  assert.deepEqual(scopeFiles(root), ['src/tenant/tema.ts'], 'mirror: content/ is a copy the next sync refreshes');
});

test('MN-16 a tracked symbolic link in the tenant files is refused before anything changes, and never followed', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'mn16-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const outside = join(base, 'outside.txt');
  writeFileSync(outside, 'INVENTED-OPERATOR-SECRET\n');
  const root = join(base, 'tree');
  mkdirSync(join(root, 'messages', 'berlo'), { recursive: true });
  mkdirSync(join(root, 'messages', 'tenant'), { recursive: true });
  symlinkSync(outside, join(root, 'messages', 'berlo', 'hu.json'));
  writeFileSync(join(root, 'messages', 'tenant', 'hu.json'), '{}\n');
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'linked old path');
  assert.deepEqual(linkedPaths(root), ['messages/berlo/hu.json']);
  assert.equal(oldPathPresent(root), 'messages/berlo', 'the gate still sees the old layout, without following the link');
  const r = spawnSync(process.execPath, ['--experimental-strip-types', join(SRC, 'scripts', 'berlo', 'migrate-names.mjs'), '--gyoker', root], { encoding: 'utf8' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /messages\/berlo\/hu\.json is a symbolic link, and this command does not follow links, so nothing was changed\. Way out: replace the link with a regular file/);
  assert.doesNotMatch(r.stderr + r.stdout, /INVENTED-OPERATOR-SECRET/);
  assert.equal(readFileSync(join(root, 'messages', 'tenant', 'hu.json'), 'utf8'), '{}\n', 'the tenant file kept its own bytes');
  assert.equal(git(root, 'status', '--porcelain'), '', 'nothing changed');
});

test('MN-17 a link on a parent of a new home, or on .gitattributes, is refused before anything changes; nothing at the link target changes', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'mn17-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const cases = [
    // the overwrite case: the target already holds the file the move would write
    { name: 'overwrite', files: { 'plugin-berlo/skills/demo/SKILL.md': 'TENANT-CHOSEN\n' }, target: { 'skills/demo/SKILL.md': 'OPERATOR-ORIGINAL\n' }, link: 'plugin-tenant', expect: 'plugin-tenant' },
    // the move case: nothing at the target yet
    { name: 'move', files: { 'plugin-berlo/skills/fresh/SKILL.md': 'TENANT-CHOSEN\n' }, target: {}, link: 'plugin-tenant', expect: 'plugin-tenant' },
    // a linked .gitattributes holding an old home's line
    { name: 'attributes', files: { 'messages/berlo/hu.json': '{}\n' }, target: { 'attr': 'messages/berlo/** merge=ours\n' }, link: '.gitattributes', linkTo: 'attr', expect: '.gitattributes' },
  ];
  for (const c of cases) {
    const outside = join(base, `${c.name}-outside`);
    const root = join(base, `${c.name}-tree`);
    mkdirSync(outside, { recursive: true });
    for (const [f, text] of Object.entries(c.target)) {
      mkdirSync(dirname(join(outside, f)), { recursive: true });
      writeFileSync(join(outside, f), text);
    }
    for (const [f, text] of Object.entries(c.files)) {
      mkdirSync(dirname(join(root, f)), { recursive: true });
      writeFileSync(join(root, f), text);
    }
    symlinkSync(c.linkTo ? join(outside, c.linkTo) : outside, join(root, c.link));
    git(root, 'init', '-q');
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', c.name);
    assert.deepEqual(linkedPaths(root), [c.expect], c.name);
    const r = spawnSync(process.execPath, ['--experimental-strip-types', join(SRC, 'scripts', 'berlo', 'migrate-names.mjs'), '--gyoker', root], { encoding: 'utf8' });
    assert.equal(r.status, 1, `${c.name}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, new RegExp(`${c.expect.replace('.', '\\.')} is a symbolic link, and this command does not follow links, so nothing was changed`), c.name);
    assert.equal(git(root, 'status', '--porcelain'), '', `${c.name}: nothing changed in the tree`);
    const after = Object.fromEntries(readdirSync(outside, { recursive: true }).filter((f) => statSync(join(outside, f)).isFile()).map((f) => [f, readFileSync(join(outside, f), 'utf8')]));
    assert.deepEqual(after, c.target, `${c.name}: nothing changed at the link target`);
  }
});

test('MN-12 a dirty tree is refused: nothing changes, and the sentence names git status', { timeout: 60_000 }, () => {
  const t = tenantTree(false);
  try {
    t.w('src/tenant/uncommitted.ts', 'export const x = 1;\n');
    const m = run(t.tree, 'scripts/berlo/migrate-names.mjs');
    assert.equal(m.status, 1);
    assert.match(m.stderr, /uncommitted changes, so nothing was changed\. Way out: commit or stash what `git status` lists, then run npm run tenant:migrate-names again\./);
    assert.ok(existsSync(join(t.tree, 'src/tenant/bovitmenyek.ts')));
    assert.equal(git(t.tree, 'status', '--porcelain'), '?? src/tenant/uncommitted.ts');
  } finally {
    t.cleanup();
  }
});

test('MN-13 EX0 on a bare unmigrated tree: one fixed sentence, exit 1, before the core reader is imported', () => {
  const d = mkdtempSync(join(tmpdir(), 'ex0-'));
  try {
    // no core files at all: had the gate imported the reader, it would fail with a module error instead
    mkdirSync(join(d, 'src/tenant'), { recursive: true });
    writeFileSync(join(d, 'src/tenant/bovitmenyek.ts'), 'export const bovitmenyek = {};\n');
    const r = spawnSync(process.execPath, ['--experimental-strip-types', join(SRC, 'scripts/berlo/bovitmenyek.mjs'), '--gyoker', d], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.equal(r.stderr.trim(), 'ERROR EX0 src/tenant/bovitmenyek.ts: this tree still uses the old (Hungarian) tenant names: run `npm run tenant:migrate-names`, review and commit its changes, then run this gate again');
    assert.doesNotMatch(r.stderr, /bovitmenyek = \{\}/, 'the file content is never echoed');
    // an empty old home (left by hand) is not a finding; a file in it is
    rmSync(join(d, 'src/tenant/bovitmenyek.ts'));
    mkdirSync(join(d, 'scripts/berlo/kapuk'), { recursive: true });
    assert.equal(oldPathPresent(d), null);
    writeFileSync(join(d, 'scripts/berlo/kapuk/a.mjs'), '');
    assert.equal(oldPathPresent(d), 'scripts/berlo/kapuk');
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('MN-14 the table drives the command: every API name row and every manifest key is applied', () => {
  for (const [old, neu] of Object.entries(TABLE.apiNames.values)) {
    const out = rewriteReferences(`import { ${old} } from '@/lib/berlo-api';\n${old};`, 'src/tenant/a.ts', 'src/tenant/a.ts');
    assert.equal(out, `import { ${neu} } from '@/lib/tenant-api';\n${neu};`);
  }
  const keys = Object.keys(TABLE.manifest.keys).map((k) => `${k}: []`).join(', ');
  const out = rewriteLiteral(`export const bovitmenyek = { ${keys} };`, ['bovitmenyek'], { all: true, paths: false });
  assert.equal(out, `export const bovitmenyek = { ${Object.values(TABLE.manifest.keys).map((k) => `${k}: []`).join(', ')} };`);
});
