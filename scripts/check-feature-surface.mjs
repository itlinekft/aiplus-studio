// Gate: the Studio's feature-surface declaration (src/lib/studio/feature-surface.ts) against the code.
//
//   node --experimental-strip-types scripts/check-feature-surface.mjs          # check
//   node --experimental-strip-types scripts/check-feature-surface.mjs --write  # regenerate docs/feature-surface.md
//
// Fails on uncertainty: an empty declaration, catalogue or inventory is an error, never green.
// The check function is pure (all inputs injected) so the test can mutate each one.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { FEATURES } from '../src/lib/studio/feature-surface.ts';

const TAG = '[check:feature-surface]';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DECLARATION = 'src/lib/studio/feature-surface.ts';
const PAGE = 'docs/feature-surface.md';
const REGENERATE = 'node --experimental-strip-types scripts/check-feature-surface.mjs --write';

/** Render the generated page. No timestamps, so staleness is a plain string comparison. */
export function renderPage(features) {
  const lines = [
    '# Studio feature surface',
    '',
    `Generated from \`${DECLARATION}\` by \`${REGENERATE}\`. Do not edit by hand.`,
    'The dependencies are declared by the authors; the gate checks that they are well formed, not that they match the imports.',
    '',
  ];
  const list = (xs) => (xs.length === 0 ? 'none' : xs.map((x) => `\`${x}\``).join(', '));
  for (const f of features) {
    lines.push(`## ${f.id}`, '', f.title, '');
    lines.push(`- MCP tools: ${list(f.tools)}`);
    lines.push(`- Screens: ${list(f.screens)}`);
    lines.push(`- Content documents: ${list(f.contentKeys)}`);
    lines.push(`- Settings (environment): ${list(f.settings)}`);
    lines.push(`- Depends on (declared): ${list(f.dependsOn)}`, '');
  }
  return lines.join('\n');
}

/**
 * Pure check. Returns an array of error strings (empty = green).
 * Inputs: features, toolNames (Studio catalogue), envNames (inventory), fileExists(path),
 * keyExists(key), pageText (committed page or null), expectedPage (generated text).
 */
export function checkSurface({ features, toolNames, envNames, fileExists, keyExists, pageText, expectedPage }) {
  const errors = [];
  if (!Array.isArray(features) || features.length === 0) errors.push(`the declaration is empty (${DECLARATION})`);
  if (toolNames.length === 0) errors.push('the Studio tool catalogue is empty: nothing to compare against');
  if (envNames.length === 0) errors.push('the environment inventory is empty: nothing to compare against');
  if (errors.length > 0) return errors;

  const ids = new Set();
  const owner = new Map();
  const catalogue = new Set(toolNames);
  const env = new Set(envNames);
  for (const f of features) {
    if (ids.has(f.id)) errors.push(`duplicate feature id: ${f.id}`);
    ids.add(f.id);
  }
  for (const f of features) {
    for (const t of f.tools) {
      if (!catalogue.has(t)) errors.push(`feature ${f.id} declares a tool that is not in the catalogue: ${t}`);
      if (owner.has(t)) errors.push(`tool ${t} is declared by two features: ${owner.get(t)} and ${f.id}`);
      owner.set(t, f.id);
    }
    for (const s of f.screens) if (!fileExists(s)) errors.push(`feature ${f.id}: screen file not found: ${s}`);
    for (const k of f.contentKeys) if (!keyExists(k)) errors.push(`feature ${f.id}: content key not found in src/lib: ${k}`);
    for (const s of f.settings) if (!env.has(s)) errors.push(`feature ${f.id}: setting is not in the environment inventory: ${s}`);
    for (const d of f.dependsOn) {
      if (d === f.id) errors.push(`feature ${f.id} depends on itself`);
      else if (!ids.has(d)) errors.push(`feature ${f.id} depends on an undeclared feature: ${d}`);
    }
  }
  for (const t of toolNames) {
    if (!owner.has(t)) errors.push(`catalogue tool belongs to no feature: ${t} (add it to ${DECLARATION})`);
  }
  // Cycle detection (depth-first over declared dependencies).
  const deps = new Map(features.map((f) => [f.id, f.dependsOn.filter((d) => ids.has(d) && d !== f.id)]));
  const state = new Map();
  const visit = (id, path) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) {
      errors.push(`dependency cycle: ${[...path.slice(path.indexOf(id)), id].join(' -> ')}`);
      return;
    }
    state.set(id, 1);
    for (const d of deps.get(id) ?? []) visit(d, [...path, id]);
    state.set(id, 2);
  };
  for (const id of deps.keys()) visit(id, []);

  if (pageText === null) errors.push(`${PAGE} is missing; regenerate it: ${REGENERATE}`);
  else if (pageText !== expectedPage) errors.push(`${PAGE} is stale; regenerate it: ${REGENERATE}`);
  return errors;
}

function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e) && !/\.test\.tsx?$/.test(e)) out.push(p);
  }
  return out;
}

async function main() {
  const { STUDIO_TOOLS } = await import(new URL('../src/lib/studio/tool-katalogus.ts', import.meta.url).href);
  const { leltar } = await import(new URL('./env-leltar.mjs', import.meta.url).href);
  const expectedPage = renderPage(FEATURES);
  if (process.argv.includes('--write')) {
    writeFileSync(join(ROOT, PAGE), expectedPage);
    console.log(`${TAG} INFO wrote ${PAGE}`);
    return;
  }
  const sources = walk(join(ROOT, 'src', 'lib'))
    .filter((p) => relative(ROOT, p).split(sep).join('/') !== DECLARATION)
    .map((p) => readFileSync(p, 'utf8'));
  const pagePath = join(ROOT, PAGE);
  const errors = checkSurface({
    features: FEATURES,
    toolNames: STUDIO_TOOLS.map((t) => t.name),
    envNames: [...leltar().keys()],
    fileExists: (p) => existsSync(join(ROOT, p)),
    keyExists: (k) => sources.some((s) => s.includes(`'${k}'`) || s.includes(`"${k}"`) || s.includes(`\`${k}\``)),
    pageText: existsSync(pagePath) ? readFileSync(pagePath, 'utf8').replace(/\r\n/g, '\n') : null,
    expectedPage,
  });
  console.log(`${TAG} INFO public MCP tools are a separate surface and are not declared here`);
  for (const e of errors) console.error(`${TAG} ERROR ${e}`);
  if (errors.length > 0) process.exit(1);
  console.log(`${TAG} OK ${FEATURES.length} features declared`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
