#!/usr/bin/env node
// visual-diff — the gate before a site port or a domain switch goes live.
//
// Takes a full-page screenshot of every page on an old and a new origin at each width, compares them and writes a report.
// It works on any two web origins; nothing in it is specific to one site or product.
//
//   node scripts/operator/visual-diff.mjs <old-origin> <new-origin> [options]
//
//   --paths sitemap|<file>  pages to compare (default `sitemap`: both origins' sitemap.xml; a file holds one path a line)
//   --widths 1440,390       viewport widths
//   --out <dir>             report folder, new or empty (default ~/.cache/visual-diff/<time>)
//   --threshold 0.02        share of differing pixels any 100×100 px tile of the page may hold (see TILE)
//   --dismiss <selector>    click this on both origins when it is visible (a consent bar button); repeatable
//   --hide <selector>       hide this on both origins (a clock, a rotating banner); repeatable, named in the report
//   --accept <file.json>    differences the owner accepted: {"accepted":[{"path","width","reason","ok","maxShare"}]}.
//                           An entry is capped, so an accepted page cannot hide a new difference:
//                           "maxShare" (required) the share of the whole page's pixels that may differ;
//                           "band" [top, bottom] the rows that may differ beyond the threshold (without it: none);
//                           "changes" the fingerprint of the accepted text, link, unloaded-image and inner-scrolling
//                           differences (without it none of those is covered). A status or a redirect passes only when
//                           the entry names it ("status": 404, "redirect": "/new"). Nothing covers a capture error or
//                           an asset loaded from the old origin.
//   --propose-accept <file> write entries for every page that does not match, with the caps measured in this run. It
//                           writes an empty "reason" and no "ok": a person adds both. The file must not exist.
//   --margin 0.005          added to the measured share to give a proposed "maxShare" (0.005 = 0.5 percentage point)
//   --jobs 3                pages captured at once
//
// A protected preview: put the Vercel protection bypass secret in VISUAL_DIFF_OLD_BYPASS / VISUAL_DIFF_NEW_BYPASS.
// It is never printed or written.
//
// Besides the pixels it compares the visible text and the link targets, and fails a new page that still loads
// anything from the old origin's host (it would vanish when the domain moves).
//
// Exit 0: PASS, every page matches or is accepted. Exit 1: FAIL, or PARTIAL (not both 1440 and 390, or a looser
// threshold). Exit 2: the comparison could not run.
// It needs a Chromium for Playwright (`npx playwright install chromium`).

import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

/** Side of the square the threshold is measured in; tiles overlap by half. A share of a whole page or band hides a logo. */
export const TILE = 100;
/** A channel difference up to this is the same colour. Kept small: a light tint against white is a design difference. */
const CHANNEL_TOLERANCE = 4;
const GATE_WIDTHS = [1440, 390];
const GATE_THRESHOLD = 0.02;
const ENTRY_KEYS = ["path", "width", "reason", "ok", "maxShare", "band", "changes", "status", "redirect"];
const BYPASS_ENV = { old: "VISUAL_DIFF_OLD_BYPASS", new: "VISUAL_DIFF_NEW_BYPASS" };

/** Every text that leaves the process goes through this: an HTTP library's error can quote the request headers. */
export function scrub(text) {
  let out = String(text);
  for (const name of Object.values(BYPASS_ENV)) if (process.env[name]) out = out.split(process.env[name]).join("[secret]");
  return out;
}
const firstLine = (error) => scrub(String(error.message).split("\n")[0]);
const hostOf = (url) => new URL(url).host.replace(/^www\./, "");
export class UsageError extends Error {}

function origin(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new UsageError(`${name} is not a URL; give an origin such as https://www.example.com`);
  }
  if (!["http:", "https:"].includes(url.protocol) || url.pathname !== "/" || url.search || url.username || url.password) {
    throw new UsageError(`${name} must be a bare origin (https://host), without path, query or login`);
  }
  return url.origin;
}

export function parseOptions(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        paths: { type: "string", default: "sitemap" },
        widths: { type: "string", default: "1440,390" },
        out: { type: "string" },
        threshold: { type: "string", default: "0.02" },
        dismiss: { type: "string", multiple: true, default: [] },
        hide: { type: "string", multiple: true, default: [] },
        accept: { type: "string" },
        "propose-accept": { type: "string" },
        margin: { type: "string", default: "0.005" },
        jobs: { type: "string", default: "3" },
      },
    });
  } catch (error) {
    throw new UsageError(error.message);
  }
  const { values, positionals } = parsed;
  if (positionals.length !== 2) throw new UsageError("give exactly two origins: <old-origin> <new-origin>");
  const widths = values.widths.split(",").map(Number);
  if (!widths.every((w) => Number.isInteger(w) && w >= 200 && w <= 4000)) {
    throw new UsageError("--widths takes whole pixel widths between 200 and 4000, comma separated");
  }
  const threshold = Number(values.threshold);
  if (!(threshold >= 0 && threshold < 1) || values.threshold.trim() === "") {
    throw new UsageError("--threshold is a share from 0 up to (not including) 1");
  }
  const margin = Number(values.margin);
  if (!(margin >= 0 && margin < 1) || values.margin.trim() === "") {
    throw new UsageError("--margin is a share from 0 up to (not including) 1");
  }
  const proposeAccept = values["propose-accept"] === undefined ? undefined : resolve(values["propose-accept"]);
  const jobs = Number(values.jobs);
  if (!Number.isInteger(jobs) || jobs < 1 || jobs > 16) throw new UsageError("--jobs is 1..16");
  const [oldOrigin, newOrigin] = [origin(positionals[0], "<old-origin>"), origin(positionals[1], "<new-origin>")];
  if (oldOrigin === newOrigin) throw new UsageError("the two origins are the same: there is nothing to compare");
  for (const [side, url] of [["old", new URL(oldOrigin)], ["new", new URL(newOrigin)]]) {
    if (process.env[BYPASS_ENV[side]] && url.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(url.hostname)) {
      throw new UsageError(`${BYPASS_ENV[side]} is set: the ${side} origin must be https, or the secret goes in clear`);
    }
  }
  return {
    ...values,
    oldOrigin,
    newOrigin,
    widths,
    threshold,
    margin,
    proposeAccept,
    jobs,
    out: resolve(values.out ?? join(homedir(), ".cache/visual-diff", new Date().toISOString().replace(/[:.]/g, "-"))),
  };
}

export function loadAccepted(file) {
  if (!file) return [];
  let list;
  try {
    list = JSON.parse(readFileSync(file, "utf8")).accepted;
  } catch (error) {
    throw new UsageError(`--accept: cannot read ${file}: ${error.message}`);
  }
  if (!Array.isArray(list)) throw new UsageError('--accept: the file holds {"accepted":[…]}');
  for (const [i, e] of list.entries()) {
    const text = (v) => typeof v === "string" && v.trim() !== "";
    if (!(text(e?.path) && e.path.startsWith("/") && Number.isInteger(e.width) && text(e.reason) && text(e.ok))) {
      throw new UsageError(`--accept: entry ${i + 1} needs path, width, reason and ok (who approved it, and when)`);
    }
    const named = `--accept: entry ${i + 1} (${e.path} @ ${e.width})`;
    const unknown = Object.keys(e).filter((k) => !ENTRY_KEYS.includes(k));
    if (unknown.length) throw new UsageError(`${named} has an unknown field: ${unknown.join(", ")}`);
    if (list.findIndex((o) => o?.path === e.path && o?.width === e.width) !== i) {
      throw new UsageError(`${named} is the second entry for this page and width`);
    }
    if (!(typeof e.maxShare === "number" && e.maxShare >= 0 && e.maxShare < 1)) {
      throw new UsageError(`${named} needs maxShare, a share from 0 up to (not including) 1; --propose-accept measures it`);
    }
    const row = (n) => Number.isInteger(n) && n >= 0;
    if (e.band !== undefined && !(Array.isArray(e.band) && e.band.length === 2 && e.band.every(row) && e.band[0] < e.band[1])) {
      throw new UsageError(`${named}: band is [top, bottom] in pixel rows`);
    }
  }
  return list;
}

const unescapeXml = (s) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

export function sitemapLocs(xml) {
  return [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/g)].map((m) => unescapeXml(m[1].trim()));
}

// A sitemap may name the production host while we read it from a preview: only the path is taken from each entry.
const pathOf = (loc, base) => {
  const url = new URL(loc, base);
  if (!url.pathname.startsWith("/")) throw new Error(`not a page address in the sitemap or list: ${loc}`);
  return url.pathname + url.search;
};

function bypassHeaders(side) {
  const secret = process.env[BYPASS_ENV[side]];
  return secret ? { "x-vercel-protection-bypass": secret, "x-vercel-set-bypass-cookie": "true" } : {};
}

async function fetchText(url, base, headers, hops = 0) {
  const res = await fetch(url, { headers, redirect: "manual", signal: AbortSignal.timeout(30_000) });
  if (res.status >= 300 && res.status < 400 && res.headers.get("location") && hops < 5) {
    const next = new URL(res.headers.get("location"), url);
    // The bypass secret never follows a redirect to another host.
    return fetchText(next.href, base, next.origin === base ? headers : {}, hops + 1);
  }
  return { status: res.status, text: await res.text() };
}

/** Paths of an origin's sitemap (index files followed), or null when the origin serves none. Never drops a part. */
export async function sitemapPaths(base, headers = {}) {
  const paths = new Set();
  const seen = new Set();
  const queue = ["/sitemap.xml"];
  while (queue.length) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    if (seen.size >= 200) throw new Error(`${base}: more than 200 sitemap files`);
    seen.add(path);
    const root = path === "/sitemap.xml";
    const { status, text } = await fetchText(base + path, base, headers);
    if (status !== 200) {
      if (root && status === 404) return null;
      throw new Error(`${base}${path}: the sitemap answered ${status}`);
    }
    const index = /<sitemapindex[\s>]/.test(text);
    if (!index && !/<urlset[\s>]/.test(text)) throw new Error(`${base}${path}: not a readable sitemap (compressed, namespaced or an HTML page)`);
    const locs = sitemapLocs(text).map((loc) => pathOf(loc, base));
    if (!locs.length && !root) throw new Error(`${base}${path}: a sitemap part with no entry`);
    if (index) queue.push(...locs);
    else for (const p of locs) paths.add(p);
  }
  return paths.size ? [...paths] : null;
}

async function pageList(options, notes) {
  if (options.paths !== "sitemap") {
    let text;
    try {
      text = readFileSync(options.paths, "utf8");
    } catch (error) {
      throw new UsageError(`--paths: cannot read ${options.paths}: ${error.message}`);
    }
    const lines = text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    if (!lines.length) throw new UsageError("--paths: the file names no page");
    notes.push(`Pages come from a file (${lines.length}), not from the sitemaps.`);
    return [...new Set(lines.map((l) => pathOf(l, options.oldOrigin)))];
  }
  const before = await sitemapPaths(options.oldOrigin, bypassHeaders("old"));
  if (!before) throw new Error(`${options.oldOrigin} serves no sitemap.xml with pages; give the list with --paths <file>`);
  const after = await sitemapPaths(options.newOrigin, bypassHeaders("new"));
  if (!after) notes.push("The new origin serves no sitemap.xml with pages: only the old origin's pages were compared.");
  return [...new Set(["/", ...before, ...(after ?? [])])].sort();
}

/**
 * Compares two PNG buffers. `worstTile` is the highest share of differing pixels in any TILE × TILE square; `band` is
 * the [top, bottom] pixel rows spanned by the squares over `threshold`, or null.
 */
export async function compareImages(sharp, before, after, threshold) {
  const raw = async (png) => sharp(png, { limitInputPixels: false }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [a, b] = await Promise.all([raw(before), raw(after)]);
  const width = Math.max(a.info.width, b.info.width);
  const height = Math.max(a.info.height, b.info.height);
  const diff = Buffer.alloc(width * height * 4);
  const half = TILE / 2;
  const columns = Math.ceil(width / half);
  const cells = new Uint32Array(columns * Math.ceil(height / half));
  let total = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inA = x < a.info.width && y < a.info.height;
      const inB = x < b.info.width && y < b.info.height;
      const i = (y * a.info.width + x) * 4;
      const j = (y * b.info.width + x) * 4;
      const o = (y * width + x) * 4;
      const differs =
        !inA ||
        !inB ||
        Math.abs(a.data[i] - b.data[j]) > CHANNEL_TOLERANCE ||
        Math.abs(a.data[i + 1] - b.data[j + 1]) > CHANNEL_TOLERANCE ||
        Math.abs(a.data[i + 2] - b.data[j + 2]) > CHANNEL_TOLERANCE;
      if (differs) {
        total++;
        cells[Math.floor(y / half) * columns + Math.floor(x / half)]++;
        diff[o] = 255;
        diff[o + 2] = 80;
      } else {
        const grey = 170 + ((b.data[j] + b.data[j + 1] + b.data[j + 2]) / 3 / 255) * 85;
        diff[o] = diff[o + 1] = diff[o + 2] = grey;
      }
      diff[o + 3] = 255;
    }
  }
  let worst = 0;
  let band = null;
  const rows = cells.length / columns;
  const cell = (r, c) => (r < rows && c < columns ? cells[r * columns + c] : 0);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const tile = cell(r, c) + cell(r, c + 1) + cell(r + 1, c) + cell(r + 1, c + 1);
      worst = Math.max(worst, tile);
      if (tile / (TILE * TILE) > threshold) band = [band?.[0] ?? r * half, Math.min(height, (r + 2) * half)];
    }
  }
  const png = await sharp(diff, { raw: { width, height, channels: 4 }, limitInputPixels: false }).png().toBuffer();
  return { ratio: total / (width * height), worstTile: worst / (TILE * TILE), band, oldHeight: a.info.height, newHeight: b.info.height, diff: png };
}

export async function openContext(browser, side, base, width) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    colorScheme: "light",
    locale: "hu-HU",
    timezoneId: "Europe/Budapest",
  });
  const headers = bypassHeaders(side);
  // Sets the bypass cookie for this origin only; a header on every request would reach third parties.
  if (Object.keys(headers).length) {
    try {
      await context.request.get(`${base}/`, { headers, maxRedirects: 0 });
    } catch {
      // Playwright's error carries a call log with the request headers: never passed on.
      throw new Error(`could not open ${base} with the ${BYPASS_ENV[side]} secret`);
    }
  }
  return context;
}

/**
 * One page of one origin: the screenshot and what the page says. `options.extract`, when given, is the extraction hook:
 * an async `(page) => value` called with the Playwright page after the screenshot, on the page as it was pictured
 * (lazy parts loaded, scrolled back to the top). Its value comes back as `extracted`; when it throws, the capture is
 * an error, never a page with a part of its reading missing. This file's own gate does not use it.
 */
export async function capture(context, base, path, options, foreignHost) {
  const page = await context.newPage();
  const foreign = new Set();
  if (foreignHost) page.on("request", (request) => { if (/^https?:/.test(request.url()) && hostOf(request.url()) === foreignHost) foreign.add(request.url()); });
  const left = () => {
    const now = new URL(page.url());
    return now.origin === base ? null : `left the origin: ended on ${now.origin}`;
  };
  try {
    const response = await page.goto(base + path, { waitUntil: "load", timeout: 45_000 });
    const status = response?.status() ?? 0;
    if (left()) return { status, error: left() };
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
    const dismissed = [];
    for (const selector of options.dismiss) {
      const target = page.locator(selector).first();
      if (await target.isVisible().catch(() => false)) {
        await target.click({ timeout: 5_000 });
        await page.waitForTimeout(300);
        dismissed.push(selector);
      }
    }
    const hidden = options.hide.length ? `${options.hide.join(",")}{visibility:hidden!important}` : "";
    await page.addStyleTag({ content: `*{transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}${hidden}` });
    // Lazy images are made eager and the page is scrolled through (reveal-on-scroll sections), then images and fonts
    // are waited for. What still has not loaded is reported: a placeholder on both sides is not a match.
    await page.evaluate(async () => {
      const pause = (ms) => new Promise((r) => setTimeout(r, ms));
      for (const el of document.querySelectorAll("img[loading=lazy], iframe[loading=lazy]")) el.loading = "eager";
      for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 60_000); y += 600) {
        window.scrollTo(0, y);
        await pause(60);
      }
      window.scrollTo(0, 0);
      const images = [...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.addEventListener("load", r); img.addEventListener("error", r); })));
      await Promise.race([Promise.all([...images, document.fonts.ready]), pause(20_000)]);
    });
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
    await page.waitForTimeout(400);
    const png = await page.screenshot({ fullPage: true, animations: "disabled", timeout: 60_000 });
    const read = await page.evaluate((oldHost) => {
      const big = (el) => el.clientHeight >= window.innerHeight / 2 && el.clientWidth >= window.innerWidth / 2 && el.scrollHeight > el.clientHeight + 50;
      const clipped = [document.documentElement, document.body].some((el) => getComputedStyle(el).overflowY === "hidden" && el.scrollHeight > el.clientHeight + 50);
      const inner = [...document.querySelectorAll("body *")].some((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && big(el));
      return {
        text: document.body.innerText.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean),
        // The attribute, not `.href`: an SVG anchor's `.href` is an object.
        links: [...document.querySelectorAll("a[href]")].map((a) => {
          const raw = a.getAttribute("href");
          try {
            const url = new URL(raw, document.baseURI);
            const own = url.origin === location.origin || url.host.replace(/^www\./, "") === oldHost;
            return own ? url.pathname + url.search + url.hash : url.href;
          } catch {
            return raw;
          }
        }),
        innerScroll: clipped || inner,
        unloaded: [...document.images]
          .filter((img) => img.getAttribute("src") && img.getClientRects().length && (!img.complete || !img.naturalWidth))
          .map((img) => img.getAttribute("src")),
      };
    }, hostOf(options.oldOrigin));
    const extracted = options.extract ? { extracted: await options.extract(page) } : {};
    // A script may navigate after load: the address is judged again once everything is read.
    await page.waitForTimeout(100);
    if (left()) return { status, error: left() };
    const final = new URL(page.url());
    return { status, finalPath: final.pathname + final.search, png, dismissed, foreign: [...foreign], ...read, ...extracted };
  } catch (error) {
    return { status: 0, error: firstLine(error) };
  } finally {
    await page.close();
  }
}

/** Entries of `a` that `b` holds fewer times. */
function missing(a, b) {
  const left = new Map();
  for (const x of b) left.set(x, (left.get(x) ?? 0) + 1);
  return a.filter((x) => {
    const n = left.get(x) ?? 0;
    left.set(x, n - 1);
    return n <= 0;
  });
}

/** The same differences give the same value in every run; any other set of them gives another. */
const fingerprint = (parts) =>
  createHash("sha256").update(JSON.stringify(parts.map((p) => [...p].sort()))).digest("hex").slice(0, 16);

const percent = (share) => `${(share * 100).toFixed(2)}%`;

const quoted = (list) => list.slice(0, 3).map((x) => `“${x.slice(0, 60)}”`).join(", ");
const trimSlash = (path) => path.replace(/\/(?=$|\?)/, "") || "/";

const fileName = (path, index) => `${String(index + 1).padStart(4, "0")}-${path.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "home"}`;

async function comparePage({ sharp, contexts, options, accepted, dismissed }, path, width, index) {
  const oldHost = hostOf(options.oldOrigin);
  const [before, after] = await Promise.all([
    capture(contexts.old, options.oldOrigin, path, options),
    capture(contexts.new, options.newOrigin, path, options, oldHost === hostOf(options.newOrigin) ? null : oldHost),
  ]);
  const row = { path, width, oldStatus: before.status, newStatus: after.status, files: {} };
  const base = `${width}/${fileName(path, index)}`;
  for (const [side, shot] of [["old", before], ["new", after]]) {
    for (const selector of shot.dismissed ?? []) dismissed.add(selector);
    if (!shot.png) continue;
    row.files[side] = `${base}-${side}.png`;
    writeFileSync(join(options.out, row.files[side]), shot.png);
  }
  const failed = [before.error && `old: ${before.error}`, after.error && `new: ${after.error}`].filter(Boolean);
  if (failed.length) return { ...row, result: "error", why: failed.join("; ") };

  const measured = await compareImages(sharp, before.png, after.png, options.threshold);
  row.files.diff = `${base}-diff.png`;
  writeFileSync(join(options.out, row.files.diff), measured.diff);
  Object.assign(row, { ratio: measured.ratio, worstTile: measured.worstTile, oldHeight: measured.oldHeight, newHeight: measured.newHeight });
  const redirected = trimSlash(after.finalPath) !== trimSlash(before.finalPath);
  if (redirected) row.newFinalPath = after.finalPath;

  const entry = accepted.find((e) => e.path === path && e.width === width);
  const reasons = [];
  let uncovered = false;
  let proposable = true;
  const reason = (text, covered) => {
    reasons.push(text);
    if (!covered) uncovered = true;
  };
  const lost = missing(before.text, after.text);
  const added = missing(after.text, before.text);
  const gone = missing(before.links, after.links);
  const fresh = missing(after.links, before.links);
  // Named by side: new clipping must not hide behind an entry given for the old page's scrolling.
  const scrolls = [before.innerScroll && "scrolls-old", after.innerScroll && "scrolls-new"].filter(Boolean);
  // Text, links, unloaded images and inner scrolling are covered only as the very set the entry was given for.
  const parts = [lost, added, gone, fresh, before.unloaded, after.unloaded, scrolls];
  if (parts.some((p) => p.length)) row.changes = fingerprint(parts);
  const sameChanges = Boolean(entry) && entry.changes === row.changes;
  const notPinned = entry && !sameChanges ? " (not the set the entry accepts)" : "";
  if (before.status !== 200) reason(`old answered ${before.status}`, entry?.status === after.status);
  if (after.status !== 200) {
    reason(after.status === 404 ? "missing on the new origin (404)" : `new answered ${after.status}`, entry?.status === after.status);
  }
  if (redirected) reason(`redirected on the new origin to ${after.finalPath}`, entry?.redirect === after.finalPath);
  if (after.foreign.length) {
    reason(`the new page still loads from the old origin: ${quoted(after.foreign)}`, false);
    proposable = false;
  }
  for (const [side, shot] of [["old", before], ["new", after]]) {
    if (shot.unloaded.length) reason(`${shot.unloaded.length} image(s) did not load on the ${side} origin${notPinned}: ${quoted(shot.unloaded)}`, sameChanges);
  }
  if (measured.worstTile > options.threshold) {
    row.band = measured.band;
    const over = [];
    if (entry && measured.ratio > entry.maxShare) {
      over.push(`over the cap: ${percent(measured.ratio)} of the page differs, maxShare allows ${percent(entry.maxShare)}`);
    }
    if (entry && !entry.band) {
      over.push("the entry has no band, so it covers no tile over the threshold");
    } else if (entry && !(measured.band[0] >= entry.band[0] && measured.band[1] <= entry.band[1])) {
      over.push(`outside the accepted band: rows ${measured.band.join("–")} differ, band is ${entry.band.join("–")}`);
    }
    reason(
      [`${(measured.worstTile * 100).toFixed(1)}% of a ${TILE}px tile differs (height ${measured.oldHeight} → ${measured.newHeight})`, ...over].join(", "),
      Boolean(entry) && !over.length,
    );
  }
  if (lost.length || added.length) {
    reason(`text differs${notPinned}${lost.length ? `, gone: ${quoted(lost)}` : ""}${added.length ? `, new: ${quoted(added)}` : ""}`, sameChanges);
  }
  if (gone.length || fresh.length) reason(`link targets differ${notPinned}: ${quoted([...gone, ...fresh])}`, sameChanges);
  if (scrolls.length) {
    reason(`content scrolls inside an element or is clipped${notPinned}: the screenshot does not show all of it, check it by eye`, sameChanges);
  }
  if (reasons.length && proposable) row.proposable = true;

  if (!reasons.length) return { ...row, result: "match" };
  if (entry && !uncovered) return { ...row, result: "accepted", why: reasons.join("; "), accepted: { reason: entry.reason, ok: entry.ok } };
  return { ...row, result: "differs", why: reasons.join("; ") };
}

const html = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderReport(summary, out) {
  const link = (href, label) => `<a href="${html(href)}" target="_blank" rel="noopener">${label}</a>`;
  const shot = (row, side) => {
    if (!row.files[side]) return `<figure><figcaption>${side}: no screenshot</figcaption></figure>`;
    const href = pathToFileURL(join(out, row.files[side])).href;
    return `<figure><figcaption>${side}</figcaption>${link(href, `<img loading="lazy" alt="${side}" src="${html(href)}">`)}</figure>`;
  };
  const order = { error: 0, differs: 1, accepted: 2, match: 3 };
  const rows = [...summary.rows].sort((a, b) => order[a.result] - order[b.result]);
  const sections = rows.map((row) => {
    const live = (base, label) => link(base + row.path, label);
    const accepted = row.accepted ? `<p>Accepted: ${html(row.accepted.reason)} — ${html(row.accepted.ok)}</p>` : "";
    return `<details${row.result === "match" ? "" : " open"} class="${row.result}"><summary><b>${row.result}</b> ${html(row.path)} @ ${row.width}${row.why ? ` — ${html(row.why)}` : ""}</summary>
<p>${live(summary.oldOrigin, "old page")} · ${live(summary.newOrigin, "new page")}</p>${accepted}
<div class="shots">${shot(row, "old")}${shot(row, "new")}${shot(row, "diff")}</div></details>`;
  });
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Visual diff: ${summary.verdict}</title>
<style>body{font:14px system-ui;margin:16px}details{border-left:4px solid #999;padding:4px 10px;margin:8px 0}.differs,.error{border-color:#c00}.accepted{border-color:#c80}.match{border-color:#080}.shots{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;align-items:start}figure{margin:0}img{width:100%;border:1px solid #ccc}</style>
<h1>Visual diff: ${summary.verdict}</h1>
<p>Old ${link(summary.oldOrigin, html(summary.oldOrigin))} · new ${link(summary.newOrigin, html(summary.newOrigin))} · ${html(summary.at)} · threshold ${summary.threshold} per ${TILE}px tile</p>
<p>${Object.entries(summary.counts).map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>
<ul>${summary.notes.map((n) => `<li>${html(n)}</li>`).join("")}</ul>
${sections.join("\n")}
</html>
`;
}

/** An accept entry for a measured row. The reason and the OK are a person's: one is left empty, the other left out. */
function proposal(row, margin) {
  const entry = {
    path: row.path,
    width: row.width,
    reason: "",
    maxShare: Math.min(0.9999, Math.ceil((row.ratio + margin) * 1e4 - 1e-9) / 1e4),
  };
  if (row.band) entry.band = row.band;
  if (row.changes) entry.changes = row.changes;
  if (row.oldStatus !== 200 || row.newStatus !== 200) entry.status = row.newStatus;
  if (row.newFinalPath) entry.redirect = row.newFinalPath;
  return entry;
}

export async function run(options, log = console.log) {
  const accepted = loadAccepted(options.accept);
  if (existsSync(options.out) && readdirSync(options.out).length) throw new UsageError(`--out ${options.out} is not empty; name a new folder`);
  if (options.proposeAccept && existsSync(options.proposeAccept)) {
    throw new UsageError(`--propose-accept ${options.proposeAccept} exists; name a new file`);
  }
  if (options.proposeAccept && !existsSync(dirname(options.proposeAccept))) {
    throw new UsageError(`--propose-accept: the folder ${dirname(options.proposeAccept)} does not exist`);
  }
  const notes = [];
  if (options.hide.length) notes.push(`Hidden on both origins: ${options.hide.join(", ")}`);
  if (options.dismiss.length) notes.push(`Clicked on both origins when visible: ${options.dismiss.join(", ")}`);
  const paths = await pageList(options, notes);
  const { default: sharp } = await import("sharp");
  const { chromium } = await import("@playwright/test");
  for (const width of options.widths) mkdirSync(join(options.out, String(width)), { recursive: true });

  const rows = [];
  const dismissed = new Set();
  const browser = await chromium.launch();
  try {
    for (const width of options.widths) {
      const contexts = {
        old: await openContext(browser, "old", options.oldOrigin, width),
        new: await openContext(browser, "new", options.newOrigin, width),
      };
      let next = 0;
      const worker = async () => {
        while (next < paths.length) {
          const index = next++;
          const row = await comparePage({ sharp, contexts, options, accepted, dismissed }, paths[index], width, index);
          rows.push(row);
          log(`${row.result.padEnd(8)} ${width} ${row.path}${row.why ? `  — ${row.why}` : ""}`);
        }
      };
      await Promise.all(Array.from({ length: options.jobs }, worker));
      await Promise.all([contexts.old.close(), contexts.new.close()]);
    }
  } finally {
    await browser.close();
  }

  for (const selector of options.dismiss) if (!dismissed.has(selector)) notes.push(`Nothing matched to dismiss: ${selector}`);
  const partial = [
    ...GATE_WIDTHS.filter((w) => !options.widths.includes(w)).map((w) => `width ${w} was not compared`),
    ...(options.threshold > GATE_THRESHOLD ? [`the threshold is looser than ${GATE_THRESHOLD}`] : []),
  ];
  notes.push(...partial.map((p) => `PARTIAL: ${p}`));
  for (const e of accepted) {
    if (!rows.some((r) => r.result === "accepted" && r.path === e.path && r.width === e.width)) {
      notes.push(`Unused acceptance: ${e.path} @ ${e.width}`);
    }
  }
  rows.sort((a, b) => a.width - b.width || a.path.localeCompare(b.path));
  const counts = { pages: paths.length, match: 0, accepted: 0, differs: 0, error: 0 };
  for (const row of rows) counts[row.result]++;
  const summary = {
    verdict: !rows.length || counts.differs || counts.error ? "FAIL" : partial.length ? "PARTIAL" : "PASS",
    at: new Date().toISOString(),
    oldOrigin: options.oldOrigin,
    newOrigin: options.newOrigin,
    widths: options.widths,
    threshold: options.threshold,
    counts,
    notes,
    rows,
  };
  if (options.proposeAccept) {
    const proposed = rows.filter((r) => r.proposable).map((r) => proposal(r, options.margin));
    writeFileSync(options.proposeAccept, scrub(JSON.stringify({ accepted: proposed }, null, 2)) + "\n", { flag: "wx" });
    const left = rows.filter((r) => r.result !== "match" && !r.proposable).length;
    notes.push(`Proposed ${proposed.length} accept entries in ${options.proposeAccept}; each needs a reason and an ok.`);
    if (left) notes.push(`${left} row(s) cannot be accepted (a capture error or an asset from the old origin).`);
  }
  writeFileSync(join(options.out, "summary.json"), scrub(JSON.stringify(summary, null, 2)) + "\n");
  writeFileSync(join(options.out, "report.html"), scrub(renderReport(summary, options.out)));
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const options = parseOptions(process.argv.slice(2));
    const summary = await run(options);
    for (const note of summary.notes) console.log(`note: ${note}`);
    console.log(`visual-diff: ${summary.verdict} ${JSON.stringify(summary.counts)}`);
    console.log(`report: ${join(options.out, "report.html")}`);
    process.exitCode = summary.verdict === "PASS" ? 0 : 1;
  } catch (error) {
    console.error(`visual-diff: could not run: ${scrub(error.message)}`);
    if (error instanceof UsageError) console.error("usage: visual-diff.mjs <old-origin> <new-origin> [--paths sitemap|<file>] [--widths 1440,390] [--out dir] [--threshold 0.02] [--dismiss sel] [--hide sel] [--accept file.json] [--propose-accept file.json] [--margin 0.005] [--jobs 3]");
    process.exitCode = 2;
  }
}
