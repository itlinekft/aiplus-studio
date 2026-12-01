/**
 * `studio-i18n-en` D6 — the AI-surface language setting, read from the tenant's `nyelvek.ts`.
 *
 * An older tenant's `nyelvek.ts` exports only `locales` and `defaultLocale`. The core must typecheck against it and read
 * `hu` from it. Both are measured here: `tsc` on an old-shape fixture, and a child process with a module mock (the
 * pattern of `csak-magyar.test.ts`, since the module is read at load time).
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { descriptionLangs, parseAiSurfaceLanguage, resultLang } from './ai-surface-language.ts';

const SRC = fileURLToPath(new URL('../../', import.meta.url));
const GYOKER = join(SRC, '..');
const url = (ut: string) => pathToFileURL(`${SRC}${ut}`).href;

function futtat(exportok: Record<string, unknown>): string {
  const szkript = `
import { mock } from 'node:test';
mock.module(${JSON.stringify(url('tenant/nyelvek.ts'))}, { namedExports: ${JSON.stringify(exportok)} });
const m = await import(${JSON.stringify(url('lib/studio/ai-surface-language.ts'))});
process.stdout.write(m.aiSurfaceLanguage());
`;
  const r = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--experimental-test-module-mocks', '--no-warnings', '--input-type=module', '-e', szkript],
    { encoding: 'utf8' },
  );
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test('AI-LANG an older tenant (only locales and defaultLocale) reads hu', () => {
  assert.equal(futtat({ locales: ['hu', 'en'], defaultLocale: 'hu' }), 'hu');
});

test('AI-LANG the setting is read when present, through the closed set', () => {
  assert.equal(futtat({ locales: ['hu'], defaultLocale: 'hu', aiSurfaceLanguage: 'en' }), 'en');
  assert.equal(futtat({ locales: ['hu'], defaultLocale: 'hu', aiSurfaceLanguage: 'both' }), 'both');
  assert.equal(futtat({ locales: ['hu'], defaultLocale: 'hu', aiSurfaceLanguage: 'de' }), 'hu');
});

test('AI-LANG parse, description languages and the result language', () => {
  assert.equal(parseAiSurfaceLanguage(undefined), 'hu');
  assert.equal(parseAiSurfaceLanguage('__proto__'), 'hu');
  assert.deepEqual(descriptionLangs('both'), ['hu', 'en']);
  assert.deepEqual(descriptionLangs('en'), ['en']);
  assert.equal(resultLang('both'), 'hu');
  assert.equal(resultLang('en'), 'en');
});

test('AI-LANG the reader typechecks against an old-shape nyelvek.ts (no aiSurfaceLanguage export)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'ai-lang-tsc-'));
  try {
    mkdirSync(join(tmp, 'src', 'tenant'), { recursive: true });
    mkdirSync(join(tmp, 'src', 'lib', 'studio'), { recursive: true });
    writeFileSync(
      join(tmp, 'src', 'tenant', 'nyelvek.ts'),
      'export const locales = ["hu","en"] as const;\nexport const defaultLocale = "hu";\n',
    );
    copyFileSync(join(SRC, 'lib', 'studio', 'ai-surface-language.ts'), join(tmp, 'src', 'lib', 'studio', 'ai-surface-language.ts'));
    // Only the type the reader imports; the resolver itself is not under test here.
    writeFileSync(join(tmp, 'src', 'lib', 'copy-resolver.ts'), "export type CopyLang = 'hu' | 'en';\n");
    writeFileSync(
      join(tmp, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'bundler',
          allowImportingTsExtensions: true,
          skipLibCheck: true,
          types: [],
        },
        include: ['src/**/*.ts'],
      }),
    );
    const tsc = join(GYOKER, 'node_modules', 'typescript', 'bin', 'tsc');
    const r = spawnSync(process.execPath, [tsc, '-p', join(tmp, 'tsconfig.json')], { encoding: 'utf8' });
    assert.equal(r.status, 0, `tsc failed on the old-shape fixture:\n${r.stdout}${r.stderr}`);
    // The fixture is real: a plain property access fails on it (TS2339), so the cast is what makes it pass.
    writeFileSync(
      join(tmp, 'src', 'lib', 'studio', 'plain.ts'),
      "import * as ny from '../../tenant/nyelvek.ts';\nexport const x = ny.aiSurfaceLanguage;\n",
    );
    const rossz = spawnSync(process.execPath, [tsc, '-p', join(tmp, 'tsconfig.json')], { encoding: 'utf8' });
    assert.notEqual(rossz.status, 0);
    assert.match(rossz.stdout, /TS2339/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
