#!/usr/bin/env node
/**
 * THE BROWSER BUNDLE CARRIES NO SOURCE MAP — `editor-no-sourcemaps` (owner decision; family C13 layers 2 and 5).
 *
 *   node scripts/check-no-sourcemaps.mjs [--dir <project root>]
 *
 * Runs after `next build` (the `build` script), so a finding fails the build and the Vercel deploy.
 * It measures what a browser can download: `.next/static/**` and `public/**`. The server output
 * (`.next/server/**`) has maps too; it runs in our functions and is never served, so it is not measured.
 *
 * - `ERROR NS0`  no `.next/static`: nothing was built, so nothing can be proven clean
 * - `ERROR NS1 <file>`  a `*.map` file would be served
 * - `ERROR NS2 <file>`  a served `.js` / `.css` names a source map (`sourceMappingURL`)
 * - `ERROR NS3 <file>`  a JS file of ≥ 2048 bytes is not minified (> 2 line breaks per 1024 bytes;
 *                       measured 2026-10-20: the chunks have 1–2 lines in total, readable code ~25 per KB)
 * - `ERROR NS4 <file>`  a served file contains the repo root or the builder's home directory. The kind
 *                       is printed, the path never: the log must not carry the builder's user name.
 *
 * Exit codes: the family `cli` namespace (0 OK, 1 FAILED, 2 USAGE).
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TAG = '[check:no-sourcemaps]';
const MIN_BYTES = 2048;
const MAX_BREAKS_PER_KB = 2;
const TEXT = /\.(js|mjs|cjs|css|html|json|txt|svg|xml|webmanifest)$/i;
const USAGE = 'usage: node scripts/check-no-sourcemaps.mjs [--dir <project root>]';

/** Every file under `dir`, recursively; an absent directory gives none. */
function files(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...files(p));
    else if (entry.isFile()) out.push(p);
  }
  return out;
}

/** Line breaks per 1024 bytes. */
export function breaksPerKb(text, bytes) {
  let n = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return (n * 1024) / bytes;
}

/**
 * Measures one project root. Returns the findings and the counts; prints nothing.
 * `paths` are the builder paths to look for, as `{ kind, value }`; the default is the root and the home dir.
 */
export function check(root, paths = builderPaths(root)) {
  const static_ = join(root, '.next', 'static');
  const findings = [];
  if (!existsSync(static_)) {
    findings.push({ code: 'NS0', file: '.next/static', detail: 'no build output; run next build first' });
    return { findings, counts: { files: 0, js: 0, measured: 0 } };
  }
  const served = [...files(static_), ...files(join(root, 'public'))];
  const counts = { files: served.length, js: 0, measured: 0 };
  for (const f of served) {
    const rel = relative(root, f);
    if (f.endsWith('.map')) {
      findings.push({ code: 'NS1', file: rel, detail: 'a source map would be served' });
      continue;
    }
    if (!TEXT.test(f)) continue;
    const text = readFileSync(f, 'utf8');
    if (/\.(js|mjs|cjs|css)$/i.test(f) && /[#@]\s*sourceMappingURL\s*=/.test(text)) {
      findings.push({ code: 'NS2', file: rel, detail: 'names a source map (sourceMappingURL)' });
    }
    if (/\.(js|mjs|cjs)$/i.test(f) && f.startsWith(static_)) {
      counts.js++;
      const bytes = statSync(f).size;
      if (bytes >= MIN_BYTES) {
        counts.measured++;
        const d = breaksPerKb(text, bytes);
        if (d > MAX_BREAKS_PER_KB) {
          findings.push({ code: 'NS3', file: rel, detail: `not minified: ${d.toFixed(1)} line breaks per KB (max ${MAX_BREAKS_PER_KB})` });
        }
      }
    }
    for (const { kind, value } of paths) {
      if (holdsPath(text, value)) {
        findings.push({ code: 'NS4', file: rel, detail: `contains the ${kind}` });
        break;
      }
    }
  }
  return { findings, counts };
}

/** `value` as a path: not one that goes on with a name character (a `/w` root is not found in `http://www.w3.org`). */
function holdsPath(text, value) {
  for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + 1)) {
    if (value.endsWith('/') || !/[\w.-]/.test(text[i + value.length] ?? '')) return true;
  }
  return false;
}

/** The repo root (real and as given) and the home directory; `/` alone is never searched. */
export function builderPaths(root) {
  const out = [];
  const add = (kind, p) => {
    if (p && p.length > 1 && !out.some((x) => x.value === p)) out.push({ kind, value: p });
  };
  try {
    add('repo root', realpathSync(root));
  } catch {
    add('repo root', resolve(root));
  }
  add('repo root', resolve(root));
  const home = homedir();
  if (home && home !== '/') add('home directory', `${home.replace(/\/+$/, '')}/`);
  return out;
}

function main(argv) {
  let dir = process.cwd();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dir' && argv[i + 1]) dir = argv[++i];
    else {
      console.error(`${TAG} ERROR unknown argument; ${USAGE}`);
      return 2;
    }
  }
  const root = resolve(dir);
  const { findings, counts } = check(root);
  for (const f of findings) console.error(`${TAG} ERROR ${f.code} ${f.file}: ${f.detail}`);
  if (findings.length) {
    console.error(`${TAG} ERROR ${findings.length} finding(s); the browser bundle must ship no source map (owner decision, C13 layer 2). Fix: keep productionBrowserSourceMaps false in next.config.ts and rebuild`);
    return 1;
  }
  console.log(`${TAG} OK ${counts.files} served file(s), ${counts.js} JS, ${counts.measured} measured for minification; no source map, no builder path`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}

export { main };
