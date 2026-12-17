#!/usr/bin/env node
/**
 * The comparison of the design recipe (selfhost-design-recipe D5): the only guard of the route. The preview
 * is checked against the live site (nothing of the person's is lost: the CARRY run) and against the design (the look
 * arrived: the LOOK run). Findings fail it; the person judges the look, page by page.
 *
 *   node scripts/design/compare.mjs run    --run <run folder> --live https://<the live site>
 *                                          [--pairs <file>] [--widths 1440,390] [--round <n>] [--preview <origin>]
 *   node scripts/design/compare.mjs answer --run <run folder> --sheet <sheet id> (--page <n> [--width <px>] | --unchanged)
 *                                          (--yes | --no) --words "<what the person said>"
 *   node scripts/design/compare.mjs status --run <run folder>
 *   [--root <the clone>] [--lang hu|en]
 *
 * `run` compares the run's OWN preview and nothing else: the after-publish preview that `preview.mjs serve` is serving,
 * whose record names the commit, the drafts and the published content it was built from. It stops with
 * `preview-stale` when that commit is not the checked-out one or the drafts changed since (the way on: `preview.mjs`
 * prepare, build and serve again), and with `preview-not-own` when `--preview` names any other address. So a pass
 * always belongs to the build the person looked at.
 *
 * `run` captures every paired page in full at each width with `visual-diff.mjs`'s capture and the extraction hook of
 * `extract.mjs`: the live page, the design screen (served on loopback from `<run>/source/`, its requests limited to
 * its own files and `source.mjs` `DESIGN_HOSTS`; a blocked request is listed) and the preview page. It then judges
 * the rows of `ROWS`, writes `<run>/compare/round-<n>/summary.json` and the side-by-side sheet `sheet.html`, and
 * says where the person stands.
 *
 * The pairs file (`<run>/pairs.json`), written by the skill:
 *   { "pages": [ { "path": "/kapcsolat/", "live": "/kapcsolat/", "design": "screen-02.html" } ],
 *     "replacements": [ { "kind": "text" | "picture" | "link", "design": "…", "live": "…" } ],
 *     "interactive": [ "…" ] }
 * `path` is the page on the preview. `live` defaults to `path`; `null` says the page is new. `design` is a screen of
 * the design, or absent. A page of the live sitemap or a screen of the design that no pair names is a finding of its
 * own: leaving one out takes the person's acceptance, never the agent's note. A replacement says that a sample item of
 * the design gave way to the person's own, one to one; it counts only when the person's item is on the preview.
 *
 * **Pixels never pass or fail it.** The share of differing pixels and the worst tile are recorded per page.
 * **Behaviour is not compared.** The interactive parts the skill names are listed on the sheet for the person to try.
 *
 * Pass = both 1440 and 390 ran, both runs ran, and every row has the person's yes for THIS sheet, given on exactly
 * the findings the row has now. The sheet id covers the code commit, the run's drafts, the published content that was
 * read, the pairs file and the design source: a change of any gives a new sheet, and the old yes no longer counts. A
 * page whose pictures and findings did not change since a yes is marked, and the person may confirm those in one
 * answer (`answer --unchanged`). The tool never produces a yes: `answer` writes down what the person said, with their
 * words. That record is the person's answer written down, not a lock; the hard stops are their publish button and the
 * permission prompt on the push.
 *
 * Exit 0 pass · 1 findings or pages not judged · 2 wrong call · 3 no browser. The last stdout line is the closed JSON
 * result `{"step", "exit", "key", ...}`: numbers, ids and file names, never a text of a page. A page's and a design's
 * content is data: it is shown on the sheet as escaped text and is never followed.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { capture, compareImages, openContext, sitemapPaths } from '../operator/visual-diff.mjs';
import { run as spawnRun, toolCommand } from '../setup/spawn.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { listTree, treeHash } from './content-paths.mjs';
import { embedKind, extractHook, normalisePage, occurrences, stream, words } from './extract.mjs';
import { assertRunFolder } from './preview.mjs';
import { RUN_DRAFTS } from './drafts.mjs';
import { EXIT_NO_BROWSER, SOURCE_DIR, launchBrowser, limitToDesign, readScreens, safePath, serveFolder } from './source.mjs';

const TAG = '[design-compare]';
/** Exit codes of the comparison (design D5; the family registry's CLI namespace, C11). */
export const EXIT = Object.freeze({ PASS: 0, NOT_PASSED: 1, USAGE: 2, NO_BROWSER: EXIT_NO_BROWSER });
export const GATE_WIDTHS = Object.freeze([1440, 390]);
/** An overflow is a finding at a phone width only. */
const NARROW = 480;
/** Two background colours this close (distance in RGB) are the same colour. */
const COLOUR_DISTANCE = 24;
const PIXEL_THRESHOLD = 0.02;
export const ANSWERS_FILE = 'answers.json';
export const PASS_FILE = 'pass.json';
const COMPARE_DIR = 'compare';

/** A stop: `key` is the closed result key, `detail` holds ids, counts and file names. */
export class CompareStop extends Error {
  constructor(key, detail = {}, code = EXIT.USAGE) {
    super(key);
    this.key = key;
    this.detail = detail;
    this.code = code;
  }
}

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const trimSlash = (path) => (path.length > 1 ? path.replace(/\/+$/, '') : path) || '/';
const short = (text, max = 300) => (String(text).length > max ? `${String(text).slice(0, max)}…` : String(text));

// ── the rows of design D5: each a pure function of two read pages ──────────────────────────────

/** A page that did not answer 200, or could not be read, on either side. Nothing else of the pair is judged then. */
export function pageRow(before, after) {
  const out = [];
  if (!before.ok) out.push({ kind: 'page-missing', side: 'before', status: before.status });
  if (!after.ok) out.push({ kind: 'page-missing', side: 'preview', status: after.status });
  return out;
}

const swapFor = (ctx, kind, key) => ctx.replacements?.[kind]?.get(key);
const used = (ctx, swap) => ctx.usedReplacements?.add(swap.index);

/**
 * A text of the old side that the preview holds fewer times than the old side did. Counted, not only looked up: a lost
 * heading is a finding even when its words also stand in a sentence elsewhere. A declared replacement counts when the
 * person's own text is on the preview.
 */
export function textRow(before, after, ctx = {}) {
  const [oldAll, newAll] = [stream(before.units), stream(after.units)];
  const out = [];
  const seen = new Set();
  for (const unit of before.units) {
    if (seen.has(unit.words)) continue;
    seen.add(unit.words);
    const swap = swapFor(ctx, 'text', unit.words);
    if (swap) {
      used(ctx, swap);
      if (occurrences(newAll, swap.key) === 0) out.push({ kind: 'text-lost', text: short(unit.text), replacedBy: short(swap.live) });
      continue;
    }
    const [need, have] = [occurrences(oldAll, unit.words), occurrences(newAll, unit.words)];
    if (have < need) out.push({ kind: 'text-lost', text: short(unit.text), before: need, after: have });
  }
  return out;
}

const drawn = (unit) => unit.visible || unit.openable;

/**
 * A text the old side draws at this width (or keeps behind an opening control) that the preview has, but neither
 * draws nor keeps behind an opening control. A text the preview lost altogether belongs to `textRow`.
 */
export function hiddenTextRow(before, after, ctx = {}) {
  const [oldAll, newAll] = [stream(before.units), stream(after.units)];
  const [oldDrawn, newDrawn] = [stream(before.units.filter(drawn)), stream(after.units.filter(drawn))];
  const out = [];
  const seen = new Set();
  for (const unit of before.units.filter(drawn)) {
    if (seen.has(unit.words)) continue;
    seen.add(unit.words);
    const swap = swapFor(ctx, 'text', unit.words);
    const key = swap ? swap.key : unit.words;
    const lost = swap ? occurrences(newAll, key) === 0 : occurrences(newAll, key) < occurrences(oldAll, key);
    if (lost) continue;
    const need = swap ? 1 : occurrences(oldDrawn, key);
    const have = occurrences(newDrawn, key);
    if (have < need) out.push({ kind: 'text-hidden', text: short(swap ? swap.live : unit.text), before: need, after: have });
  }
  return out;
}

/** A link target of the old side that no link of the preview has. */
export function linkRow(before, after, ctx = {}) {
  const now = new Set(after.links);
  const out = [];
  for (const target of before.links) {
    const swap = swapFor(ctx, 'link', target);
    if (swap) used(ctx, swap);
    if (!now.has(swap ? swap.key : target)) out.push(swap ? { kind: 'link-lost', target: short(target), replacedBy: short(swap.live) } : { kind: 'link-lost', target: short(target) });
  }
  return out;
}

/** A picture of the old side (an image or a CSS background, icons aside) that is not on the preview. */
export function pictureRow(before, after, ctx = {}) {
  const now = new Set(after.pictures.map((p) => p.id));
  const out = [];
  const seen = new Set();
  for (const picture of before.pictures) {
    if (picture.icon || seen.has(picture.id)) continue;
    seen.add(picture.id);
    const swap = swapFor(ctx, 'picture', picture.id);
    if (swap) used(ctx, swap);
    if (!now.has(swap ? swap.key : picture.id)) out.push({ kind: 'picture-lost', picture: picture.id, label: picture.label, place: picture.kind, ...(swap ? { replacedBy: swap.key } : {}) });
  }
  return out;
}

/** The live page's title, meta description, share picture or an alt text that the preview no longer has. */
export function headRow(before, after) {
  const out = [];
  for (const [field, kind] of [['title', 'title-lost'], ['description', 'description-lost']]) {
    if (before.head[field] && words(before.head[field]) !== words(after.head[field])) out.push({ kind, before: short(before.head[field]), after: short(after.head[field]) });
  }
  if (before.head.share && before.head.share !== after.head.share) out.push({ kind: 'share-picture-lost', before: before.head.share, after: after.head.share });
  const alts = (page) => page.pictures.filter((p) => p.alt && words(p.alt)).map((p) => [words(p.alt), p.alt]);
  const now = new Set(alts(after).map(([key]) => key));
  for (const [key, alt] of new Map(alts(before))) if (!now.has(key)) out.push({ kind: 'alt-lost', text: short(alt) });
  return out;
}

/** Entries of `need` that `have` holds fewer times. */
function shortOf(need, have) {
  const left = new Map();
  for (const x of have) left.set(x, (left.get(x) ?? 0) + 1);
  return need.filter((x) => {
    const n = left.get(x) ?? 0;
    left.set(x, n - 1);
    return n <= 0;
  });
}

/** An embed (a map, a video, a frame) of the old side that the preview has fewer of. Against a design, by kind. */
export function embedRow(before, after, ctx = {}) {
  const key = ctx.run === 'look' ? embedKind : (e) => e;
  return shortOf(before.embeds.map(key), after.embeds.map(key)).map((embed) => ({ kind: 'embed-lost', embed: short(embed) }));
}

/**
 * A form of the old side whose fields no form of the preview holds all of. Against the live site a field is its name,
 * type and whether it is required; against a design it is its type (a drawn form has no field names).
 */
export function formRow(before, after, ctx = {}) {
  const key = ctx.run === 'look' ? (f) => f.type : (f) => `${f.name}:${f.type}${f.required ? ':required' : ''}`;
  const candidates = after.forms.map((form) => form.map(key));
  const out = [];
  for (const form of before.forms) {
    const fields = form.map(key);
    let best = null;
    let bestAt = -1;
    candidates.forEach((candidate, at) => {
      if (candidate === null) return;
      const missing = shortOf(fields, candidate);
      if (best === null || missing.length < best.length) [best, bestAt] = [missing, at];
    });
    if (best === null) out.push({ kind: 'form-fields-lost', fields: [...fields].sort() });
    else {
      candidates[bestAt] = null;
      if (best.length > 0) out.push({ kind: 'form-fields-lost', fields: [...best].sort() });
    }
  }
  return out;
}

/** On the preview itself: an image that did not load, and a page wider than a phone's screen. */
export function loadRow(_before, after, ctx = {}) {
  const out = [...new Set(after.unloaded)].map((picture) => ({ kind: 'image-unloaded', picture }));
  if (after.overflow && (ctx.width ?? 0) <= NARROW) out.push({ kind: 'overflow', scrollWidth: after.overflow.scrollWidth, viewport: after.overflow.viewport });
  return out;
}

/** The heading or the body text is set in another font family than the design's. */
export function fontRow(before, after) {
  const out = [];
  for (const role of ['heading', 'body']) {
    if (before.fonts[role] && before.fonts[role] !== after.fonts[role]) out.push({ kind: 'font-differs', role, design: before.fonts[role], preview: after.fonts[role] ?? '' });
  }
  return out;
}

const rgb = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
export const sameColour = (a, b) => Math.hypot(...rgb(a).map((c, i) => c - rgb(b)[i])) <= COLOUR_DISTANCE;

/**
 * A large background colour of the design that the preview does not have in the same section order. The two colour
 * sequences are aligned by their longest common run of sections; a design section left without a partner is the
 * finding, named with the colour the preview has in its place.
 */
export function backgroundRow(before, after) {
  const [a, b] = [before.bands, after.bands];
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) best[i][j] = sameColour(a[i].colour, b[j].colour) ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  }
  const out = [];
  let [i, j] = [0, 0];
  while (i < a.length) {
    if (j < b.length && sameColour(a[i].colour, b[j].colour)) {
      i += 1;
      j += 1;
    } else if (best[i + 1][j] === best[i][j]) {
      // no alignment needs this design section: it has no partner, and the preview section at its place is named
      out.push({ kind: 'background-missing', section: i + 1, top: a[i].top, design: a[i].colour, preview: j < b.length ? b[j].colour : '' });
      if (j < b.length && best[i + 1][j + 1] === best[i + 1][j]) j += 1;
      i += 1;
    } else {
      j += 1;
    }
  }
  return out;
}

/** The table of design D5: which row is judged against the live site (carry) and which against the design (look). */
export const ROWS = Object.freeze([
  { id: 'page', carry: true, look: true, judge: pageRow },
  { id: 'text', carry: true, look: true, judge: textRow },
  { id: 'hidden-text', carry: true, look: true, judge: hiddenTextRow },
  { id: 'link', carry: true, look: true, judge: linkRow },
  { id: 'picture', carry: true, look: true, judge: pictureRow },
  { id: 'head', carry: true, look: false, judge: headRow },
  { id: 'embed', carry: true, look: true, judge: embedRow },
  { id: 'form', carry: true, look: true, judge: formRow },
  { id: 'load', carry: true, look: true, judge: loadRow },
  { id: 'font', carry: false, look: true, judge: fontRow },
  { id: 'background', carry: false, look: true, judge: backgroundRow },
]);
/** Findings about the preview alone: the same in both runs, so they are kept once. */
const PREVIEW_KINDS = new Set(['image-unloaded', 'overflow']);

/** Every finding of one pair in one run (`ctx.run` is `carry` or `look`). A page that is missing is judged no further. */
export function comparePair(before, after, ctx) {
  const missing = pageRow(before, after);
  if (missing.length > 0) return missing.map((f) => ({ run: ctx.run, ...f }));
  return ROWS.filter((row) => row[ctx.run] && row.id !== 'page').flatMap((row) => row.judge(before, after, ctx).map((f) => ({ run: PREVIEW_KINDS.has(f.kind) ? 'preview' : ctx.run, ...f })));
}

/** One finding as a stable string, and the fingerprint of a set of findings (`null` for none). */
export const findingKey = (finding) => JSON.stringify(Object.keys(finding).sort().map((k) => [k, finding[k]]));
export function fingerprint(findings) {
  if (findings.length === 0) return null;
  return sha256(JSON.stringify([...new Set(findings.map(findingKey))].sort())).slice(0, 16);
}
const unique = (findings) => [...new Map(findings.map((f) => [findingKey(f), f])).values()];

// ── the pairs file ─────────────────────────────────────────────────────────────────────────────

const asset = (value) => {
  const text = String(value).trim();
  const hash = /^(?:asset:)?([a-f0-9]{64})(?:\.[a-z0-9]{2,5})?$/.exec(text);
  return hash ? `asset:${hash[1]}` : text;
};
const REPLACEMENT_KEY = { text: words, picture: asset, link: (v) => String(v).trim() };

/**
 * The pairs file as `{ pages, replacements, interactive }`. `screens` are the files of the design source. A wrong file
 * is a wrong call (exit 2) and names the entry by number, never by content.
 */
export function readPairs(value, screens = []) {
  const stop = (reason, entry) => new CompareStop('pairs-invalid', entry === undefined ? { reason } : { reason, entry });
  if (!isObject(value) || !Array.isArray(value.pages) || value.pages.length === 0) throw stop('no-pages');
  const unknown = Object.keys(value).filter((k) => !['v', 'pages', 'replacements', 'interactive'].includes(k));
  if (unknown.length > 0) throw stop('unknown-field');
  const page = (v) => typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !/[\s#]/.test(v);
  const pages = value.pages.map((p, i) => {
    if (!isObject(p) || !page(p.path) || Object.keys(p).some((k) => !['path', 'live', 'design'].includes(k))) throw stop('page', i + 1);
    if (p.live !== undefined && p.live !== null && !page(p.live)) throw stop('live', i + 1);
    if (p.design !== undefined && p.design !== null && (!safePath(p.design) || !screens.includes(p.design))) throw stop('design-screen-unknown', i + 1);
    return { path: p.path, live: p.live === undefined ? p.path : p.live, design: p.design ?? null };
  });
  for (const [field, name] of [['path', 'page-twice'], ['live', 'live-twice'], ['design', 'design-twice']]) {
    const named = pages.map((p) => p[field]).filter((v) => v !== null).map((v) => (field === 'design' ? v : trimSlash(v)));
    if (new Set(named).size !== named.length) throw stop(name);
  }
  const replacements = (value.replacements ?? []).map((r, i) => {
    if (!isObject(r) || !Object.hasOwn(REPLACEMENT_KEY, r.kind) || typeof r.design !== 'string' || typeof r.live !== 'string') throw stop('replacement', i + 1);
    const [from, key] = [REPLACEMENT_KEY[r.kind](r.design), REPLACEMENT_KEY[r.kind](r.live)];
    if (!from || !key) throw stop('replacement', i + 1);
    return { index: i, kind: r.kind, design: r.design, live: r.live, from, key };
  });
  // one to one: a sample item gives way to one item of the person's, and no item of theirs stands for two
  for (const side of ['from', 'key']) {
    const named = replacements.map((r) => `${r.kind}\0${r[side]}`);
    if (new Set(named).size !== named.length) throw stop('replacement-not-one-to-one');
  }
  const interactive = value.interactive ?? [];
  if (!Array.isArray(interactive) || !interactive.every((s) => typeof s === 'string')) throw stop('interactive');
  return { pages, replacements, interactive };
}

/** The replacements as lookup tables for the look run. */
export function replacementTables(replacements) {
  const tables = { text: new Map(), picture: new Map(), link: new Map() };
  for (const r of replacements) tables[r.kind].set(r.from, r);
  return tables;
}

/** The pages of the live sitemap and the screens of the design that no pair names: each one a row of its own. */
export function leftOut(livePaths, screens, pages) {
  const live = new Set(pages.map((p) => p.live).filter((p) => p !== null).map(trimSlash));
  const design = new Set(pages.map((p) => p.design).filter(Boolean));
  return [
    ...[...new Set(livePaths.map(trimSlash))].filter((p) => !live.has(p)).sort().map((ref) => ({ side: 'live', ref })),
    ...screens.filter((s) => !design.has(s)).map((ref) => ({ side: 'design', ref })),
  ];
}

// ── the sheet id, the answers and the verdict ──────────────────────────────────────────────────

/** The id of a sheet: what the person's yes is bound to. Any change of an input gives another id. */
export function sheetId({ commit, drafts, publishedState, pairs, source }) {
  return sha256(JSON.stringify([commit, drafts, publishedState, pairs, source])).slice(0, 16);
}

export { treeHash };

const rowKey = (row) => (row.kind === 'page' ? `page:${row.path}@${row.width}` : `left-out:${row.side}:${row.ref}`);
/** What a yes is given on: the row's findings and its pictures. */
const rowPrint = (row) => sha256(JSON.stringify([row.fingerprint, row.pictures ?? null])).slice(0, 16);

/** The recorded answers of a run, oldest first. An unreadable record is a wrong call, never "no answers". */
export function readAnswers(runDir) {
  const file = join(runDir, ANSWERS_FILE);
  if (!existsSync(file)) return [];
  let record;
  try {
    record = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new CompareStop('answers-unreadable');
  }
  const entry = (a) => isObject(a) && typeof a.sheet === 'string' && typeof a.row === 'string' && ['yes', 'no'].includes(a.answer) && typeof a.words === 'string' && typeof a.print === 'string';
  if (record?.v !== 1 || !Array.isArray(record.answers) || !record.answers.every(entry)) throw new CompareStop('answers-unreadable');
  return record.answers;
}

/**
 * Where the person stands on a summary. A row's state:
 * - `yes`: their yes for this sheet, on exactly the findings and pictures the row has now;
 * - `no`: their no for this sheet;
 * - `new-finding`: a yes for this sheet, but the row's findings or pictures are no longer the ones it was given on;
 * - `unjudged`: no answer for this sheet. `unchanged` marks one whose pictures and findings are those of an earlier yes.
 * It passes when both gate widths and both runs ran and every row is `yes`. There is no other way to a pass.
 */
export function judge(summary, answers) {
  const partial = [
    ...GATE_WIDTHS.filter((w) => !summary.widths.includes(w)).map((w) => `width-${w}-not-compared`),
    ...['carry', 'look'].filter((r) => !summary.runs.includes(r)).map((r) => `${r}-run-missing`),
  ];
  const rows = summary.rows.map((row) => {
    const mine = answers.filter((a) => a.row === row.key);
    const current = mine.filter((a) => a.sheet === summary.sheet.id).at(-1);
    let state = 'unjudged';
    if (current?.answer === 'no') state = 'no';
    else if (current) state = current.print === row.print && (current.findings ?? null) === row.fingerprint ? 'yes' : 'new-finding';
    const unchanged = state === 'unjudged' && mine.some((a) => a.sheet !== summary.sheet.id && a.answer === 'yes' && a.print === row.print && (a.findings ?? null) === row.fingerprint);
    return { key: row.key, number: row.number, state, unchanged };
  });
  const open = rows.filter((r) => r.state !== 'yes');
  return {
    pass: partial.length === 0 && rows.length > 0 && open.length === 0,
    partial,
    rows,
    toJudge: [...new Set(open.map((r) => r.number))].sort((a, b) => a - b),
    unchanged: [...new Set(rows.filter((r) => r.unchanged).map((r) => r.number))].sort((a, b) => a - b),
    findings: summary.rows.reduce((n, r) => n + r.findings.length, 0),
  };
}

function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

/** The newest round's summary of a run, or a wrong call when no comparison ran. */
export function readSummary(runDir) {
  try {
    const { dir } = JSON.parse(readFileSync(join(runDir, COMPARE_DIR, 'current.json'), 'utf8'));
    if (typeof dir !== 'string' || !/^round-\d+$/.test(dir)) throw new Error('pointer');
    return JSON.parse(readFileSync(join(runDir, COMPARE_DIR, dir, 'summary.json'), 'utf8'));
  } catch {
    throw new CompareStop('no-comparison');
  }
}

/** The pass of a run as `push.mjs` reads it: `{ sheet, commit, drafts, publishedState, … }`, or `null`. */
export function readPass(runDir) {
  try {
    const pass = JSON.parse(readFileSync(join(runDir, PASS_FILE), 'utf8'));
    return pass?.v === 1 && typeof pass.commit === 'string' && typeof pass.sheet === 'string' ? pass : null;
  } catch {
    return null;
  }
}

/** Judges the summary against the recorded answers and keeps `pass.json` true to it: written on a pass, gone otherwise. */
export function settle(runDir, summary, now = new Date()) {
  const verdict = judge(summary, readAnswers(runDir));
  const file = join(runDir, PASS_FILE);
  if (verdict.pass) writeAtomic(file, `${JSON.stringify({ v: 1, sheet: summary.sheet.id, ...summary.sheet.inputs, round: summary.round, at: now.toISOString() }, null, 2)}\n`);
  else rmSync(file, { force: true });
  return verdict;
}

/**
 * The pass that holds NOW, or `null`: the newest sheet is re-judged against the recorded answers, and the run's drafts
 * are still the ones that sheet covered. Whoever acts on a yes (`push.mjs`, `drafts.mjs --write`) asks this, and then
 * compares the pass's own `commit` and `publishedState` with what it is about to send or write over.
 */
export function holdingPass(runDir) {
  try {
    const verdict = settle(runDir, readSummary(runDir));
    const pass = readPass(runDir);
    return verdict.pass && pass !== null && pass.drafts === treeHash(join(runDir, RUN_DRAFTS)) ? pass : null;
  } catch (e) {
    if (e instanceof CompareStop) return null;
    throw e;
  }
}

/**
 * Writes down what the person said. `page` is a number of the sheet (with `width`, one width of it), or `unchanged`
 * takes every row marked unchanged. The sheet id must be the one of the newest sheet: an answer to an older sheet is
 * refused, so a yes is never carried over a change. Returns `{ recorded, verdict }`.
 */
export function recordAnswer({ runDir, sheet, page, width, unchanged = false, answer, words: said, now = new Date() }) {
  if (!['yes', 'no'].includes(answer) || typeof said !== 'string' || said.trim() === '') throw new CompareStop('answer-incomplete');
  const summary = readSummary(runDir);
  if (sheet !== summary.sheet.id) throw new CompareStop('stale-sheet', { sheet: summary.sheet.id });
  const answers = readAnswers(runDir);
  let rows;
  if (unchanged) {
    if (answer !== 'yes' || page !== undefined) throw new CompareStop('answer-incomplete');
    const marked = new Set(judge(summary, answers).rows.filter((r) => r.unchanged).map((r) => r.key));
    rows = summary.rows.filter((r) => marked.has(r.key));
  } else {
    rows = summary.rows.filter((r) => r.number === page && (width === undefined || r.width === width));
  }
  if (rows.length === 0) throw new CompareStop('no-such-page');
  const at = now.toISOString();
  for (const row of rows) answers.push({ sheet, row: row.key, answer, words: said.trim().slice(0, 2000), at, findings: row.fingerprint, print: row.print });
  writeAtomic(join(runDir, ANSWERS_FILE), `${JSON.stringify({ v: 1, answers }, null, 2)}\n`);
  return { recorded: rows.length, verdict: settle(runDir, summary, now) };
}

// ── the sheet ──────────────────────────────────────────────────────────────────────────────────

const html = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** A share as a percentage the way the sheet's language writes it: a decimal comma in Hungarian. */
export const percent = (share, lang = 'hu') => `${lang === 'hu' ? (share * 100).toFixed(2).replace('.', ',') : (share * 100).toFixed(2)}%`;

const FINDING_TEXT = {
  'page-missing': (f) => ['findingPageMissing', { status: f.status }],
  'text-lost': (f) => (f.replacedBy ? ['findingTextReplaced', { text: f.replacedBy }] : ['findingTextLost', { text: f.text }]),
  'text-hidden': (f) => ['findingTextHidden', { text: f.text }],
  'link-lost': (f) => ['findingLinkLost', { target: f.replacedBy ?? f.target }],
  'picture-lost': (f) => ['findingPictureLost', { picture: f.label }],
  'title-lost': (f) => ['findingTitleLost', { before: f.before, after: f.after }],
  'description-lost': (f) => ['findingDescriptionLost', { before: f.before, after: f.after }],
  'share-picture-lost': () => ['findingShareLost', {}],
  'alt-lost': (f) => ['findingAltLost', { text: f.text }],
  'embed-lost': (f) => ['findingEmbedLost', { embed: f.embed }],
  'form-fields-lost': (f) => ['findingFormLost', { fields: f.fields.join(', ') }],
  'image-unloaded': (f) => ['findingImageUnloaded', { picture: f.picture }],
  overflow: (f) => ['findingOverflow', { scrollWidth: f.scrollWidth, viewport: f.viewport }],
  'font-differs': (f, t) => ['findingFont', { role: t(f.role === 'heading' ? 'fontHeading' : 'fontBody'), design: f.design, preview: f.preview }],
  'background-missing': (f) => ['findingBackground', { section: f.section, design: f.design, preview: f.preview || '–' }],
  'page-unpaired': (f) => [f.side === 'live' ? 'sheetLeftOutLive' : 'sheetLeftOutDesign', { ref: f.ref }],
};
export const FINDING_KINDS = Object.freeze(Object.keys(FINDING_TEXT));
const RUN_KEY = { carry: 'sheetRunCarry', look: 'sheetRunLook', preview: 'sheetRunPreview' };

/**
 * The side-by-side sheet as one HTML text. Every sentence of ours comes from the catalogue; everything that came from
 * a page or a design is escaped text, and no address from them becomes a link.
 */
export function renderSheet(summary, dir, { lang = 'hu', verdict = null } = {}) {
  // a catalogue sentence takes the page's values as plain text: the whole sentence is escaped after it is filled in
  const t = (key, vars = {}) => msg(key, vars, lang, 'design');
  const e = (key, vars = {}) => html(t(key, vars));
  const state = new Map((verdict?.rows ?? []).map((r) => [r.key, r]));
  const shot = (row, side, label) => {
    const file = row.files?.[side];
    if (!file) return `<figure><figcaption>${html(label)}</figcaption><p class="none">${e('sheetNoPicture')}</p></figure>`;
    const href = html(pathToFileURL(join(dir, file)).href);
    return `<figure><figcaption>${html(label)}</figcaption><a href="${href}" target="_blank" rel="noopener"><img loading="lazy" alt="${html(label)}" src="${href}"></a></figure>`;
  };
  const findingList = (row) => {
    if (row.findings.length === 0) return `<p class="clean">${e('sheetNoFindings')}</p>`;
    const items = row.findings.map((f) => {
      const [key, vars] = FINDING_TEXT[f.kind](f, t);
      return `<li><span class="run">${e(RUN_KEY[f.run] ?? 'sheetRunPreview')}</span> ${e(key, vars)}</li>`;
    });
    return `<p class="found">${e('sheetFindings', { count: row.findings.length })}</p><ul>${items.join('')}</ul>`;
  };
  // one number per row: the design's when a design screen was compared, else the live site's; the sentence says which
  const pixels = (row) => {
    const [key, p] = row.pixels?.look ? ['sheetPixelsDesign', row.pixels.look] : ['sheetPixelsLive', row.pixels?.carry];
    return p ? `<p class="pixels">${e(key, { share: percent(p.share, lang), tile: percent(p.worstTile, lang) })}</p>` : '';
  };
  const sections = [];
  const numbers = [...new Set(summary.rows.map((r) => r.number))];
  for (const number of numbers) {
    const rows = summary.rows.filter((r) => r.number === number);
    if (rows[0].kind === 'left-out') {
      sections.push(`<section class="left-out" id="p${number}"><h2>${e('sheetLeftOut', { number })}</h2>${findingList(rows[0])}</section>`);
      continue;
    }
    const widths = rows.map((row) => {
      const mark = state.get(row.key)?.unchanged ? `<p class="unchanged">${e('sheetUnchanged')}</p>` : '';
      return `<div class="width${row.findings.length ? ' has-findings' : ''}"><h3>${e('sheetWidth', { width: row.width })}</h3>${mark}${findingList(row)}${pixels(row)}
<div class="shots">${shot(row, 'live', t('sheetLive'))}${shot(row, 'design', t('sheetDesign'))}${shot(row, 'preview', t('sheetPreview'))}</div></div>`;
    });
    sections.push(`<section id="p${number}"><h2>${e('sheetPage', { number, path: rows[0].path })}</h2>${widths.join('\n')}</section>`);
  }
  const list = (titleKey, vars, items) => (items.length ? `<p>${e(titleKey, vars)}</p><ul>${items.map((i) => `<li>${html(i)}</li>`).join('')}</ul>` : '');
  // the sheet lists the person's text; pictures and links are counted, never printed (their keys are internal paths and hashes)
  const texts = summary.replacements.filter((r) => r.kind === 'text');
  const others = { pictures: summary.replacements.filter((r) => r.kind === 'picture').length, links: summary.replacements.filter((r) => r.kind === 'link').length };
  const blocked = summary.blocked.length ? `<p>${e('sheetBlocked', { hosts: summary.blocked.map((b) => `${b.host} (${b.count})`).join(', ') })}</p>` : '';
  // a finding against the design may be the design's own sample text or picture: said once, where such a finding stands
  const lookNote = summary.rows.some((r) => r.kind === 'page' && r.findings.some((f) => f.run === 'look')) ? `<p class="note">${e('sheetLookNote')}</p>` : '';
  return `<!doctype html><html lang="${html(lang)}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e('sheetTitle')}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:16px;color:#111}h1{font-size:22px}h2{font-size:18px;margin:28px 0 4px;border-top:2px solid #999;padding-top:12px}h3{font-size:15px;margin:14px 0 4px}.answer{background:#fef3c7;padding:10px 14px;border-left:4px solid #b45309}.shots{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;align-items:start}figure{margin:0}figcaption{font-weight:600}img{width:100%;border:1px solid #ccc}.none{color:#666;border:1px dashed #bbb;padding:24px;text-align:center}.has-findings{border-left:4px solid #c00;padding-left:10px}.found{color:#b00;font-weight:600}.clean{color:#166534}.run{color:#555;font-style:italic}.unchanged{color:#1d4ed8}.pixels{color:#555}.note{background:#eff6ff;padding:10px 14px;border-left:4px solid #1d4ed8}li{overflow-wrap:anywhere}</style>
<h1>${e('sheetTitle')}</h1>
<p class="answer">${e('sheetAnswerLine', { sheet: summary.sheet.id })}</p>
<p>${e('sheetMeta', { round: summary.round, commit: String(summary.sheet.inputs.commit).slice(0, 12), date: summary.at.slice(0, 16).replace('T', ' ') })}</p>
${list('sheetInteractive', {}, summary.interactive)}
${list('sheetReplacements', { count: texts.length }, texts.map((r) => `${r.design} → ${r.live}`))}
${others.pictures + others.links ? `<p>${e('sheetReplacementsOther', others)}</p>` : ''}
${blocked}
${lookNote}
${sections.join('\n')}
</html>
`;
}

// ── the capture ────────────────────────────────────────────────────────────────────────────────

const fileName = (path, index) => `${String(index + 1).padStart(4, '0')}-${path.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'home'}`;
const HIDE_BANNER = `(() => { const add = () => { const s = document.createElement('style'); s.textContent = '[data-design-preview-banner]{display:none!important}'; document.documentElement.appendChild(s); }; if (document.documentElement) add(); else document.addEventListener('readystatechange', add, { once: true }); })()`;

/**
 * Captures and judges every pair at every width and returns the summary. `sides` holds the origins: `preview` always,
 * `live` and `design` (a folder) when that run takes place. It needs a browser; everything it decides is in the row
 * functions above. `capturePage` and `browser` can be given by a test.
 */
export async function runCompare({ outDir, sides, pairs, livePaths = [], screens = [], widths = [...GATE_WIDTHS], inputs, round = 1, browser = null, now = new Date(), log = () => {} }) {
  const own = browser ?? (await launchBrowser().catch((e) => {
    throw new CompareStop(e?.key ?? 'no-browser', {}, EXIT.NO_BROWSER);
  }));
  const { default: sharp } = await import('sharp');
  const served = sides.design ? await serveFolder(sides.design) : null;
  const ownHosts = sides.live ? [new URL(sides.live).host.replace(/^www\./, '')] : [];
  const pathMap = new Map(pairs.pages.filter((p) => p.design).map((p) => [`/${p.design}`, trimSlash(p.path)]));
  const tables = replacementTables(pairs.replacements);
  const usedReplacements = new Set();
  const blocked = [];
  const rows = [];
  try {
    for (const width of widths) {
      mkdirSync(join(outDir, String(width)), { recursive: true });
      const contexts = { preview: await openContext(own, 'new', sides.preview, width) };
      await contexts.preview.addInitScript(HIDE_BANNER);
      if (sides.live) contexts.live = await openContext(own, 'old', sides.live, width);
      if (served) {
        // the design's own context: the same screen as the other two, and no service worker (its requests would pass the limit)
        contexts.design = await own.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce', colorScheme: 'light', locale: 'hu-HU', timezoneId: 'Europe/Budapest', serviceWorkers: 'block' });
        await limitToDesign(contexts.design, served.origin, blocked);
      }
      const options = { dismiss: [], hide: [], oldOrigin: sides.live ?? sides.preview, extract: extractHook };
      for (const [index, pair] of pairs.pages.entries()) {
        const shots = {
          preview: await capture(contexts.preview, sides.preview, pair.path, options),
          live: contexts.live && pair.live !== null ? await capture(contexts.live, sides.live, pair.live, options) : null,
          design: contexts.design && pair.design ? await capture(contexts.design, served.origin, `/${pair.design.split('/').map(encodeURIComponent).join('/')}`, options) : null,
        };
        const read = {
          preview: normalisePage(shots.preview, { ownHosts }),
          live: shots.live && normalisePage(shots.live, { ownHosts }),
          design: shots.design && normalisePage(shots.design, { ownHosts, pathMap }),
        };
        const row = { number: index + 1, kind: 'page', path: pair.path, width, live: pair.live, design: pair.design, status: {}, files: {}, pictures: {}, pixels: {} };
        for (const side of ['live', 'design', 'preview']) {
          if (!shots[side]) continue;
          row.status[side] = shots[side].status;
          if (!shots[side].png) continue;
          row.files[side] = `${width}/${fileName(pair.path, index)}-${side}.png`;
          row.pictures[side] = sha256(shots[side].png);
          writeFileSync(join(outDir, row.files[side]), shots[side].png);
        }
        const findings = [];
        for (const [run, side, ctx] of [['carry', 'live', { run: 'carry', width }], ['look', 'design', { run: 'look', width, replacements: tables, usedReplacements }]]) {
          if (!read[side]) continue;
          findings.push(...comparePair(read[side], read.preview, ctx));
          if (shots[side].png && shots.preview.png) {
            const measured = await compareImages(sharp, shots[side].png, shots.preview.png, PIXEL_THRESHOLD);
            row.pixels[run] = { share: measured.ratio, worstTile: measured.worstTile, beforeHeight: measured.oldHeight, previewHeight: measured.newHeight };
          }
        }
        // a page with nothing to compare against is still a page: it must at least answer and load
        if (!read.live && !read.design) findings.push(...(read.preview.ok ? loadRow(null, read.preview, { width }).map((f) => ({ run: 'preview', ...f })) : pageRow({ ok: true }, read.preview).map((f) => ({ run: 'preview', ...f }))));
        row.findings = unique(findings);
        rows.push(row);
        log(`${TAG} ${width} page ${row.number}: ${row.findings.length} finding(s)`);
      }
      await Promise.all(Object.values(contexts).map((c) => c.close()));
    }
  } finally {
    if (served) await served.close();
    if (!browser) await own.close();
  }
  let number = pairs.pages.length;
  for (const left of leftOut(livePaths, screens, pairs.pages)) {
    number += 1;
    rows.push({ number, kind: 'left-out', side: left.side, ref: left.ref, findings: [{ run: left.side === 'live' ? 'carry' : 'look', kind: 'page-unpaired', side: left.side, ref: left.ref }] });
  }
  for (const row of rows) Object.assign(row, { key: rowKey(row), fingerprint: fingerprint(row.findings) });
  for (const row of rows) row.print = rowPrint(row);
  const hosts = new Map();
  for (const b of blocked) hosts.set(b.host, (hosts.get(b.host) ?? 0) + 1);
  return {
    v: 1,
    sheet: { id: sheetId(inputs), inputs },
    round,
    at: now.toISOString(),
    widths: [...widths],
    runs: [...(sides.live ? ['carry'] : []), ...(sides.design ? ['look'] : [])],
    rows,
    replacements: pairs.replacements.map((r) => ({ kind: r.kind, design: short(r.design), live: short(r.live), used: usedReplacements.has(r.index) })),
    interactive: pairs.interactive,
    blocked: [...hosts.entries()].map(([host, count]) => ({ host, count })).sort((a, b) => (a.host < b.host ? -1 : 1)),
  };
}

/** Writes the summary and the sheet of a round, makes it the current one, and settles the verdict. */
export function writeRound({ runDir, outDir, summary, lang = 'hu', now = new Date() }) {
  mkdirSync(outDir, { recursive: true });
  writeAtomic(join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  writeAtomic(join(runDir, COMPARE_DIR, 'current.json'), `${JSON.stringify({ v: 1, round: summary.round, dir: `round-${summary.round}` })}\n`);
  const verdict = settle(runDir, summary, now);
  writeAtomic(join(outDir, 'sheet.html'), renderSheet(summary, outDir, { lang, verdict }));
  return { verdict, sheet: pathToFileURL(join(outDir, 'sheet.html')).href };
}

// ── the command ────────────────────────────────────────────────────────────────────────────────

function bareOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new CompareStop('origin-invalid');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.username || url.password) throw new CompareStop('origin-invalid');
  return url.origin;
}

async function git(root, args) {
  const c = toolCommand('git', ['-C', root, ...args]);
  if (!c.file) throw new CompareStop('git-missing');
  const r = await spawnRun(c.file, c.args, { env: c.env });
  if (r.code !== 0) throw new CompareStop('git-failed', { command: args[0] });
  return r.stdout;
}

function nextRound(runDir) {
  let last = 0;
  try {
    for (const name of readdirSync(join(runDir, COMPARE_DIR))) last = Math.max(last, Number(/^round-(\d+)$/.exec(name)?.[1] ?? 0));
  } catch {
    last = 0;
  }
  return last + 1;
}

async function commandRun(o, root, runDir, lang) {
  if (!o['--live']) throw new CompareStop('usage');
  const live = bareOrigin(o['--live']);
  // The pictures are of the run's OWN preview, and of nothing else: `preview.mjs serve` wrote down its address and
  // the commit, the drafts and the published content it was built from. Another address (the live site itself, an
  // older build somewhere) could never be what the person's yes is about, so it gives no sheet at all.
  let served;
  try {
    served = JSON.parse(readFileSync(join(runDir, 'preview', 'after-publish', 'server.json'), 'utf8'));
  } catch {
    served = null;
  }
  if (!isObject(served) || ![served.url, served.commit, served.drafts, served.publishedState].every((v) => typeof v === 'string' && v !== '')) throw new CompareStop('preview-not-running');
  const preview = bareOrigin(served.url);
  if (o['--preview'] !== undefined && bareOrigin(o['--preview']) !== preview) throw new CompareStop('preview-not-own');
  const widths = (o['--widths'] ?? GATE_WIDTHS.join(',')).split(',').map(Number);
  if (!widths.every((w) => Number.isInteger(w) && w >= 200 && w <= 4000) || new Set(widths).size !== widths.length) throw new CompareStop('usage');
  const round = o['--round'] === undefined ? nextRound(runDir) : Number(o['--round']);
  if (!Number.isInteger(round) || round < 1) throw new CompareStop('usage');
  const outDir = join(runDir, COMPARE_DIR, `round-${round}`);
  if (existsSync(outDir)) throw new CompareStop('round-exists', { round });

  // the sheet id must cover the code the preview was built from: an uncommitted change would not be in it
  if ((await git(root, ['status', '--porcelain'])).trim() !== '') throw new CompareStop('uncommitted-changes');
  const commit = (await git(root, ['rev-parse', 'HEAD'])).trim();
  // a fix committed, or a draft changed, after the build: the preview shows the old one (`preview.mjs` again)
  const drafts = treeHash(join(runDir, RUN_DRAFTS));
  if (served.commit !== commit) throw new CompareStop('preview-stale', { reason: 'commit' });
  if (served.drafts !== drafts) throw new CompareStop('preview-stale', { reason: 'drafts' });
  const { publishedState } = served;

  const record = readScreens(runDir);
  const screens = record ? record.screens.map((s) => s.file) : [];
  const pairsFile = resolve(o['--pairs'] ?? join(runDir, 'pairs.json'));
  let pairsBytes;
  let pairs;
  try {
    pairsBytes = readFileSync(pairsFile);
    pairs = readPairs(JSON.parse(pairsBytes.toString('utf8')), screens);
  } catch (e) {
    if (e instanceof CompareStop) throw e;
    throw new CompareStop('pairs-invalid', { reason: 'unreadable' });
  }
  // The live sitemap is what names a page the pairs left out. No sitemap, or an empty one (`null`), stops the run just
  // as an unreadable one does: without it the rows would cover only what the pairs file lists, and could pass.
  let livePaths;
  try {
    livePaths = await sitemapPaths(live);
  } catch {
    livePaths = null;
  }
  if (livePaths === null) throw new CompareStop('live-sitemap-unreadable', {}, EXIT.NOT_PASSED);
  const inputs = { commit, drafts, publishedState, pairs: sha256(pairsBytes), source: record?.hash ?? null };
  const summary = await runCompare({ outDir, sides: { live, preview, design: record ? join(runDir, SOURCE_DIR) : null }, pairs, livePaths, screens, widths, inputs, round, log: (line) => console.error(line) });
  return { summary, ...writeRound({ runDir, outDir, summary, lang }) };
}

const report = (verdict) => ({ findings: verdict.findings, toJudge: verdict.toJudge, unchanged: verdict.unchanged, partial: verdict.partial });

async function main(argv) {
  const done = (exit, key, rest = {}) => {
    console.log(JSON.stringify({ step: 'compare', exit, key, ...rest }));
    process.exitCode = exit;
  };
  const [command, ...rest] = argv;
  const o = {};
  const flags = new Set(['--yes', '--no', '--unchanged']);
  const values = new Set(['--run', '--root', '--lang', '--live', '--preview', '--pairs', '--widths', '--round', '--sheet', '--page', '--width', '--words']);
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i];
    if (a in o) return done(EXIT.USAGE, 'usage');
    if (flags.has(a)) o[a] = true;
    else if (values.has(a) && rest[i + 1] !== undefined) o[a] = rest[(i += 1)];
    else return done(EXIT.USAGE, 'usage');
  }
  const lang = o['--lang'] ?? 'hu';
  if (!['run', 'answer', 'status'].includes(command) || !o['--run'] || !['hu', 'en'].includes(lang)) return done(EXIT.USAGE, 'usage');
  const root = resolve(o['--root'] ?? process.cwd());
  const runDir = resolve(o['--run']);
  try {
    try {
      assertRunFolder(root, runDir);
    } catch (e) {
      return done(EXIT.USAGE, e?.key ?? 'usage', e?.detail ?? {});
    }
    if (command === 'run') {
      const { summary, verdict, sheet } = await commandRun(o, root, runDir, lang);
      return done(verdict.pass ? EXIT.PASS : EXIT.NOT_PASSED, verdict.pass ? 'pass' : 'not-passed', { sheet, sheetId: summary.sheet.id, round: summary.round, pages: new Set(summary.rows.map((r) => r.number)).size, ...report(verdict) });
    }
    if (command === 'status') {
      const summary = readSummary(runDir);
      const verdict = settle(runDir, summary);
      return done(verdict.pass ? EXIT.PASS : EXIT.NOT_PASSED, verdict.pass ? 'pass' : 'not-passed', { sheetId: summary.sheet.id, round: summary.round, ...report(verdict) });
    }
    if (Boolean(o['--yes']) === Boolean(o['--no']) || !o['--sheet'] || !o['--words'] || Boolean(o['--unchanged']) === (o['--page'] !== undefined)) return done(EXIT.USAGE, 'usage');
    const page = o['--page'] === undefined ? undefined : Number(o['--page']);
    const width = o['--width'] === undefined ? undefined : Number(o['--width']);
    if ((page !== undefined && !Number.isInteger(page)) || (width !== undefined && !Number.isInteger(width))) return done(EXIT.USAGE, 'usage');
    const { recorded, verdict } = recordAnswer({ runDir, sheet: o['--sheet'], page, width, unchanged: Boolean(o['--unchanged']), answer: o['--yes'] ? 'yes' : 'no', words: o['--words'] });
    done(EXIT.PASS, 'recorded', { recorded, pass: verdict.pass, ...report(verdict) });
  } catch (e) {
    if (e instanceof CompareStop) return done(e.code, e.key, e.detail);
    console.error(`${TAG} ERROR ${e?.name ?? 'Error'}`);
    done(EXIT.NOT_PASSED, 'failed');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
