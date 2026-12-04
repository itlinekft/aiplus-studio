/**
 * Test support: finds a Studio MCP tool's registration source wherever it lives (the route or a feature file of
 * `mcp-register/`), so source-reading tests do not hard-code a file. Imported by tests only.
 *
 * ⚠ The registration call text is built in fragments: `check:mcp-leltar` scans every `.ts` under `src/` for the
 * literal call and would read a literal needle here as a registration with a non-literal name.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CALL = 'register' + 'Tool';
const ROUTE_REL = join('src', 'app', 'api', 'studio', '[transport]', 'route.ts');
const FOLDER_REL = join('src', 'lib', 'studio', 'mcp-register');

/** The repository root, resolved from this file's own location. */
export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');

/** The feature files of the registration folder, found by listing it; `shared.ts`, `index.ts` and tests are not. */
export function featureFiles(root: string = REPO_ROOT): string[] {
  const dir = join(root, FOLDER_REL);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'shared.ts' && f !== 'index.ts')
    .sort()
    .map((f) => join(dir, f));
}

/** Every file a tool may be registered in: the route first, then the feature files. */
function toolFiles(root: string): string[] {
  const route = join(root, ROUTE_REL);
  if (!existsSync(route)) throw new Error(`[mcp-register/source] the Studio route is missing (${route})`);
  return [route, ...featureFiles(root)];
}

/**
 * The text of one tool's registration call: from the call's line to its own closing `);` at the same indentation.
 * Throws, naming the tool, when it is in no file or in more than one.
 */
export function studioToolSource(name: string, root: string = REPO_ROOT): string {
  const needle = new RegExp(`\\.${CALL}\\s*\\(\\s*'${name}'`);
  const found: string[] = [];
  for (const file of toolFiles(root)) {
    const text = readFileSync(file, 'utf8');
    const hit = needle.exec(text);
    if (hit === null) continue;
    const lineStart = text.lastIndexOf('\n', hit.index) + 1;
    const indent = /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? '';
    const close = `\n${indent});`;
    const end = text.indexOf(close, hit.index);
    if (end === -1) throw new Error(`[mcp-register/source] the registration of ${name} in ${file} has no closing "${indent});"`);
    found.push(text.slice(lineStart, end + close.length));
  }
  if (found.length === 0) throw new Error(`[mcp-register/source] the tool ${name} is registered in no file`);
  if (found.length > 1) throw new Error(`[mcp-register/source] the tool ${name} is registered in ${found.length} files`);
  return found[0] as string;
}

/**
 * The route, `shared.ts` and every feature file, concatenated, for tests that check a property of the whole surface or of
 * a moved helper. Throws when the set is incomplete: the route missing; `shared.ts` missing while a feature file exists;
 * a feature file that an existing `index.ts` does not call.
 */
export function studioMcpSources(root: string = REPO_ROOT): string {
  const files = toolFiles(root);
  const shared = join(root, FOLDER_REL, 'shared.ts');
  const features = files.slice(1);
  if (features.length > 0 && !existsSync(shared)) {
    throw new Error('[mcp-register/source] a feature file exists but shared.ts is missing');
  }
  const index = join(root, FOLDER_REL, 'index.ts');
  if (existsSync(index)) {
    const calls = readFileSync(index, 'utf8');
    for (const f of features) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/export (?:async )?function (register\w+Tools)\b/g)) {
        if (!new RegExp(`\\b${m[1]}\\s*\\(`).test(calls)) {
          throw new Error(`[mcp-register/source] ${m[1]} (${f}) is not called by index.ts`);
        }
      }
    }
  }
  const parts = [...files];
  if (existsSync(shared)) parts.push(shared);
  return parts.map((f) => readFileSync(f, 'utf8')).join('\n');
}
