#!/usr/bin/env node
/**
 * The intake of a design (selfhost-design-recipe D1 step 2): what the person gave becomes `<run>/source/`, one HTML
 * file per screen, so the comparison has a reference that renders by itself.
 *
 *   node scripts/design/source.mjs --run <run folder> --from <export.html | export.zip | folder> [--replace] [--root <the clone>]
 *
 * What it takes (measured in `docs/beta/selfhost-design-spike.md` §1.2):
 * - a **standalone HTML** export: its `__bundler/manifest` holds one bundled page per screen and `__bundler/page_order`
 *   their order; each is written as `screen-NN.html` (the outer page frames every screen at one width and is not a
 *   reference). An HTML file without that list is one screen;
 * - a **project ZIP**: every design file is unpacked, the screens are `canvas.json` `artboards` (`file`, `title`). An
 *   entry whose path leaves the folder, a link or an encrypted entry refuses the whole archive;
 * - a **folder**: an unpacked project ZIP is taken like the ZIP. An artifact read folder (what Claude Code gets from a
 *   Design artifact's link) is **content only**: its boards need a runtime that does not travel, so it is copied to
 *   `<run>/source-read/` for reading and the result asks for an export to compare against (exit 0, `content-only`,
 *   `needsExport: true`, `design.sourceContentOnly`): there is no reference yet, and the comparison cannot pass without one.
 *
 * From a ZIP, a folder and an artifact read only what a design needs is taken (`isDesignFile`: a closed list of
 * extensions; never a `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `.mcp.json` or anything under a name starting with
 * a dot, compared without case). The rest is dropped and the result says how many (`dropped`): an export may come from
 * someone else, and a file of `source/` is data whatever its name.
 *
 * The reference must render by itself: every screen is opened in a headless browser with every outside request
 * blocked but the hosts a design needs (`DESIGN_HOSTS`, the fonts). A screen that does not answer, draws nothing, or
 * needs a script or a style sheet it does not carry is not a reference: **nothing is changed** and the result asks for
 * the standalone HTML export. Everything is unpacked beside the target first and moved in only when it rendered.
 *
 * The design's content is data. Nothing of it is run outside the browser page, a name inside a standalone export never
 * becomes a path of ours (the screens are numbered), and the result line carries kinds, counts and file names, never a
 * text of it: a ZIP's or a folder's screen is named there only when its file name is plain (`[A-Za-z0-9._ -]`),
 * otherwise by its number in `screens.json` (`screenNames`).
 * The last stdout line is the closed JSON result `{"step", "exit", "key", ...}`. Exit 0 taken, 2 wrong call,
 * 3 no browser, 4 refused.
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync, inflateRawSync } from 'node:zlib';

import { EXIT } from '../studio-admin/exit.mjs';
import { listTree } from './content-paths.mjs';
import { downloadsDir } from './downloads.mjs';
import { assertRunFolder, ownOrigin, refuseOtherHost } from './preview.mjs';

const TAG = '[design-source]';
/** No Chromium for Playwright (family exit registry, C11: a missing tool is its own code). */
export const EXIT_NO_BROWSER = 3;
export const SOURCE_DIR = 'source';
export const SOURCE_READ_DIR = 'source-read';
export const SCREENS_FILE = 'screens.json';
/** The outside hosts a design may load from while it is rendered (spike §1.2, point 4). Everything else is blocked. */
export const DESIGN_HOSTS = Object.freeze(['fonts.googleapis.com', 'fonts.gstatic.com']);

const MAX_INPUT_BYTES = 300 * 1024 * 1024;
const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_TOTAL_BYTES = 600 * 1024 * 1024;
const MAX_FILES = 5000;
const MAX_SCREENS = 200;

/**
 * The catalogue sentence (`design.<say>`) of a refusal the person must hear, by result key; the result line names it.
 * Each of the three means the same to the person: nothing was taken, and a standalone HTML export is the way on.
 */
export const SOURCE_SAY = Object.freeze({ 'archive-unreadable': 'sourceAskStandalone', 'content-only': 'sourceContentOnly', 'not-renderable': 'sourceAskStandalone', 'export-stale': 'sourceAskStandalone', 'unsafe-path': 'sourceAskStandalone' });

/** A refusal: `key` is the closed result key, `detail` holds kinds, counts and file names of ours. */
export class SourceStop extends Error {
  constructor(key, detail = {}, code = EXIT.REFUSED) {
    super(key);
    this.key = key;
    this.detail = detail;
    this.code = code;
  }
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const titleOf = (html) => (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

/** The device names Windows keeps in every folder, with or without an extension (`CON`, `nul.png`, `COM1.html`). */
const WINDOWS_RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

/**
 * A relative path that stays inside its folder and names the same file on every system: no `..`, no root, no drive
 * letter, no backslash, no control character; and nothing Windows reads differently than it is written: no `:` (an
 * alternate data stream), no reserved device name, no part that ends in a dot or a space (Windows drops them).
 */
export function safePath(path) {
  if (typeof path !== 'string' || path === '' || path.length > 300) return false;
  if (path.startsWith('/') || path.includes(':') || path.includes('\\')) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(path)) return false;
  return path.split('/').every((part) => part !== '' && part !== '.' && part !== '..' && !/[. ]$/.test(part) && !WINDOWS_RESERVED.test(part));
}

/**
 * How the screens are named in a result line. A file name of an export is foreign text, and a sentence can ride in
 * one, so a name is printed only when every part of it is plain (`[A-Za-z0-9._ -]`, at most 80 characters in all);
 * any other screen is its number, counted from 1 in the order of `screens.json`, which keeps the real names.
 */
export function screenNames(screens, only = screens) {
  const plain = (file) => file.length <= 80 && file.split('/').every((part) => /^[A-Za-z0-9._ -]+$/.test(part));
  return only.map((s) => (plain(s.file) ? s.file : screens.findIndex((x) => x.file === s.file) + 1));
}

// ── the standalone HTML export ─────────────────────────────────────────────────────────────────

function bundlerScript(html, name) {
  const found = new RegExp(`<script\\b[^>]*\\btype=(["'])__bundler/${name}\\1[^>]*>([\\s\\S]*?)</script>`, 'i').exec(html);
  if (!found) return undefined;
  try {
    return JSON.parse(found[2]);
  } catch {
    throw new SourceStop('not-renderable', { reason: 'bundle-unreadable' });
  }
}

/** One manifest entry as bytes: base64, and gunzipped when the bytes are a gzip stream. */
function bundledBytes(entry) {
  const text = typeof entry === 'string' ? entry : isObject(entry) ? [entry.data, entry.content, entry.body].find((v) => typeof v === 'string') : undefined;
  if (typeof text !== 'string' || text === '') throw new SourceStop('not-renderable', { reason: 'bundle-unreadable' });
  if (/^\s*</.test(text)) return Buffer.from(text, 'utf8');
  let bytes = Buffer.from(text, 'base64');
  try {
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes, { maxOutputLength: MAX_FILE_BYTES });
  } catch {
    throw new SourceStop('not-renderable', { reason: 'bundle-unreadable' });
  }
  return bytes;
}

/**
 * The screens of a standalone HTML export as `[{ file, title, bytes }]`. With `__bundler/page_order` every listed
 * page of `__bundler/manifest` is one screen; without it the file itself is the one screen.
 */
export function unpackStandalone(html) {
  const order = bundlerScript(html, 'page_order');
  if (order === undefined) return [{ file: 'screen-01.html', title: titleOf(html), bytes: Buffer.from(html, 'utf8') }];
  const manifest = bundlerScript(html, 'manifest');
  const ids = (Array.isArray(order) ? order : []).map((item) => (typeof item === 'string' ? item : isObject(item) ? [item.id, item.key, item.name, item.file].find((v) => typeof v === 'string') : undefined));
  if (!isObject(manifest) || ids.length === 0 || ids.length > MAX_SCREENS || ids.some((id) => typeof id !== 'string' || !Object.hasOwn(manifest, id))) {
    throw new SourceStop('not-renderable', { reason: 'bundle-unreadable' });
  }
  return ids.map((id, index) => {
    const bytes = bundledBytes(manifest[id]);
    const page = bytes.toString('utf8');
    if (!/<(?:!doctype|html|body|script)\b/i.test(page.slice(0, 4096))) throw new SourceStop('not-renderable', { reason: 'bundle-unreadable' });
    // the file name is ours: a name from inside the export never becomes a path
    return { file: `screen-${String(index + 1).padStart(2, '0')}.html`, title: titleOf(page), bytes };
  });
}

// ── the project ZIP ────────────────────────────────────────────────────────────────────────────

const SKIPPED = (path) => path.startsWith('__MACOSX/') || /(^|\/)\.DS_Store$/.test(path) || /(^|\/)Thumbs\.db$/i.test(path);

/** What a design is made of: pages, scripts, styles, data, pictures, fonts, video (the types the design server knows). */
export const DESIGN_EXTENSIONS = Object.freeze(['.html', '.htm', '.js', '.mjs', '.css', '.json', '.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.woff', '.woff2', '.ttf', '.otf', '.ico', '.mp4', '.webm']);
/** Names an agent's tools load as instructions or settings of a project. Compared without case, on every path segment. */
const INSTRUCTION_NAMES = Object.freeze(['claude.md', 'claude.local.md', 'agents.md', '.mcp.json']);

/**
 * Whether a file of an export is taken: only what a design needs. The export may come from someone else, and it is
 * unpacked inside the person's clone, where Claude Code would load a `CLAUDE.md`, an `AGENTS.md`, a `.claude/` folder
 * or a `.mcp.json` as the project's own instructions. So a path is taken only when no segment of it is such a name or
 * starts with a dot, and its extension is on the closed list. An upload of an artifact read has no extension at all
 * (`_blob/<id>`, spike §1.2): it is taken under a `_blob` folder only. Everything else is dropped and counted.
 */
export function isDesignFile(path) {
  const parts = path.split('/');
  if (parts.some((part) => part.startsWith('.') || INSTRUCTION_NAMES.includes(part.toLowerCase()))) return false;
  const name = parts.at(-1);
  if (!name.includes('.')) return parts.slice(0, -1).includes('_blob') && /^[A-Za-z0-9_-]+$/.test(name);
  return DESIGN_EXTENSIONS.includes(extname(name).toLowerCase());
}

/**
 * The files of a ZIP as `[{ path, bytes }]`, read from the central directory (stored and deflate). Every limit is
 * checked on the declared sizes BEFORE anything is inflated, and the inflate is capped too, since a size can lie.
 * One unsafe path, link or encrypted entry refuses the whole archive: nothing is taken from it. A file that is not a
 * design file (`isDesignFile`) is left out and counted in `stats.dropped`.
 */
export function readZip(buffer, stats = { dropped: 0 }) {
  const b = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const bad = (reason) => new SourceStop('archive-unreadable', { reason });
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i -= 1) {
    if (b.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw bad('not-a-zip');
  const count = b.readUInt16LE(eocd + 10);
  let at = b.readUInt32LE(eocd + 16);
  // first the whole directory: every entry is judged, and every limit applied to the declared sizes
  const entries = [];
  let total = 0;
  for (let n = 0; n < count; n += 1) {
    if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) throw bad('not-a-zip');
    const flag = b.readUInt16LE(at + 8);
    const method = b.readUInt16LE(at + 10);
    const packed = b.readUInt32LE(at + 20);
    const size = b.readUInt32LE(at + 24);
    const nameLength = b.readUInt16LE(at + 28);
    const attributes = b.readUInt32LE(at + 38);
    const local = b.readUInt32LE(at + 42);
    const path = b.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    at += 46 + nameLength + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
    if (path.endsWith('/') || SKIPPED(path)) continue;
    if (!safePath(path)) throw new SourceStop('unsafe-path', { entry: n + 1 });
    // a unix symbolic link is in the upper 16 bits of the external attributes
    if (((attributes >>> 16) & 0o170000) === 0o120000) throw new SourceStop('unsafe-path', { entry: n + 1 });
    if (flag & 0x1) throw bad('encrypted');
    // not a file a design needs: never inflated, never written (an unsafe path above still refuses the whole archive)
    if (!isDesignFile(path)) {
      stats.dropped += 1;
      continue;
    }
    total += size;
    if (size > MAX_FILE_BYTES || total > MAX_TOTAL_BYTES || entries.length >= MAX_FILES) throw bad('too-large');
    entries.push({ path, method, packed, size, local });
  }
  if (new Set(entries.map((e) => e.path.toLowerCase())).size !== entries.length) throw bad('duplicate-entry');
  // only then the bytes; a size can lie, so the inflate is capped and its result must be the declared size
  const files = [];
  for (const { path, method, packed, size, local } of entries) {
    if (local + 30 > b.length || b.readUInt32LE(local) !== 0x04034b50) throw bad('not-a-zip');
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const data = b.subarray(start, start + packed);
    let bytes;
    try {
      if (method === 0) bytes = Buffer.from(data);
      else if (method === 8) bytes = inflateRawSync(data, { maxOutputLength: Math.min(MAX_FILE_BYTES, size + 1) });
      else throw new Error('method');
    } catch {
      throw bad('not-a-zip');
    }
    if (bytes.length !== size) throw bad('not-a-zip');
    files.push({ path, bytes });
  }
  return files;
}

/** The screens a project's `canvas.json` names: `artboards` with `file` and `title`. Every file must be in `paths`. */
export function artboardScreens(canvasBytes, paths) {
  let canvas;
  try {
    canvas = JSON.parse(Buffer.from(canvasBytes).toString('utf8'));
  } catch {
    throw new SourceStop('not-renderable', { reason: 'canvas-unreadable' });
  }
  const boards = isObject(canvas) ? (Array.isArray(canvas.artboards) ? canvas.artboards : isObject(canvas.artboards) ? Object.values(canvas.artboards) : null) : null;
  if (!boards || boards.length === 0 || boards.length > MAX_SCREENS) throw new SourceStop('not-renderable', { reason: 'no-artboards' });
  const screens = [];
  for (const board of boards) {
    const file = isObject(board) ? board.file : undefined;
    if (!safePath(file) || !/\.html?$/i.test(file) || !paths.has(file)) throw new SourceStop('not-renderable', { reason: 'artboard-file-missing' });
    if (screens.some((s) => s.file === file)) continue;
    screens.push({ file, title: typeof board.title === 'string' ? board.title.replace(/\s+/g, ' ').trim().slice(0, 200) : '' });
  }
  return screens;
}

// ── what was given ─────────────────────────────────────────────────────────────────────────────

/**
 * The files of a folder as `[{ path, bytes }]`, under the limits of a ZIP: a symbolic link or a name that is not a
 * safe path refuses the folder (the copy never reads through a link), and the file count, each file's size and the
 * total are checked on what the file system says BEFORE anything is read.
 */
function folderFiles(dir, stats) {
  const { files, links } = listTree(dir);
  if (links.length > 0) throw new SourceStop('unsafe-path', { entry: 0 });
  if (files.length > MAX_FILES) throw new SourceStop('archive-unreadable', { reason: 'too-large' });
  const wanted = files.filter((f) => !SKIPPED(f));
  const unsafe = wanted.findIndex((f) => !safePath(f));
  if (unsafe >= 0) throw new SourceStop('unsafe-path', { entry: unsafe + 1 });
  const taken = wanted.filter(isDesignFile);
  stats.dropped += wanted.length - taken.length;
  let total = 0;
  for (const path of taken) {
    const { size } = statSync(join(dir, ...path.split('/')));
    total += size;
    if (size > MAX_FILE_BYTES || total > MAX_TOTAL_BYTES) throw new SourceStop('archive-unreadable', { reason: 'too-large' });
  }
  return taken.map((path) => ({ path, bytes: readFileSync(join(dir, ...path.split('/'))) }));
}

/**
 * Reads what the person gave and says what it is, without writing anything:
 * `{ kind: 'standalone' | 'zip' | 'folder', files, screens }` for something that may be a reference, or
 * `{ kind: 'artifact-read', files, screens: [] }` for an artifact read folder (content only).
 */
export function planSource(from) {
  if (!existsSync(from)) throw new SourceStop('source-unreadable', {}, EXIT.USAGE);
  const stat = lstatSync(from);
  if (stat.isSymbolicLink()) throw new SourceStop('source-unreadable', {}, EXIT.USAGE);
  let files;
  let kind;
  const stats = { dropped: 0 };
  if (stat.isDirectory()) {
    files = folderFiles(from, stats);
    kind = 'folder';
  } else {
    if (stat.size > MAX_INPUT_BYTES) throw new SourceStop('archive-unreadable', { reason: 'too-large' });
    const bytes = readFileSync(from);
    if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50) {
      files = readZip(bytes, stats);
      kind = 'zip';
    } else if (/\.html?$/i.test(from) || /^\s*<(?:!doctype|html)\b/i.test(bytes.subarray(0, 512).toString('utf8'))) {
      const screens = unpackStandalone(bytes.toString('utf8'));
      return { kind: 'standalone', files: screens.map((s) => ({ path: s.file, bytes: s.bytes })), screens: screens.map(({ file, title }) => ({ file, title })), dropped: 0 };
    } else {
      throw new SourceStop('not-renderable', { reason: 'unknown-format' });
    }
  }
  const paths = new Map(files.map((f) => [f.path, f]));
  const canvas = paths.get('canvas.json');
  let artboards = false;
  try {
    artboards = canvas !== undefined && JSON.parse(canvas.bytes.toString('utf8'))?.artboards !== undefined;
  } catch {
    artboards = false;
  }
  if (artboards) return { kind, files, screens: artboardScreens(canvas.bytes, paths), dropped: stats.dropped };
  // An artifact read: boards under `project/` with `canvas.json` `boards`, and no runtime beside them.
  if (kind === 'folder' && files.some((f) => /\.dc\.html$/i.test(f.path))) return { kind: 'artifact-read', files, screens: [], dropped: stats.dropped };
  throw new SourceStop('not-renderable', { reason: 'no-artboards' });
}

// ── serving a design on loopback, with its request allowlist ───────────────────────────────────

const TYPES = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm' };

/**
 * What every answer of the design server carries: a design starts no worker of any kind. The request limit
 * (`limitToDesign`) works on pages and frames; a WebSocket or a fetch opened inside a dedicated or shared worker passes
 * every route of the browser. The policy rides on the document, so a frame made from it (srcdoc, blob, blank) has it
 * too, and a frame that loads another file of the design gets it from that file's own answer.
 */
export const DESIGN_POLICY = "worker-src 'none'";

/**
 * Serves the files of `dir`, and nothing else, on an OS-assigned loopback port, and only to a request that names the
 * server itself (`127.0.0.1:<port>` or `localhost:<port>`; 421 otherwise), each with `DESIGN_POLICY`.
 * Returns `{ origin, close }`.
 */
export async function serveFolder(dir) {
  const root = resolve(dir);
  const known = new Set(listTree(root).files);
  const server = http.createServer((req, res) => {
    if (ownOrigin(req) === null) return refuseOtherHost(res);
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '');
    } catch {
      path = '';
    }
    // only a file that was listed at the start is served: no `..`, no link, nothing that appears later
    if (!['GET', 'HEAD'].includes(req.method) || !known.has(path)) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('not found');
    }
    res.writeHead(200, { 'content-type': TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': DESIGN_POLICY });
    res.end(req.method === 'HEAD' ? undefined : readFileSync(join(root, ...path.split('/'))));
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => server.close(done)) };
}

/**
 * Limits a browser context to the design's own files and `DESIGN_HOSTS`. Every other request is aborted and its host
 * and kind are pushed to `blocked` (a host, never a whole address: an address can carry the page's data). WebSockets
 * are closed and listed the same way, and the pages of the context have no WebRTC. Workers, which no route sees, are
 * off for a design altogether: that is the server's part (`DESIGN_POLICY`), so this limit is complete only for a design
 * served by `serveFolder`.
 */
export async function limitToDesign(context, origin, blocked) {
  await context.route('**/*', (route) => {
    const request = route.request();
    let url;
    try {
      url = new URL(request.url());
    } catch {
      return route.abort();
    }
    if (url.origin === origin || ['data:', 'blob:', 'about:'].includes(url.protocol)) return route.continue();
    if (url.protocol === 'https:' && DESIGN_HOSTS.includes(url.host)) return route.continue();
    blocked.push({ host: url.host || url.protocol, type: request.resourceType() });
    return route.abort();
  });
  // `route` sees HTTP only. A WebSocket is its own channel: every one a design opens is closed before it connects
  // (a reference that renders by itself needs none) and listed like a blocked request.
  await context.routeWebSocket(/.*/, (ws) => {
    let host = 'websocket';
    try {
      host = new URL(ws.url()).host || host;
    } catch {
      // an unreadable address is still listed and closed
    }
    blocked.push({ host, type: 'websocket' });
    return ws.close({ code: 1008, reason: 'blocked' });
  });
  // WebRTC is a third channel no route sees: a design page gets no peer connection to open.
  await context.addInitScript(() => {
    for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate']) {
      try {
        Object.defineProperty(globalThis, name, { value: undefined, configurable: false, writable: false });
      } catch {
        // not defined in this frame
      }
    }
  });
}

/** Chromium through Playwright, or a `SourceStop` with exit 3: a missing browser is never a passed check. */
export async function launchBrowser() {
  try {
    const { chromium } = await import('@playwright/test');
    // WebRTC never leaves through a non-proxied route in this browser (the design's own context has none at all)
    return await chromium.launch({ args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--webrtc-ip-handling-policy=disable_non_proxied_udp'] });
  } catch {
    throw new SourceStop('no-browser', {}, EXIT_NO_BROWSER);
  }
}

/**
 * Opens every screen of `dir` by itself. Returns `[{ file, renders, reason }]`: a screen renders when it answers 200,
 * draws something, and no script or style sheet of it failed to load or was blocked.
 */
export async function renderCheck(dir, screens, { browser } = {}) {
  const own = browser ?? (await launchBrowser());
  const served = await serveFolder(dir);
  const results = [];
  try {
    for (const screen of screens) {
      const blocked = [];
      const context = await own.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
      await limitToDesign(context, served.origin, blocked);
      const page = await context.newPage();
      const broken = new Set();
      const vital = (request) => ['script', 'stylesheet', 'document'].includes(request.resourceType());
      page.on('requestfailed', (request) => vital(request) && broken.add(request.resourceType()));
      page.on('response', (response) => vital(response.request()) && response.status() >= 400 && broken.add(response.request().resourceType()));
      let reason = null;
      try {
        const response = await page.goto(`${served.origin}/${screen.file.split('/').map(encodeURIComponent).join('/')}`, { waitUntil: 'load', timeout: 45_000 });
        await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
        const drawn = await page.evaluate(() => (document.body?.innerText ?? '').trim().length > 0 || document.images.length > 0);
        if ((response?.status() ?? 0) !== 200) reason = 'not-200';
        else if (broken.size > 0) reason = `missing-${[...broken].sort()[0]}`;
        else if (!drawn) reason = 'empty';
      } catch {
        reason = 'did-not-load';
      }
      await context.close();
      results.push({ file: screen.file, renders: reason === null, reason, blocked: blocked.length });
    }
  } finally {
    await served.close();
    if (!browser) await own.close();
  }
  return results;
}

// ── the intake ─────────────────────────────────────────────────────────────────────────────────

function writeTree(dir, files) {
  for (const f of files) {
    const to = join(dir, ...f.path.split('/'));
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, f.bytes);
  }
}

/** The fingerprint of a source's files: the sheet id of the comparison covers it. */
export const sourceHash = (files) => {
  const h = createHash('sha256');
  for (const f of [...files].sort((a, b) => (a.path < b.path ? -1 : 1))) h.update(`${f.path}\0${sha256(f.bytes)}\n`);
  return h.digest('hex');
};

/** The record of the reference in `<run>/source/screens.json`, or `null` when there is none. */
export function readScreens(runDir) {
  try {
    const record = JSON.parse(readFileSync(join(runDir, SOURCE_DIR, SCREENS_FILE), 'utf8'));
    if (record?.v !== 1 || !Array.isArray(record.screens) || !record.screens.every((s) => safePath(s?.file))) return null;
    return record;
  } catch {
    return null;
  }
}

/** The start of the run, in ms, from its record; `null` when there is none (or it holds no date). Read-only. */
function runStartedAt(runDir) {
  try {
    const t = Date.parse(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))?.startedAt);
    return Number.isFinite(t) ? t : null;
  } catch {
    return null;
  }
}

/**
 * The named export in the person's real Downloads folder (selfhost-design-handover-fixes D6), for a path that is not
 * there. Only the file name of `from` counts (never a directory part, so `..` leads nowhere); the file itself and its
 * browser copies (`name (1).html`) match; the newest wins; one older than the run's start is `export-stale`.
 * Returns the path to take, or `null` when nothing matches.
 */
export function findInDownloads({ from, dir, startedAt = null }) {
  const name = String(from).split(/[\\/]/).pop();
  if (!dir || !name || name === '.' || name === '..') return null;
  const dot = name.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  const escaped = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped(stem)}(?: \\(\\d+\\))?${escaped(ext)}$`, 'i');
  let best = null;
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  for (const entry of names) {
    if (!pattern.test(entry)) continue;
    const path = join(dir, entry);
    let stat;
    try {
      stat = lstatSync(path);
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    if (best === null || stat.mtimeMs > best.mtimeMs) best = { path, mtimeMs: stat.mtimeMs };
  }
  if (best === null) return null;
  // No readable run start means no proof the file is this run's: refuse rather than take an old export silently.
  if (startedAt === null || best.mtimeMs < startedAt) throw new SourceStop('export-stale', { file: best.path });
  return best.path;
}

/**
 * Takes the design in. `check` is the render check (injected by the tests that need no browser). On anything but a
 * reference that rendered, `<run>/source/` is left exactly as it was. When `from` does not exist, the Downloads folder
 * (`downloads()`, injected by the tests) is searched for the file of that name; the path taken is then `takenFrom`.
 */
export async function takeSource({ runDir, from, replace = false, check = renderCheck, downloads = () => downloadsDir() }) {
  let takenFrom;
  if (!existsSync(from)) {
    const found = findInDownloads({ from, dir: downloads(), startedAt: runStartedAt(runDir) });
    if (found !== null) {
      from = found;
      takenFrom = found;
    }
  }
  const plan = planSource(from);
  if (plan.kind === 'artifact-read') {
    const dir = join(runDir, SOURCE_READ_DIR);
    rmSync(dir, { recursive: true, force: true });
    writeTree(dir, plan.files);
    return { key: 'content-only', kind: plan.kind, files: plan.files.length, dropped: plan.dropped, screens: [], needsExport: true, ...(takenFrom ? { takenFrom } : {}) };
  }
  const target = join(runDir, SOURCE_DIR);
  if (existsSync(target) && !replace) throw new SourceStop('source-exists', {}, EXIT.USAGE);
  const staging = join(runDir, `${SOURCE_DIR}.tmp-${process.pid}`);
  rmSync(staging, { recursive: true, force: true });
  try {
    writeTree(staging, plan.files);
    const checked = await check(staging, plan.screens);
    const failed = checked.filter((c) => !c.renders);
    if (failed.length > 0) throw new SourceStop('not-renderable', { reason: failed[0].reason, screens: screenNames(plan.screens, failed) });
    const record = { v: 1, kind: plan.kind, hash: sourceHash(plan.files), hosts: [...DESIGN_HOSTS], screens: plan.screens };
    writeFileSync(join(staging, SCREENS_FILE), `${JSON.stringify(record, null, 2)}\n`);
    rmSync(target, { recursive: true, force: true });
    renameSync(staging, target);
    return { key: 'taken', kind: plan.kind, files: plan.files.length, dropped: plan.dropped, screens: screenNames(plan.screens), needsExport: false, ...(takenFrom ? { takenFrom } : {}) };
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

async function main(argv) {
  const done = (exit, key, rest = {}) => {
    console.log(JSON.stringify({ step: 'source', exit, key, ...(SOURCE_SAY[key] ? { say: SOURCE_SAY[key] } : {}), ...rest }));
    process.exitCode = exit;
  };
  const o = {};
  const flags = new Set(['--replace']);
  const values = new Set(['--run', '--from', '--root']);
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a in o) return done(EXIT.USAGE, 'usage');
    if (flags.has(a)) o[a] = true;
    else if (values.has(a) && argv[i + 1] !== undefined) o[a] = argv[(i += 1)];
    else return done(EXIT.USAGE, 'usage');
  }
  if (!o['--run'] || !o['--from']) return done(EXIT.USAGE, 'usage');
  const runDir = resolve(o['--run']);
  try {
    try {
      assertRunFolder(resolve(o['--root'] ?? process.cwd()), runDir);
    } catch (e) {
      return done(e?.code ?? EXIT.USAGE, e?.key ?? 'usage', e?.detail ?? {});
    }
    const { key, ...rest } = await takeSource({ runDir, from: resolve(o['--from']), replace: Boolean(o['--replace']) });
    done(EXIT.OK, key, rest);
  } catch (e) {
    if (e instanceof SourceStop) return done(e.code, e.key, e.detail);
    console.error(`${TAG} ERROR ${e?.name ?? 'Error'}`);
    done(EXIT.FAILED, 'failed');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
