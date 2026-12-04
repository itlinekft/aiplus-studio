#!/usr/bin/env node
/**
 * THE STUDIO'S LANGUAGE CHECK — `studio-i18n-en` 1.3, design D4.
 *
 *   npm run check:studio-language            # check
 *   node scripts/check-studio-language.mjs --record   # lower the baseline to today's counts (never raises it)
 *
 * Person-facing Studio text comes from the keyed catalogue (`messages/mag/{hu,en}.json`, the `studio` and `mcp`
 * namespaces). This check keeps it that way while the literals move in stages:
 *
 * - `ERROR SL1 <file>: <n> Hungarian string(s), baseline <b>`  a stage path holds more Hungarian strings than the
 *   shrink-only baseline (`scripts/studio-language-baseline.json`) allows. It reads the TypeScript AST, not lines: JSX
 *   text (an own-line text included), string-valued JSX attributes, string and template literals with a Hungarian
 *   accented letter. Skipped: comments, import/export specifiers, property keys, `console.*` and logger arguments,
 *   the `message` of a content-store `.commit(…)` (a log trail, design D7), and the allow-list (the markers the gates search for). Test files are outside the scan: they assert the
 *   Hungarian text on purpose. An accent-free Hungarian word is not counted, so the count is a lower bound.
 * - `ERROR SL2 <key>: only in <lang>`  a key of the core catalogue present in one language and missing in the other.
 * - `ERROR SL3 <key>: ICU arguments differ (hu: …, en: …)`  the two languages' messages take different arguments.
 * - `ERROR SL4 <key>: not a valid ICU message (<lang>)`  an unbalanced brace or a broken argument.
 * - `ERROR SL5 <key>: the tenant override does not format with the core key's variables (<lang>: <reason>)`  a tenant
 *   catalogue (`messages/tenant/<lang>.json`) overrides a model-facing `mcp.*` or door `studio.door.*` key with text
 *   that does not parse, uses a variable the core key does not pass, or is not a string. `copy-resolver.ts` falls
 *   back to the core text at run time; this makes the broken override fail the gate instead (task 6.5).
 * - `ERROR SL5 <ancestor>: the tenant override is not an object, …`  the tenant catalogue replaces a subtree that holds
 *   strict keys (`"studio": {"door": "x"}`) with a string, an array or null (task 7.1). The strict subtrees are one
 *   list with the resolver's: `src/lib/copy-strict-prefixes.json`.
 *
 * Parity is checked on the CORE catalogue only (`messages/mag`): a tenant's own keys (`messages/tenant`) never break
 * it. In a tenant tree the scanned paths are the core's own, so the tenant's code is never counted.
 *
 * `--root <dir>` runs it on another tree (the tests). `--overrides` runs only SL5 (`check:tenant` runs it). Exit 0
 * green, 1 red.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';
import { createTranslator } from 'use-intl/core';

import strictList from '../src/lib/copy-strict-prefixes.json' with { type: 'json' };

export const BASELINE_FILE = 'scripts/studio-language-baseline.json';

/** The scanned paths: stage 1 (design D5), the door's confirmation (group 3) and stage 2, the rest of the Studio. */
export const STAGE_DIRS = [
  'src/components/studio',
  'src/app/[locale]/(studio)',
  'src/app/api/studio',
  'src/lib/studio',
];
export const STAGE_FILES = ['src/lib/oldal/elesites.ts'];

/** A Hungarian accented letter: what marks a string as person-facing Hungarian text. */
export const HU_LETTER = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;

/**
 * The allow-list: text that stays verbatim in every language, removed before the letter test.
 * - `MINTA:` and `[KITÖLTENDŐ…]`: the markers the gates search for (`ceg.ts` `MINTA_RE`, `placeholder-gate.ts`);
 * - `Magyar`: the language's own name in the switch (no accent, listed for the record).
 */
export const ALLOW = ['KITÖLTENDŐ', 'MINTA:', 'Magyar'];

const LOGGER_NAMES = new Set(['console', 'logger', 'log', 'naplo']);

function stripAllowed(text) {
  let t = text;
  for (const a of ALLOW) t = t.split(a).join('');
  return t;
}

const isHungarian = (text) => HU_LETTER.test(stripAllowed(text));

/** Whether `node` sits inside a `console.x(…)` / `logger.x(…)` call's arguments. */
function inLoggerCall(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isCallExpression(p)) {
      let callee = p.expression;
      while (ts.isPropertyAccessExpression(callee)) {
        if (ts.isIdentifier(callee.expression) && LOGGER_NAMES.has(callee.expression.text)) return true;
        callee = callee.expression;
      }
      if (ts.isIdentifier(callee) && LOGGER_NAMES.has(callee.text)) return true;
    }
    if (ts.isBlock(p) || ts.isSourceFile(p)) return false;
  }
  return false;
}

/**
 * Whether `node` is (part of) the `message` of a content-store commit, `x.commit(writes, { message: … })`. A commit
 * message is a log trail in the tenant's content repo, not person-facing copy, and it stays Hungarian byte for byte
 * like its sibling writers' (design D7, task 6.1).
 */
function inCommitMessage(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isPropertyAssignment(p)) {
      if (!(ts.isIdentifier(p.name) && p.name.text === 'message')) return false;
      const obj = p.parent;
      const call = obj?.parent;
      return Boolean(
        obj && ts.isObjectLiteralExpression(obj) && call && ts.isCallExpression(call) && call.arguments.includes(obj) &&
          ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'commit',
      );
    }
    if (ts.isBlock(p) || ts.isSourceFile(p) || ts.isObjectLiteralExpression(p) || ts.isFunctionLike(p)) return false;
  }
  return false;
}

/** Whether a string literal is a key or a module specifier, not text. */
function isKeyOrSpecifier(node) {
  const p = node.parent;
  if (!p) return false;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p) || ts.isEnumMember(p)) && p.name === node) return true;
  if (ts.isComputedPropertyName(p)) return true;
  if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return true;
  if (ts.isLiteralTypeNode(p)) return true;
  if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && p.expression.text === 'require') return true;
  return false;
}

/**
 * The Hungarian strings of one source: `[{ line, kind, text }]`. `kind`: `jsx-text`, `jsx-attr`, `string`, `template`.
 */
export function scanSource(text, fileName = 'x.tsx') {
  const kind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind);
  const found = [];
  const add = (node, k, t) => found.push({ line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, kind: k, text: t.trim().slice(0, 80) });
  const visit = (node) => {
    if (ts.isJsxText(node)) {
      if (isHungarian(node.text)) add(node, 'jsx-text', node.text);
    } else if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)) {
      if (isHungarian(node.initializer.text)) add(node, 'jsx-attr', node.initializer.text);
      return;
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (isHungarian(node.text) && !isKeyOrSpecifier(node) && !inLoggerCall(node) && !inCommitMessage(node)) add(node, ts.isStringLiteral(node) ? 'string' : 'template', node.text);
    } else if (ts.isTemplateExpression(node)) {
      const parts = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join('…');
      if (isHungarian(parts) && !inLoggerCall(node) && !inCommitMessage(node)) add(node, 'template', parts);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

function walk(dir, out) {
  if (!existsSync(dir)) return out;
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\.(ts|tsx)$/.test(n) && !n.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

/** The scanned files of a tree, repo-relative, sorted. */
export function stageFiles(root) {
  const files = [];
  for (const d of STAGE_DIRS) walk(join(root, d), files);
  for (const f of STAGE_FILES) if (existsSync(join(root, f))) files.push(join(root, f));
  return [...new Set(files.map((f) => relative(root, f).split('\\').join('/')))].sort();
}

/** `{ file: count }` over the tree, files with a count only. */
export function countTree(root) {
  const counts = {};
  for (const f of stageFiles(root)) {
    const n = scanSource(readFileSync(join(root, f), 'utf8'), f).length;
    if (n > 0) counts[f] = n;
  }
  return counts;
}

// ── ICU ───────────────────────────────────────────────────────────────────────

/**
 * The argument names of an ICU message, nested plural/select branches included; throws on an unbalanced brace.
 * Quoting follows ICU: `''` is a literal apostrophe, `'{…}'` (an apostrophe before a brace) quotes up to the next one.
 */
export function icuArgs(msg) {
  const args = new Set();
  let i = 0;
  const n = msg.length;
  const fail = (why) => {
    throw new Error(`${why} at ${i}`);
  };
  const skipQuote = () => {
    // at an apostrophe
    if (msg[i + 1] === "'") return void (i += 2);
    if (msg[i + 1] === '{' || msg[i + 1] === '}' || msg[i + 1] === '#' || msg[i + 1] === '<' || msg[i + 1] === '|') {
      i += 1;
      while (i < n && msg[i] !== "'") i++;
      i++;
      return;
    }
    i++;
  };
  const readText = (inBranch) => {
    while (i < n) {
      const c = msg[i];
      if (c === "'") skipQuote();
      else if (c === '{') readArg();
      else if (c === '}') {
        if (inBranch) return;
        fail('unbalanced }');
      } else i++;
    }
    if (inBranch) fail('unclosed branch');
  };
  const ws = () => {
    while (i < n && /\s/.test(msg[i])) i++;
  };
  const readArg = () => {
    i++; // {
    ws();
    const start = i;
    while (i < n && /[^\s,{}]/.test(msg[i])) i++;
    const name = msg.slice(start, i);
    if (name === '') fail('empty argument');
    args.add(name);
    ws();
    if (msg[i] === '}') return void i++;
    if (msg[i] !== ',') fail('bad argument');
    i++;
    ws();
    const ts0 = i;
    while (i < n && /[a-zA-Z]/.test(msg[i])) i++;
    const type = msg.slice(ts0, i);
    ws();
    if (msg[i] === '}') return void i++;
    if (msg[i] !== ',') fail('bad argument type');
    i++;
    if (type === 'plural' || type === 'select' || type === 'selectordinal') {
      for (;;) {
        ws();
        if (msg[i] === '}') return void i++;
        while (i < n && /[^\s{}]/.test(msg[i])) i++; // selector, offset:n
        ws();
        if (msg[i] !== '{') fail('branch without a body');
        i++;
        readText(true);
        i++; // }
      }
    }
    // number/date/time style: up to the closing brace
    let depth = 0;
    while (i < n) {
      if (msg[i] === '{') depth++;
      else if (msg[i] === '}') {
        if (depth === 0) return void i++;
        depth--;
      }
      i++;
    }
    fail('unclosed argument');
  };
  readText(false);
  return [...args].sort();
}

function leaves(node, path, out) {
  if (typeof node === 'string') out.set(path, node);
  else if (node !== null && typeof node === 'object' && !Array.isArray(node)) {
    for (const [k, v] of Object.entries(node)) leaves(v, path === '' ? k : `${path}.${k}`, out);
  }
  return out;
}

/** The parity errors of the core catalogue: keys in one language only, different ICU arguments, broken ICU. */
export function parityErrors(hu, en) {
  const errors = [];
  const h = leaves(hu, '', new Map());
  const e = leaves(en, '', new Map());
  for (const k of h.keys()) if (!e.has(k)) errors.push(`ERROR SL2 ${k}: only in hu`);
  for (const k of e.keys()) if (!h.has(k)) errors.push(`ERROR SL2 ${k}: only in en`);
  // ICU: the Studio's own namespaces are ICU by contract; the older namespaces are checked for parity of keys only.
  for (const [k, hv] of h) {
    if (!/^(studio|mcp)\./.test(k) || !e.has(k)) continue;
    let ha;
    let ea;
    try {
      ha = icuArgs(hv);
    } catch {
      errors.push(`ERROR SL4 ${k}: not a valid ICU message (hu)`);
    }
    try {
      ea = icuArgs(e.get(k));
    } catch {
      errors.push(`ERROR SL4 ${k}: not a valid ICU message (en)`);
    }
    if (ha && ea && ha.join(',') !== ea.join(',')) errors.push(`ERROR SL3 ${k}: ICU arguments differ (hu: ${ha.join(', ') || '–'}, en: ${ea.join(', ') || '–'})`);
  }
  return errors;
}

/**
 * The subtrees whose tenant override must format with the core key's variables (6.5): one list with the resolver's
 * core fallback (`src/lib/copy-strict-prefixes.json`, 7.1).
 */
export const STRICT_PREFIXES = strictList.prefixes;

export const isStrictKey = (k) => STRICT_PREFIXES.some((p) => k.startsWith(`${p}.`));

const isPlainObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function nodeAt(obj, key) {
  let n = obj;
  for (const part of key.split('.')) {
    if (n === null || typeof n !== 'object' || !Object.hasOwn(n, part)) return undefined;
    n = n[part];
  }
  return n;
}

/**
 * SL5: a tenant override of an `mcp.*` or `studio.door.*` core key, per language, formatted by `use-intl` (the
 * resolver's own parser) with the core key's variables. `core` and `tenant` are `{ hu, en }` catalogues; a tenant's
 * own keys (no core key at that path) are not checked.
 */
export function overrideErrors(core, tenant) {
  const errors = [];
  for (const lang of ['hu', 'en']) {
    const c = leaves(core[lang] ?? {}, '', new Map());
    for (const [k, coreText] of c) {
      if (!isStrictKey(k)) continue;
      // An ancestor the tenant replaced with a non-object (`"studio": {"door": "x"}`) removes the core key from the merge.
      const parts = k.split('.');
      let replaced = false;
      for (let i = 1; i < parts.length && !replaced; i++) {
        const path = parts.slice(0, i).join('.');
        const a = nodeAt(tenant[lang] ?? {}, path);
        if (a === undefined || isPlainObject(a)) continue;
        replaced = true;
        const msg = `ERROR SL5 ${path}: the tenant override is not an object, so it replaces the core's strict keys under it (${lang})`;
        if (!errors.includes(msg)) errors.push(msg);
      }
      if (replaced) continue;
      const t = nodeAt(tenant[lang] ?? {}, k);
      if (t === undefined) continue;
      const fail = (why) => errors.push(`ERROR SL5 ${k}: the tenant override does not format with the core key's variables (${lang}: ${why})`);
      if (typeof t !== 'string') {
        fail('not a string');
        continue;
      }
      let args;
      try {
        args = icuArgs(coreText);
      } catch {
        continue; // SL4 names the core key
      }
      let reason = '';
      const tr = createTranslator({ locale: lang, messages: { m: t }, onError: (e) => void (reason ||= e.code) });
      const out = tr('m', Object.fromEntries(args.map((a) => [a, 1])));
      if (reason === '' && typeof out !== 'string') reason = 'NOT_A_STRING';
      if (reason !== '') fail(reason);
    }
  }
  return errors;
}

/** The tenant catalogues of a tree, `{ hu, en }`; a missing file is an empty catalogue. */
function tenantCatalogues(root) {
  const read = (l) => {
    const p = join(root, 'messages/tenant', `${l}.json`);
    return existsSync(p) ? readJson(p) : {};
  };
  return { hu: read('hu'), en: read('en') };
}

/** The baseline errors: a file over its count. A file missing from the baseline is allowed 0. */
export function baselineErrors(counts, baseline) {
  const errors = [];
  for (const [f, n] of Object.entries(counts)) {
    const b = baseline[f] ?? 0;
    if (n > b) errors.push(`ERROR SL1 ${f}: ${n} Hungarian string(s), baseline ${b} (+${n - b})`);
  }
  return errors;
}

/** The lowered baseline: never raised, a file at 0 or gone dropped. */
export function lowered(counts, baseline) {
  const out = {};
  for (const [f, b] of Object.entries(baseline)) {
    const n = Math.min(b, counts[f] ?? 0);
    if (n > 0) out[f] = n;
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

function readJson(p) {
  return JSON.parse(readFileSync(p, 'utf8'));
}

export function run(root, { record = false, init = false, overridesOnly = false } = {}) {
  const lines = [];
  const coreCat = () => ({ hu: readJson(join(root, 'messages/mag/hu.json')), en: readJson(join(root, 'messages/mag/en.json')) });
  if (overridesOnly) {
    const errors = overrideErrors(coreCat(), tenantCatalogues(root));
    return { code: errors.length === 0 ? 0 : 1, lines: [...errors, `check:studio-language --overrides: ${errors.length === 0 ? 'OK' : `${errors.length} error(s)`}`] };
  }
  const counts = countTree(root);
  const basePath = join(root, BASELINE_FILE);
  const hasBase = existsSync(basePath);
  if (record) {
    if (!hasBase && !init) return { code: 1, lines: [`ERROR SL0 ${BASELINE_FILE} is missing; --record only lowers it (the first count is --record --init)`] };
    const base = hasBase ? readJson(basePath).files : counts;
    const next = lowered(counts, base);
    writeFileSync(basePath, `${JSON.stringify({ comment: 'studio-i18n-en D4: Hungarian strings per stage-path file, counted by the AST check. Shrink-only: lower it with --record.', files: next }, null, 2)}\n`);
    const total = Object.values(next).reduce((a, b) => a + b, 0);
    return { code: 0, lines: [`check:studio-language: baseline recorded, ${Object.keys(next).length} files, ${total} strings`] };
  }
  if (!hasBase) return { code: 1, lines: [`ERROR SL0 ${BASELINE_FILE} is missing`] };
  const baseline = readJson(basePath).files ?? {};
  const errors = [
    ...baselineErrors(counts, baseline),
    ...parityErrors(readJson(join(root, 'messages/mag/hu.json')), readJson(join(root, 'messages/mag/en.json'))),
    ...overrideErrors(coreCat(), tenantCatalogues(root)),
  ];
  const lower = Object.entries(baseline).filter(([f, b]) => (counts[f] ?? 0) < b);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  lines.push(...errors);
  if (lower.length > 0) lines.push(`note: ${lower.length} file(s) below the baseline; lower it with --record`);
  lines.push(`check:studio-language: ${errors.length === 0 ? 'OK' : `${errors.length} error(s)`} — ${total} Hungarian strings in ${Object.keys(counts).length} files`);
  return { code: errors.length === 0 ? 0 : 1, lines };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const rootAt = args.indexOf('--root');
  const root = rootAt >= 0 ? resolve(args[rootAt + 1]) : resolve(import.meta.dirname, '..');
  const r = run(root, { record: args.includes('--record'), init: args.includes('--init'), overridesOnly: args.includes('--overrides') });
  for (const l of r.lines) (r.code === 0 ? console.log : console.error)(l);
  process.exit(r.code);
}
