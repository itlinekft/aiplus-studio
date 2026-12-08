/**
 * The throwaway self-installed site of the run and push tests (selfhost-design-recipe 5.1, 5.2): a code clone with its
 * bare `origin` (`dev` and `main` on one commit), a content checkout with its bare remote, and the small acts a run and
 * a person do on them. Invented content only; core block types only, so it runs in every site's tree.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { allowFor } from '../../src/lib/blocks/templates.ts';
import { publishedState } from './content-paths.mjs';
import { recordAnswer, treeHash } from './compare.mjs';
import { commitContent, writeDrafts } from './drafts.mjs';
import { recordSnapshot, startRun } from './run.mjs';

export const HU = ['hu'];
export const GLOBALS = 'src/tenant/layout/styles/globals.css';
export const CODE = {
  '.gitignore': '.set/\nnode_modules/\n',
  'src/tenant/tema.ts': "export const blockTypes = ['tenant-old'];\n",
  'src/tenant/brand.css': ':root { --brand: #114477; }\n',
  [GLOBALS]: '@import "../../brand.css";\n\nbody { color: black; }\n',
  'src/tenant/layout/components/Header.tsx': 'export const Header = () => null; // the old header\n',
  'src/tenant/layout/components/blocks/berloBlocks.tsx': "export const renderers = { 'tenant-old': null };\n",
};

export const page = (path, sentence, extra = {}) => ({
  path,
  template: 'l2-solution',
  allow: [...allowFor('l2-solution')],
  seo: { title: 'Próba lap', description: 'Egy próba lap leírása.' },
  blocks: [{ id: 'b0', type: 'solution-faq', props: { items: [{ key: 'k', q: 'Mikor jöttök?', a: sentence }] } }],
  ...extra,
});

export function put(root, path, value) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
}
export const text = (root, path) => readFileSync(join(root, path), 'utf8');

export function gitIn(dir) {
  return (...args) => {
    const r = spawnSync('git', ['-C', dir, '-c', 'user.name=Teszt', '-c', 'user.email=teszt@pelda.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args[0]} exit ${r.status}: ${r.stderr.slice(0, 300)}`);
    return r.stdout.trim();
  };
}

function repo(dir, files, branches) {
  const bare = `${dir}.git`;
  spawnSync('git', ['init', '--quiet', '--bare', '-b', 'main', bare]);
  mkdirSync(dir, { recursive: true });
  const git = gitIn(dir);
  git('init', '--quiet', '-b', 'main');
  for (const [k, v] of [['user.name', 'Teszt'], ['user.email', 'teszt@pelda.invalid'], ['commit.gpgsign', 'false']]) git('config', k, v);
  for (const [path, value] of Object.entries(files)) put(dir, path, value);
  git('add', '-A');
  git('commit', '--quiet', '-m', 'seed');
  git('remote', 'add', 'origin', bare);
  for (const b of branches) git('push', '--quiet', 'origin', `HEAD:refs/heads/${b}`);
  git('fetch', '--quiet', 'origin');
  return git;
}

/** A site: `{ root, git, checkout, cgit, contentRoot, remote(branch), deps }`. */
export function site({ check = true, liveTypes = ['tenant-old'] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'design-run-'));
  const root = join(dir, 'site');
  const checkout = join(dir, 'content-co');
  const git = repo(root, CODE, ['main', 'dev']);
  const cgit = repo(checkout, {
    'content/pages/index.hu.json': page('index', 'Hétfőn jövünk.'),
    'content/nav.hu.json': { entries: [{ href: '/', label: 'Kezdőlap', order: 1 }] },
    'content/ceg.json': { v: 1, nev: 'Próba Kft.' },
  }, ['main']);
  const state = { check, types: true, live: null };
  return {
    dir, root, git, checkout, cgit, contentRoot: join(checkout, 'content'), state,
    remote: (branch) => spawnSync('git', ['-C', `${root}.git`, 'rev-parse', `refs/heads/${branch}`], { encoding: 'utf8' }).stdout.trim(),
    deps: { check: async () => state.check, typecheck: async () => state.types, liveTypes: async () => liveTypes, liveCommit: async (commit) => state.live === commit },
  };
}

/** Starts a run on a site and lays its drafts: a changed page, a new page, a menu proposal. */
export async function started(s, route = 'vercel') {
  const { runDir, record } = await startRun({ root: s.root, route, site: 'https://proba.example', deps: s.deps, now: new Date('2026-12-08T10:00:00Z') });
  put(join(runDir, 'drafts'), 'pages-draft/index.hu.json', page('index', 'Kedden jövünk.'));
  put(join(runDir, 'drafts'), 'pages-draft/uj.hu.json', page('uj', 'Ez egy új lap.'));
  put(join(runDir, 'drafts'), 'design/menu-javaslat.hu.json', { entries: [{ href: '/', label: 'Kezdőlap', order: 1 }, { href: '/uj', label: 'Új lap', order: 2 }] });
  put(join(runDir, 'source'), 'screens.json', { v: 1, screens: [{ file: 'screen-01.html' }] });
  return { runDir, record };
}

/** The run's code: a new block type with its block files, and look files changed and created. Returns the commit. */
export function build(s) {
  put(s.root, 'src/tenant/tema.ts', "export const blockTypes = ['tenant-old', 'tenant-gallery'];\n");
  put(s.root, 'src/tenant/layout/components/blocks/berloBlocks.tsx', "import { Gallery } from './kitBlocks';\nexport const renderers = { 'tenant-old': null, 'tenant-gallery': Gallery };\n");
  put(s.root, 'src/tenant/layout/components/blocks/kitBlocks.tsx', "import '../../styles/gallery-look.css';\nexport const Gallery = () => null;\n");
  put(s.root, 'src/tenant/layout/styles/kit.css', '.tenant-gallery { display: grid; gap: 12px; }\n');
  put(s.root, 'src/tenant/layout/styles/gallery-look.css', '.tenant-gallery img { border-radius: 8px; }\n');
  put(s.root, GLOBALS, '@import "../../brand.css";\n\n/* The block kit\'s base look. */\n@import "./kit.css";\n\nbody { color: darkgreen; }\n');
  put(s.root, 'src/tenant/brand.css', ':root { --brand: #225533; }\n');
  put(s.root, 'src/tenant/layout/components/Header.tsx', 'export const Header = () => null; // the new header\n');
  put(s.root, 'src/tenant/layout/components/Hero.tsx', 'export const Hero = () => null;\n');
  s.git('add', '-A');
  s.git('commit', '--quiet', '-m', 'design: the new look');
  return s.git('rev-parse', 'HEAD');
}

/** A recorded pass for `commit`: a one-page sheet at both widths, and the person's yes on it. */
export function passed(s, runDir, commit) {
  const row = (width) => ({ key: `page:/@${width}`, number: 1, width, kind: 'page', path: '/', findings: [], fingerprint: 'none', print: 'p1' });
  const sheet = { id: `sheet-${commit.slice(0, 8)}`, inputs: { commit, drafts: treeHash(join(runDir, 'drafts')), publishedState: publishedState(s.contentRoot), pairs: 'x', source: 'y' } };
  put(join(runDir, 'compare'), 'round-1/summary.json', { round: 1, widths: [1440, 390], runs: ['carry', 'look'], sheet, rows: [row(1440), row(390)] });
  put(join(runDir, 'compare'), 'current.json', { v: 1, round: 1, dir: 'round-1' });
  return recordAnswer({ runDir, sheet: sheet.id, page: 1, answer: 'yes', words: 'igen, jó így' }).verdict;
}

/** The snapshot, then the content write and its commit, as the skill does them in this order. */
export async function contentWritten(s, runDir) {
  recordSnapshot({ runDir, contentRoot: s.contentRoot, id: 'snap-1' });
  const r = writeDrafts({ runDir, contentRoot: s.contentRoot, expectState: publishedState(s.contentRoot), siteLocales: HU });
  return commitContent(s.checkout, 'content', r.written, 'design: drafts');
}

/** What the person's publish button does to one page: the draft becomes the served page. */
export function publish(s, base) {
  const draft = JSON.parse(text(s.contentRoot, `pages-draft/${base}.hu.json`));
  put(s.contentRoot, `pages/${base}.hu.json`, draft);
  rmSync(join(s.contentRoot, 'pages-draft', `${base}.hu.json`));
  s.cgit('add', '-A');
  s.cgit('commit', '--quiet', '-m', `studio: ${base} published`);
}

/**
 * What the Studio does meanwhile: from another clone of the content repository the person publishes a new text of one
 * page, and it reaches the content remote. The run's own checkout is now behind.
 */
export function studioPublishes(s, base, sentence) {
  const other = mkdtempSync(join(s.dir, 'studio-'));
  spawnSync('git', ['clone', '--quiet', `${s.checkout}.git`, other]);
  const git = gitIn(other);
  put(join(other, 'content'), `pages/${base}.hu.json`, page(base, sentence));
  git('add', '-A');
  git('commit', '--quiet', '-m', `studio: ${base} published`);
  git('push', '--quiet', 'origin', 'HEAD:refs/heads/main');
  return git('rev-parse', 'HEAD');
}
