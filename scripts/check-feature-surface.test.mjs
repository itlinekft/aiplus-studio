import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkSurface, renderPage } from './check-feature-surface.mjs';

const feature = (over = {}) => ({
  id: 'a', title: 'A', tools: ['t1'], screens: ['s.tsx'], contentKeys: ['k.json'], settings: ['ENV_A'], dependsOn: [],
  ...over,
});
const base = (over = {}) => {
  const features = over.features ?? [feature(), feature({ id: 'b', tools: ['t2'], dependsOn: ['a'] })];
  return {
    features,
    toolNames: ['t1', 't2'],
    envNames: ['ENV_A'],
    fileExists: () => true,
    keyExists: () => true,
    pageText: renderPage(features),
    expectedPage: renderPage(features),
    ...over,
  };
};
const has = (errors, part) => assert.ok(errors.some((e) => e.includes(part)), `expected "${part}" in ${JSON.stringify(errors)}`);

test('a consistent declaration is green', () => assert.deepEqual(checkSurface(base()), []));
test('a tool repeated inside one feature fails', () => has(checkSurface(base({ features: [feature({ tools: ['t1', 't1'] }), feature({ id: 'b', tools: ['t2'], dependsOn: ['a'] })] })), 'declared by two features'));
test('a catalogue tool with no feature fails', () => has(checkSurface(base({ toolNames: ['t1', 't2', 't3'] })), 'belongs to no feature: t3'));
test('a tool in two features fails', () =>
  has(checkSurface(base({ features: [feature(), feature({ id: 'b', tools: ['t1', 't2'] })] })), 'declared by two features'));
test('a removed tool fails', () => has(checkSurface(base({ toolNames: ['t1'] })), 'not in the catalogue: t2'));
test('a missing screen file fails', () => has(checkSurface(base({ fileExists: () => false })), 'screen file not found'));
test('a content key not found fails', () => has(checkSurface(base({ keyExists: () => false })), 'content key not found'));
test('an unknown setting fails', () => has(checkSurface(base({ envNames: ['OTHER'] })), 'not in the environment inventory'));
test('an undeclared dependency fails', () =>
  has(checkSurface(base({ features: [feature({ dependsOn: ['zz'] })] })), 'undeclared feature: zz'));
test('a self dependency fails', () => has(checkSurface(base({ features: [feature({ dependsOn: ['a'] })] })), 'depends on itself'));
test('a cycle fails', () =>
  has(
    checkSurface(base({ features: [feature({ dependsOn: ['b'] }), feature({ id: 'b', tools: ['t2'], dependsOn: ['a'] })] })),
    'dependency cycle',
  ));
test('a duplicate id fails', () => has(checkSurface(base({ features: [feature(), feature({ tools: ['t2'] })] })), 'duplicate feature id'));
test('an empty declaration fails', () => has(checkSurface(base({ features: [] })), 'declaration is empty'));
test('an empty catalogue fails', () => has(checkSurface(base({ toolNames: [] })), 'catalogue is empty'));
test('an empty inventory fails', () => has(checkSurface(base({ envNames: [] })), 'inventory is empty'));
test('a stale page fails', () => has(checkSurface(base({ pageText: 'old' })), 'is stale'));
test('a missing page fails', () => has(checkSurface(base({ pageText: null })), 'is missing'));

test('the real declaration passes against the real catalogue, files and inventory', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['--experimental-strip-types', fileURLToPath(new URL('./check-feature-surface.mjs', import.meta.url))], {
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
});
