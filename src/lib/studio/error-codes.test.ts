/**
 * The registry stays closed (`studio-error-registry` D3): every code-shaped value under a `hiba` or `error` property in
 * `src/lib` and `src/app` is in a list of `error-codes.ts`.
 *
 * The scan asks the TypeScript checker for the property's type, not only for a literal: a code reached through an alias,
 * an imported union, a constant or a typed helper's parameter is found too. Only code-shaped values count
 * (`/^[a-z][a-z0-9_-]*$/`): a sentence under the same name (a state-to-text map such as `hiba: 'Elakadt.'`) is not a
 * code. That is a rule of the scan, not an exception list; this file has none.
 */
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

import {
  AJTO_HIBA_KODOK,
  AKCIO_HIBA_KODOK,
  ALL_ERROR_CODES,
  API_HIBA_KODOK,
  BELEPES_HIBA_KODOK,
  BELSO_HIBA_KODOK,
  MEGHIVO_HIBA_KODOK,
  PERSON_VISIBLE_CODES,
} from './error-codes.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
const CODE_SHAPE = /^[a-z][a-z0-9_-]*$/;
const CODE_PROPERTIES = new Set(['hiba', 'error']);

type Found = { readonly file: string; readonly line: number; readonly code: string };

function* sourceFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name === 'node_modules' || name === '__fixtures__') continue;
      yield* sourceFiles(path);
    } else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith('.d.ts')) yield path;
  }
}

function propertyName(name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined;
}

function normPath(p: string): string {
  return p.replaceAll('\\', '/');
}

/** Every code-shaped string literal type under a `hiba` or `error` property of the given files. */
function collect(program: ts.Program, files: ReadonlySet<string>, root: string): Found[] {
  const checker = program.getTypeChecker();
  const found: Found[] = [];
  for (const sf of program.getSourceFiles()) {
    if (!files.has(normPath(sf.fileName))) continue;
    const visit = (node: ts.Node): void => {
      if ((ts.isPropertySignature(node) || ts.isPropertyAssignment(node)) && CODE_PROPERTIES.has(propertyName(node.name) ?? '')) {
        const type = ts.isPropertySignature(node)
          ? node.type && checker.getTypeFromTypeNode(node.type)
          : checker.getTypeAtLocation(node.initializer);
        const parts = type ? (type.isUnion() ? type.types : [type]) : [];
        for (const part of parts) {
          if (part.isStringLiteral() && CODE_SHAPE.test(part.value)) {
            const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
            found.push({ file: relative(root, sf.fileName), line, code: part.value });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return found;
}

function unregistered(found: readonly Found[]): string[] {
  return found.filter((f) => !ALL_ERROR_CODES.has(f.code)).map((f) => `${f.file}:${f.line} ${f.code}`);
}

/** One in-memory file through the real checker: the mutation cases. */
function collectFromSource(text: string): Found[] {
  const fileName = '/virtual/mutation.ts';
  const options: ts.CompilerOptions = { noLib: true, strict: true, target: ts.ScriptTarget.ES2022 };
  const host = ts.createCompilerHost(options);
  const original = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version, ...rest) =>
    name === fileName ? ts.createSourceFile(name, text, version, true) : original(name, version, ...rest);
  host.fileExists = (name) => name === fileName;
  const program = ts.createProgram({ rootNames: [fileName], options, host });
  return collect(program, new Set([fileName]), '/virtual');
}

test('every code-shaped hiba/error value in src/lib and src/app is registered', () => {
  const files = [...sourceFiles(join(ROOT, 'src/lib')), ...sourceFiles(join(ROOT, 'src/app'))];
  const parsed = ts.getParsedCommandLineOfConfigFile(join(ROOT, 'tsconfig.json'), {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => assert.fail(ts.flattenDiagnosticMessageText(d.messageText, '\n')),
  });
  assert.ok(parsed, 'tsconfig.json could not be read');
  const program = ts.createProgram({ rootNames: files, options: { ...parsed.options, noEmit: true } });
  const found = collect(program, new Set(files.map(normPath)), ROOT);
  // A scan that finds nothing is green for everything: the measurement at the apply found 200+ sites.
  assert.ok(found.length > 100, `the scan found only ${found.length} sites`);
  assert.deepEqual(unregistered(found), [], 'unregistered error codes (file:line code); add each to error-codes.ts');
});

test('mutation: an invented code fails, a registered one passes', () => {
  assert.deepEqual(unregistered(collectFromSource(`export const r = { ok: false, hiba: 'uj_kod', uzenet: 'x' };`)), [
    'mutation.ts:1 uj_kod',
  ]);
  assert.deepEqual(unregistered(collectFromSource(`export const r = { ok: false, hiba: 'konfliktus', uzenet: 'x' };`)), []);
});

test('mutation: a code reached through a type alias or a constant is found', () => {
  const src = [
    `type Kod = 'uj_tipus_kod' | 'konfliktus';`,
    `export type Valasz = { ok: false; error: Kod };`,
    `const KOD = 'uj_konstans_kod' as const;`,
    `export const v = { error: KOD };`,
  ].join('\n');
  assert.deepEqual(unregistered(collectFromSource(src)), ['mutation.ts:2 uj_tipus_kod', 'mutation.ts:4 uj_konstans_kod']);
});

test('mutation: a sentence under hiba (a state-to-text map) is not collected', () => {
  assert.deepEqual(collectFromSource(`export const SZOVEG = { fut: 'Fut.', hiba: 'Elakadt.' };`), []);
});

test('the lists hold no duplicate and the internal codes are not person-visible', () => {
  for (const [name, list] of Object.entries({ AJTO_HIBA_KODOK, API_HIBA_KODOK, AKCIO_HIBA_KODOK, BELEPES_HIBA_KODOK, MEGHIVO_HIBA_KODOK })) {
    assert.equal(new Set(list).size, list.length, `${name} has a duplicate`);
    for (const code of list) assert.match(code, CODE_SHAPE, `${name}: ${code} is not code-shaped`);
  }
  const visible = new Set(Object.values(PERSON_VISIBLE_CODES).flat());
  for (const code of Object.keys(BELSO_HIBA_KODOK)) assert.ok(!visible.has(code), `${code} is both internal and person-visible`);
  for (const [code, reason] of Object.entries(BELSO_HIBA_KODOK)) assert.ok(reason.length > 20, `${code} has no reason`);
});
