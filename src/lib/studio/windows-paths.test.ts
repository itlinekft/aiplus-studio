/**
 * Windows portability guard: fails when core code or scripts introduce patterns that pass on Linux/macOS
 * but break `npm run check` on Windows (measured 2026-12-14 on Windows 11, Node v24.15.0):
 *   1. `new URL(..., import.meta.url).pathname` -> `/C:/...` -> `C:\C:\...` (use `fileURLToPath(...)`).
 *   2. Bare filesystem path in dynamic `import(join(...))` -> `ERR_UNSUPPORTED_ESM_URL_SCHEME` (use `pathToFileURL(...).href`).
 *   3. `import.meta.url === \`file://\${process.argv[1]}\`` -> never matches Windows drive paths (use `pathToFileURL(process.argv[1]).href`).
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { test } from 'node:test';

const ROOT = resolve(import.meta.dirname, '../../..');
const SELF = resolve(import.meta.dirname, 'windows-paths.test.ts');
const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'desktape-runs', 'vercel-cli']);

const PATTERNS: readonly { readonly name: string; readonly re: RegExp; readonly hint: string }[] = [
  {
    name: 'file-url-pathname',
    re: new RegExp('new\\s+URL\\([^;]*import\\.meta\\.url[^;]*\\)\\.pathname', 'g'),
    hint: 'use fileURLToPath(new URL(..., import.meta.url))',
  },
  {
    name: 'bare-dynamic-import',
    re: new RegExp('\\bimport\\(\\s*(?:join|resolve)\\(', 'g'),
    hint: 'use import(pathToFileURL(join(...)).href)',
  },
  {
    name: 'raw-file-argv-guard',
    re: new RegExp('import\\.meta\\.url\\s*===\\s*`file://\\$\\{process\\.argv\\[1\\]\\}`', 'g'),
    hint: 'use process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href',
  },
];

function* walkCode(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      yield* walkCode(full);
    } else if (/\.(ts|tsx|mjs|js|cjs)$/.test(name)) {
      yield full;
    }
  }
}

test('no Windows-breaking URL.pathname, bare dynamic import(), or raw file:// argv guard in src/ or scripts/', () => {
  const hits: string[] = [];
  for (const dir of ['src', 'scripts']) {
    for (const file of walkCode(join(ROOT, dir))) {
      if (resolve(file) === SELF) continue;
      const text = readFileSync(file, 'utf8');
      for (const p of PATTERNS) {
        p.re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = p.re.exec(text)) !== null) {
          const line = text.slice(0, m.index).split('\n').length;
          hits.push(`${relative(ROOT, file).replaceAll('\\', '/')}:${line} [${p.name}] (${p.hint})`);
        }
      }
    }
  }
  assert.deepEqual(hits, [], `Windows portability violations:\n${hits.join('\n')}`);
});

test('.gitattributes places binary macros BEFORE merge=ours rules so binary (-merge) never clobbers tenant merge=ours', () => {
  const lines = readFileSync(join(ROOT, '.gitattributes'), 'utf8')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line, i) => ({ line: line.trim(), num: i + 1 }))
    .filter(({ line }) => line && !line.startsWith('#'));
  const firstOurs = lines.find(({ line }) => /\bmerge=ours\b/.test(line));
  assert.ok(firstOurs, '.gitattributes must contain merge=ours rules');
  const badBinary = lines.filter(({ line, num }) => /\bbinary\b/.test(line) && num > firstOurs.num);
  assert.deepEqual(
    badBinary,
    [],
    `binary macros after line ${firstOurs.num} override merge=ours with -merge:\n${badBinary.map((b) => `line ${b.num}: ${b.line}`).join('\n')}`,
  );
});
