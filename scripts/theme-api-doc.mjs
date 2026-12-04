/**
 * The public theme API page — generated from `ownership.json` (`tenantApi.themeApi`, `tenantApi.layoutLegacy`).
 *
 *   node scripts/theme-api-doc.mjs --write   # writes docs/theme-api.md
 *   node scripts/theme-api-doc.mjs --check   # exits 1 when the page is stale
 *
 * `check:mag` M17 runs the same comparison. The page is deterministic (no dates) and carries no decision or board ids
 * (M16 scans it).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const PAGE = 'docs/theme-api.md';

/**
 * The exported names of one module, sorted. Types are prefixed `type:`. Handles `export { a, b as c }`,
 * `export const|let|var|function|async function|class|enum`, `export type|interface`, `export default`, a destructured
 * `export const { a, b: c } =`, and `export * from './x'` (listed as `(all of ./x)`: the promise covers that module's exports too).
 */
export function exportNames(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const names = new Set();
  for (const m of code.matchAll(/export\s+(type\s+)?\{([^}]*)\}/g)) {
    for (const part of m[2].split(',').map((x) => x.trim()).filter(Boolean)) {
      const isType = Boolean(m[1]) || /^type\s/.test(part);
      names.add(`${isType ? 'type:' : ''}${part.replace(/^type\s+/, '').split(/\s+as\s+/).pop().trim()}`);
    }
  }
  for (const m of code.matchAll(/export\s+const\s+\{([^}]*)\}\s*=/g)) {
    for (const part of m[1].split(',').map((x) => x.trim()).filter(Boolean)) names.add(part.split(':').pop().trim());
  }
  for (const m of code.matchAll(/export\s+(?:declare\s+)?(?:const|let|var|function\*?|async\s+function\*?|class|enum)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of code.matchAll(/export\s+(?:declare\s+)?(?:type|interface)\s+([A-Za-z_$][\w$]*)/g)) names.add(`type:${m[1]}`);
  if (/export\s+default\b/.test(code)) names.add('default');
  for (const m of code.matchAll(/export\s+\*\s+from\s+['"]([^'"]+)['"]/g)) names.add(`(all of ${m[1]})`);
  return [...names].sort();
}

/** The page text for a manifest (`ownership.json` parsed) and a function that reads a core file by relative path. */
export function renderPage(manifest, read) {
  const api = manifest.tenantApi ?? {};
  const row = (p) => {
    let names = '(file missing)';
    try {
      names = exportNames(read(p)).map((n) => `\`${n}\``).join(', ') || '(none)';
    } catch {}
    return `| \`${p}\` | ${names} |`;
  };
  const table = (list) => ['| Module | Exports |', '| --- | --- |', ...[...list].sort().map(row)].join('\n');
  return `# Public theme API

Generated from \`ownership.json\` (\`tenantApi.themeApi\`, \`tenantApi.layoutLegacy\`) by \`scripts/theme-api-doc.mjs\`. Do not edit by hand:
run \`node scripts/theme-api-doc.mjs --write\`.

A theme's layout (\`src/tenant/layout/**\`, and the \`layout/\` of \`preset/\` and \`temak/*\`) renders the core's block model, so it
imports core modules. This page names the ones you may import, and the ones that are tolerated today but not promised.
Everything else a layout imports from the core is outside the theme API.

Beside this list there are two older seams, which are also stable: the tenant API \`@/lib/tenant-api\` (see
\`docs/extension-points.md\`), and the contract modules in \`tenantApi.contract\`.

## The promise

- A module in the first table is **public**. A change that removes or narrows one of its exports ships as a studio-core
  MAJOR version, or with a migration note in the release notes. A new export is a minor change.
- A module in the second table is **legacy**: the layouts shipped today import it, and it is not promised. It may change
  in any release. Prefer the first table or \`@/lib/tenant-api\`. The list is frozen: it is only extended by a reviewed
  edit of \`ownership.json\`, and \`check:mag\` warns when a layout stops importing an entry.
- \`check:mag\` M15 fails when a theme the core ships imports a core module that is in neither table, and warns about it
  in a tenant's own \`src/tenant/layout\`.

## How to ask for a module to be added

Add its path to \`tenantApi.themeApi\` in \`ownership.json\` in the core, regenerate this page, and say in the change why the
module is safe to promise. A module in the second table is promoted by moving its path to the first.

## Public: \`tenantApi.themeApi\`

${table(api.themeApi ?? [])}

## Legacy, not promised: \`tenantApi.layoutLegacy\`

${table(api.layoutLegacy ?? [])}
`;
}

/** The current page text for a repo root. */
export function pageFor(root) {
  const manifest = JSON.parse(readFileSync(join(root, 'ownership.json'), 'utf8'));
  return renderPage(manifest, (p) => readFileSync(join(root, p), 'utf8'));
}

if (import.meta.filename === process.argv[1]) {
  const root = resolve(import.meta.dirname, '..');
  const page = pageFor(root);
  if (process.argv.includes('--write')) {
    writeFileSync(join(root, PAGE), page);
    console.log(`wrote ${PAGE}`);
  } else if (process.argv.includes('--check')) {
    const now = existsSync(join(root, PAGE)) ? readFileSync(join(root, PAGE), 'utf8') : '';
    if (now !== page) {
      console.error(`ERROR ${PAGE} is stale — run: node scripts/theme-api-doc.mjs --write`);
      process.exit(1);
    }
    console.log(`${PAGE} is current`);
  } else {
    console.error('usage: node scripts/theme-api-doc.mjs --write | --check');
    process.exit(2);
  }
}
