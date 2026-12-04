#!/usr/bin/env node
/**
 * MOVE A TENANT TREE TO THE ENGLISH PUBLIC NAMES — openspec change `english-public-names`, design D6.
 *
 *   npm run tenant:migrate-names                  # in a tenant tree, on a clean working tree
 *   node scripts/berlo/migrate-names.mjs --gyoker <dir>
 *
 * Driven by `scripts/berlo/english-names.json` (the D2 tables). In order:
 *
 * 1. refuses on a dirty working tree (`git status --porcelain` not empty), so `git diff` shows exactly the migration;
 * 2. moves every old tenant path that holds a file to its new path, file by file (`git mv`); when the new path
 *    exists too (after the v0.14 merge the release's sample sits beside the tenant's kept old file, design D12), the
 *    old file is the tenant's and wins: its bytes replace the sample, then the old path is removed. The
 *    `.gitattributes` lines of the old homes are rewritten to the new homes (duplicates dropped);
 * 3. rewrites the keys and item fields of the manifest (`src/tenant/extensions.ts`, export `extensions`) and the
 *    `blokkTipusok` declaration of `tema.ts` / `index.ts` by a scan of the object literal (top-level keys, item keys,
 *    never a free text replace), and the manifest's path values to the new homes;
 * 4. rewrites the prefix of exactly the tenant's declared type and template names (read from the files before step 3)
 *    where they stand as whole string literals under `src/tenant/**`, the tenant homes and `content/**` JSON (not when
 *    `content/` is the store's mirror, see `scopeFiles`), plus the
 *    prefix tests a layout copy makes (`startsWith('berlo-')`, `/^berlo-/`); no other `berlo-` text is touched;
 * 5. rewrites references to the old tenant API (`@/lib/berlo-api…`, a relative `…/src/lib/berlo-api/…`, a gate's
 *    `new URL('…/src/lib/berlo-api/kapu.ts', import.meta.url)`) to the new API, relative paths rebased for a moved
 *    file, and the names each file takes from it to the English names (only those names, word-bounded);
 * 6. regenerates `docs/extension-points.md` with the tree's own generator, when steps 2–5 changed anything;
 * 7. prints what it changed, file by file, and exits 0. A second run changes nothing and says so.
 *
 * It writes nothing outside the tree and never touches the content store. Exit 1: a refusal or a failed step, with
 * the way out.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const TABLE = JSON.parse(readFileSync(join(import.meta.dirname, 'english-names.json'), 'utf8'));
export const COMMAND = 'npm run tenant:migrate-names';
const TAG = `[${'tenant'}:migrate-names]`;

/** The path rows of the core (the reader, the API, the ownership file): the release moves them, never this command. */
const CORE_ROWS = new Set(['src/lib/bovitmenyek.ts', 'src/lib/berlo-api', 'tulajdon.json']);
/** The tenant-owned path rows: moved by step 2, and what `check:extensions` EX0 looks for. */
export const TENANT_PATHS = TABLE.paths.filter((p) => !CORE_ROWS.has(p.old));
const MANIFEST_OLD = 'src/tenant/bovitmenyek.ts';
const MANIFEST_NEW = 'src/tenant/extensions.ts';
const OLD_PREFIX = TABLE.prefix.old;
const NEW_PREFIX = TABLE.prefix.new;
const CODE = /\.(tsx?|mts|mjs|cjs|jsx?)$/;

// ── the filesystem gate (EX0) ──────────────────────────────────────────────────────────────────

function holdsFile(p) {
  let s;
  try {
    // lstat: a link is never followed; a link standing on an old path still counts as the old layout
    s = lstatSync(p);
  } catch {
    return false;
  }
  if (s.isFile() || s.isSymbolicLink()) return true;
  return s.isDirectory() && readdirSync(p).some((n) => holdsFile(join(p, n)));
}

/** The first old tenant path that still holds a file under `root`, or `null`. Filesystem only: no import. */
export function oldPathPresent(root) {
  // a link on the way to an old path counts as the old layout, and is never walked into
  for (const { old } of TENANT_PATHS) if (linkOnPath(root, old) || holdsFile(join(root, old))) return old;
  return null;
}

// ── path mapping ───────────────────────────────────────────────────────────────────────────────

const under = (p, base) => p === base || p.startsWith(`${base}/`);

/** A tenant path in the old layout → its new path (the same path when no row covers it). */
export function mapTenantPath(p) {
  for (const { old, new: neu } of TENANT_PATHS) if (under(p, old)) return neu + p.slice(old.length);
  return p;
}

const API = TABLE.api;
const ENTRY_STEMS = Object.fromEntries(Object.entries(API.entries).map(([o, n]) => [o.replace(/\.ts$/, ''), n.replace(/\.ts$/, '')]));

/** A path under the old API (`src/lib/berlo-api[/…]`, with or without an extension) → the new API path; else `null`. */
export function mapApiPath(p) {
  if (!under(p, API.path.old)) return null;
  const rest = p.slice(API.path.old.length + 1);
  if (!rest) return API.path.new;
  const ext = /\.(ts|tsx|js|mjs)$/.exec(rest)?.[0] ?? '';
  const stem = ext ? rest.slice(0, -ext.length) : rest;
  const parts = stem.split('/');
  if (parts[0] === API.componentsDir.old) {
    const comp = API.components[parts[1]] ?? parts[1];
    return `${API.path.new}/${API.componentsDir.new}/${comp}${ext}`;
  }
  if (parts.length === 1 && ENTRY_STEMS[parts[0]]) return `${API.path.new}/${ENTRY_STEMS[parts[0]]}${ext}`;
  return `${API.path.new}/${stem}${ext}`;
}

// ── git ────────────────────────────────────────────────────────────────────────────────────────

// literal pathspecs: `[locale]` is a character class to git otherwise
const git = (root, ...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_LITERAL_PATHSPECS: '1' } });
const tracked = (root, p) => git(root, 'ls-files', '-z', '--', p).split('\0').filter(Boolean);

// ── step 2: the moves and .gitattributes ──────────────────────────────────────────────────────

function removeEmptyDirs(root, dir) {
  const abs = join(root, dir);
  if (!existsSync(abs) || !statSync(abs).isDirectory()) return;
  for (const n of readdirSync(abs)) removeEmptyDirs(root, `${dir}/${n}`);
  if (readdirSync(abs).length === 0) rmdirSync(abs);
}

/** @returns {{ moved: Map<string,string>, log: string[] }} `moved`: new path → old path, for every moved file. */
function movePaths(root) {
  const moved = new Map();
  const log = [];
  for (const row of TENANT_PATHS) {
    const files = tracked(root, row.old).filter((f) => under(f, row.old));
    for (const from of files) {
      const to = mapTenantPath(from);
      mkdirSync(dirname(join(root, to)), { recursive: true });
      if (existsSync(join(root, to))) {
        // the release's sample beside the tenant's kept file: the tenant's content wins (design D12, D6 step 2)
        writeFileSync(join(root, to), readFileSync(join(root, from)));
        git(root, 'rm', '-q', '--', from);
        git(root, 'add', '--', to);
        log.push(`${from} → ${to} (the tenant's file replaces the release's sample)`);
      } else {
        git(root, 'mv', '--', from, to);
        log.push(`${from} → ${to}`);
      }
      moved.set(to, from);
    }
    if (files.length) removeEmptyDirs(root, row.old);
    // a dir row's parent may be left empty too (`plugin-berlo/`)
    const parent = posix.dirname(row.old);
    if (files.length && parent !== '.' && existsSync(join(root, parent)) && statSync(join(root, parent)).isDirectory() && !readdirSync(join(root, parent)).length) {
      rmdirSync(join(root, parent));
    }
  }
  return { moved, log };
}

const unescapeGit = (s) => s.replace(/\\([[\]])/g, '$1');
const escapeGit = (s) => s.replace(/[[\]]/g, '\\$&');

/** `.gitattributes` text with the old homes' patterns moved to the new homes; a moved line already present is dropped. */
export function rewriteGitattributes(text) {
  const lines = text.split('\n');
  const present = new Set(lines);
  const out = [];
  for (const line of lines) {
    const m = /^(\S+)(\s.*)?$/.exec(line);
    if (!m || line.startsWith('#')) {
      out.push(line);
      continue;
    }
    const pattern = unescapeGit(m[1]);
    const mapped = mapTenantPath(pattern);
    if (mapped === pattern) {
      out.push(line);
      continue;
    }
    const next = `${escapeGit(mapped)}${m[2] ?? ''}`;
    if (present.has(next)) continue;
    present.add(next);
    out.push(next);
  }
  return out.join('\n');
}

// ── an object-literal scan (step 3, and the declared names of step 4) ──────────────────────────

function skipWs(src, i) {
  for (;;) {
    while (i < src.length && /\s/.test(src[i])) i++;
    if (src.startsWith('//', i)) i = src.indexOf('\n', i) < 0 ? src.length : src.indexOf('\n', i);
    else if (src.startsWith('/*', i)) i = src.indexOf('*/', i + 2) < 0 ? src.length : src.indexOf('*/', i + 2) + 2;
    else return i;
  }
}

function stringEnd(src, i) {
  const q = src[i];
  let depth = 0;
  for (let j = i + 1; j < src.length; j++) {
    const c = src[j];
    if (c === '\\') j++;
    else if (q === '`' && c === '$' && src[j + 1] === '{') {
      depth++;
      j++;
    } else if (q === '`' && depth > 0 && c === '}') depth--;
    else if (c === q && depth === 0) return j + 1;
  }
  throw new Error('an unterminated string literal');
}

/**
 * The keys and the string literals of the object literal whose `{` is at `open`. A key's `path` is the chain of keys
 * above it (`[]` for an array level): a top-level key has `[]`, a key of a `blokkTipusok` item `['blokkTipusok', '[]']`.
 * A string's `path` ends with the key it is the value of.
 */
export function scanObjectLiteral(src, open) {
  const keys = [];
  const strings = [];
  const stack = [];
  const pathOf = () => stack.map((f) => f.key).filter((k) => k !== null);
  let i = open;
  while (i < src.length) {
    const c = src[i];
    if (src.startsWith('//', i) || src.startsWith('/*', i)) {
      i = skipWs(src, i);
      continue;
    }
    const top = stack.at(-1);
    if (c === "'" || c === '"' || c === '`') {
      const end = stringEnd(src, i);
      const value = src.slice(i + 1, end - 1);
      if (top?.ch === '{' && top.expectKey && c !== '`' && src[skipWs(src, end)] === ':') {
        keys.push({ start: i + 1, end: end - 1, name: value, quoted: true, path: pathOf() });
        top.current = value;
        top.expectKey = false;
        i = skipWs(src, end) + 1;
        continue;
      }
      strings.push({ start: i, end, value, quote: c, path: [...pathOf(), top?.ch === '{' ? top.current : '[]'] });
      i = end;
      continue;
    }
    if (c === '{' || c === '[' || c === '(') {
      stack.push({ ch: c, key: top ? (top.ch === '{' ? top.current : '[]') : null, expectKey: c === '{', current: null });
      i++;
      continue;
    }
    if (c === '}' || c === ']' || c === ')') {
      stack.pop();
      i++;
      if (!stack.length) return { keys, strings, end: i };
      continue;
    }
    if (c === ',') {
      if (top?.ch === '{') top.expectKey = true;
      i++;
      continue;
    }
    if (src.startsWith('...', i)) {
      if (top) top.expectKey = false;
      i += 3;
      continue;
    }
    if (top?.ch === '{' && top.expectKey && /[A-Za-z_$]/.test(c)) {
      const name = /^[A-Za-z_$][\w$]*/.exec(src.slice(i))[0];
      const end = i + name.length;
      const j = skipWs(src, end);
      if (src[j] === ':') {
        keys.push({ start: i, end, name, path: pathOf() });
        top.current = name;
        top.expectKey = false;
        i = j + 1;
        continue;
      }
      if (src[j] === ',' || src[j] === '}') keys.push({ start: i, end, name, shorthand: true, path: pathOf() });
      top.expectKey = false;
      i = end;
      continue;
    }
    i++;
  }
  throw new Error('an unterminated object literal');
}

/** The `{` of `export const <name> … = {`, or -1. */
function literalOpen(src, names) {
  const m = new RegExp(`export\\s+const\\s+(?:${names.join('|')})\\b[^=]*=\\s*\\{`).exec(src);
  return m ? m.index + m[0].length - 1 : -1;
}

const applyEdits = (src, edits) =>
  [...edits].sort((a, b) => b.start - a.start).reduce((s, e) => s.slice(0, e.start) + e.text + s.slice(e.end), src);

const MANIFEST_KEYS = TABLE.manifest.keys;
const ITEM_FIELDS = TABLE.itemFields;
const NEW_TO_OLD_KEY = Object.fromEntries(Object.entries(MANIFEST_KEYS).map(([o, n]) => [n, o]));

/** The tenant's declared type and template names with the old prefix, from a manifest-shaped or theme-shaped file. */
export function declaredOldNames(src, names) {
  const open = literalOpen(src, names);
  if (open < 0) return [];
  const { strings } = scanObjectLiteral(src, open);
  const out = new Set();
  for (const s of strings) {
    if (s.path.length !== 3 || s.path[1] !== '[]' || !s.value.startsWith(OLD_PREFIX)) continue;
    const list = NEW_TO_OLD_KEY[s.path[0]] ?? s.path[0];
    if ((list === 'blokkTipusok' && (s.path[2] === 'tipus' || s.path[2] === 'type')) || (list === 'sablonok' && (s.path[2] === 'kulcs' || s.path[2] === 'key'))) out.add(s.value);
  }
  return [...out];
}

/**
 * The keys of a manifest (`all: true`: every manifest key) or of a theme-shaped literal (only `blokkTipusok`) moved to
 * English, item fields included; `paths: true` also moves the string values that name an old home or the old URL.
 */
export function rewriteLiteral(src, names, { all, paths }) {
  const open = literalOpen(src, names);
  if (open < 0) return src;
  const { keys, strings } = scanObjectLiteral(src, open);
  const edits = [];
  for (const k of keys) {
    if (k.path.length === 0) {
      const neu = all ? MANIFEST_KEYS[k.name] : k.name === 'blokkTipusok' ? MANIFEST_KEYS.blokkTipusok : undefined;
      if (!neu) continue;
      edits.push({ start: k.start, end: k.end, text: k.shorthand ? `${neu}: ${k.name}` : neu });
    } else if (k.path.length === 2 && k.path[1] === '[]' && (all || k.path[0] === 'blokkTipusok')) {
      const neu = ITEM_FIELDS[k.path[0]]?.[k.name];
      if (neu && neu !== k.name) edits.push({ start: k.start, end: k.end, text: k.shorthand ? `${neu}: ${k.name}` : neu });
    }
  }
  if (paths) {
    for (const s of strings) {
      if (s.quote === '`') continue;
      let v = mapTenantPath(s.value);
      for (const u of TABLE.urls) if (v.startsWith(u.old)) v = u.new + v.slice(u.old.length);
      if (v !== s.value) edits.push({ start: s.start + 1, end: s.end - 1, text: v });
    }
  }
  return applyEdits(src, edits);
}

// ── step 4: declared names and prefix tests ───────────────────────────────────────────────────

const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/** Every whole string literal equal to a declared old name takes the new prefix; nothing else changes. */
export function rewriteDeclaredLiterals(src, oldNames) {
  if (!oldNames.length) return src;
  const alt = oldNames.map(reEscape).join('|');
  return src.replace(new RegExp(`(['"\`])(${alt})\\1`, 'g'), (_, q, name) => `${q}${NEW_PREFIX}${name.slice(OLD_PREFIX.length)}${q}`);
}

/** The prefix tests a layout copy makes: `startsWith('berlo-')` and `/^berlo-/`. */
export function rewritePrefixTests(src) {
  const p = reEscape(OLD_PREFIX);
  return src
    .replace(new RegExp(`(startsWith\\(\\s*)(['"\`])${p}\\2`, 'g'), (_, a, q) => `${a}${q}${NEW_PREFIX}${q}`)
    .replace(new RegExp(`/\\^${p}`, 'g'), `/^${NEW_PREFIX}`);
}

// ── step 5: references to the old API and the names they take ─────────────────────────────────

const API_NAMES = { ...TABLE.apiNames.values, ...TABLE.apiNames.types };
/** The contract module's manifest types (the rest of the contract stays, design D10). */
const CONTRACT_NAMES = { [TABLE.manifest.type.old]: TABLE.manifest.type.new, ...TABLE.itemTypes };
const MANIFEST_NAMES = { [TABLE.manifest.export.old]: TABLE.manifest.export.new, [TABLE.manifest.type.old]: TABLE.manifest.type.new };
const CONTRACT = 'src/lib/tenant-szerzodes';

/** Every module specifier in a source, with its position: static, side-effect and dynamic imports, `new URL(…)`. */
const SPEC = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\(\s*|\bnew\s+URL\s*\(\s*)(['"])([^'"\n]+)\2/g;

/** The old-tree path a specifier points at (alias or relative), without resolving extensions; `null` for a package. */
function specTarget(spec, fromOld) {
  if (spec.startsWith('@/')) return `src/${spec.slice(2)}`;
  if (spec.startsWith('.')) return posix.normalize(posix.join(posix.dirname(fromOld), spec));
  return null;
}

const stripExt = (p) => p.replace(/\.(tsx?|mjs|js)$/, '');
const nameMapFor = (oldTarget) => {
  const t = stripExt(oldTarget);
  if (under(t, API.path.old)) return API_NAMES;
  if (t === CONTRACT) return CONTRACT_NAMES;
  if (t === stripExt(MANIFEST_OLD) || t === stripExt(MANIFEST_NEW)) return MANIFEST_NAMES;
  return null;
};

/** Renames inside a `{ … }` import/export clause or a destructuring pattern; returns the new clause and the file-wide renames. */
function renameClause(inner, map, kind) {
  const wide = {};
  const parts = inner.split(',').map((part) => {
    const m = /^(\s*)(type\s+)?([\w$]+)(\s*(?:as|:)\s*[\w$]+)?(\s*)$/.exec(part);
    if (!m) return part;
    const [, lead, type = '', name, alias, tail] = m;
    const neu = map[name];
    if (!neu) return part;
    if (alias) return `${lead}${type}${neu}${alias}${tail}`;
    // a re-export keeps the module's own exported name
    if (kind === 'export') return `${lead}${type}${neu} as ${name}${tail}`;
    wide[name] = neu;
    return `${lead}${type}${neu}${tail}`;
  });
  return { text: parts.join(','), wide };
}

/**
 * Step 5 (and the relative rebase of a moved file) on one source. `self`: its path now; `selfOld`: its path in the old
 * layout. Returns the new source.
 */
export function rewriteReferences(src, self, selfOld) {
  const movedSelf = self !== selfOld;
  const wide = {};
  const nsNames = [];
  // the names: static clauses, destructured dynamic imports, namespaces — decided on the OLD specifiers
  const CLAUSE = /\b(import|export)\s+(type\s+)?((?:[\w$]+\s*,\s*)?)\{([^}]*)\}\s*from\s*(['"])([^'"\n]+)\5/g;
  src = src.replace(CLAUSE, (all, kw, type = '', def, inner, q, spec) => {
    const t = specTarget(spec, selfOld);
    const map = t && nameMapFor(t);
    if (!map) return all;
    const r = renameClause(inner, map, kw);
    Object.assign(wide, r.wide);
    return `${kw} ${type}${def}{${r.text}} from ${q}${spec}${q}`;
  });
  const DESTRUCTURE = /\b(const|let|var)\s*\{([^}]*)\}\s*=\s*await\s+import\s*\(\s*(?:new\s+URL\s*\(\s*)?(['"])([^'"\n]+)\3/g;
  src = src.replace(DESTRUCTURE, (all, kw, inner, q, spec) => {
    const t = specTarget(spec, selfOld);
    const map = t && nameMapFor(t);
    if (!map) return all;
    const r = renameClause(inner, map, 'import');
    Object.assign(wide, r.wide);
    return all.replace(`{${inner}}`, `{${r.text}}`);
  });
  const NAMESPACE = /(?:\bimport\s+\*\s+as\s+([\w$]+)\s+from\s*|\b(?:const|let|var)\s+([\w$]+)\s*=\s*await\s+import\s*\(\s*(?:new\s+URL\s*\(\s*)?)(['"])([^'"\n]+)\3/g;
  for (const m of src.matchAll(NAMESPACE)) {
    const t = specTarget(m[4], selfOld);
    const map = t && nameMapFor(t);
    if (map) nsNames.push([m[1] ?? m[2], map]);
  }
  for (const [old, neu] of Object.entries(wide)) src = src.replace(new RegExp(`(?<![\\w$.])${reEscape(old)}(?![\\w$])`, 'g'), neu);
  for (const [ns, map] of nsNames) {
    src = src.replace(new RegExp(`(?<![\\w$.])${reEscape(ns)}\\.([\\w$]+)`, 'g'), (all, name) => (map[name] ? `${ns}.${map[name]}` : all));
  }
  // the specifiers: the old API to the new one, and a moved file's relative paths rebased
  src = src.replace(SPEC, (all, lead, q, spec) => {
    const t = specTarget(spec, selfOld);
    if (t === null) return all;
    const api = mapApiPath(t);
    const mapped = api ?? mapTenantPath(t);
    if (!movedSelf && mapped === t) return all;
    let next;
    if (spec.startsWith('@/')) next = `@/${mapped.slice('src/'.length)}`;
    else {
      next = posix.relative(posix.dirname(self), mapped);
      if (!next.startsWith('.')) next = `./${next}`;
    }
    return next === spec ? all : `${lead}${q}${next}${q}`;
  });
  return src;
}

// ── the run ────────────────────────────────────────────────────────────────────────────────────

/**
 * The first symbolic link on the way from `root` to `rel` (the path itself or any parent), or `null`. `lstat` per
 * component, so no link is followed; a component that does not exist ends the walk (nothing below it exists either).
 */
function linkOnPath(root, rel) {
  const parts = rel.split('/');
  let cur = root;
  for (let i = 0; i < parts.length; i++) {
    cur = join(cur, parts[i]);
    let st;
    try {
      st = lstatSync(cur);
    } catch {
      return null;
    }
    if (st.isSymbolicLink()) return parts.slice(0, i + 1).join('/');
  }
  return null;
}

/**
 * The symbolic links on the way to any file this command reads or writes: every tracked file in the tenant scope
 * (`src/tenant`, `content`, the old and new homes) and, for a file in an old home, its new path; the homes themselves;
 * `.gitattributes`; the manifest, theme and extension-point files. A link on the path itself or on any parent counts.
 * The migration never goes through one: reading through a link would copy its target (any file the user running it
 * can read, an operator's secret in a rollout) into a tenant file that is then committed and pushed, and writing
 * through one would create or change files outside the tree.
 */
export function linkedPaths(root) {
  const candidates = new Set(['.gitattributes', MANIFEST_OLD, MANIFEST_NEW, 'src/tenant/tema.ts', 'src/tenant/index.ts', 'docs/extension-points.md']);
  for (const p of TENANT_PATHS) candidates.add(p.old).add(p.new);
  const scope = ['src/tenant', 'content', ...TENANT_PATHS.flatMap((p) => [p.old, p.new])];
  for (const f of git(root, 'ls-files', '-z', '--', ...scope).split('\0').filter(Boolean)) {
    candidates.add(f);
    const to = mapTenantPath(f);
    if (to !== f) candidates.add(to);
  }
  const links = new Set();
  for (const c of candidates) {
    const l = linkOnPath(root, c);
    if (l) links.add(l);
  }
  return [...links].sort();
}

/** The content mirror's manifest: with it, `content/**` is a copy of the content store, refreshed by the next sync. */
export const MIRROR_MANIFEST = 'src/data/content-sync.generated.json';

/**
 * The tenant files steps 3–5 read: `src/tenant/**`, the new homes, and (step 4 only) `content/**` JSON. A tree whose
 * `content/` is the store's mirror leaves it alone: a rewrite there fails `check:content-mirror` until the next sync,
 * and the store itself is read through the permanent read mapping (design D4). On the file backend `content/` is the
 * store, so it is rewritten.
 */
export function scopeFiles(root) {
  const homes = TENANT_PATHS.map((p) => p.new);
  const content = existsSync(join(root, MIRROR_MANIFEST)) ? [] : ['content'];
  return git(root, 'ls-files', '-z', '--', 'src/tenant', ...content, ...homes)
    .split('\0')
    .filter((f) => f && existsSync(join(root, f)));
}

/**
 * Steps 2–5 on a clean tree. Pure of output: returns the change log (one line per file). Throws on a failed step.
 * @param {string} root the tenant tree
 */
export function migrate(root) {
  const links = linkedPaths(root);
  if (links.length) throw new Error(`a tracked symbolic link stands in the tenant files: ${links[0]}`);
  const log = [];
  const read = (f) => readFileSync(join(root, f), 'utf8');
  const write = (f, before, after, what) => {
    if (after === before) return;
    writeFileSync(join(root, f), after);
    log.push(`${f}: ${what}`);
  };

  // the declared names, read before anything is rewritten (the old manifest at whichever path holds it)
  const declared = new Set();
  for (const f of [MANIFEST_OLD, MANIFEST_NEW]) if (existsSync(join(root, f))) for (const n of declaredOldNames(read(f), ['bovitmenyek', 'extensions'])) declared.add(n);
  for (const [f, names] of [['src/tenant/tema.ts', ['tema']], ['src/tenant/index.ts', ['berlo']]]) {
    if (existsSync(join(root, f))) for (const n of declaredOldNames(read(f), names)) declared.add(n);
  }

  // step 2
  const { moved, log: moveLog } = movePaths(root);
  log.push(...moveLog);
  const attr = join(root, '.gitattributes');
  if (existsSync(attr)) write('.gitattributes', read('.gitattributes'), rewriteGitattributes(read('.gitattributes')), 'the old homes’ merge=ours lines name the new homes');

  // step 3
  if (existsSync(join(root, MANIFEST_NEW))) {
    const before = read(MANIFEST_NEW);
    let after = rewriteLiteral(before, ['bovitmenyek', 'extensions'], { all: true, paths: true });
    after = after.replace(/\bexport\s+const\s+bovitmenyek\b/, 'export const extensions');
    write(MANIFEST_NEW, before, after, 'manifest keys, item fields and paths in English');
  }
  for (const [f, names] of [['src/tenant/tema.ts', ['tema']], ['src/tenant/index.ts', ['berlo']]]) {
    if (!existsSync(join(root, f))) continue;
    const before = read(f);
    write(f, before, rewriteLiteral(before, names, { all: false, paths: false }), 'blockTypes and its item fields in English');
  }

  // steps 4 and 5
  const oldNames = [...declared].sort();
  for (const f of scopeFiles(root)) {
    const isCode = CODE.test(f);
    if (!isCode && !f.endsWith('.json')) continue;
    if (f.startsWith('content/') && !f.endsWith('.json')) continue;
    const before = read(f);
    let after = rewriteDeclaredLiterals(before, oldNames);
    const what = [];
    if (after !== before) what.push(`the declared names ${oldNames.join(', ')} take the ${NEW_PREFIX} prefix`);
    if (isCode && !f.startsWith('content/')) {
      const p = rewritePrefixTests(after);
      if (p !== after) what.push(`prefix tests use ${NEW_PREFIX}`);
      const r = rewriteReferences(p, f, moved.get(f) ?? f);
      if (r !== p) what.push('tenant API references in English');
      after = r;
    }
    write(f, before, after, what.join('; ') || 'rewritten');
  }
  return log;
}

function generateDoc(root) {
  const gen = join(root, 'scripts/berlo/bovitmenyek.mjs');
  if (!existsSync(gen)) return 'docs/extension-points.md: this tree has no generator (scripts/berlo/bovitmenyek.mjs); not regenerated';
  execFileSync(process.execPath, ['--experimental-strip-types', gen, '--doc', '--gyoker', root], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  return 'docs/extension-points.md: regenerated from the manifest';
}

function main() {
  const i = process.argv.indexOf('--gyoker');
  const root = resolve(i > 0 ? process.argv[i + 1] : join(import.meta.dirname, '..', '..'));
  let status;
  try {
    status = git(root, 'status', '--porcelain');
  } catch {
    console.error(`${TAG} ERROR not a git working tree: run ${COMMAND} at the root of the tenant's git repository.`);
    process.exit(1);
  }
  if (status.trim()) {
    console.error(`${TAG} ERROR the working tree has uncommitted changes, so nothing was changed. Way out: commit or stash what \`git status\` lists, then run ${COMMAND} again.`);
    process.exit(1);
  }
  const links = linkedPaths(root);
  if (links.length) {
    console.error(`${TAG} ERROR ${links[0]} is a symbolic link, and this command does not follow links, so nothing was changed. Way out: replace the link with a regular file holding its content, commit it, then run ${COMMAND} again.`);
    process.exit(1);
  }
  let log;
  try {
    log = migrate(root);
    if (log.length) log.push(generateDoc(root));
  } catch (e) {
    console.error(`${TAG} ERROR the migration stopped (${e instanceof Error ? e.message.split('\n')[0] : String(e)}). The tree was clean before: \`git status\` shows what it changed, and \`git checkout -- . && git clean -fd\` undoes it.`);
    process.exit(1);
  }
  if (!log.length) {
    console.log(`${TAG} INFO the tree already uses the English names: nothing changed`);
    return;
  }
  for (const l of log) console.log(`${TAG} ${l}`);
  console.log(`${TAG} INFO ${log.length - 1} change(s); review with \`git diff\`, then commit them and run \`npm run check\``);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
