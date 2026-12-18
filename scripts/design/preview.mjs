#!/usr/bin/env node
/**
 * The local preview of a design run (selfhost-design-recipe D4): the new code over a copy of the person's content,
 * on loopback, before anything is pushed. It writes nothing to the content repository.
 *
 *   node scripts/design/preview.mjs prepare --run <run folder> --content <checkout of the content repo> [--site https://<the live site>]
 *   node scripts/design/preview.mjs build   --run <run folder> --state after-deploy|after-publish
 *   node scripts/design/preview.mjs serve   --run <run folder> --state after-deploy|after-publish [--site …] [--no-banner]
 *   node scripts/design/preview.mjs stop    --run <run folder> [--state …]
 *   node scripts/design/preview.mjs clean   --run <run folder>
 *   [--content-dir content] [--root <the clone>] [--lang hu|en]
 *
 * - `prepare` copies an ALLOWLIST of the content (`content-paths.mjs` `PUBLIC_CONTENT`: what the public render reads,
 *   never `editors.json`, `studio/`, form or subscriber data, nor the person's own drafts) into
 *   `<run>/preview/<state>/content/`, once per state, and marks the site live in the copies only. The pictures the
 *   copies name come from the live site's public `/api/assets/<name>`; a name is the file's content hash and is checked.
 *   - `after-deploy`: the published content as it is, what visitors see until the person publishes;
 *   - `after-publish`: the run's drafts, new pages, menu and company proposals laid on the copy and applied with the
 *     core's own publish functions. A refusal is listed with the core's sentence, which names the way out.
 *   It prints the fingerprint of the published content it read; the comparison puts it on the sheet, and the content
 *   writer and the code push refuse when the checkout no longer gives it.
 * - `build` copies the code WITHOUT any `.env*` file (the files git tracks or would track; `node_modules` hard-linked)
 *   into `<run>/preview/<state>/code/` and runs `npm run build` there, with the closed child environment of
 *   `scripts/setup/spawn.mjs` plus the file content store. No mail, analytics or storage key reaches the build. Each
 *   state has its own build: public pages render at build time. It refuses a tree with uncommitted changes, and
 *   writes `<state>/build.json`: the commit it built, and the drafts and published content `prepare` had laid.
 * - `serve` starts that build on loopback (`-H localhost`: with `127.0.0.1` every page redirects to itself) behind a
 *   small proxy on an OS-assigned port. The proxy adds a banner that names the state (in the person's language, `--lang`) and keeps links to the site's
 *   own domain on loopback; it answers only `127.0.0.1:<its port>` and `localhost:<its port>` (421 for any other `Host`). Every sitemap page must answer 200, else `after-deploy` stops with the page named. It runs
 *   until `stop`; `serve` again starts it again. It carries the build's record into `server.json` (the comparison
 *   reads it there), and refuses a build that a later `prepare` has left behind (`build-stale`: build again).
 * - `clean` stops both and removes `<run>/preview/`, the content copies included (design, „Data at rest": the copy
 *   goes when the run ends).
 *
 * The run folder must be under `.set/`, and `.set/` must be ignored by git: the copy can hold personal data the site
 * already shows. The last stdout line is the closed JSON result `{"step", "exit", "key", ...}`.
 */
import { randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { childEnv, npmCommand, resolveOnPath, run } from '../setup/spawn.mjs';
import { EXIT } from '../studio-admin/exit.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { WRITE_LIST, listTree, publicContentFiles, publishedState, sha256, treeHash } from './content-paths.mjs';
import { DraftStop, RUN_DRAFTS, planDrafts, readRecord } from './drafts.mjs';

const TAG = '[design-preview]';
/** Loaded into the site's own server behind the proxy: it answers only under its own loopback name. */
const HOST_GUARD = join(import.meta.dirname, 'host-guard.cjs');
export const STATES = Object.freeze(['after-deploy', 'after-publish']);
const ASSET_RE = /\/api\/assets\/([a-f0-9]{64}\.(?:png|jpg|gif|webp|avif))/g;
const ASSET_MAX_BYTES = 20 * 1024 * 1024;
const STOP_PATH = '/__design-preview/stop';
const BANNER_KEYS = { 'after-deploy': 'previewBannerAfterDeploy', 'after-publish': 'previewBannerAfterPublish' };

/** A refusal: `key` is the closed result key, `detail` names files, pages or codes. */
export class PreviewStop extends Error {
  constructor(key, detail = {}, code = EXIT.REFUSED) {
    super(key);
    this.key = key;
    this.detail = detail;
    this.code = code;
  }
}

const stateDir = (runDir, state) => join(runDir, 'preview', state);
const contentDirOf = (runDir, state) => join(stateDir(runDir, state), 'content');
const codeDirOf = (runDir, state) => join(stateDir(runDir, state), 'code');
const serverFile = (runDir, state) => join(stateDir(runDir, state), 'server.json');

function writeAtomic(file, bytes, mode) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, bytes, mode ? { mode } : undefined);
  renameSync(tmp, file);
}

// ── where the copy may live ────────────────────────────────────────────────────────────────────

/** Whether the clone's `.gitignore` ignores the `.set/` folder (a plain line, not negated later). */
export function setFolderIgnored(root) {
  let text;
  try {
    text = readFileSync(join(root, '.gitignore'), 'utf8');
  } catch {
    return false;
  }
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  return lines.some((l) => /^\/?\.set\/?$/.test(l)) && !lines.some((l) => /^!\/?\.set(\/|$)/.test(l));
}

/** The path a folder really has: a temp or a home folder is often reached through a link. A missing one is kept as named. */
function realFolder(path) {
  try {
    return realpathSync(resolve(path));
  } catch {
    return resolve(path);
  }
}

/**
 * The run folder is `<root>/.set/design/<run>` and `.set/` is ignored, or the preview does not start. Both are
 * compared by their real paths: the same folder named through a symbolic link is the same folder, and a run folder
 * that is a link out of the clone is outside.
 */
export function assertRunFolder(root, runDir) {
  const rel = relative(realFolder(root), realFolder(runDir)).split(sep);
  if (rel.length !== 3 || rel[0] !== '.set' || rel[1] !== 'design' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(rel[2])) throw new PreviewStop('run-folder-outside', {}, EXIT.USAGE);
  if (!setFolderIgnored(root)) throw new PreviewStop('set-folder-not-ignored', { files: ['.gitignore'] });
}

// ── the content copy ───────────────────────────────────────────────────────────────────────────

/** Copies the allowlisted public files of `contentRoot` into a fresh `dest`. Returns the copied paths. */
export function copyPublicContent(contentRoot, dest) {
  if (!existsSync(contentRoot) || !lstatSync(contentRoot).isDirectory()) throw new PreviewStop('content-unreadable', {}, EXIT.USAGE);
  rmSync(dest, { recursive: true, force: true });
  const files = publicContentFiles(contentRoot);
  for (const f of files) {
    const to = join(dest, ...f.split('/'));
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(contentRoot, ...f.split('/')), to);
  }
  mkdirSync(dest, { recursive: true });
  return files;
}

/** In the copy only: the site is live, otherwise every path would show the „building" page. */
export function markLive(copy) {
  const file = join(copy, 'oldal.json');
  let state = {};
  try {
    state = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    state = {};
  }
  if (state?.v === 1 && state.allapot === 'elo') return;
  writeAtomic(file, `${JSON.stringify({ v: 1, allapot: 'elo', elesitve: new Date(0).toISOString() }, null, 2)}\n`);
}

/** The stored picture names a content copy refers to, sorted. */
export function assetNames(copy) {
  const names = new Set();
  for (const f of listTree(copy).files) {
    if (!f.endsWith('.json') || f.startsWith('.assets/')) continue;
    for (const m of readFileSync(join(copy, ...f.split('/')), 'utf8').matchAll(ASSET_RE)) names.add(m[1]);
  }
  return [...names].sort();
}

/**
 * The body of a response, or `null` when it is over `max` bytes. The limit holds while reading: a declared length
 * over it is not read at all, and a stream is cancelled at the first chunk that passes it.
 */
async function bodyWithin(response, max) {
  const declared = Number(response.headers?.get?.('content-length') ?? Number.NaN);
  if (Number.isFinite(declared) && declared > max) return null;
  const reader = response.body?.getReader?.();
  if (!reader) {
    // a response without a stream (an empty body, or a test's stand-in)
    const all = Buffer.from(await response.arrayBuffer());
    return all.length > max ? null : all;
  }
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
  }
}

/**
 * Fetches the named pictures from the live site's public address into each copy's `.assets/`. A name is the content
 * hash of the file, so a body that does not hash to its name is dropped, and so is one over 20 MB (given up while it
 * is read). Returns `{ fetched, missing }` (names).
 */
export async function fetchAssets({ site, names, copies, fetchImpl = fetch }) {
  const origin = siteOrigin(site);
  const fetched = [];
  const missing = [];
  for (const name of names) {
    let bytes = null;
    try {
      const r = await fetchImpl(`${origin}/api/assets/${name}`, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
      if (r.ok) bytes = await bodyWithin(r, ASSET_MAX_BYTES);
    } catch {
      bytes = null;
    }
    if (bytes === null || sha256(bytes) !== name.slice(0, 64)) {
      missing.push(name);
      continue;
    }
    for (const copy of copies) writeAtomic(join(copy, '.assets', name), bytes);
    fetched.push(name);
  }
  return { fetched, missing };
}

/** The live site's origin from `--site`: https only, no credentials, no path. */
export function siteOrigin(site) {
  let u;
  try {
    u = new URL(site);
  } catch {
    throw new PreviewStop('site-invalid', {}, EXIT.USAGE);
  }
  if (u.protocol !== 'https:' || u.username || u.password) throw new PreviewStop('site-invalid', {}, EXIT.USAGE);
  return u.origin;
}

/**
 * The after-publish state: lays the run's drafts and proposals on the COPY and applies them with the functions behind
 * the Studio's own buttons (menu first, so a new page has its place; then pages, the frame, the company data).
 * Returns `{ applied, refusals }`; a refusal carries the core's code and sentence.
 */
export async function applyRunContent({ copy, source, siteLocales, record = {} }) {
  const [{ createFileStore }, { createMemoryAuditBackend }, pages, { keretKozzetesz }, menu, { validateNavDocument }, { hianyzoHorgonyok }, proposal, company, { locales }] = await Promise.all([
    import('../../src/lib/content-store/store-file.ts'),
    import('../../src/lib/studio/audit/index.ts'),
    import('../../src/lib/studio/lap-mentes.ts'),
    import('../../src/lib/studio/keret-mentes.ts'),
    import('../../src/lib/nav/menu-javaslat.ts'),
    import('../../src/lib/nav/nav-model.ts'),
    import('../../src/lib/studio/nav-mentes.ts'),
    import('../../src/lib/studio/ceg-javaslat.ts'),
    import('../../src/lib/oldal/ceg.ts'),
    import('../../src/tenant/nyelvek.ts'),
  ]);
  const languages = siteLocales ?? locales;
  const applied = [];
  const refusals = [];
  if (!existsSync(source)) return { applied, refusals };

  // the same closed list and checks as the real write; the copy holds no draft of the person's, and stands for the
  // time after the code is live, so the live-type list is neither needed nor laid
  const plan = planDrafts({ source, contentRoot: copy, record: {}, siteLocales: languages, requireLiveTypes: false });
  // After the content write the checkout, and so the copy, already holds the run's new pages as hidden pages. Such a
  // page is the run's own (byte for byte what `record` says it wrote) and is shown here like a new one. A hidden page
  // of the person's stays hidden: publishing its draft does not make it visible in the Studio either.
  const ownHidden = new Set();
  for (const [path, hash] of Object.entries(record)) {
    const m = WRITE_LIST['hidden-page'].exec(path);
    const file = join(copy, ...path.split('/'));
    if (m && existsSync(file) && sha256(readFileSync(file)) === hash) ownHidden.add(m[1].replaceAll('__', '/'));
  }
  for (const w of plan.writes) if (w.kind !== 'live-types') writeAtomic(join(copy, ...w.path.split('/')), w.bytes);

  const store = createFileStore(copy);
  // the local copy's own subject: the publish functions want a person; nothing here leaves the folder
  const subject = { origin: 'human', editor: { id: 'design-preview', kind: 'human', email: 'preview@localhost', displayName: 'Local design preview', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] } };
  const f = { store, subject, audit: { backend: createMemoryAuditBackend() } };
  const encode = (value) => new TextEncoder().encode(typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);

  for (const locale of languages) {
    const j = await menu.menuJavaslatOlvas(store, locale);
    if (j === null || j.alkalmazva) continue;
    // Strict on purpose: a proposal is new content, so it must keep to the depth limit (a stored menu is read tolerantly).
    const doc = validateNavDocument({ entries: j.entries }, menu.menuJavaslatKulcs(locale));
    const lost = await hianyzoHorgonyok(store, doc);
    if (lost.length > 0) {
      refusals.push({ what: 'menu', locale, code: 'missing-section', targets: lost });
      continue;
    }
    await store.commit([{ op: 'put', path: `nav.${locale}.json`, bytes: encode(doc) }, ...(await menu.alkalmazvaIrasok(store, [locale], new Date()))], { message: 'preview: menu proposal', expectedVersion: await store.head() });
    applied.push(`nav.${locale}.json`);
  }

  const drafted = [...new Set(plan.writes.filter((w) => w.kind === 'page-draft').map((w) => /^pages-draft\/(.+)\.[a-z]{2}\.json$/.exec(w.path)[1].replaceAll('__', '/')))].sort();
  for (const page of drafted) {
    const input = { page, expectedVersion: await store.head() };
    const r = plan.newPages.includes(page) || ownHidden.has(page) ? await pages.kozzeteszEsElesit(f, input) : await pages.kozzeteszDraftot(f, input);
    if (r.ok) applied.push(`page:${page}`);
    else refusals.push({ what: 'page', page, code: r.hiba, message: r.uzenet });
  }

  const frame = await keretKozzetesz(f, { nyelvek: languages, expectedVersion: await store.head() });
  if (frame.ok) applied.push('frame');
  else if (frame.hiba !== 'nincs_draft') refusals.push({ what: 'frame', code: frame.hiba, message: frame.uzenet });

  const j = await proposal.readCegJavaslat(store);
  if (j !== null) {
    const now = await store.read(company.CEG_KULCS);
    const next = proposal.cegJavaslatAlkalmaz(j, now === null ? null : JSON.parse(new TextDecoder().decode(now.bytes)));
    const faults = company.cegHibai(next);
    if (faults.length > 0) refusals.push({ what: 'company', code: 'invalid', fields: [...new Set(faults.map((x) => x.mezo))] });
    else {
      await store.commit([{ op: 'put', path: company.CEG_KULCS, bytes: encode(company.cegJson(next)) }, { op: 'delete', path: proposal.CEG_JAVASLAT_KULCS }], { message: 'preview: company proposal', expectedVersion: await store.head() });
      applied.push(company.CEG_KULCS);
    }
  }
  return { applied, refusals };
}

/** `prepare`: both content copies, the pictures, the applied drafts. Reads the content checkout, never writes it. */
export async function prepare({ root, runDir, contentRoot, site, fetchImpl, siteLocales }) {
  assertRunFolder(root, runDir);
  if (site !== undefined) siteOrigin(site);
  const state = publishedState(contentRoot);
  const copies = STATES.map((s) => contentDirOf(runDir, s));
  let files = [];
  for (const copy of copies) {
    files = copyPublicContent(contentRoot, copy);
    markLive(copy);
  }
  const { applied, refusals } = await applyRunContent({ copy: copies[1], source: join(runDir, RUN_DRAFTS), siteLocales, record: readRecord(runDir) });
  const names = [...new Set(copies.flatMap(assetNames))].sort();
  const assets = site === undefined ? { fetched: [], missing: names } : await fetchAssets({ site, names, copies, fetchImpl });
  // which drafts were laid on the copy: `build` writes it beside the build, and the comparison refuses other drafts
  const result = { publishedState: state, drafts: treeHash(join(runDir, RUN_DRAFTS)), files: files.length, applied, refusals, assets };
  writeAtomic(join(runDir, 'preview', 'state.json'), `${JSON.stringify({ v: 1, ...result }, null, 2)}\n`);
  return result;
}

// ── the code copy and the build ────────────────────────────────────────────────────────────────

/** Whether any part of a relative path is an env file (`.env`, `.env.local`, `.env.example`, …). */
export const isEnvPath = (rel) => rel.split('/').some((part) => /^\.env(\..*)?$/i.test(part));

/** Mirrors a relative symlink; on Windows without Developer Mode, falls back to a directory junction or file copy. */
function mirrorSymlink(source, target, dest) {
  try {
    symlinkSync(target, dest);
  } catch (e) {
    if (process.platform !== 'win32' || (e?.code !== 'EPERM' && e?.code !== 'EACCES')) throw e;
    const resolved = resolve(dirname(source), target);
    const st = lstatSync(resolved, { throwIfNoEntry: false });
    if (st?.isDirectory()) symlinkSync(resolved, dest, 'junction');
    else if (st?.isFile()) copyFileSync(resolved, dest);
  }
}

/** Hard-links a tree (a copy where a link cannot be made). Relative symbolic links are recreated, others dropped. */
export function linkTree(from, to) {
  mkdirSync(to, { recursive: true });
  for (const e of readdirSync(from, { withFileTypes: true })) {
    const [a, b] = [join(from, e.name), join(to, e.name)];
    // an env file never travels; a tool cache is rewritten in place, which would reach the clone's own file through the link
    if (isEnvPath(e.name) || e.name === '.cache') continue;
    if (e.isSymbolicLink()) {
      const target = readlinkSync(a);
      if (!isAbsolute(target)) mirrorSymlink(a, target, b);
    } else if (e.isDirectory()) linkTree(a, b);
    else if (e.isFile()) {
      try {
        linkSync(a, b);
      } catch {
        copyFileSync(a, b);
      }
    }
  }
}

/**
 * Copies the clone's code into a fresh `dest`: the files git tracks or would track (so nothing ignored: no `.set/`,
 * no `.next/`, no `.vercel/`), minus every env file, plus `node_modules` hard-linked. Returns the copied file count.
 */
export async function copyCode({ root, dest, withModules = true }) {
  const git = resolveOnPath('git');
  if (!git) throw new PreviewStop('git-missing', {}, EXIT.FAILED);
  const r = await run(git, ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { env: childEnv('git') });
  if (r.code !== 0) throw new PreviewStop('not-a-clone', {}, EXIT.USAGE);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  const base = realpathSync(root);
  let files = 0;
  for (const rel of r.stdout.split('\0').filter(Boolean)) {
    if (isEnvPath(rel) || rel.split('/').includes('..')) continue;
    const from = join(root, ...rel.split('/'));
    const st = lstatSync(from, { throwIfNoEntry: false });
    if (!st) continue; // tracked, deleted in the work tree
    const to = join(dest, ...rel.split('/'));
    mkdirSync(dirname(to), { recursive: true });
    if (st.isSymbolicLink()) {
      // a link is kept only when it is relative and stays inside the clone, and does not lead to an env file
      const target = readlinkSync(from);
      const real = existsSync(from) ? realpathSync(from) : null;
      if (isAbsolute(target) || real === null || !(real === base || real.startsWith(base + sep)) || isEnvPath(relative(base, real).split(sep).join('/'))) continue;
      mirrorSymlink(from, target, to);
    } else if (st.isFile()) copyFileSync(from, to);
    else continue;
    files += 1;
  }
  if (withModules && existsSync(join(root, 'node_modules'))) linkTree(join(root, 'node_modules'), join(dest, 'node_modules'));
  return files;
}

/**
 * The environment of the preview's build and server: the closed npm environment plus the file content store over the
 * state's copy. Nothing else of the parent's environment is passed on.
 */
export function previewEnv(contentDir, parent = process.env) {
  return { ...childEnv('npm', { parent }), STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: contentDir };
}

const toStderr = ['ignore', process.stderr, process.stderr];

const buildFile = (runDir, state) => join(stateDir(runDir, state), 'build.json');

/** What `prepare` laid on the copies: `{ publishedState, drafts }`, or `null` before a prepare. */
function preparedOf(runDir) {
  try {
    const { publishedState: published, drafts } = JSON.parse(readFileSync(join(runDir, 'preview', 'state.json'), 'utf8'));
    return typeof published === 'string' && typeof drafts === 'string' ? { publishedState: published, drafts } : null;
  } catch {
    return null;
  }
}

/** What a state's build was made from: `{ commit, drafts, publishedState }`, or `null` when there is no finished build. */
function builtOf(runDir, state) {
  try {
    const b = JSON.parse(readFileSync(buildFile(runDir, state), 'utf8'));
    return [b.commit, b.drafts, b.publishedState].every((v) => typeof v === 'string' && v !== '') ? { commit: b.commit, drafts: b.drafts, publishedState: b.publishedState } : null;
  } catch {
    return null;
  }
}

async function build({ root, runDir, state }) {
  assertRunFolder(root, runDir);
  const content = contentDirOf(runDir, state);
  const prepared = preparedOf(runDir);
  if (!existsSync(content) || prepared === null) throw new PreviewStop('not-prepared', {}, EXIT.USAGE);
  // The sheet names a commit, and the person's yes is to what this build shows: so the build is of a commit, never of
  // a commit plus something uncommitted. Which commit, drafts and published content it was is written beside it.
  const git = resolveOnPath('git');
  if (!git) throw new PreviewStop('git-missing', {}, EXIT.FAILED);
  const status = await run(git, ['-C', root, 'status', '--porcelain'], { env: childEnv('git') });
  const head = await run(git, ['-C', root, 'rev-parse', 'HEAD'], { env: childEnv('git') });
  if (status.code !== 0 || head.code !== 0) throw new PreviewStop('not-a-clone', {}, EXIT.USAGE);
  if (status.stdout.trim() !== '') throw new PreviewStop('uncommitted-changes', {});
  const commit = head.stdout.trim();
  rmSync(buildFile(runDir, state), { force: true });
  const code = codeDirOf(runDir, state);
  const files = await copyCode({ root, dest: code });
  const env = previewEnv(content);
  if (state === 'after-deploy') {
    // what visitors get in the window before publishing must still be a sound site under the new code
    const check = await run(process.execPath, ['--experimental-strip-types', '--no-warnings', join(code, 'scripts', 'check-lap-szerkezet.mjs'), '--dir', content], { env, cwd: code, stdio: toStderr });
    if (check.code !== 0) throw new PreviewStop('page-structure-failed', { state });
  }
  const npm = npmCommand();
  if (!npm.file) throw new PreviewStop('npm-missing', {}, EXIT.FAILED);
  const r = await run(npm.file, [...npm.prefixArgs, 'run', 'build'], { env, cwd: code, stdio: toStderr });
  if (r.code !== 0) throw new PreviewStop('build-failed', { state }, EXIT.FAILED);
  writeAtomic(buildFile(runDir, state), `${JSON.stringify({ v: 1, state, commit, ...prepared }, null, 2)}\n`);
  return { state, files, commit };
}

// ── the proxy ──────────────────────────────────────────────────────────────────────────────────

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The banner, right after `<body>`: a plain block that pushes the page down and covers nothing. */
export function injectBanner(html, text) {
  const banner = `<div data-design-preview-banner role="note" style="all:initial;display:block;box-sizing:border-box;width:100%;padding:8px 16px;background:#1f2937;color:#fff;font:14px/1.4 system-ui,sans-serif;text-align:center">${escapeHtml(text)}</div>`;
  return html.replace(/<body\b[^>]*>/i, (open) => `${open}${banner}`);
}

/** The hosts that are the site itself: the given one with and without `www.`. */
export function siteHosts(site) {
  if (site === undefined) return [];
  const host = new URL(siteOrigin(site)).host;
  const bare = host.replace(/^www\./, '');
  return [bare, `www.${bare}`];
}

/** Links and form targets that point at the site's own domain go to the preview instead. Text is left as it is. */
export function localiseLinks(html, hosts, origin) {
  if (hosts.length === 0) return html;
  const own = new RegExp(`\\b(href|action)=(["'])https?://(?:${hosts.map(escapeRe).join('|')})(?=[/?#"'])`, 'gi');
  return html.replace(own, (_, attr, quote) => `${attr}=${quote}${origin}`);
}

/** A redirect to the upstream server or to the site's own domain stays on the preview. */
export function localiseLocation(location, hosts, upstreamPort, origin) {
  const own = new RegExp(`^https?://(?:localhost:${upstreamPort}|127\\.0\\.0\\.1:${upstreamPort}${hosts.map((h) => `|${escapeRe(h)}`).join('')})(?=[/?#]|$)`, 'i');
  return location.replace(own, origin);
}

/**
 * The origin a loopback server of ours was asked under, or `null` when the request names another host. Only
 * `127.0.0.1:<port>` and `localhost:<port>` of the server's own port count: a page in the person's browser that
 * reaches the port under another name (DNS rebinding) gets nothing. The origin is built from the socket's own port
 * and one of the two names, never from the header's text.
 */
export function ownOrigin(req) {
  const port = req.socket?.localPort;
  const host = String(req.headers?.host ?? '').toLowerCase();
  const name = ['127.0.0.1', 'localhost'].find((n) => host === `${n}:${port}`);
  return Number.isInteger(port) && name ? `http://${name}:${port}` : null;
}

/** The answer to a request under another host name: 421, no body of ours. */
export function refuseOtherHost(res) {
  res.writeHead(421, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
  res.end('wrong host');
}

/**
 * The loopback proxy in front of the preview server. `banner` (a text) is added to every HTML page; `token` guards the
 * stop request. It answers only its own `Host` (`ownOrigin`). Returns the `http.Server`, not yet listening.
 */
export function createPreviewProxy({ upstreamPort, hosts = [], banner, token, onStop = () => {} }) {
  return http.createServer((req, res) => {
    const origin = ownOrigin(req);
    if (origin === null) return refuseOtherHost(res);
    if (req.url === STOP_PATH) {
      const ok = req.method === 'POST' && token && req.headers['x-design-preview-token'] === token;
      res.writeHead(ok ? 204 : 404).end();
      if (ok) onStop();
      return;
    }
    const headers = { ...req.headers, host: `localhost:${upstreamPort}`, 'accept-encoding': 'identity' };
    const up = http.request({ host: 'localhost', port: upstreamPort, method: req.method, path: req.url, headers }, (r) => {
      const out = { ...r.headers };
      if (typeof out.location === 'string') out.location = localiseLocation(out.location, hosts, upstreamPort, origin);
      if (!/^text\/html\b/i.test(String(r.headers['content-type'] ?? '')) || req.method === 'HEAD') {
        res.writeHead(r.statusCode ?? 502, out);
        r.pipe(res);
        return;
      }
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => {
        let html = localiseLinks(Buffer.concat(chunks).toString('utf8'), hosts, origin);
        if (banner) html = injectBanner(html, banner);
        const body = Buffer.from(html, 'utf8');
        delete out['transfer-encoding'];
        delete out.etag;
        res.writeHead(r.statusCode ?? 502, { ...out, 'content-length': String(body.length) });
        res.end(body);
      });
    });
    up.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(up);
  });
}

// ── serve and stop ─────────────────────────────────────────────────────────────────────────────

const freePort = () =>
  new Promise((done, fail) => {
    const s = net.createServer();
    s.once('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => done(port));
    });
  });

const get = (port, path) =>
  new Promise((done) => {
    const r = http.get({ host: 'localhost', port, path, headers: { 'accept-encoding': 'identity' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('error', () => done({ status: 0, body: '' }));
    r.setTimeout(30_000, () => r.destroy());
  });

/** The paths of the build's own sitemap, each fetched once: `[{ path, status }]`. */
export async function sweepSitemap(port) {
  const map = await get(port, '/sitemap.xml');
  if (map.status !== 200) throw new PreviewStop('sitemap-unreadable', { status: map.status });
  const paths = [...new Set([...map.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => {
    try {
      const u = new URL(m[1].replaceAll('&amp;', '&'));
      return `${u.pathname}${u.search}`;
    } catch {
      return null;
    }
  }).filter(Boolean))].sort();
  const pages = [];
  for (const path of paths) pages.push({ path, status: (await get(port, path)).status });
  return pages;
}

/** Asks a running preview of this state to stop. `true` when one answered. */
export async function stop({ runDir, state }) {
  const file = serverFile(runDir, state);
  let info;
  try {
    info = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return false;
  }
  const answered = await new Promise((done) => {
    const r = http.request({ host: '127.0.0.1', port: info.port, path: STOP_PATH, method: 'POST', headers: { 'x-design-preview-token': String(info.token) } }, (res) => {
      res.resume();
      done(res.statusCode === 204);
    });
    r.on('error', () => done(false));
    r.setTimeout(5000, () => r.destroy());
    r.end();
  });
  rmSync(file, { force: true });
  return answered;
}

/**
 * The end of a run's preview: both states are asked to stop, then `<run>/preview/` goes, the content copies with it
 * (design, „Data at rest": the copy goes when the run ends). Returns the states that were being served.
 */
export async function endPreview(runDir) {
  const stopped = [];
  for (const state of STATES) if (await stop({ runDir, state })) stopped.push(state);
  rmSync(join(runDir, 'preview'), { recursive: true, force: true });
  return stopped;
}

async function serve({ root, runDir, state, site, banner, lang = 'hu' }, done) {
  assertRunFolder(root, runDir);
  const hosts = siteHosts(site);
  const code = codeDirOf(runDir, state);
  const next = join(code, 'node_modules', 'next', 'dist', 'bin', 'next');
  const built = builtOf(runDir, state);
  if (!existsSync(join(code, '.next')) || !existsSync(next) || built === null) throw new PreviewStop('not-built', { state }, EXIT.USAGE);
  // a prepare with other drafts or other published content since the build: this build does not show them
  const prepared = preparedOf(runDir);
  if (prepared === null || prepared.drafts !== built.drafts || prepared.publishedState !== built.publishedState) throw new PreviewStop('build-stale', { state }, EXIT.USAGE);
  await stop({ runDir, state });

  const upstreamPort = await freePort();
  const { spawn } = await import('node:child_process');
  // the site's own server is a loopback listener too: it answers only under its own name (`host-guard.cjs`)
  const child = spawn(process.execPath, ['--require', HOST_GUARD, next, 'start', '-H', 'localhost', '-p', String(upstreamPort)], { cwd: code, env: previewEnv(contentDirOf(runDir, state)), stdio: toStderr, shell: false, windowsHide: true });
  let proxy = null;
  let closing = false;
  const shutdown = (exit) => {
    if (closing) return;
    closing = true;
    rmSync(serverFile(runDir, state), { force: true });
    proxy?.close();
    child.kill();
    process.exitCode = exit;
    setTimeout(() => process.exit(exit), 3000).unref();
  };
  child.on('exit', () => {
    if (!closing) {
      done(EXIT.FAILED, 'server-exited', { state });
      shutdown(EXIT.FAILED);
    }
  });
  process.on('SIGINT', () => shutdown(EXIT.OK));
  process.on('SIGTERM', () => shutdown(EXIT.OK));

  let up = false;
  for (let i = 0; i < 120 && !up && !closing; i += 1) {
    up = (await get(upstreamPort, '/sitemap.xml')).status !== 0;
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  if (closing) return;
  try {
    if (!up) throw new PreviewStop('server-not-answering', { state }, EXIT.FAILED);
    const pages = await sweepSitemap(upstreamPort);
    const failed = pages.filter((p) => p.status !== 200);
    // the window before publishing must hold: a published page that stops answering stops the run, by name
    if (failed.length > 0 && state === 'after-deploy') throw new PreviewStop('page-not-200', { state, pages: failed });
    const token = randomBytes(16).toString('hex');
    proxy = createPreviewProxy({ upstreamPort, hosts, banner: banner ? msg(BANNER_KEYS[state], {}, lang, 'design') : null, token, onStop: () => shutdown(EXIT.OK) });
    await new Promise((ok, fail) => proxy.once('error', fail).listen(0, '127.0.0.1', ok));
    const { port } = proxy.address();
    const url = `http://127.0.0.1:${port}/`;
    writeAtomic(serverFile(runDir, state), `${JSON.stringify({ v: 1, state, port, url, token, pid: process.pid, ...built }, null, 2)}\n`, 0o600);
    chmodSync(serverFile(runDir, state), 0o600);
    done(EXIT.OK, 'serving', { state, url, banner: Boolean(banner), pages: pages.length, notOk: failed });
  } catch (e) {
    done(e instanceof PreviewStop ? e.code : EXIT.FAILED, e instanceof PreviewStop ? e.key : 'failed', e instanceof PreviewStop ? e.detail : {});
    shutdown(e instanceof PreviewStop ? e.code : EXIT.FAILED);
  }
}

async function main(argv) {
  const done = (exit, key, rest = {}) => {
    console.log(JSON.stringify({ step: 'preview', exit, key, ...rest }));
    process.exitCode = exit;
  };
  const [command, ...rest] = argv;
  const o = {};
  const flags = new Set(['--no-banner']);
  const values = new Set(['--run', '--content', '--content-dir', '--site', '--state', '--root', '--lang']);
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i];
    if (a in o) return done(EXIT.USAGE, 'usage');
    if (flags.has(a)) o[a] = true;
    else if (values.has(a) && rest[i + 1] !== undefined) o[a] = rest[(i += 1)];
    else return done(EXIT.USAGE, 'usage');
  }
  const contentDir = o['--content-dir'] ?? 'content';
  const state = o['--state'];
  const needsState = command === 'build' || command === 'serve';
  const lang = o['--lang'] ?? 'hu';
  if (!['prepare', 'build', 'serve', 'stop', 'clean'].includes(command) || !o['--run'] || !['hu', 'en'].includes(lang) || !/^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(contentDir)) return done(EXIT.USAGE, 'usage');
  if ((needsState && !STATES.includes(state)) || (state !== undefined && !STATES.includes(state)) || (command === 'prepare' && !o['--content'])) return done(EXIT.USAGE, 'usage');
  const root = resolve(o['--root'] ?? join(import.meta.dirname, '..', '..'));
  const runDir = resolve(o['--run']);
  try {
    if (command === 'prepare') {
      const r = await prepare({ root, runDir, contentRoot: join(resolve(o['--content']), contentDir), site: o['--site'] });
      return done(EXIT.OK, r.refusals.length > 0 ? 'prepared-with-refusals' : 'prepared', r);
    }
    if (command === 'build') return done(EXIT.OK, 'built', await build({ root, runDir, state }));
    if (command === 'stop' || command === 'clean') {
      assertRunFolder(root, runDir);
      if (command === 'clean') return done(EXIT.OK, 'cleaned', { stopped: await endPreview(runDir) });
      const stopped = [];
      for (const s of state ? [state] : STATES) if (await stop({ runDir, state: s })) stopped.push(s);
      return done(EXIT.OK, stopped.length > 0 ? 'stopped' : 'not-running', { stopped });
    }
    await serve({ root, runDir, state, site: o['--site'], banner: !o['--no-banner'], lang }, done);
  } catch (e) {
    if (e instanceof DraftStop || e instanceof PreviewStop) return done(e.code, e.key, e.detail);
    console.error(`${TAG} ERROR ${e?.name ?? 'Error'}`);
    done(EXIT.FAILED, 'failed');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
