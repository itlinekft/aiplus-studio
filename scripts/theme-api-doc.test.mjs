import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportNames, renderPage } from './theme-api-doc.mjs';

test('exportNames handles every export form', () => {
  const src = `
    // export const hidden = 1;
    export const a = 1;
    export function f() {}
    export async function g() {}
    export class C {}
    export type T = string;
    export interface I {}
    export { x, y as z, type W };
    export type { V };
    export const { Link, redirect: go } = make();
    export default function Page() {}
    export * from './other';
  `;
  assert.deepEqual(exportNames(src), ['(all of ./other)', 'C', 'Link', 'a', 'default', 'f', 'g', 'go', 'type:I', 'type:T', 'type:V', 'type:W', 'x', 'z']);
});

test('exportNames ignores a block comment and a plain default word', () => {
  assert.deepEqual(exportNames('/* export const no = 1 */ const defaults = 1;'), []);
});

test('renderPage lists both tables sorted, and marks a missing file', () => {
  const manifest = { tenantApi: { themeApi: ['src/b.ts', 'src/a.ts'], layoutLegacy: ['src/gone.ts'] } };
  const files = { 'src/a.ts': 'export const one = 1;', 'src/b.ts': 'export default 1;' };
  const page = renderPage(manifest, (p) => {
    if (!(p in files)) throw new Error('missing');
    return files[p];
  });
  assert.ok(page.indexOf('src/a.ts') < page.indexOf('src/b.ts'));
  assert.match(page, /\| `src\/a.ts` \| `one` \|/);
  assert.match(page, /\| `src\/b.ts` \| `default` \|/);
  assert.match(page, /\| `src\/gone.ts` \| \(file missing\) \|/);
  assert.doesNotMatch(page, /\b(S-\d+|stb-\d+)\b/);
});
