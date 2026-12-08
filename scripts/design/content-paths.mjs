/**
 * The closed content path lists of the design recipe (selfhost-design-recipe D3, D4). One place, so the preview copy,
 * the content writer and the published-state fingerprint cannot drift apart.
 *
 * Every path here is relative to the CONTENT ROOT (the folder the content store reads, `content/` in the content
 * repository), with `/` separators. A path is checked as a whole string against a closed pattern: there is no prefix
 * test, so `pages/../editors.json` or `pages/a/b.json` never matches.
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** A page file's base name: the page path with `/` written as `__` (`src/lib/blocks/document-key.ts`). */
const BASE = '[a-z0-9]+(?:[-_]+[a-z0-9]+)*';
const LOCALE = '[a-z]{2}';
const re = (body) => new RegExp(`^${body}$`);

/**
 * What the public render reads (measured, `docs/beta/selfhost-design-spike.md` §1.1), and nothing else: the preview
 * copies exactly these. Never `editors.json`, `studio/`, form or subscriber data, drafts or proposals.
 * `sarokkartyak/` holds the corner-card documents a page may name; the measured site had none.
 */
export const PUBLIC_CONTENT = Object.freeze([
  re(`pages/${BASE}\\.${LOCALE}\\.json`),
  re(`pages-archive/${BASE}\\.${LOCALE}(?:\\.draft)?\\.json`),
  re(`articles/${BASE}(?:\\.${LOCALE})?\\.json`),
  re(`sarokkartyak/${BASE}\\.${LOCALE}\\.json`),
  re(`nav\\.${LOCALE}\\.json`),
  re(`oldal-keret\\.${LOCALE}\\.json`),
  /^oldal\.json$/,
  /^ceg\.json$/,
  /^integrations\.json$/,
  /^kereso\.json$/,
  /^sarokkartya\.json$/,
]);

export const isPublicContentPath = (path) => PUBLIC_CONTENT.some((r) => r.test(path));

/** The kinds of the write list (design D3), each with the one pattern its target must match. */
export const WRITE_LIST = Object.freeze({
  'page-draft': re(`pages-draft/(${BASE})\\.(${LOCALE})\\.json`),
  /** Only as the hidden copy of a NEW page; the writer never takes it as an input and never writes over one. */
  'hidden-page': re(`pages/(${BASE})\\.(${LOCALE})\\.json`),
  'frame-draft': re(`oldal-keret-draft\\.(${LOCALE})\\.json`),
  'menu-proposal': re(`design/menu-javaslat\\.(${LOCALE})\\.json`),
  'company-proposal': /^ceg-javaslat\.json$/,
  'live-types': /^design\/elo\.json$/,
});

/** The write-list kind of a target path, or `null`: the path is refused. */
export function writeKind(path) {
  for (const [kind, pattern] of Object.entries(WRITE_LIST)) if (pattern.test(path)) return kind;
  return null;
}

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/**
 * Every file under `dir` as a `/`-separated relative path, sorted. A symbolic link is returned in `links` and never
 * followed: a content copy must not read through one, and a write must not land behind one.
 */
export function listTree(dir) {
  const files = [];
  const links = [];
  const walk = (abs, rel) => {
    for (const e of readdirSync(abs, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) links.push(r);
      else if (e.isDirectory()) walk(join(abs, e.name), r);
      else if (e.isFile()) files.push(r);
    }
  };
  if (existsSync(dir) && lstatSync(dir).isDirectory()) walk(dir, '');
  return { files: files.sort(), links: links.sort() };
}

/** The fingerprint of a folder's files (the run's drafts). A missing folder has one too. */
export function treeHash(dir) {
  const h = createHash('sha256');
  for (const f of listTree(dir).files) h.update(`${f}\0${sha256(readFileSync(join(dir, ...f.split('/'))))}\n`);
  return h.digest('hex');
}

/** The allowlisted public files of a content root, sorted. */
export const publicContentFiles = (contentRoot) => listTree(contentRoot).files.filter(isPublicContentPath);

/** Whether a page document's bytes say the page is hidden (`publishAt: null`). An unreadable one counts as served. */
export function hiddenPage(bytes) {
  try {
    return JSON.parse(bytes.toString('utf8')).publishAt === null;
  } catch {
    return false;
  }
}

/**
 * The fingerprint of what visitors are served from a content root: the allowlisted files with their hashes. A hidden
 * page is left out (nobody is served it, and the run's own new pages are hidden), so the run's writes do not move the
 * fingerprint, and a person's edit, publish, hide or menu change does.
 */
export function publishedState(contentRoot) {
  const h = createHash('sha256');
  for (const path of publicContentFiles(contentRoot)) {
    const bytes = readFileSync(join(contentRoot, path));
    if (path.startsWith('pages/') && hiddenPage(bytes)) continue;
    h.update(`${path}\0${sha256(bytes)}\n`);
  }
  return h.digest('hex');
}
