#!/usr/bin/env node
/**
 * The one content writer of the design recipe (selfhost-design-recipe D3): drafts and proposals only.
 *
 *   node scripts/design/drafts.mjs --run <run folder> --content <checkout of the content repo>            (plan only)
 *   node scripts/design/drafts.mjs --run … --content … --write
 *   node scripts/design/drafts.mjs --run … --content … --remove-live-types
 *   node scripts/design/drafts.mjs --run … --content … --remove-run-content proposals|all     (the undo, design D6 step 3)
 *   [--content-dir content]   the content root inside the checkout
 *   [--root <the clone>]      the clone the run belongs to (default: the current folder)
 *
 * `--run` is a run folder of the clone, `<root>/.set/design/<run>`, and nothing else (`run-folder-outside`), in every
 * mode.
 *
 * The run's content waits in `<run>/drafts/`, laid out like the content root, and only these files may stand there:
 *   pages-draft/<page>.<locale>.json      a page draft: `{ "path", "template", "allow": [block types], "seo": { "title",
 *                                         "description" }, "blocks": [ { "id", "type", "props" } ] }`. `path` is the page's
 *                                         store path (`landing` for the front page, `szolgaltatasok/kertepites`); in the
 *                                         file name its `/` is written `__`. `blocks` and `allow` must be lists, every
 *                                         block's type must be one the clone's code declares and `allow` lists, and the
 *                                         whole is checked by the core's `validatePage`. A `publishAt` field is dropped.
 *   oldal-keret-draft.<locale>.json       the frame draft
 *   design/menu-javaslat.<locale>.json    the menu proposal, one for EVERY site language
 *   company.json                          the changed company fields (`null` removes one), never a whole `ceg.json`
 *   design/elo.json                       the block types of the code that is live now
 * Any other file there refuses the whole run and nothing is written.
 *
 * What it writes into the checkout, and nothing else (`content-paths.mjs` `WRITE_LIST`):
 * - the drafts, the menu proposals and `design/elo.json` as they are;
 * - a page that has no published file yet also as a HIDDEN page (`publishAt: null`), so the Studio lists it and no
 *   visitor sees it; an existing `pages/` file is never written, unless it is this run's own unchanged hidden page;
 * - `ceg-javaslat.json`, built with the core's `cegJavaslatKeszit` over the current `ceg.json`.
 * The published menu, `ceg.json`, the published frame and every other path are out of its reach.
 *
 * A draft or an unapplied proposal that is already in the checkout and that this run did not write is the person's:
 * it is named and nothing is written (the way on: publish or discard it in the Studio, then run again). What the run
 * wrote is remembered with its hash in `<run>/content-written.json`.
 *
 * `--write` needs the person's yes on the newest sheet (`compare.mjs`, `pass.json`), over these very drafts, and it takes
 * the fingerprint of the published content from that pass, never from the caller. When the drafts changed since the
 * yes (`no-pass`), or the checkout's published content no longer gives the fingerprint (`published-state-changed`),
 * nothing is written and the run goes back to the comparison: a draft never silently reverts a later edit.
 *
 * `--write` writes only after the run's snapshot is recorded in `<run>/run.json`: the snapshot comes before the first
 * content write (design D6), so it holds neither the run's drafts nor its pages. A folder with no run record, or an
 * unreadable one, has no snapshot (`snapshot-missing`).
 *
 * `--remove-run-content` takes back what this run wrote and nobody touched since: `proposals` the menu and company
 * proposals, `all` the drafts, the frame draft and the run's own hidden pages too. A file changed since is kept and named.
 *
 * Everything is computed before the first write. The content root must be clean and the checkout must hold what its
 * remote branch holds (the Studio publishes into the remote: on `content-behind` pull first). The written paths are
 * committed by name in one commit; nothing is pushed here (the push is the person's yes in the skill).
 * The last line is the closed JSON result `{"step", "exit", "key", ...}`; a result names paths and fields, never values.
 */
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { validatePage } from '../../src/lib/blocks/block-model.ts';
import { osszesBlokkTipus } from '../../src/lib/blocks/berlo-tipusok.ts';
import { parsePageDocument } from '../../src/lib/blocks/parse-page.ts';
import { requiredHeaderRefusal } from '../../src/lib/blocks/required-header.ts';
import { isTenantName } from '../../src/lib/blocks/tenant-names.ts';
import { validateNavDocument } from '../../src/lib/nav/nav-model.ts';
import { CEG_MEZOK, cegHibai, cegValtozas } from '../../src/lib/oldal/ceg.ts';
import { keretJson, validateKeret } from '../../src/lib/oldal-keret/keret.ts';
import { cegJavaslatBajtok, cegJavaslatHibai, cegJavaslatKeszit } from '../../src/lib/studio/ceg-javaslat.ts';
import { locales as tenantLocales } from '../../src/tenant/nyelvek.ts';
import { run, toolCommand } from '../setup/spawn.mjs';
import { EXIT } from '../studio-admin/exit.mjs';
import { WRITE_LIST, listTree, publishedState, sha256, writeKind } from './content-paths.mjs';

const TAG = '[design-drafts]';
/** The run's content folder and its write record, inside the run folder. */
export const RUN_DRAFTS = 'drafts';
export const RUN_RECORD = 'content-written.json';
const COMPANY_SOURCE = 'company.json';
const COMPANY_TARGET = 'ceg-javaslat.json';
const COMPANY_PUBLISHED = 'ceg.json';
const LIVE_TYPES = 'design/elo.json';

/** A refusal: `key` is the closed result key, `detail` names files or fields. */
export class DraftStop extends Error {
  constructor(key, detail = {}, code = EXIT.REFUSED) {
    super(key);
    this.key = key;
    this.detail = detail;
    this.code = code;
  }
}

const json = (value) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8');
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const pagePathOf = (base) => base.replaceAll('__', '/');
const baseOf = (path) => String(path).replace(/^\/+|\/+$/g, '').replace(/\//g, '__');

function readJson(file, name) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new DraftStop('source-unreadable', { files: [name] }, EXIT.USAGE);
  }
}

/**
 * The run's content ledger, `<run>/content-written.json`: `written` is `{ path: sha256 }` of what the run wrote and
 * is still there as far as the run knows; `removed` is `{ path: [sha256, …] }` of what it wrote and took back itself
 * (`push.mjs` lets a deletion leave the machine only when it is one of these). An unreadable ledger is a usage error,
 * not "nothing".
 */
function readLedger(runDir) {
  const file = join(runDir, RUN_RECORD);
  if (!existsSync(file)) return { written: {}, removed: {} };
  const r = readJson(file, RUN_RECORD);
  const hashes = (v) => Array.isArray(v) && v.every((h) => typeof h === 'string');
  const ok = isObject(r) && r.v === 1 && isObject(r.written) && Object.values(r.written).every((h) => typeof h === 'string')
    && (r.removed === undefined || (isObject(r.removed) && Object.values(r.removed).every(hashes)));
  if (!ok) throw new DraftStop('source-unreadable', { files: [RUN_RECORD] }, EXIT.USAGE);
  return { written: r.written, removed: r.removed ?? {} };
}

/** The stored record of what this run wrote: `{ path: sha256 }`. */
export const readRecord = (runDir) => readLedger(runDir).written;
/** What this run wrote and removed itself: `{ path: [sha256, …] }`. */
export const readRemoved = (runDir) => readLedger(runDir).removed;

/** The source kinds: what may stand in `<run>/drafts/`. `company.json` is the only name that is not its own target. */
function sourceKind(path) {
  if (path === COMPANY_SOURCE) return 'company';
  const kind = writeKind(path);
  return kind === 'hidden-page' || kind === 'company-proposal' ? null : kind;
}

function pageWrites(path, text, name, siteLocales, known) {
  const [, base, locale] = WRITE_LIST['page-draft'].exec(path);
  if (!siteLocales.includes(locale)) throw new DraftStop('unknown-locale', { files: [name] });
  let doc;
  try {
    doc = parsePageDocument(text);
    if (!isObject(doc) || !Array.isArray(doc.blocks) || !Array.isArray(doc.allow)) throw new Error('not a page document');
    if (baseOf(doc.path) !== base) throw new Error('the path field and the file name differ');
    validatePage(doc, known);
    const headerProblem = requiredHeaderRefusal(doc, pagePathOf(base), locale);
    if (headerProblem !== null) throw new Error(headerProblem);
  } catch (e) {
    // the validator names types and block ids, never a text of the page
    console.error(`${TAG} ERROR ${name}: ${String(e?.message ?? e).slice(0, 300)}`);
    throw new DraftStop('draft-invalid', { files: [name] });
  }
  return { base, locale, doc };
}

/**
 * The plan: every write, computed and checked, with nothing written. Throws `DraftStop` on a refusal.
 *
 * @param {{ source: string, contentRoot: string, record?: Record<string, string>, now?: Date,
 *           siteLocales?: readonly string[], knownTypes?: readonly string[], requireLiveTypes?: boolean }} o
 *   `requireLiveTypes: false` is the preview's: its content copy stands for the time after the code is live.
 * @returns {{ writes: { path: string, kind: string, bytes: Buffer }[], newPages: string[], unchanged: string[], publishedState: string }}
 */
export function planDrafts({ source, contentRoot, record = {}, now = new Date(), siteLocales = tenantLocales, knownTypes, requireLiveTypes = true }) {
  if (!existsSync(source) || !lstatSync(source).isDirectory()) throw new DraftStop('source-unreadable', { files: [RUN_DRAFTS] }, EXIT.USAGE);
  if (!existsSync(contentRoot) || !lstatSync(contentRoot).isDirectory()) throw new DraftStop('content-unreadable', {}, EXIT.USAGE);
  const tree = listTree(source);
  const refused = [...tree.links, ...tree.files.filter((f) => sourceKind(f) === null)].sort();
  if (refused.length > 0) throw new DraftStop('path-refused', { files: refused });

  const known = knownTypes ?? osszesBlokkTipus();
  const current = (path) => (existsSync(join(contentRoot, path)) ? readFileSync(join(contentRoot, path)) : null);
  const own = (path, bytes) => record[path] !== undefined && record[path] === sha256(bytes);
  const writes = [];
  const newPages = [];
  const unchanged = [];
  const personOwned = [];

  /** The draft layer's rule: equal → nothing to do; ours and untouched → replace; anything else is the person's. */
  const put = (path, kind, bytes, replaceable = () => false) => {
    const there = current(path);
    if (there !== null && there.equals(bytes)) return void unchanged.push(path);
    if (there !== null && !own(path, there) && !replaceable(there)) return void personOwned.push(path);
    writes.push({ path, kind, bytes });
  };

  const menuLocales = [];
  for (const path of tree.files) {
    const kind = sourceKind(path);
    const text = readFileSync(join(source, path), 'utf8');
    if (kind === 'page-draft') {
      const { base, locale, doc } = pageWrites(path, text, path, siteLocales, known);
      const { publishAt: _state, ...draft } = doc;
      put(path, kind, json(draft));
      const published = `pages/${base}.${locale}.json`;
      const there = current(published);
      const hidden = json({ ...draft, publishAt: null });
      // a page the site does not have: its hidden copy. An existing page is the person's and is never written, unless
      // it is this run's own hidden page, unchanged since the run wrote it.
      if (there === null || (own(published, there) && !there.equals(hidden))) {
        writes.push({ path: published, kind: 'hidden-page', bytes: hidden });
        if (there === null) newPages.push(pagePathOf(base));
      }
    } else if (kind === 'frame-draft') {
      let frame;
      try {
        frame = keretJson(validateKeret(JSON.parse(text), path));
      } catch {
        throw new DraftStop('frame-invalid', { files: [path] });
      }
      if (!siteLocales.includes(WRITE_LIST[kind].exec(path)[1])) throw new DraftStop('unknown-locale', { files: [path] });
      put(path, kind, Buffer.from(frame, 'utf8'));
    } else if (kind === 'menu-proposal') {
      let entries;
      try {
        // Strict on purpose: a proposal is new content, so it must keep to the depth limit (a stored menu is read tolerantly).
        entries = validateNavDocument(JSON.parse(text), path).entries;
      } catch {
        throw new DraftStop('menu-invalid', { files: [path] });
      }
      const locale = WRITE_LIST[kind].exec(path)[1];
      if (!siteLocales.includes(locale)) throw new DraftStop('unknown-locale', { files: [path] });
      menuLocales.push(locale);
      // an applied proposal (the person took it into the menu) may be replaced; an unapplied one is theirs to judge
      const applied = (there) => {
        try {
          return typeof JSON.parse(there.toString('utf8')).alkalmazva === 'string';
        } catch {
          return false;
        }
      };
      put(path, kind, json({ entries }), applied);
    } else if (kind === 'live-types') {
      const d = readJson(join(source, path), path);
      const types = isObject(d) && d.schema === 1 && Object.keys(d).length === 2 && Array.isArray(d.blokkTipusok) ? d.blokkTipusok : null;
      if (types === null || !types.every((t) => typeof t === 'string' && isTenantName(t))) throw new DraftStop('live-types-invalid', { files: [path] });
      put(path, kind, json({ schema: 1, blokkTipusok: [...new Set(types)].sort() }));
    } else if (kind === 'company') {
      const change = readJson(join(source, path), path);
      const unknown = isObject(change) ? Object.keys(change).filter((k) => !CEG_MEZOK.includes(k)) : ['(document)'];
      if (unknown.length > 0) throw new DraftStop('company-invalid', { fields: unknown });
      const publishedBytes = current(COMPANY_PUBLISHED);
      let old = null;
      try {
        old = publishedBytes === null ? null : JSON.parse(publishedBytes.toString('utf8'));
      } catch {
        throw new DraftStop('content-unreadable', { files: [COMPANY_PUBLISHED] }, EXIT.FAILED);
      }
      const next = cegValtozas(old, change);
      const faults = cegHibai(next);
      if (faults.length > 0) throw new DraftStop('company-invalid', { fields: [...new Set(faults.map((f) => f.mezo))] });
      const fields = CEG_MEZOK.filter((m) => m in change && JSON.stringify(next[m]) !== JSON.stringify(old?.[m]));
      if (fields.length === 0) continue;
      const proposal = cegJavaslatKeszit(old, fields, next, now);
      if (cegJavaslatHibai(proposal).length > 0) throw new DraftStop('company-invalid', { fields });
      // the proposal carries a fresh id and time: it is "the same" when our stored one proposes the same change
      const same = (there) => {
        try {
          const j = JSON.parse(there.toString('utf8'));
          return JSON.stringify([j.mezok, j.valtozas, j.alap]) === JSON.stringify([proposal.mezok, proposal.valtozas, proposal.alap]);
        } catch {
          return false;
        }
      };
      const there = current(COMPANY_TARGET);
      if (there !== null && own(COMPANY_TARGET, there) && same(there)) unchanged.push(COMPANY_TARGET);
      else put(COMPANY_TARGET, 'company-proposal', Buffer.from(cegJavaslatBajtok(proposal)));
    }
  }

  const missing = menuLocales.length === 0 ? [] : siteLocales.filter((l) => !menuLocales.includes(l));
  if (missing.length > 0) throw new DraftStop('menu-proposal-languages', { locales: missing });
  if (personOwned.length > 0) throw new DraftStop('person-draft-exists', { files: personOwned.sort() });
  // design D6: before any content is written, the Studio's list holds the types of the live code
  const content = writes.some((w) => w.path !== LIVE_TYPES);
  if (requireLiveTypes && content && current(LIVE_TYPES) === null && !writes.some((w) => w.path === LIVE_TYPES)) throw new DraftStop('live-types-missing', { files: [LIVE_TYPES] });

  for (const w of writes) assertWritable(contentRoot, w, record);
  return { writes, newPages: [...new Set(newPages)].sort(), unchanged: unchanged.sort(), publishedState: publishedState(contentRoot) };
}

/**
 * The second wall, asked for every write just before it: the target is on the write list under its own kind, an
 * existing `pages/` file is only the run's own, and no part of the way is a symbolic link out of the content root.
 */
export function assertWritable(contentRoot, { path, kind }, record = {}) {
  const refuse = () => {
    throw new DraftStop('path-refused', { files: [path] });
  };
  if (typeof path !== 'string' || writeKind(path) !== kind) refuse();
  const target = join(contentRoot, ...path.split('/'));
  const root = realpathSync(contentRoot);
  let dir = dirname(target);
  while (!existsSync(dir)) dir = dirname(dir);
  const real = realpathSync(dir);
  if (real !== root && !real.startsWith(root + sep)) refuse();
  if (existsSync(target) || lstatSync(target, { throwIfNoEntry: false })) {
    const st = lstatSync(target);
    if (!st.isFile()) refuse();
    if (kind === 'hidden-page' && record[path] !== sha256(readFileSync(target))) refuse();
  }
}

function writeAtomic(file, bytes) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, bytes);
  renameSync(tmp, file);
}

const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

/** Saves the ledger. `gone` is `{ path: sha256 }` of what the run removes in this step; it is added to `removed`. */
function saveRecord(runDir, written, gone = {}) {
  const removed = { ...readLedger(runDir).removed };
  for (const [path, hash] of Object.entries(gone)) removed[path] = [...new Set([...(removed[path] ?? []), hash])];
  writeAtomic(join(runDir, RUN_RECORD), json({ v: 1, written: sorted(written), ...(Object.keys(removed).length > 0 ? { removed: sorted(removed) } : {}) }));
}

/**
 * Plans, checks the published state, and writes. Returns the plan with `written` (the paths). `expectState` is
 * required: without the fingerprint the comparison ran against, nothing may be written.
 */
export function writeDrafts({ runDir, contentRoot, expectState, ...rest }) {
  if (typeof expectState !== 'string' || !/^[0-9a-f]{64}$/.test(expectState)) throw new DraftStop('usage', {}, EXIT.USAGE);
  const record = readRecord(runDir);
  const plan = planDrafts({ source: join(runDir, RUN_DRAFTS), contentRoot, record, ...rest });
  if (plan.publishedState !== expectState) throw new DraftStop('published-state-changed', {});
  const written = { ...record };
  for (const w of plan.writes) {
    assertWritable(contentRoot, w, record);
    writeAtomic(join(contentRoot, ...w.path.split('/')), w.bytes);
    written[w.path] = sha256(w.bytes);
    saveRecord(runDir, written);
  }
  return { ...plan, written: plan.writes.map((w) => w.path) };
}

/**
 * Removes `design/elo.json`, the one delete this script can do (design D6: once the pushed commit is confirmed live).
 * Only the run's own, unchanged list goes; another writer's list is named and kept.
 */
export function removeLiveTypes({ runDir, contentRoot }) {
  const record = readRecord(runDir);
  const file = join(contentRoot, 'design', 'elo.json');
  if (!existsSync(file)) return { removed: [] };
  assertWritable(contentRoot, { path: LIVE_TYPES, kind: 'live-types' }, record);
  if (record[LIVE_TYPES] !== sha256(readFileSync(file))) throw new DraftStop('live-types-not-own', { files: [LIVE_TYPES] });
  rmSync(file);
  const { [LIVE_TYPES]: gone, ...rest } = record;
  saveRecord(runDir, rest, { [LIVE_TYPES]: gone });
  return { removed: [LIVE_TYPES] };
}

/** What `--remove-run-content` may take back, per scope (design D6 step 3). The live-type list is never among them. */
export const REMOVE_SCOPES = Object.freeze({
  proposals: Object.freeze(['menu-proposal', 'company-proposal']),
  all: Object.freeze(['menu-proposal', 'company-proposal', 'page-draft', 'frame-draft', 'hidden-page']),
});

/**
 * The undo's removals: of the paths this run wrote, those that are still byte for byte what it wrote. A file the
 * person (or the Studio, when a proposal was applied) changed since is kept and returned in `kept`. A run's hidden page
 * that was published since no longer has the run's hash, so it is kept too.
 */
export function removeRunContent({ runDir, contentRoot, scope }) {
  const kinds = REMOVE_SCOPES[scope];
  if (!kinds) throw new DraftStop('usage', {}, EXIT.USAGE);
  const record = readRecord(runDir);
  const rest = { ...record };
  const removed = [];
  const kept = [];
  for (const path of Object.keys(record).sort()) {
    const kind = writeKind(path);
    if (!kinds.includes(kind)) continue;
    const file = join(contentRoot, ...path.split('/'));
    const there = existsSync(file);
    if (there && record[path] !== sha256(readFileSync(file))) {
      kept.push(path);
      continue;
    }
    if (there) {
      assertWritable(contentRoot, { path, kind }, record);
      rmSync(file);
      removed.push(path);
    }
    delete rest[path];
    saveRecord(runDir, rest, there ? { [path]: record[path] } : {});
  }
  return { removed, kept };
}

// ── the checkout ───────────────────────────────────────────────────────────────────────────────

async function gitRaw(checkout, args) {
  const c = toolCommand('git', ['-C', checkout, ...args]);
  if (!c.file) throw new DraftStop('git-missing', {}, EXIT.FAILED);
  return run(c.file, c.args, { env: c.env });
}

async function git(checkout, args) {
  const r = await gitRaw(checkout, args);
  if (r.code !== 0) {
    console.error(`${TAG} ERROR git ${args[0]} exit ${r.code}`);
    throw new DraftStop('git-failed', { command: args[0] }, EXIT.FAILED);
  }
  return r.stdout;
}

/**
 * The catalogue sentence (`design.<say>`) of a refusal the person must hear, by result key. The result line names it
 * as `say`, and `run.mjs` prints it for a stop of this module. A refusal that is not here is the agent's own to clear:
 * a file it laid in `<run>/drafts/` that the writer does not take (`skill.test.mjs` holds that list).
 */
export const DRAFT_SAY = Object.freeze({
  'company-invalid': 'companyInvalid',
  'content-behind': 'contentBehind',
  'content-checkout-dirty': 'contentDirty',
  'live-types-not-own': 'liveTypesNotOwn',
  'menu-proposal-languages': 'menuLanguages',
  'no-pass': 'writeRefusedNoPass',
  'person-draft-exists': 'personDraftExists',
  'published-state-changed': 'publishedChanged',
  'snapshot-missing': 'snapshotFirst',
});

/**
 * The checkout holds everything its remote branch holds. The Studio publishes into the content REMOTE, so a checkout
 * behind it is not what visitors are served: nothing is judged or written from it (`content-behind`; the way on is a
 * pull). The remote itself is asked, never a remembered `origin/<branch>`. Commits of the run that are not pushed
 * yet are fine: the remote head only has to be part of HEAD.
 */
export async function assertCheckoutCurrent(checkout) {
  if (!existsSync(join(checkout, '.git'))) throw new DraftStop('content-not-a-checkout', {}, EXIT.USAGE);
  const branch = (await git(checkout, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  if (branch === 'HEAD') throw new DraftStop('content-not-on-a-branch', {}, EXIT.USAGE);
  const asked = await gitRaw(checkout, ['ls-remote', 'origin', `refs/heads/${branch}`]);
  if (asked.code !== 0) {
    console.error(`${TAG} ERROR git ls-remote exit ${asked.code}`);
    throw new DraftStop('content-remote-unreadable', {}, EXIT.FAILED);
  }
  const remote = asked.stdout.trim().split(/\s+/)[0] ?? '';
  if (!/^[0-9a-f]{40,64}$/.test(remote)) throw new DraftStop('content-remote-missing', {}, EXIT.USAGE);
  // an unknown commit (never fetched) and a commit HEAD does not contain both answer non-zero
  if ((await gitRaw(checkout, ['merge-base', '--is-ancestor', remote, 'HEAD'])).code !== 0) throw new DraftStop('content-behind', {});
}

/** The checkout must be a git work tree whose content root has no uncommitted change: the commit holds our paths only. */
export async function assertCleanCheckout(checkout, contentDir) {
  if (!existsSync(join(checkout, '.git'))) throw new DraftStop('content-not-a-checkout', {}, EXIT.USAGE);
  const dirty = (await git(checkout, ['status', '--porcelain', '--', contentDir])).trim();
  if (dirty !== '') throw new DraftStop('content-checkout-dirty', {});
}

/** One commit of exactly the given content paths. Returns the commit id, or `null` when there was nothing to commit. */
export async function commitContent(checkout, contentDir, paths, message) {
  if (paths.length === 0) return null;
  const files = paths.map((p) => `${contentDir}/${p}`);
  await git(checkout, ['add', '-A', '--', ...files]);
  await git(checkout, ['commit', '--quiet', '-m', message, '--', ...files]);
  return (await git(checkout, ['rev-parse', 'HEAD'])).trim();
}

/** Whether the run's record holds its snapshot. No record, or an unreadable one, is "no snapshot": nothing is written. */
function snapshotRecorded(runDir) {
  try {
    return isObject(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).snapshot);
  } catch {
    return false;
  }
}

async function main(argv) {
  const done = (exit, key, rest = {}) => {
    console.log(JSON.stringify({ step: 'drafts', exit, key, ...(DRAFT_SAY[key] ? { say: DRAFT_SAY[key] } : {}), ...rest }));
    process.exitCode = exit;
  };
  const o = {};
  const flags = new Set(['--write', '--remove-live-types']);
  const values = new Set(['--run', '--content', '--content-dir', '--remove-run-content', '--root']);
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a in o) return done(EXIT.USAGE, 'usage');
    if (flags.has(a)) o[a] = true;
    else if (values.has(a) && argv[i + 1] !== undefined) o[a] = argv[(i += 1)];
    else return done(EXIT.USAGE, 'usage');
  }
  const contentDir = o['--content-dir'] ?? 'content';
  const modes = ['--write', '--remove-live-types', '--remove-run-content'].filter((m) => o[m] !== undefined).length;
  if (!o['--run'] || !o['--content'] || modes > 1 || !/^[A-Za-z0-9._-]+$/.test(contentDir) || contentDir.startsWith('.')) {
    return done(EXIT.USAGE, 'usage');
  }
  const runDir = resolve(o['--run']);
  const checkout = resolve(o['--content']);
  const contentRoot = join(checkout, contentDir);
  const runName = runDir.split(sep).at(-1);
  try {
    // only a run folder of the clone: `--run <any folder with a drafts/ in it>` writes nothing and removes nothing
    // (a dynamic import: `preview.mjs` itself imports this module)
    try {
      (await import('./preview.mjs')).assertRunFolder(resolve(o['--root'] ?? process.cwd()), runDir);
    } catch (e) {
      return done(e?.code ?? EXIT.USAGE, e?.key ?? 'usage', e?.detail ?? {});
    }
    if (o['--remove-live-types']) {
      await assertCleanCheckout(checkout, contentDir);
      await assertCheckoutCurrent(checkout);
      const r = removeLiveTypes({ runDir, contentRoot });
      const commit = await commitContent(checkout, contentDir, r.removed, `design: the live block-type list removed (${runName})`);
      return done(EXIT.OK, r.removed.length ? 'live-types-removed' : 'nothing-to-remove', { ...r, commit });
    }
    if (o['--remove-run-content'] !== undefined) {
      await assertCleanCheckout(checkout, contentDir);
      await assertCheckoutCurrent(checkout);
      const r = removeRunContent({ runDir, contentRoot, scope: o['--remove-run-content'] });
      const commit = await commitContent(checkout, contentDir, r.removed, `design: the run's untouched content taken back (${runName})`);
      return done(EXIT.OK, r.removed.length ? 'run-content-removed' : 'nothing-to-remove', { ...r, commit });
    }
    if (!o['--write']) {
      const p = planDrafts({ source: join(runDir, RUN_DRAFTS), contentRoot, record: readRecord(runDir) });
      return done(EXIT.OK, 'plan', { writes: p.writes.map((w) => w.path), newPages: p.newPages, unchanged: p.unchanged, publishedState: p.publishedState });
    }
    if (!snapshotRecorded(runDir)) return done(EXIT.REFUSED, 'snapshot-missing');
    await assertCleanCheckout(checkout, contentDir);
    await assertCheckoutCurrent(checkout);
    // a yes holds only for what was seen: these drafts, over the published content of the passed sheet
    // (a dynamic import: `compare.mjs` itself imports this module)
    const pass = (await import('./compare.mjs')).holdingPass(runDir);
    if (pass === null) return done(EXIT.REFUSED, 'no-pass');
    const r = writeDrafts({ runDir, contentRoot, expectState: pass.publishedState });
    const commit = await commitContent(checkout, contentDir, r.written, `design: drafts and proposals of the new design (${runName})`);
    done(EXIT.OK, r.written.length ? 'written' : 'nothing-to-write', { written: r.written, newPages: r.newPages, unchanged: r.unchanged, publishedState: r.publishedState, commit });
  } catch (e) {
    if (e instanceof DraftStop) return done(e.code, e.key, e.detail);
    console.error(`${TAG} ERROR ${e?.name ?? 'Error'}`);
    done(EXIT.FAILED, 'failed');
  }
}

// Not awaited on purpose: `main` imports `compare.mjs` on the way, which imports this module. A top-level await here
// would leave this module unfinished while that import waits for it. `main` catches everything it awaits.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main(process.argv.slice(2));
