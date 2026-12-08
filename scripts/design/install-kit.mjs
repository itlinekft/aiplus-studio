#!/usr/bin/env node
/**
 * Installs the shipped block kit into a site's tenant tree by MERGING (selfhost-design-recipe D2).
 *
 *   node scripts/design/install-kit.mjs --drafts <folder of the run's page drafts> [--root <repo root>]
 *
 * The drafts decide everything: a kit type is installed when a draft uses it, it is allowed on the templates of those
 * drafts, and its field limits come from their texts. What the site already declares is never removed or narrowed:
 * - `kitBlocks.tsx`, `kit.css`: copied from `kit/`; an installed copy that differs is not overwritten;
 * - `globals.css`: the kit's style import after the brand import;
 * - `berloBlocks.tsx`: one renderer entry per type;
 * - `tema.ts`: the declaration and the picture patterns; a template list only grows;
 * - `tartalmi-iranymutatas.ts`: a new type gets its limits; for a type already there a limit is only raised, and a
 *   field without a limit stays without one (a new limit would narrow it);
 * - `docs/extension-points.md`: regenerated, as the update walk does.
 *
 * Everything is computed before the first write: a refusal changes nothing. The last line is the closed JSON result
 * `{"step", "exit", "key", ...}`; the codes are those of `scripts/studio-admin/exit.mjs`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

import { childEnv } from '../setup/spawn.mjs';
import { EXIT } from '../studio-admin/exit.mjs';

const TAG = '[install-kit]';
const KIT_DIR = join(import.meta.dirname, 'kit');
const BLOCKS = 'src/tenant/layout/components/blocks';
const RENDERERS = `${BLOCKS}/berloBlocks.tsx`;
const GLOBALS = 'src/tenant/layout/styles/globals.css';
const THEME = 'src/tenant/tema.ts';
const LIMITS = 'src/tenant/tartalmi-iranymutatas.ts';
const MANIFEST = 'src/tenant/extensions.ts';
const ENTRY = 'src/tenant/index.ts';
const DOC = 'docs/extension-points.md';
const DOC_SCRIPT = 'scripts/berlo/bovitmenyek.mjs';

/** A refusal: `key` is the closed result key, `detail` names the file or the type. */
export class KitStop extends Error {
  constructor(key, detail = {}, code = EXIT.REFUSED) {
    super(`${key} ${Object.values(detail).join(' ')}`.trim());
    this.key = key;
    this.detail = detail;
    this.code = code;
  }
}
/** The catalogue sentence (`design.<say>`) of a refusal the person must hear, by result key; the result line names it. */
export const KIT_SAY = Object.freeze({ 'kit-file-edited': 'kitFileEdited', 'type-name-taken': 'kitTypeTaken', unmergeable: 'kitUnmergeable' });
const unmergeable = (file) => new KitStop('unmergeable', { file });
const taken = (type) => new KitStop('type-name-taken', { type });

export const readKit = () => JSON.parse(readFileSync(join(KIT_DIR, 'kit.json'), 'utf8'));

const lf = (s) => s.replace(/\r\n/g, '\n');
const canonical = (t) => (t.startsWith('berlo-') ? `tenant-${t.slice('berlo-'.length)}` : t);

// ── the drafts ─────────────────────────────────────────────────────────────────────────────────

/** Every `*.json` under the folder, sorted. */
function jsonFiles(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? jsonFiles(join(dir, e.name)) : e.name.endsWith('.json') ? [join(dir, e.name)] : []))
    .sort();
}

/** `items/3/title` → `items/*\/title`. */
const fieldPattern = (path) => path.split('/').map((x) => (/^\d+$/.test(x) ? '*' : x)).join('/');

function textFields(v, skip, path = '') {
  if (typeof v === 'string') return [{ path, text: v }];
  if (Array.isArray(v)) return v.flatMap((x, i) => textFields(x, skip, path ? `${path}/${i}` : String(i)));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => (skip.has(k) ? [] : textFields(x, skip, path ? `${path}/${k}` : k)));
  return [];
}

/**
 * What the drafts use of the kit: type → `{ templates, limits }`. A limit is the longest text × 1.5, rounded up to 5,
 * at least 20; a map's embed field gets the parser's input limit, and the text block's paragraphs the cap of a field
 * value, as running text (the hosted run's rule, compared by the source's test).
 *
 * @param {{ name: string, page: { template?: string, blocks?: { type?: string, props?: unknown }[] } }[]} pages
 */
export function usedByDrafts(pages, kit = readKit()) {
  const skip = new Set(kit.text.skipKeys);
  const segmenter = new Intl.Segmenter('hu', { granularity: 'grapheme' });
  const used = {};
  for (const { name, page } of pages) {
    for (const block of page?.blocks ?? []) {
      const type = canonical(String(block?.type ?? ''));
      if (!Object.hasOwn(kit.types, type)) continue;
      if (typeof page.template !== 'string' || !page.template) throw new KitStop('drafts-unreadable', { file: name }, EXIT.USAGE);
      const u = (used[type] ??= { templates: [], limits: {} });
      if (!u.templates.includes(page.template)) u.templates = [...u.templates, page.template].sort();
      for (const f of textFields(block.props, skip)) {
        const n = [...segmenter.segment(f.text)].length;
        const max = Math.max(20, Math.ceil((n * 1.5) / 5) * 5);
        const p = fieldPattern(f.path);
        if (!u.limits[p] || u.limits[p].maxKarakter < max) u.limits[p] = { maxKarakter: max, forras: `measured: ${name}, ${n} graphemes × 1.5, rounded up to 5, min. 20` };
      }
      if (block.props && typeof block.props === 'object' && 'embed' in block.props) u.limits.embed = { maxKarakter: kit.text.embedMax, forras: 'fixed: the embed parser input limit' };
      if (type === 'tenant-text' && u.limits['paragraphs/*']) u.limits['paragraphs/*'] = { maxKarakter: kit.text.runningTextMax, forras: 'fixed: running text, the cap of a field value' };
    }
  }
  return used;
}

function readDrafts(dir) {
  if (!existsSync(dir)) throw new KitStop('drafts-unreadable', { file: dir }, EXIT.USAGE);
  return jsonFiles(dir).map((f) => {
    const name = relative(dir, f).split(sep).join('/');
    try {
      return { name, page: JSON.parse(readFileSync(f, 'utf8')) };
    } catch {
      throw new KitStop('drafts-unreadable', { file: name }, EXIT.USAGE);
    }
  });
}

// ── editing TypeScript literals ────────────────────────────────────────────────────────────────

/** A parsed file with the edits collected on it. */
function source(file, text) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  if (sf.parseDiagnostics?.length) throw unmergeable(file);
  const edits = [];
  return {
    file,
    sf,
    replace: (node, s) => edits.push({ from: node.getStart(sf), to: node.end, s }),
    insert: (at, s) => edits.push({ from: at, to: at, s }),
    result: () => [...edits].sort((a, b) => b.from - a.from).reduce((out, e) => out.slice(0, e.from) + e.s + out.slice(e.to), text),
  };
}

const unwrap = (n) => {
  let x = n;
  while (x && (ts.isSatisfiesExpression(x) || ts.isAsExpression(x) || ts.isParenthesizedExpression(x))) x = x.expression;
  return x;
};

/** The object literal of `export const <name> = {…}`. */
function exportedObject(src, name) {
  for (const s of src.sf.statements) {
    if (!ts.isVariableStatement(s) || !s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const d of s.declarationList.declarations) {
      if (!ts.isIdentifier(d.name) || d.name.text !== name) continue;
      const v = unwrap(d.initializer);
      if (v && ts.isObjectLiteralExpression(v)) return v;
    }
  }
  throw unmergeable(src.file);
}

/** Name → property of an object literal. A spread (unless allowed) or a computed name hides names: not mergeable. */
function properties(src, obj, { spreads = false } = {}) {
  const out = new Map();
  for (const p of obj.properties) {
    if (spreads && ts.isSpreadAssignment(p)) continue;
    const named = (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) || ts.isNumericLiteral(p.name));
    if (!named) throw unmergeable(src.file);
    out.set(p.name.text, p);
  }
  return out;
}

/** The literal value of a property, of the wanted kind. */
function literal(src, prop, is) {
  const v = prop && ts.isPropertyAssignment(prop) ? unwrap(prop.initializer) : null;
  if (!v || !is(v)) throw unmergeable(src.file);
  return v;
}

function strings(src, array) {
  return array.elements.map((e) => {
    if (!ts.isStringLiteralLike(e)) throw unmergeable(src.file);
    return e.text;
  });
}

/** Appends entries to an object or array literal, one per line, keeping what is there. */
function append(src, node, entries) {
  if (!entries.length) return;
  const text = src.sf.text;
  const lineStart = text.lastIndexOf('\n', node.getStart(src.sf)) + 1;
  const indent = /^[ \t]*/.exec(text.slice(lineStart))[0];
  const inner = `${indent}  `;
  const items = ts.isObjectLiteralExpression(node) ? node.properties : node.elements;
  const body = entries.map((e) => e.replace(/\n/g, `\n${inner}`)).join(`,\n${inner}`);
  if (items.length) src.insert(items[items.length - 1].end, `,\n${inner}${body}`);
  else src.insert(node.end - 1, `\n${inner}${body},\n${indent}`);
}

const quote = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
const list = (xs) => `[${xs.map(quote).join(', ')}]`;

const imports = (src) => src.sf.statements.filter(ts.isImportDeclaration);
const namedImports = (decl) => (decl.importClause?.namedBindings && ts.isNamedImports(decl.importClause.namedBindings) ? decl.importClause.namedBindings : null);

/** Adds an import line after the last import. */
function addImport(src, line) {
  const all = imports(src);
  if (all.length) src.insert(all[all.length - 1].end, `\n${line}`);
  else src.insert(0, `${line}\n`);
}

/** Every name a file binds at the top level: imports and declarations. */
function boundNames(src) {
  const out = new Set();
  for (const s of src.sf.statements) {
    if (ts.isImportDeclaration(s)) {
      if (s.importClause?.name) out.add(s.importClause.name.text);
      const b = s.importClause?.namedBindings;
      if (b && ts.isNamespaceImport(b)) out.add(b.name.text);
      for (const e of namedImports(s)?.elements ?? []) out.add(e.name.text);
    } else if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) out.add(d.name.text);
    } else if (s.name && ts.isIdentifier(s.name)) out.add(s.name.text);
  }
  return out;
}

// ── the merges ─────────────────────────────────────────────────────────────────────────────────

/** `berloBlocks.tsx`: one entry per type. Returns the new text and the types already drawn by the kit. */
function mergeRenderers(text, types, kit) {
  const src = source(RENDERERS, text);
  const table = exportedObject(src, 'BERLO_BLOCK_COMPONENTS');
  const entries = new Map([...properties(src, table)].map(([k, p]) => [canonical(k), { name: k, prop: p }]));
  const kitImport = imports(src).find((d) => d.moduleSpecifier.text === './kitBlocks' && namedImports(d) && !d.importClause.isTypeOnly);
  const fromKit = new Set((namedImports(kitImport ?? { importClause: null })?.elements ?? []).filter((e) => !e.propertyName).map((e) => e.name.text));
  const bound = boundNames(src);
  const mine = new Set();
  const add = [];
  const names = [];
  for (const type of types) {
    const { component } = kit.types[type];
    const there = entries.get(type);
    if (there) {
      const v = ts.isPropertyAssignment(there.prop) ? there.prop.initializer : null;
      if (there.name !== type || !v || !ts.isIdentifier(v) || v.text !== component || !fromKit.has(component)) throw taken(type);
      mine.add(type);
      continue;
    }
    if (!fromKit.has(component)) {
      if (bound.has(component)) throw unmergeable(RENDERERS);
      names.push(component);
    }
    add.push(`${quote(type)}: ${component}`);
  }
  append(src, table, add);
  if (names.length) {
    if (kitImport) {
      const b = namedImports(kitImport);
      src.replace(b, `{ ${[...b.elements.map((e) => e.getText(src.sf)), ...names].join(', ')} }`);
    } else addImport(src, `import { ${names.join(', ')} } from './kitBlocks';`);
  }
  return { text: src.result(), mine };
}

/** The type names the manifest declares itself: a type declared in two places stops the core. */
function manifestTypes(text) {
  const src = source(MANIFEST, text);
  const prop = properties(src, exportedObject(src, 'extensions'), { spreads: false }).get('blockTypes');
  if (!prop) return new Set();
  return new Set(
    literal(src, prop, ts.isArrayLiteralExpression).elements.map((e) => {
      if (!ts.isObjectLiteralExpression(e)) throw unmergeable(MANIFEST);
      return canonical(literal(src, properties(src, e).get('type'), ts.isStringLiteralLike).text);
    }),
  );
}

/**
 * `tema.ts`: declarations and picture patterns. `mine` = types the renderer table already draws with the kit.
 * Returns the new text, the types declared before this run and the names it added to the theme object.
 */
function mergeTheme(src, used, kit, mine) {
  const theme = exportedObject(src, 'tema');
  const props = properties(src, theme);
  if (props.has('blokkTipusok')) throw unmergeable(THEME);
  const kitPath = `${BLOCKS}/kitBlocks.tsx`;
  const added = [];

  const typesNode = props.has('blockTypes') ? literal(src, props.get('blockTypes'), ts.isArrayLiteralExpression) : null;
  const declared = new Map();
  for (const e of typesNode?.elements ?? []) {
    if (!ts.isObjectLiteralExpression(e)) throw unmergeable(THEME);
    const fields = properties(src, e);
    const name = literal(src, fields.get('type'), ts.isStringLiteralLike).text;
    declared.set(canonical(name), { name, fields });
  }
  const declare = [];
  const before = new Set();
  for (const [type, u] of Object.entries(used)) {
    const there = declared.get(type);
    if (!there) {
      declare.push(`{ type: ${quote(type)}, label: ${quote(kit.types[type].label)}, templates: ${list(u.templates)}, renderer: ${quote(kitPath)} }`);
      continue;
    }
    const renderer = there.fields.has('renderer') ? literal(src, there.fields.get('renderer'), ts.isStringLiteralLike).text : null;
    if (there.name !== type || (renderer === null ? !mine.has(type) : renderer !== kitPath)) throw taken(type);
    before.add(type);
    const templates = literal(src, there.fields.get('templates'), ts.isArrayLiteralExpression);
    const have = strings(src, templates);
    append(src, templates, u.templates.filter((t) => !have.includes(t)).map(quote));
  }

  const patternsNode = props.has('kepMintak') ? literal(src, props.get('kepMintak'), ts.isObjectLiteralExpression) : null;
  const patterns = patternsNode ? properties(src, patternsNode) : new Map();
  const newPatterns = [];
  for (const type of Object.keys(used)) {
    const { images } = kit.types[type];
    if (!images.length) continue;
    if (!patterns.has(type)) {
      newPatterns.push(`${quote(type)}: ${list(images)}`);
      continue;
    }
    const array = literal(src, patterns.get(type), ts.isArrayLiteralExpression);
    const have = strings(src, array);
    append(src, array, images.filter((i) => !have.includes(i)).map(quote));
  }

  const fresh = [];
  if (typesNode) append(src, typesNode, declare);
  else if (declare.length) {
    fresh.push(`blockTypes: [\n  ${declare.join(',\n  ')},\n]`);
    added.push('blockTypes');
  }
  if (patternsNode) append(src, patternsNode, newPatterns);
  else if (newPatterns.length) {
    fresh.push(`kepMintak: {\n  ${newPatterns.join(',\n  ')},\n}`);
    added.push('kepMintak');
  }
  return { theme, props, before, fresh, added };
}

const rowText = (r) => `{ maxKarakter: ${r.maxKarakter}, forras: ${quote(r.forras)} }`;
const typeText = (type, rows) => `${quote(type)}: {\n${Object.entries(rows).map(([f, r]) => `  ${quote(f)}: ${rowText(r)},`).join('\n')}\n}`;

/** The limits file of a site that has none yet. */
const newLimits = (used) => `/** Field limits of the kit blocks, measured on the design drafts (scripts/design/install-kit.mjs). */
import type { IranymutatasTabla } from '../lib/tartalmi-iranymutatas.ts';

export const tartalmiIranymutatas: IranymutatasTabla = {
  blokkok: {
${Object.entries(used).map(([t, u]) => `    ${typeText(t, u.limits).replace(/\n/g, '\n    ')},`).join('\n')}
  },
};
`;

/** An existing table: a new type gets its rows; otherwise a limit is only raised. */
function mergeLimits(text, used, before) {
  const src = source(LIMITS, text);
  const blocksNode = literal(src, properties(src, exportedObject(src, 'tartalmiIranymutatas')).get('blokkok'), ts.isObjectLiteralExpression);
  const blocks = properties(src, blocksNode);
  const add = [];
  for (const [type, u] of Object.entries(used)) {
    if (!blocks.has(type)) {
      if (!before.has(type)) add.push(typeText(type, u.limits));
      continue;
    }
    const rowsNode = literal(src, blocks.get(type), ts.isObjectLiteralExpression);
    const rows = properties(src, rowsNode);
    const addRows = [];
    for (const [field, row] of Object.entries(u.limits)) {
      if (!rows.has(field)) {
        if (!before.has(type)) addRows.push(`${quote(field)}: ${rowText(row)}`);
        continue;
      }
      const fields = properties(src, literal(src, rows.get(field), ts.isObjectLiteralExpression));
      if (!fields.has('maxKarakter')) continue;
      const max = literal(src, fields.get('maxKarakter'), ts.isNumericLiteral);
      if (Number(max.text) >= row.maxKarakter) continue;
      src.replace(max, String(row.maxKarakter));
      if (fields.has('forras')) src.replace(literal(src, fields.get('forras'), ts.isStringLiteralLike), quote(row.forras));
    }
    append(src, rowsNode, addRows);
  }
  append(src, blocksNode, add);
  return src.result();
}

/** The tenant entry must spread the theme, and must not hold a key the theme is about to add (it would be replaced). */
function checkEntry(text, added) {
  const src = source(ENTRY, text);
  const entry = exportedObject(src, 'berlo');
  if (!entry.properties.some((p) => ts.isSpreadAssignment(p) && ts.isIdentifier(p.expression) && p.expression.text === 'tema')) throw unmergeable(ENTRY);
  const own = properties(src, entry, { spreads: true });
  if (added.some((k) => own.has(k))) throw unmergeable(ENTRY);
}

function mergeGlobals(text) {
  if (/^[ \t]*@import[ \t]+["']\.\/kit\.css["'][ \t]*;/m.test(text)) return text;
  const anchor = /^@import[ \t]+["']\.\.\/\.\.\/brand\.css["'][ \t]*;/m.exec(text);
  if (!anchor) throw unmergeable(GLOBALS);
  const at = anchor.index + anchor[0].length;
  return `${text.slice(0, at)}\n\n/* The block kit's base look. */\n@import "./kit.css";${text.slice(at)}`;
}

// ── the plan and the writes ────────────────────────────────────────────────────────────────────

/** Computes the whole install and writes nothing. Returns `{ types, writes: Map<path, content> }`. */
export function planInstall({ root, drafts, kit = readKit() }) {
  const found = usedByDrafts(readDrafts(drafts), kit);
  const used = Object.fromEntries(Object.keys(found).sort().map((t) => [t, found[t]]));
  const types = Object.keys(used);
  const writes = new Map();
  if (!types.length) return { types, writes };

  const has = (p) => existsSync(join(root, p));
  const read = (p) => {
    if (!has(p)) throw unmergeable(p);
    return readFileSync(join(root, p), 'utf8');
  };
  const change = (p, content) => {
    if (!has(p) || readFileSync(join(root, p), 'utf8') !== content) writes.set(p, content);
  };

  // the kit's own two imports from the tenant's layout
  for (const sibling of [`${BLOCKS}/Mezo.tsx`, `${BLOCKS}/solutionBlocks.tsx`]) read(sibling);
  for (const f of kit.files) {
    const shipped = readFileSync(join(KIT_DIR, f.template), 'utf8');
    if (!has(f.target)) writes.set(f.target, shipped);
    else if (lf(read(f.target)) !== lf(shipped)) throw new KitStop('kit-file-edited', { file: f.target });
  }
  change(GLOBALS, mergeGlobals(read(GLOBALS)));

  const manifest = manifestTypes(read(MANIFEST));
  const inManifest = types.find((t) => manifest.has(t));
  if (inManifest) throw taken(inManifest);

  const renderers = mergeRenderers(read(RENDERERS), types, kit);
  change(RENDERERS, renderers.text);

  const src = source(THEME, read(THEME));
  const theme = mergeTheme(src, used, kit, renderers.mine);
  const limitsImport = imports(src).find((d) => namedImports(d)?.elements.some((e) => e.name.text === 'tartalmiIranymutatas'));
  const limitsProp = theme.props.get('tartalmiIranymutatas');
  if (limitsProp) {
    // only the shape this installer and the shipped themes write: the shorthand over the limits file
    if (!ts.isShorthandPropertyAssignment(limitsProp) || !/^\.\/tartalmi-iranymutatas(\.ts)?$/.test(limitsImport?.moduleSpecifier.text ?? '')) throw unmergeable(THEME);
    change(LIMITS, mergeLimits(read(LIMITS), used, theme.before));
  } else {
    if (has(LIMITS)) throw unmergeable(LIMITS);
    if (boundNames(src).has('tartalmiIranymutatas')) throw unmergeable(THEME);
    writes.set(LIMITS, newLimits(Object.fromEntries(Object.entries(used).filter(([t]) => !theme.before.has(t)))));
    addImport(src, "import { tartalmiIranymutatas } from './tartalmi-iranymutatas.ts';");
    theme.fresh.unshift('tartalmiIranymutatas');
    theme.added.push('tartalmiIranymutatas');
  }
  append(src, theme.theme, theme.fresh);
  checkEntry(read(ENTRY), theme.added);
  change(THEME, src.result());

  return { types, writes };
}

function writeAtomic(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, content);
  renameSync(tmp, path);
}

/** Regenerates the extension-point document, which lists the declared types (`check:extensions` fails on a stale one). */
function regenerateDoc(root) {
  if (!existsSync(join(root, DOC_SCRIPT))) return false;
  const before = existsSync(join(root, DOC)) ? readFileSync(join(root, DOC), 'utf8') : null;
  // a child like the others: the closed environment, no key of the parent (C6 rule 8)
  const r = spawnSync(process.execPath, ['--experimental-strip-types', DOC_SCRIPT, '--doc'], { cwd: root, encoding: 'utf8', env: childEnv('core'), shell: false, windowsHide: true });
  if (r.status !== 0) {
    process.stderr.write(r.stderr ?? '');
    throw new KitStop('doc-failed', { file: DOC }, EXIT.FAILED);
  }
  return readFileSync(join(root, DOC), 'utf8') !== before;
}

/** The install. Returns `{ types, files }`, the files being the ones it changed. */
export function installShippedKit({ root, drafts }) {
  const { types, writes } = planInstall({ root, drafts });
  for (const [p, content] of writes) writeAtomic(join(root, p), content);
  const files = [...writes.keys()];
  if (types.length && regenerateDoc(root)) files.push(DOC);
  return { types, files };
}

function main(argv) {
  const done = (exit, key, rest = {}) => {
    console.log(JSON.stringify({ step: 'install-kit', exit, key, ...(KIT_SAY[key] ? { say: KIT_SAY[key] } : {}), ...rest }));
    process.exitCode = exit;
  };
  const options = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!['--drafts', '--root'].includes(argv[i]) || argv[i + 1] === undefined) return done(EXIT.USAGE, 'usage');
    options[argv[i].slice(2)] = argv[i + 1];
  }
  if (!options.drafts) return done(EXIT.USAGE, 'usage');
  try {
    const r = installShippedKit({ root: resolve(options.root ?? join(import.meta.dirname, '..', '..')), drafts: resolve(options.drafts) });
    done(EXIT.OK, r.types.length ? 'installed' : 'nothing-to-install', r);
  } catch (e) {
    if (!(e instanceof KitStop)) {
      console.error(`${TAG} ERROR ${e.message}`);
      return done(EXIT.FAILED, 'failed');
    }
    done(e.code, e.key, e.detail);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
