import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { STUDIO_TOOLS } from '../tool-katalogus.ts';
import {
  featureFiles,
  studioMcpSources,
  studioToolSource,
} from './__fixtures__/source.ts';


test('REG-1 every Studio catalogue tool is registered in exactly one place', () => {
  assert.ok(STUDIO_TOOLS.length > 0);
  for (const t of STUDIO_TOOLS) studioToolSource(t.name);
});

test('REG-2 the whole-surface source can be built, and holds every catalogue name', () => {
  const all = studioMcpSources();
  for (const t of STUDIO_TOOLS) assert.ok(all.includes(`'${t.name}'`), `${t.name} is not in the sources`);
});

test('REG-3 a missing tool throws and names it; a tree without the route throws', () => {
  assert.throws(() => studioToolSource('no_such_tool'), /no_such_tool/);
  const tmp = mkdtempSync(join(tmpdir(), 'mcp-source-'));
  try {
    assert.throws(() => studioMcpSources(tmp), /route is missing/);
  } finally {
    rmSync(tmp, { recursive: true });
  }
});

test('REG-4 the phase rules of the whole-surface source (on a temporary tree)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'mcp-source-'));
  try {
    const route = join(tmp, 'src', 'app', 'api', 'studio', '[transport]');
    const folder = join(tmp, 'src', 'lib', 'studio', 'mcp-register');
    mkdirSync(route, { recursive: true });
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(route, 'route.ts'), 'export {};\n');
    assert.ok(studioMcpSources(tmp).length > 0, 'the route alone is a complete set in the first phase');
    writeFileSync(join(folder, 'forms.ts'), "export function registerFormsTools() {}\n");
    assert.throws(() => studioMcpSources(tmp), /shared\.ts is missing/);
    writeFileSync(join(folder, 'shared.ts'), 'export {};\n');
    assert.ok(studioMcpSources(tmp).length > 0);
    writeFileSync(join(folder, 'index.ts'), 'export function registerStudioTools() {}\n');
    assert.throws(() => studioMcpSources(tmp), /registerFormsTools .* is not called by index\.ts/);
    writeFileSync(join(folder, 'index.ts'), 'export function registerStudioTools() { registerFormsTools(); }\n');
    assert.ok(studioMcpSources(tmp).length > 0);
    assert.equal(featureFiles(tmp).length, 1);
    assert.equal(existsSync(join(folder, 'forms.ts')), true);
  } finally {
    rmSync(tmp, { recursive: true });
  }
});
